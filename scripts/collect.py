"""Collect public sports results. Network failures leave the previous snapshot intact."""
import concurrent.futures, datetime as dt, hashlib, json, os, re, time, unicodedata
from html.parser import HTMLParser
from zoneinfo import ZoneInfo
import urllib.error, urllib.parse, urllib.request, urllib.robotparser
from api_sports import api_quota_remaining, is_nfl_league, is_season_access_error, is_thesportsdb_final_status, normalize_game, normalize_nba_game, normalize_mma_fight, normalize_formula1_race, select_leagues
from external_tips import load_external_tips
from one_xbet_authorized_feed import fetch_authorized_events
UTC=dt.timezone.utc
NOW=dt.datetime.now(UTC)
STAMP=NOW.isoformat().replace("+00:00","Z")
providers=[]
events={}
formula1_races=[]
ALIASES={"bayern munchen":"bayern munchen","bayern munich":"bayern munchen","borussia dortmund":"dortmund",
         "bayer 04 leverkusen":"bayer leverkusen","paris saint germain":"paris saint germain",
         "paris sg":"paris saint germain","psg":"paris saint germain","internazionale":"inter milan",
         "inter":"inter milan","ac milan":"milan","as monaco":"monaco"}
def norm(s):
    s=unicodedata.normalize("NFKD",s).encode("ascii","ignore").decode().lower()
    s=re.sub(r"[^a-z0-9 ]"," ",s)
    s=re.sub(r"\b(fc|afc|cf|sc|club)\b"," ",s)
    s=" ".join(s.split())
    return ALIASES.get(s,s)
def fetch(url, headers=None):
    req=urllib.request.Request(url,headers={"User-Agent":"MoneySports/2.0 (public data research)","Accept":"application/json",**(headers or {})})
    with urllib.request.urlopen(req,timeout=15) as res: return json.load(res)
def fetch_text(url, accept):
    req=urllib.request.Request(url,headers={
        "User-Agent":"MoneySports/2.0 (+https://money-sportpredict.vercel.app; public fixture metadata only)",
        "Accept":accept})
    with urllib.request.urlopen(req,timeout=15) as res: return res.read().decode("utf-8","replace")
# API-Sports quota is shared by products using the same account key.
# Persist every reservation atomically before making the network request.
import atexit, threading
API_SPORTS_CACHE_FILE=os.getenv("API_SPORTS_CACHE_FILE","data/api-sports-cache.json")
try:
    API_SPORTS_DAILY_BUDGET=max(1,min(95,int(os.getenv("API_SPORTS_DAILY_BUDGET","90"))))
except (TypeError,ValueError):
    API_SPORTS_DAILY_BUDGET=90
def _empty_api_sports_cache():
    return {"date":NOW.date().isoformat(),"requests_total":0,"requests_by_api":{},"responses":{}}
try:
    with open(API_SPORTS_CACHE_FILE,encoding="utf-8") as cache_file:
        API_SPORTS_CACHE=json.load(cache_file)
    if not isinstance(API_SPORTS_CACHE,dict) or API_SPORTS_CACHE.get("date")!=NOW.date().isoformat():
        API_SPORTS_CACHE=_empty_api_sports_cache()
except (OSError,ValueError,TypeError,AttributeError):
    API_SPORTS_CACHE=_empty_api_sports_cache()
API_SPORTS_CACHE.setdefault("requests_total",sum((API_SPORTS_CACHE.get("requests_by_api") or {}).values()))
API_SPORTS_CACHE.setdefault("requests_by_api",{})
API_SPORTS_CACHE.setdefault("responses",{})
def save_api_sports_cache():
    directory=os.path.dirname(API_SPORTS_CACHE_FILE) or "."
    try:
        os.makedirs(directory,exist_ok=True)
        temporary=API_SPORTS_CACHE_FILE+".tmp"
        with open(temporary,"w",encoding="utf-8") as cache_file:
            json.dump(API_SPORTS_CACHE,cache_file,separators=(",",":"),ensure_ascii=False)
            cache_file.flush()
            os.fsync(cache_file.fileno())
        os.replace(temporary,API_SPORTS_CACHE_FILE)
        return True
    except (OSError,TypeError,ValueError) as exc:
        print(f"ERREUR: compteur API-Sports non persiste ({type(exc).__name__}); appels API bloques.")
        return False
atexit.register(save_api_sports_cache)
API_SPORTS_CACHE_LOCK=threading.RLock()
class DailyQuotaBudgetExceeded(RuntimeError):
    pass
