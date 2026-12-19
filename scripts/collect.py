"""Collect public sports results. Network failures leave the previous snapshot intact."""
import concurrent.futures, datetime as dt, hashlib, json, os, re, time, unicodedata
import urllib.error, urllib.request
UTC=dt.timezone.utc
NOW=dt.datetime.now(UTC)
STAMP=NOW.isoformat().replace("+00:00","Z")
providers=[]
events={}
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
def add(sport,league,league_name,home,away,start,known,status,score,source, existing_only=False):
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
    else:
        e=events[ident]
        if source not in e["sources"]: e["sources"].append(source)
        if known and not e["timeKnown"]: e["startsAt"],e["timeKnown"]=start,True
        if score is not None: e["score"],e["status"]=score,status
def report(id,name,url,count,state,detail):
    providers.append(dict(id=id,name=name,url=url,count=count,state=state,detail=detail,checkedAt=STAMP))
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
                elapsed=(NOW-dt.datetime.fromisoformat(stamp.replace("Z","+00:00"))).total_seconds()
                score=[int(r["intHomeScore"]),int(r["intAwayScore"])] if elapsed>18000 and r.get("intHomeScore") not in (None,"") and r.get("intAwayScore") not in (None,"") else None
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

# The pre-existing API Ninjas integration remains optional; one request per selected league.
ninjas_key=os.getenv("FOOTBALL_API_NINJAS_KEY","")
if ninjas_key:
    league_names={"epl":"epl","laliga":"laliga","bundesliga":"bundesliga","seriea":"seriea","ligue1":"ligue1","ucl":"ucl","uel":"uel","mls":"mls"}
    leagues=[x.strip().lower() for x in os.getenv("FOOTBALL_API_NINJAS_LEAGUES","epl,laliga,bundesliga,seriea,ligue1").split(",") if x.strip()][:5]
    n=0
    for league in leagues:
        try:
            rows=fetch(os.getenv("API_NINJAS_BASE_URL","https://api.api-ninjas.com").rstrip("/")+"/v1/soccermatches?league="+league,{"X-Api-Key":ninjas_key})
            if not isinstance(rows,list): continue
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
            if exc.code==429: break
        except Exception: pass
        time.sleep(7)
    report("api-ninjas","API Ninjas","https://api-ninjas.com/api/soccermatches",n,"ok" if n else "error","Connecteur existant. Limite à cinq compétitions par collecte.")
else: report("api-ninjas","API Ninjas","https://api-ninjas.com/api/soccermatches",0,"disabled","Clé gratuite facultative non configurée.")

# The pre-existing API-Football integration stays optional and is capped to five configured leagues.
api_key=os.getenv("API_FOOTBALL_KEY","")
if api_key:
    entries=[x.strip() for x in os.getenv("FOOTBALL_IMPORT_LEAGUES","").split(",") if x.strip()][:5]
    n=0
    for entry in entries:
        try:
            league_id,season_year=entry.split(":",1)
            payload=fetch(os.getenv("API_FOOTBALL_BASE_URL","https://v3.football.api-sports.io").rstrip("/")+"/fixtures?league="+league_id+"&season="+season_year,{"x-apisports-key":api_key})
            for r in payload.get("response",[]):
                fixture=r.get("fixture") or {}; teams=r.get("teams") or {}; goals=r.get("goals") or {}; comp=r.get("league") or {}
                home=teams.get("home") or {}; away=teams.get("away") or {}
                if not fixture.get("date") or not home.get("name") or not away.get("name"): continue
                status=(fixture.get("status") or {}).get("short","")
                score=[goals["home"],goals["away"]] if status in {"FT","AET","PEN"} and goals.get("home") is not None and goals.get("away") is not None else None
                code={"Premier League":"epl","Bundesliga":"bl1","La Liga":"laliga","Serie A":"seriea","Ligue 1":"ligue1"}.get(comp.get("name"))
                if code: add("football",code,comp.get("name"),home["name"],away["name"],fixture["date"],True,"finished" if score else "scheduled",score,"api-football",True); n+=1
        except urllib.error.HTTPError as exc:
            if exc.code==429: break
        except Exception: pass
        time.sleep(7)
    report("api-football","API-Football","https://www.api-football.com/",n,"ok" if n else "error","Connecteur existant. Limite à cinq ligues par collecte.")
else: report("api-football","API-Football","https://www.api-football.com/",0,"disabled","Clé gratuite facultative non configurée.")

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
print(json.dumps({"updatedAt":STAMP,"events":list(events.values()),"forecasts":[],"providers":providers},ensure_ascii=False))