def fetch_api_sports(url, key):
    # The refresh workflow concurrency group serializes independent collector processes.
    with API_SPORTS_CACHE_LOCK:
        cached=API_SPORTS_CACHE["responses"].get(url)
        if cached is not None:
            return cached
        api_host=urllib.parse.urlparse(url).netloc.lower()
        used_total=int(API_SPORTS_CACHE.get("requests_total",0))
        used_for_api=int(API_SPORTS_CACHE["requests_by_api"].get(api_host,0))
        if api_quota_remaining(API_SPORTS_CACHE,api_host,API_SPORTS_DAILY_BUDGET)<=0:
            raise DailyQuotaBudgetExceeded(
                f"Budget quotidien atteint pour {api_host} ({used_for_api}/{API_SPORTS_DAILY_BUDGET}); appels bloqués.")
        API_SPORTS_CACHE["requests_total"]=used_total+1
        API_SPORTS_CACHE["requests_by_api"][api_host]=used_for_api+1
        if not save_api_sports_cache():
            API_SPORTS_CACHE["requests_total"]=used_total
            API_SPORTS_CACHE["requests_by_api"][api_host]-=1
            if not API_SPORTS_CACHE["requests_by_api"][api_host]:
                del API_SPORTS_CACHE["requests_by_api"][api_host]
            raise DailyQuotaBudgetExceeded("Compteur non sauvegardé; appel API bloqué.")
        req=urllib.request.Request(url,headers={"x-apisports-key":key})
        opener=urllib.request.build_opener()
        opener.addheaders=[]
        try:
            with opener.open(req,timeout=15) as res:
                raw=res.read()
            try:
                payload=json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError,ValueError,TypeError):
                payload={"errors":{"invalid_json":"Réponse JSON invalide du fournisseur."}}
        except urllib.error.HTTPError as exc:
            raw=exc.read(8192).decode("utf-8","replace")
            try:
                payload=json.loads(raw) if raw else {}
            except (ValueError,TypeError):
                payload={}
            if not isinstance(payload,dict): payload={}
            payload.setdefault("errors",{"http":f"HTTP {exc.code}"})
        except (urllib.error.URLError,TimeoutError) as exc:
            payload={"errors":{"network":type(exc).__name__}}
        if not isinstance(payload,dict):
            payload={"errors":{"invalid_response":"Réponse API non conforme."}}
        API_SPORTS_CACHE["responses"][url]=payload
        if not save_api_sports_cache():
            raise DailyQuotaBudgetExceeded("Réponse reçue mais cache non sauvegardé; nouvel appel bloqué.")
        return payload
def api_error_label(payload):
    """Expose provider diagnostics without ever logging request headers or API keys."""
    errors=payload.get("errors") if isinstance(payload,dict) else None
    details=[]
    if isinstance(errors,dict):
        for key,value in errors.items():
            if value in (None,"",[],{}): details.append(str(key))
            elif isinstance(value,(str,int,float,bool)): details.append(f"{key}: {value}")
            else: details.append(f"{key}: {json.dumps(value,ensure_ascii=False)}")
    elif isinstance(errors,list):
        details=[str(item) for item in errors if item not in (None,"")]
    if not details and isinstance(payload,dict):
        message=payload.get("message") or payload.get("error")
        if message: details.append(str(message))
    # Provider messages can contain arbitrary text; bound length and redact credential-like values.
    safe=[]
    for item in details[:4]:
        item=re.sub(r"(?i)(api[-_ ]?key|authorization|token)(\\s*[:=]\\s*)[^\\s,;]+",r"\\1\\2[masqué]",str(item))
        safe.append(item[:240])
    return "Erreur fournisseur ("+" ; ".join(safe)+")." if safe else "Réponse API invalide."

def safe_request_error(exc):
    if isinstance(exc,urllib.error.HTTPError):
        detail=""
        try:
            raw=exc.read(8192).decode("utf-8","replace")
            payload=json.loads(raw) if raw else None
            if isinstance(payload,dict) and payload.get("errors"):
                detail=" "+api_error_label(payload)
            elif isinstance(payload,dict) and (payload.get("message") or payload.get("error")):
                detail=" "+str(payload.get("message") or payload.get("error"))[:240]
        except (ValueError,TypeError,UnicodeError):
            pass
        return f"HTTP {exc.code}.{detail}"
    if isinstance(exc,urllib.error.URLError): return f"Connexion impossible ({type(exc.reason).__name__})."
    return f"Erreur de traitement ({type(exc).__name__})."
def add(sport,league,league_name,home,away,start,known,status,score,source, existing_only=False, home_logo=None, away_logo=None):
    if not home or not away or home==away: return
    try: parsed=dt.datetime.fromisoformat(start.replace("Z","+00:00"))
    except (ValueError,TypeError): return
    if score is not None and parsed>NOW:
        score=None
        status="scheduled"
    raw="|".join([sport,league,norm(home),norm(away),start[:10]])
    ident=hashlib.sha256(raw.encode()).hexdigest()[:20]
    if ident not in events:
        if existing_only: return
        events[ident]={"id":ident,"sport":sport,"competition":league,"competitionName":league_name,
            "home":home,"away":away,"startsAt":start,"timeKnown":known,"status":status,"sources":[source]}
        if score is not None: events[ident]["score"]=score
        if isinstance(home_logo,str) and home_logo.startswith("https://"): events[ident]["homeLogo"]=home_logo
        if isinstance(away_logo,str) and away_logo.startswith("https://"): events[ident]["awayLogo"]=away_logo
    else:
        e=events[ident]
        if source not in e["sources"]: e["sources"].append(source)
        if known and not e["timeKnown"]: e["startsAt"],e["timeKnown"]=start,True
        if score is not None: e["score"],e["status"]=score,status
        if not e.get("homeLogo") and isinstance(home_logo,str) and home_logo.startswith("https://"): e["homeLogo"]=home_logo
        if not e.get("awayLogo") and isinstance(away_logo,str) and away_logo.startswith("https://"): e["awayLogo"]=away_logo
def report(id,name,url,count,state,detail):
    providers.append(dict(id=id,name=name,url=url,count=count,state=state,detail=detail,checkedAt=STAMP))

class PublicFixtureLinks(HTMLParser):
    """Extract only public match links and their visible fixture labels."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links=[]
        self.active=None
    def handle_starttag(self, tag, attrs):
        if tag.lower()=="a":
            self.active={"href":dict(attrs).get("href", ""),"text":[]}
    def handle_data(self, data):
        if self.active is not None: self.active["text"].append(data)
    def handle_endtag(self, tag):
        if tag.lower()=="a" and self.active is not None:
            self.links.append((self.active["href"]," ".join(self.active["text"])))
            self.active=None
LEAGUES={"en.1":("Premier League","epl"),"de.1":("Bundesliga","bl1"),
         "es.1":("La Liga","laliga"),"it.1":("Serie A","seriea"),"fr.1":("Ligue 1","ligue1")}
year=NOW.year if NOW.month>=7 else NOW.year-1
seasons=[str(y)+"-"+str(y+1)[-2:] for y in range(year-2,year+1)]
def openfootball(job):
    season,code=job
    url=f"https://raw.githubusercontent.com/openfootball/football.json/master/{season}/{code}.json"
    try: return season,code,fetch(url).get("matches",[])
    except Exception: return season,code,None
count=fail=0
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    for season,code,rows in pool.map(openfootball,[(s,c) for s in seasons for c in LEAGUES]):
        if rows is None: fail+=1; continue
        name,league=LEAGUES[code]
        for row in rows:
            date=row.get("date","")
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}",date): continue
            rawscore=row.get("score"); score=rawscore.get("ft") if isinstance(rawscore,dict) else rawscore
            if not isinstance(score,list) or len(score)!=2 or not all(isinstance(x,int) for x in score): score=None
            add("football",league,name,row.get("team1"),row.get("team2"),date+"T00:00:00Z",False,
                "finished" if score is not None else "scheduled",score,"openfootball")
            count+=1
report("openfootball","OpenFootball","https://github.com/openfootball/football.json",count,"ok" if count else "error",
       f"{count} lignes reçues, {fail} fichiers indisponibles. Dates sans heure garantie.")
count=fail=0
for shortcut,league in [("bl1","bl1"),("pl","epl"),("bl2","bundesliga2")]:
    try:
        rows=fetch(f"https://api.openligadb.de/getmatchdata/{shortcut}/{year}")
        for r in rows:
            t=r.get("matchDateTimeUTC")
            if not t: continue
            h,a=r.get("team1",{}).get("teamName"),r.get("team2",{}).get("teamName")
            results=r.get("matchResults") or []
            final=next((x for x in results if x.get("resultTypeID")==2),None)
            score=[final["pointsTeam1"],final["pointsTeam2"]] if final and r.get("matchIsFinished") else None
            before=len(events)
            add("football",league,{"bl1":"Bundesliga","epl":"Premier League","bundesliga2":"2. Bundesliga"}[league],
                h,a,t,True,"finished" if score else "scheduled",score,"openligadb",existing_only=league!="bundesliga2")
            if len(events)>before or any("openligadb" in e["sources"] and e["startsAt"]==t for e in events.values()): count+=1
        time.sleep(.25)
    except Exception: fail+=1
report("openligadb","OpenLigaDB","https://www.openligadb.de/",count,"ok" if count else "error",
       "Horaires et résultats complémentaires. Attribution OpenLigaDB, données ODbL.")
count=0; limited=False; errors=0
# The season endpoint supplies actual event and score history in one request per league.
season=f"{year}-{year+1}"
for sport,league_id,league_name in [("basketball",4387,"NBA"),("baseball",4424,"MLB"),("hockey",4380,"NHL"),("american-football",4391,"NFL")]:
    try:
        payload=fetch(f"https://www.thesportsdb.com/api/v1/json/123/eventsseason.php?id={league_id}&s={season}")
        rows=payload.get("events") or []
        for r in rows:
            home,away=r.get("strHomeTeam"),r.get("strAwayTeam")
            stamp=r.get("strTimestamp") or (r.get("dateEvent","")+"T00:00:00")
            if not stamp.endswith("Z") and "+" not in stamp[10:]: stamp+="Z"
            try:
                final_status=is_thesportsdb_final_status(r.get("strStatus"))
                score=[int(r["intHomeScore"]),int(r["intAwayScore"])] if final_status and r.get("intHomeScore") not in (None,"") and r.get("intAwayScore") not in (None,"") else None
            except (ValueError,TypeError): continue
            add(sport,league_name.lower(),league_name,home,away,stamp,True,"finished" if score else "scheduled",score,"thesportsdb")
            count+=1
        time.sleep(1.2)
    except urllib.error.HTTPError as exc:
        if exc.code==429: limited=True; break
        errors+=1
    except Exception: errors+=1
report("thesportsdb","TheSportsDB","https://www.thesportsdb.com/",count,"limited" if limited else "ok" if count else "error",
       "Quota atteint, nouvelle tentative à la prochaine collecte." if limited else f"{count} événements de saison reçus, {errors} erreurs.")

# NHL's schedule endpoint supplies current fixtures and final scores without an API key.
# The user has obtained authorization for this personal integration; fetch once per refresh.
try:
    payload=fetch("https://api-web.nhle.com/v1/schedule/now")
    nhl_count=0
    final_states={"FINAL","OFF","FINAL_OT","FINAL_SO"}
    postponed_states={"PPD","POSTPONED","CANCELED","CANCELLED"}
    for day in payload.get("gameWeek",[]):
        for row in day.get("games",[]):
            if row.get("gameType") not in {2,3}: continue
            home_team=row.get("homeTeam") or {}; away_team=row.get("awayTeam") or {}
            def nhl_team_name(team):
                place=team.get("placeNameWithPreposition") or team.get("placeName") or {}
                common=team.get("commonName") or {}
                place=place.get("default") if isinstance(place,dict) else place
                common=common.get("default") if isinstance(common,dict) else common
                return " ".join(str(part).strip() for part in (place,common) if part) or team.get("abbrev")
            home,away=nhl_team_name(home_team),nhl_team_name(away_team)
            start=row.get("startTimeUTC")
            if not start or not home or not away: continue
            state=str(row.get("gameState") or "").upper()
            schedule_state=str(row.get("gameScheduleState") or "").upper()
            if state in postponed_states or schedule_state in postponed_states:
                status,score="postponed",None
            elif state in final_states and home_team.get("score") is not None and away_team.get("score") is not None:
                status,score="finished",[home_team["score"],away_team["score"]]
            else:
                status,score="scheduled",None
            add("hockey","nhl","NHL",home,away,start,True,status,score,"nhl-api")
            nhl_count+=1
    report("nhl-api","NHL — calendrier officiel","https://www.nhl.com/schedule",nhl_count,"ok",
           f"{nhl_count} matchs de saison régulière ou de séries reçus depuis le calendrier NHL.")
except Exception as exc:
    report("nhl-api","NHL — calendrier officiel","https://www.nhl.com/schedule",0,"error",
           f"Calendrier temporairement indisponible ({safe_request_error(exc)}).")

# The pre-existing API Ninjas integration remains optional; one request per selected league.
ninjas_key=os.getenv("FOOTBALL_API_NINJAS_KEY","")
if ninjas_key:
    configured_ninjas_leagues=os.getenv("FOOTBALL_API_NINJAS_LEAGUES","").strip()
    ninjas_league_list=configured_ninjas_leagues or "epl,laliga,bundesliga,seriea,ligue1"
    leagues=[x.strip().lower() for x in ninjas_league_list.split(",") if x.strip()][:5]
    n=0; successful=0; failures=[]; limited=False
    for index,league in enumerate(leagues):
        try:
            url=os.getenv("API_NINJAS_BASE_URL","https://api.api-ninjas.com").rstrip("/")+"/v1/soccermatches?"+urllib.parse.urlencode({"league":league})
            rows=fetch(url,{"X-Api-Key":ninjas_key})
            if not isinstance(rows,list):
                failures.append(f"{league}: réponse JSON inattendue")
            else:
                successful+=1
                for r in rows:
                    home=r.get("home_team") or {}; away=r.get("away_team") or {}; stamp=r.get("start_time")
                    if not stamp or not home.get("name") or not away.get("name"): continue
                    status=str(r.get("status") or "").lower()
                    score=[r.get("home_score"),r.get("away_score")] if status=="final" else None
                    if score and (None in score or not all(isinstance(x,(int,float)) for x in score)): score=None
                    comp={"epl":"epl","bundesliga":"bl1","laliga":"laliga","seriea":"seriea","ligue1":"ligue1"}.get(league,league)
                    add("football",comp,{"epl":"Premier League","bl1":"Bundesliga","laliga":"La Liga","seriea":"Serie A","ligue1":"Ligue 1"}.get(comp,comp.upper()),
                        home["name"],away["name"],stamp,True,"finished" if score else "scheduled",score,"api-ninjas",True); n+=1
        except urllib.error.HTTPError as exc:
            failures.append(f"{league}: {safe_request_error(exc)}")
            if exc.code==429: limited=True
            if exc.code in {401,403,429}: break
        except Exception as exc:
            failures.append(f"{league}: {safe_request_error(exc)}")
        if index+1<len(leagues): time.sleep(7)
    state="limited" if limited else "ok" if successful else "error"
    detail=f"{successful}/{len(leagues)} compétitions interrogées avec succès, {n} matchs reçus."
    if failures: detail+=" Erreurs: "+"; ".join(failures[:3])+"."
    if limited: detail+=" Quota API atteint; nouvelle tentative à la prochaine collecte."
    report("api-ninjas","API Ninjas","https://api-ninjas.com/api/soccermatches",n,state,detail)
else: report("api-ninjas","API Ninjas","https://api-ninjas.com/api/soccermatches",0,"disabled","Clé gratuite facultative non configurée.")

# The pre-existing API-Football integration stays optional and is capped to five configured leagues.
api_key=os.getenv("API_FOOTBALL_KEY","")
if api_key:
    configured_leagues=os.getenv("FOOTBALL_IMPORT_LEAGUES","").strip()
    default_leagues=",".join(f"{league}:{year}" for league in (39,140,78,135,61))
    entries=[x.strip() for x in (configured_leagues or default_leagues).split(",") if x.strip()][:5]
    n=0; state="ok"; detail="Connecteur API-Sports actif; limite à cinq ligues."; used_seasons=set(); request_count=0
    for entry in entries:
        try:
            league_id,requested_season=entry.split(":",1)
            season_candidates=[requested_season] if configured_leagues else [str(year-offset) for offset in range(3)]
            payload=None; selected_season=None
            for index,season_value in enumerate(season_candidates):
                if request_count: time.sleep(7)
                request_count+=1
                url=os.getenv("API_FOOTBALL_BASE_URL","https://v3.football.api-sports.io").rstrip("/")+"/fixtures?"+urllib.parse.urlencode({"league":league_id,"season":season_value})
                payload=fetch_api_sports(url,api_key)
                if is_season_access_error(payload) and index<len(season_candidates)-1: continue
                if payload.get("errors"):
                    state="error"; detail=api_error_label(payload); break
                selected_season=season_value
                used_seasons.add(season_value)
                break
            if not selected_season:
                continue
            for r in payload.get("response",[]):
                fixture=r.get("fixture") or {}; teams=r.get("teams") or {}; goals=r.get("goals") or {}; comp=r.get("league") or {}
                home=teams.get("home") or {}; away=teams.get("away") or {}
                if not fixture.get("date") or not home.get("name") or not away.get("name"): continue
                status=(fixture.get("status") or {}).get("short","")
                score=[goals["home"],goals["away"]] if status in {"FT","AET","PEN"} and goals.get("home") is not None and goals.get("away") is not None else None
                code={"Premier League":"epl","Bundesliga":"bl1","La Liga":"laliga","Serie A":"seriea","Ligue 1":"ligue1"}.get(comp.get("name"))
                if code: add("football",code,comp.get("name"),home["name"],away["name"],fixture["date"],True,"finished" if score else "scheduled",score,"api-football",True,home.get("logo"),away.get("logo")); n+=1
        except Exception as exc:
            state="limited" if isinstance(exc,urllib.error.HTTPError) and exc.code==429 else "error"
            detail="Quota API atteint." if state=="limited" else safe_request_error(exc)
            if state=="limited": break
    if state=="ok":
        detail=f"Saisons gratuites utilisées : {', '.join(sorted(used_seasons)) or 'aucune'}; cinq ligues maximum."
        if not n: state="error"; detail="Aucun match accessible pour les saisons disponibles dans le plan."
    report("api-football","API-Football","https://www.api-football.com/",n,"ok" if n and state=="ok" else state,detail)
else: report("api-football","API-Football","https://www.api-football.com/",0,"disabled","Clé gratuite facultative non configurée.")

# A single API-SPORTS key works across the user's subscribed sports APIs.
# Probe only as many seasons as needed; league-based products need one league lookup per season.
if api_key:
    basketball_start=NOW.year if NOW.month>=9 else NOW.year-1
    basketball_seasons=[f"{basketball_start-offset}-{basketball_start-offset+1}" for offset in range(3)]
    volleyball_seasons=[f"{NOW.year-offset}-{NOW.year-offset+1}" for offset in range(3)]
    annual_seasons=[NOW.year-offset for offset in range(3)]
    nba_season=NOW.year if NOW.month>=9 else NOW.year-1
    nba_seasons=[nba_season-offset for offset in range(3)]
    api_sports_sources=[
        ("api-sports-nba","API-NBA","https://api-sports.io/sports/nba","basketball","https://v2.nba.api-sports.io",{"league":"standard"},nba_seasons,False,False),
        ("api-sports-basketball","API-Basketball","https://api-sports.io/sports/basketball","basketball","https://v1.basketball.api-sports.io",{"league":12},basketball_seasons,False,False),
        ("api-sports-baseball","API-Baseball","https://api-sports.io/sports/baseball","baseball","https://v1.baseball.api-sports.io",{"league":1},annual_seasons,False,False),
        ("api-sports-hockey","API-Hockey","https://api-sports.io/sports/hockey","hockey","https://v1.hockey.api-sports.io",{},annual_seasons,False,True),
        ("api-sports-afl","API-AFL","https://api-sports.io/sports/afl","australian-football","https://v1.afl.api-sports.io",{},annual_seasons,False,True),
        ("api-sports-rugby","API-Rugby","https://api-sports.io/sports/rugby","rugby","https://v1.rugby.api-sports.io",{},annual_seasons,False,True),
        ("api-sports-nfl","API-NFL","https://api-sports.io/sports/nfl","american-football","https://v1.american-football.api-sports.io",{},annual_seasons,True,True),
        ("api-sports-handball","API-Handball","https://api-sports.io/sports/handball","handball","https://v1.handball.api-sports.io",{},annual_seasons,False,True),
        ("api-sports-volleyball","API-Volleyball","https://api-sports.io/sports/volleyball","volleyball","https://v1.volleyball.api-sports.io",{},volleyball_seasons,False,True),
    ]
    for source_id,source_name,source_url,sport,base_url,params,seasons,nfl_only,lookup_league in api_sports_sources:
        count=0; state="ok"; detail=""; payload=None; used_season=None
        try:
            for index,season_value in enumerate(seasons):
                if lookup_league:
                    league_url=base_url+"/leagues?"+urllib.parse.urlencode({"season":season_value})
                    league_payload=fetch_api_sports(league_url,api_key)
                    if is_season_access_error(league_payload) and index<len(seasons)-1: continue
                    if league_payload.get("errors"):
                        state="error"; detail=api_error_label(league_payload); break
                    leagues=select_leagues(league_payload.get("response"),sport)
                    if not leagues:
                        if index<len(seasons)-1: continue
                        state="error"; detail="Aucune compétition disponible pour cette saison."; break
                    games=[]; retry_season=False
                    for league in leagues:
                        query={**params,"league":league["id"],"season":season_value}
                        game_payload=fetch_api_sports(base_url+"/games?"+urllib.parse.urlencode(query),api_key)
                        if is_season_access_error(game_payload) and index<len(seasons)-1:
                            retry_season=True; break
                        if game_payload.get("errors"):
                            state="error"; detail=api_error_label(game_payload); break
                        games.extend(game_payload.get("response",[]))
                    if retry_season: continue
                    if state!="ok": break
                    if not games and index<len(seasons)-1: continue
                    payload={"response":games}
                else:
                    query={**params,"season":season_value}
                    payload=fetch_api_sports(base_url+"/games?"+urllib.parse.urlencode(query),api_key)
                    if is_season_access_error(payload) and index<len(seasons)-1: continue
                    if payload.get("errors"):
                        state="error"; detail=api_error_label(payload); break
                    if not payload.get("response") and index<len(seasons)-1: continue
                used_season=season_value
                break
            if used_season is None:
                report(source_id,source_name,source_url,count,state,detail or "Saison refusée par le plan.")
                time.sleep(.25)
                continue
            for row in payload.get("response",[]):
                league=(row.get("league") or {}) if isinstance(row,dict) else {}
                if nfl_only and not is_nfl_league(str(league.get("name") or "")): continue
                event=normalize_nba_game(row) if source_id=="api-sports-nba" else normalize_mma_fight(row) if source_id=="api-sports-mma" else normalize_game(row,sport)
                if not event: continue
                add(sport,event["competition"],event["competitionName"],event["home"],event["away"],event["startsAt"],
                    event["timeKnown"],event["status"],event["score"],source_id,
                    home_logo=event.get("homeLogo"),away_logo=event.get("awayLogo"))
                count+=1
            detail=f"{count} événements de la saison {used_season} reçus."
            if used_season!=seasons[0]: detail+=f" Repli sur une saison antérieure autorisée par le plan gratuit."
        except Exception as exc:
            state="limited" if isinstance(exc,urllib.error.HTTPError) and exc.code==429 else "error"
            detail="Quota quotidien atteint, nouvel essai au prochain cycle." if state=="limited" else safe_request_error(exc)
        report(source_id,source_name,source_url,count,state,detail)
        time.sleep(.25)

    # Formula 1 has multi-driver race sessions, not two opposing teams.
    f1_count=0; f1_state="ok"; f1_detail=""
    try:
        f1_base="https://v1.formula-1.api-sports.io"
        f1_payload=fetch_api_sports(f1_base+"/races?"+urllib.parse.urlencode({"type":"Race","season":NOW.year}),api_key)
        if f1_payload.get("errors"):
            f1_state="error"; f1_detail=api_error_label(f1_payload)
        else:
            for row in f1_payload.get("response",[]):
                race=normalize_formula1_race(row)
                if race:
                    formula1_races.append(race); f1_count+=1
            f1_detail=f"{f1_count} Grands Prix de la saison {NOW.year} reçus; calendrier séparé des matchs."
            if not f1_count: f1_state="error"; f1_detail="Aucun Grand Prix exploitable dans la réponse."
    except Exception as exc:
        f1_state="limited" if isinstance(exc,urllib.error.HTTPError) and exc.code==429 else "error"
        f1_detail="Quota quotidien atteint." if f1_state=="limited" else safe_request_error(exc)
    report("api-sports-formula1","API-Formula-1","https://api-sports.io/sports/formula-1",f1_count,f1_state,f1_detail)

    mma_count=0; mma_state="ok"; mma_detail=""
    try:
        mma_base="https://v1.mma.api-sports.io"
        mma_payload=fetch_api_sports(mma_base+"/fights?"+urllib.parse.urlencode({"season":NOW.year}),api_key)
        if mma_payload.get("errors"):
            mma_state="error"; mma_detail=api_error_label(mma_payload)
        else:
            for row in mma_payload.get("response",[]):
                event=normalize_mma_fight(row)
                if not event: continue
                add("mma",event["competition"],event["competitionName"],event["home"],event["away"],event["startsAt"],
                    event["timeKnown"],event["status"],None,"api-sports-mma")
                mma_count+=1
            mma_detail=f"{mma_count} combats de la saison {NOW.year} reçus."
            if not mma_count: mma_state="error"; mma_detail="Aucun combat exploitable dans la réponse."
    except Exception as exc:
        mma_state="limited" if isinstance(exc,urllib.error.HTTPError) and exc.code==429 else "error"
        mma_detail="Quota quotidien atteint." if mma_state=="limited" else safe_request_error(exc)
    report("api-sports-mma","API-MMA","https://api-sports.io/sports/mma",mma_count,mma_state,mma_detail)

else:
    for source_id,source_name,source_url in [
        ("api-sports-nba","API-NBA","https://api-sports.io/sports/nba"),
        ("api-sports-basketball","API-Basketball","https://api-sports.io/sports/basketball"),
        ("api-sports-baseball","API-Baseball","https://api-sports.io/sports/baseball"),
        ("api-sports-hockey","API-Hockey","https://api-sports.io/sports/hockey"),
        ("api-sports-afl","API-AFL","https://api-sports.io/sports/afl"),
        ("api-sports-rugby","API-Rugby","https://api-sports.io/sports/rugby"),
        ("api-sports-nfl","API-NFL","https://api-sports.io/sports/nfl"),
        ("api-sports-handball","API-Handball","https://api-sports.io/sports/handball"),
        ("api-sports-volleyball","API-Volleyball","https://api-sports.io/sports/volleyball"),
        ("api-sports-mma","API-MMA","https://api-sports.io/sports/mma"),
        ("api-sports-formula1","API-Formula-1","https://api-sports.io/sports/formula-1")]:
        report(source_id,source_name,source_url,0,"disabled","Clé API-Sports facultative non configurée.")

# Persist the per-day cache so scheduled GitHub Actions runs share one quota ledger.
try:
    os.makedirs(os.path.dirname(API_SPORTS_CACHE_FILE) or ".",exist_ok=True)
    with open(API_SPORTS_CACHE_FILE,"w",encoding="utf-8") as cache_file:
        json.dump(API_SPORTS_CACHE,cache_file,separators=(",",":"),ensure_ascii=False)
except OSError:
    pass
# Persist and expose the shared daily account quota.
save_api_sports_cache()
quota_used=int(API_SPORTS_CACHE.get("requests_total",0))
quota_by_host=API_SPORTS_CACHE["requests_by_api"]
quota_limited=any(int(used)>=API_SPORTS_DAILY_BUDGET for used in quota_by_host.values())
quota_summary="; ".join(f"{host}: {used}/{API_SPORTS_DAILY_BUDGET}" for host,used in sorted(quota_by_host.items())) or "aucun appel"
report("api-sports-budget","API-Sports — compteur de quota","https://api-sports.io/",0,
       "limited" if quota_limited else "ok",
       f"Quotas indépendants par API (jour UTC): {quota_summary}. Total cumulé: {quota_used} appel(s). Cache quotidien actif.")

token=os.getenv("FOOTBALL_DATA_TOKEN","")
if token:
    try:
        start=(NOW-dt.timedelta(days=1)).date().isoformat(); end=(NOW+dt.timedelta(days=7)).date().isoformat()
        payload=fetch(f"https://api.football-data.org/v4/matches?dateFrom={start}&dateTo={end}&competitions=PL,BL1,PD,SA,FL1",{"X-Auth-Token":token})
        n=0
        for r in payload.get("matches",[]):
            code={"PL":"epl","BL1":"bl1","PD":"laliga","SA":"seriea","FL1":"ligue1"}.get(r.get("competition",{}).get("code"))
            if not code: continue
            score=(r.get("score") or {}).get("fullTime") or {}
            sc=[score.get("home"),score.get("away")] if r.get("status")=="FINISHED" and score.get("home") is not None and score.get("away") is not None else None
            add("football",code,r["competition"]["name"],r["homeTeam"]["name"],r["awayTeam"]["name"],r["utcDate"],True,
                "finished" if sc else "scheduled",sc,"football-data",True); n+=1
        report("football-data","football-data.org","https://www.football-data.org/",n,"ok","Correspondances avec OpenFootball.")
    except Exception: report("football-data","football-data.org","https://www.football-data.org/",0,"error","Accès ou quota indisponible.")
else: report("football-data","football-data.org","https://www.football-data.org/",0,"disabled","Jeton gratuit facultatif non configuré.")

# PariFoot is used only to cross-check public fixture metadata from its homepage.
# Its API paths are excluded by robots.txt; prediction text, odds, and promotions are not collected.
parifoot_home="https://www.parifoot.com/"
try:
    robots_text=fetch_text("https://www.parifoot.com/robots.txt","text/plain")
    robots=urllib.robotparser.RobotFileParser()
    robots.set_url("https://www.parifoot.com/robots.txt")
    robots.parse(robots_text.splitlines())
    if not robots.can_fetch("MoneySports",parifoot_home):
        report("parifoot","PariFoot — rencontres publiques",parifoot_home,0,"disabled","La politique robots.txt n'autorise pas la page d'accueil.")
    else:
        parser=PublicFixtureLinks()
        parser.feed(fetch_text(parifoot_home,"text/html"))
        matched=set()
        local_zone=ZoneInfo("Europe/Paris")
        for href,label in parser.links:
            page=urllib.parse.urlparse(urllib.parse.urljoin(parifoot_home,href))
            if page.hostname!="www.parifoot.com" or not page.path.startswith("/pronostics/"):
                continue
            page_match=re.search(r"/pronostics/(.+)-(\d{4}-\d{2}-\d{2})/?$",page.path)
            if not page_match:
                continue
            teams=re.split(r"-vs-",urllib.parse.unquote(page_match.group(1)),maxsplit=1)
            if len(teams)!=2:
                continue
            try: match_day=dt.date.fromisoformat(page_match.group(2))
            except ValueError: continue
            if match_day<NOW.date() or match_day>NOW.date()+dt.timedelta(days=14):
                continue
            home_slug,away_slug=(norm(team.replace("-"," ")) for team in teams)
            possible=[]
            for event in events.values():
                if event["sport"]!="football" or event["status"]!="scheduled":
                    continue
                try: event_day=dt.datetime.fromisoformat(event["startsAt"].replace("Z","+00:00")).astimezone(local_zone).date()
                except (ValueError,TypeError): continue
                if event_day==match_day and norm(event["home"])==home_slug and norm(event["away"])==away_slug:
                    possible.append(event)
            if len(possible)!=1:
                continue
            event=possible[0]
            start=event["startsAt"]
            known=event["timeKnown"]
            local_time=re.search(r"\b([01]?\d|2[0-3]):([0-5]\d)\b",label)
            if local_time and not known:
                local_start=dt.datetime.fromisoformat(f"{match_day.isoformat()}T{int(local_time.group(1)):02d}:{local_time.group(2)}:00").replace(tzinfo=local_zone)
                start=local_start.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00","Z")
                known=True
            add("football",event["competition"],event["competitionName"],event["home"],event["away"],start,known,
                "scheduled",None,"parifoot",existing_only=True)
            matched.add(event["id"])
        report("parifoot","PariFoot — rencontres publiques",parifoot_home,len(matched),"ok",
               f"Page publique consultée; {len(matched)} rencontre(s) du calendrier existant confirmée(s). Aucun conseil ni cote collecté.")
except Exception as exc:
    report("parifoot","PariFoot — rencontres publiques",parifoot_home,0,"error",
           f"Page publique temporairement indisponible ({safe_request_error(exc)}).")

# 1xBet: flux sportifs publics; normalisation stricte des rencontres et des cotes identifiables.
xbet_events, xbet_providers, xbet_odds = fetch_authorized_events(STAMP)
bookmaker_odds = []
for row in xbet_events:
    add(row["sport"], row["competition"], row["competitionName"], row["home"], row["away"],
        row["startsAt"], row["timeKnown"], row["status"], row.get("score"), "1xbet-authorized-feed")
    # Enrich only the normalized MONEY event; never retain the provider's raw JSON.
    event_key = hashlib.sha256("|".join([
        row["sport"], row["competition"], norm(row["home"]), norm(row["away"]), row["startsAt"][:10]
    ]).encode()).hexdigest()[:20]
    if event_key in events:
        target = events[event_key]
        for field in ("sourceIds", "competitionCountry", "competitionSourceId", "liveStats",
                      "livePeriod", "liveClock", "stage", "venue"):
            if field in row:
                target[field] = row[field]
        if "sources" in row:
            target["sources"] = sorted(set(target.get("sources", [])) | set(row["sources"]))
        source_event_ids = {
            str(value) for key, value in row.get("sourceIds", {}).items()
            if key.startswith("1xbet") and value is not None
        }
        for odd in xbet_odds:
            if str(odd.get("sourceEventId")) in source_event_ids:
                bookmaker_odds.append({**odd, "eventId": event_key, "sport": row["sport"],
                    "competition": row["competitionName"], "home": row["home"], "away": row["away"],
                    "startsAt": row["startsAt"], "bookmaker": "1xBet", "reversedTeams": False})
providers.extend(xbet_providers)

external_tips, external_providers = load_external_tips(list(events.values()), STAMP)
try:
    from authorised_site_tips import collect_authorised_site_tips
    site_tips, site_providers = collect_authorised_site_tips(list(events.values()), STAMP)
    existing = {(tip.get("eventId"), tip.get("source"), tip.get("market"), tip.get("selection")) for tip in external_tips}
    for tip in site_tips:
        tip["weight"] = 1.0
        key = (tip.get("eventId"), tip.get("source"), tip.get("market"), tip.get("selection"))
        if key not in existing:
            external_tips.append(tip)
            existing.add(key)
    external_providers.extend(site_providers)
except Exception as exc:
    external_providers.append({
        "id": "external-site-collectors", "name": "Collecteurs de sites autorisés",
        "url": "", "count": 0, "state": "error", "checkedAt": STAMP,
        "detail": f"Collecte suspendue ({type(exc).__name__})."
    })
providers.extend(external_providers)

# Collect public-page data by category (results, explicit tips, odds, stats, players).
# Each record keeps its source URL and is attached only to an unambiguous known fixture.
public_source_data = []
try:
    from public_site_sources import collect_public_site_data
    public_source_data, public_site_providers = collect_public_site_data(list(events.values()), STAMP)
    existing_public_tips = {(tip.get("eventId"), tip.get("source"), tip.get("market"), tip.get("selection")) for tip in external_tips}
    for row in public_source_data:
        event_id = row.get("eventId")
        if event_id and event_id in events:
            events[event_id]["sources"] = sorted(set(events[event_id].get("sources", [])) | {row["source"]})
        if row.get("category") != "prediction" or not event_id or not row.get("market") or not row.get("selection"):
            continue
        tip = {
            "eventId": event_id, "source": row["source"], "market": row["market"],
            "selection": row["selection"], "label": row.get("label") or row["selection"],
            "probability": row.get("probability"), "publishedAt": row.get("capturedAt") or STAMP,
            "url": row.get("url") or "", "weight": 1.0,
        }
        key = (tip["eventId"], tip["source"], tip["market"], tip["selection"])
        if key not in existing_public_tips:
            external_tips.append(tip)
            existing_public_tips.add(key)
    providers.extend(public_site_providers)
except Exception as exc:
    providers.append({
        "id": "public-site-collectors", "name": "Sources publiques autorisées",
        "url": "", "count": 0, "state": "error", "checkedAt": STAMP,
        "detail": f"Collecte suspendue ({type(exc).__name__})."
    })
print(json.dumps({"updatedAt":STAMP,"events":list(events.values()),"forecasts":[],"externalTips":external_tips,"publicSourceData":public_source_data,"providers":providers,"bookmakerOdds":bookmaker_odds,"formula1Races":formula1_races},ensure_ascii=False))
