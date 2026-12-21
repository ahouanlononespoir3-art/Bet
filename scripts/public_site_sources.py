"""Source-specific public-page ingestion for the approved MONEY publishers.

The collector uses public HTTPS HTML pages allowed by robots.txt only.
It does not call undocumented/private APIs, execute site JavaScript, bypass bot checks,
or infer missing odds, predictions, statistics, scores, or kickoff times.
"""
from __future__ import annotations

import datetime as dt
import difflib
import hashlib
import html
import json
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from html.parser import HTMLParser

UTC = dt.timezone.utc
MAX_PAGE_BYTES = 1_500_000
MAX_DETAIL_PAGES = 3
ROBOTS: dict[str, urllib.robotparser.RobotFileParser] = {}

# Only sites for which the user reports explicit permission are listed.
# BeSoccer remains excluded. Understat's repository is code, not a data source.
SOURCES = [
    {"id":"365scores","name":"365Scores","url":"https://www.365scores.com/fr/football/match-fixtures","category":"fixtures_results","sport":"football"},
    {"id":"oddspedia","name":"Oddspedia","url":"https://oddspedia.com/fr","category":"odds","sport":"multi"},
    {"id":"stats360","name":"Stats360","url":"https://stats360.games/","category":"predictions_stats","sport":"football"},
    {"id":"sportsiqo","name":"SportsIqo","url":"https://sportsiqo.com/competitions","category":"predictions_stats","sport":"football"},
    {"id":"fbref","name":"FBref","url":"https://fbref.com/en/","category":"advanced_stats","sport":"football"},
    {"id":"whoscored","name":"WhoScored","url":"https://www.whoscored.com/","category":"advanced_stats","sport":"football"},
    {"id":"transfermarkt","name":"Transfermarkt","url":"https://www.transfermarkt.com/","category":"players_transfers","sport":"football"},
    {"id":"sofascore","name":"Sofascore","url":"https://www.sofascore.com/","category":"fixtures_results_stats","sport":"multi"},
    {"id":"flashscore","name":"Flashscore","url":"https://www.flashscore.com/","category":"fixtures_results","sport":"multi"},
    {"id":"timeform","name":"Timeform / Infogol","url":"https://www.timeform.com/football","category":"predictions_stats","sport":"football"},
    {"id":"fotmob","name":"FotMob","url":"https://www.fotmob.com/","category":"fixtures_results_stats","sport":"football"},
    {"id":"espn-africa","name":"ESPN Afrique","url":"https://africa.espn.com/","category":"fixtures_results_news","sport":"multi"},
    {"id":"golsinyali","name":"Goal Signal","url":"https://www.golsinyali.com/fr","category":"predictions","sport":"football"},
    {"id":"eaglepredict","name":"Eagle Predict","url":"https://eaglepredict.com/","category":"predictions","sport":"football"},
    {"id":"oddscore","name":"OddScore","url":"https://oddscore.app/fr/cotes-football","category":"odds_analysis","sport":"multi"},
    {"id":"followyourplayer","name":"FollowYourPlayer","url":"https://followyourplayer.com/","category":"predictions_stats_players","sport":"football"},
]

PATH_TERMS = {
    "fixtures_results": ("fixture","match","schedule","result","score","calendar","calendrier","game"),
    "odds": ("odds","odd","cote","bet","market","bookmaker"),
    "predictions": ("prediction","pronostic","tip","pick","preview","analyse","analysis","match"),
    "stats": ("stat","team","player","match","performance","squad","effectif","score","live"),
    "players": ("player","profile","squad","transfer","transfert","joueur"),
}

class _Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_json = False
        self.json_parts: list[str] = []
        self.json_docs: list[str] = []
        self.in_anchor = False
        self.anchor_href = ""
        self.anchor_text: list[str] = []
        self.links: list[tuple[str, str]] = []
        self.text: list[str] = []
        self.in_cell = False
        self.cell: list[str] = []
        self.row: list[str] = []
        self.tables: list[list[list[str]]] = []
        self.table: list[list[str]] | None = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        tag = tag.lower()
        if tag == "script" and "json" in (attrs.get("type") or "").lower():
            self.in_json = True
            self.json_parts = []
        elif tag == "a":
            self.in_anchor = True
            self.anchor_href = attrs.get("href", "")
            self.anchor_text = []
        elif tag == "table":
            self.table = []
        elif tag in {"td", "th"} and self.table is not None:
            self.in_cell = True
            self.cell = []

    def handle_data(self, data):
        value = " ".join(data.split())
        if not value:
            return
        if self.in_json:
            self.json_parts.append(data)
            return
        self.text.append(value)
        if self.in_anchor:
            self.anchor_text.append(value)
        if self.in_cell:
            self.cell.append(value)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag == "script" and self.in_json:
            self.json_docs.append("".join(self.json_parts))
            self.in_json = False
        elif tag == "a" and self.in_anchor:
            self.links.append((self.anchor_href, " ".join(self.anchor_text)))
            self.in_anchor = False
        elif tag in {"td", "th"} and self.in_cell:
            self.row.append(" ".join(self.cell).strip())
            self.in_cell = False
        elif tag == "tr" and self.table is not None:
            if self.row:
                self.table.append(self.row)
            self.row = []
        elif tag == "table" and self.table is not None:
            if self.table:
                self.tables.append(self.table)
            self.table = None

def _norm(value: str) -> str:
    value = unicodedata.normalize("NFKD", str(value)).encode("ascii", "ignore").decode().lower()
    value = re.sub(r"\b(fc|afc|cf|sc|club|the)\b", " ", value)
    return " ".join(re.sub(r"[^a-z0-9]+", " ", value).split())

def _walk(value):
    if isinstance(value, dict):
        yield value
        for child in value.values():
            yield from _walk(child)
    elif isinstance(value, list):
        for child in value:
            yield from _walk(child)

def _json_documents(page: _Page) -> list[object]:
    docs = []
    for raw in page.json_docs:
        try:
            docs.append(json.loads(raw))
        except (ValueError, TypeError):
            continue
    return docs

def _robots_allowed(url: str) -> bool:
    parsed = urllib.parse.urlparse(url)
    host = parsed.hostname
    if parsed.scheme != "https" or not host:
        return False
    parser = ROBOTS.get(host)
    if parser is None:
        parser = urllib.robotparser.RobotFileParser()
        robots_url = f"https://{host}/robots.txt"
        try:
            request = urllib.request.Request(robots_url, headers={"User-Agent":"MONEY-Sports/1.0"})
            with urllib.request.urlopen(request, timeout=8) as response:
                parser.parse(response.read(256_000).decode("utf-8", "replace").splitlines())
        except (urllib.error.URLError, TimeoutError, OSError):
            return False
        ROBOTS[host] = parser
    return parser.can_fetch("MONEY-Sports/1.0", url)

def _fetch(url: str, expected_host: str) -> str:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != expected_host:
        raise ValueError("URL hors du domaine public autorisé.")
    if not _robots_allowed(url):
        raise PermissionError("robots.txt interdit ou inaccessible; collecte suspendue.")
    request = urllib.request.Request(url, headers={
        "User-Agent":"MONEY-Sports/1.0 (authorised public-page collection)",
        "Accept":"text/html,application/xhtml+xml",
    })
    with urllib.request.urlopen(request, timeout=8) as response:
        raw = response.read(MAX_PAGE_BYTES + 1)
    if len(raw) > MAX_PAGE_BYTES:
        raise ValueError("Page dépassant la limite de taille.")
    return raw.decode("utf-8", "replace")

def _links_to_crawl(page: _Page, base_url: str, category: str, source_id: str = "") -> list[str]:
    host = urllib.parse.urlparse(base_url).hostname
    terms = PATH_TERMS["odds"] if "odds" in category else (
        PATH_TERMS["predictions"] if "prediction" in category else (
            PATH_TERMS["players"] if "player" in category or "transfer" in category else (
                PATH_TERMS["stats"] if "stat" in category else PATH_TERMS["fixtures_results"]
            )
        )
    )
    selected = []
    for href, label in page.links:
        url = urllib.parse.urljoin(base_url, html.unescape(href))
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme != "https" or parsed.hostname != host:
            continue
        path = (parsed.path + " " + label).lower()
        preferred = (
            (source_id == "eaglepredict" and "today-football-predictions" in path)
            or (source_id in {"stats360", "golsinyali"} and "/match/" in parsed.path)
            or (source_id == "followyourplayer" and "live-scores" in parsed.path)
        )
        if (preferred or any(term in path for term in terms)) and url.split("#", 1)[0] != base_url:
            selected.append(url.split("#", 1)[0])
    unique = list(dict.fromkeys(selected))
    if source_id == "eaglepredict":
        unique.sort(key=lambda u: 0 if "today-football-predictions" in u else 1)
    elif source_id in {"stats360", "golsinyali"}:
        unique.sort(key=lambda u: 0 if "/match/" in urllib.parse.urlparse(u).path else 1)
    return unique[:MAX_DETAIL_PAGES]

def _date(value) -> dt.datetime | None:
    if not value:
        return None
    try:
        parsed = dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed.replace(tzinfo=UTC) if parsed.tzinfo is None else parsed.astimezone(UTC)
    except ValueError:
        return None

def _team_name(value):
    if isinstance(value, dict):
        return value.get("name") or value.get("alternateName")
    return value if isinstance(value, str) else None

def _event_nodes(docs: list[object]) -> list[dict]:
    rows = []
    for doc in docs:
        for node in _walk(doc):
            types = node.get("@type", [])
            types = [types] if isinstance(types, str) else types
            if not any(str(t).lower() in {"sportsevent", "event", "match"} for t in types):
                continue
            home = _team_name(node.get("homeTeam") or node.get("competitor"))
            away = _team_name(node.get("awayTeam"))
            start = node.get("startDate")
            if home and away and start:
                rows.append({"home":str(home), "away":str(away), "startsAt":str(start),
                             "name":str(node.get("name") or ""), "description":str(node.get("description") or ""),
                             "homeScore":node.get("homeTeamScore"), "awayScore":node.get("awayTeamScore"),
                             "url":str(node.get("url") or "")})
    return rows

def _match_event(row: dict, events: list[dict], sport: str):
    when = _date(row.get("startsAt"))
    home, away = _norm(row.get("home", "")), _norm(row.get("away", ""))
    if not when or not home or not away:
        return None, False
    candidates = []
    for event in events:
        if sport != "multi" and event.get("sport") != sport:
            continue
        start = _date(event.get("startsAt"))
        if not start or abs((start - when).total_seconds()) > 12 * 3600:
            continue
        eh, ea = _norm(event.get("home", "")), _norm(event.get("away", ""))
        direct = difflib.SequenceMatcher(None, home, eh).ratio() >= .88 and difflib.SequenceMatcher(None, away, ea).ratio() >= .88
        reverse = difflib.SequenceMatcher(None, home, ea).ratio() >= .88 and difflib.SequenceMatcher(None, away, eh).ratio() >= .88
        if direct or reverse:
            candidates.append((event, reverse and not direct))
    return candidates[0] if len(candidates) == 1 else (None, False)

def _explicit_pick(text: str) -> str | None:
    patterns = (
        r"(?:notre pronostic|le pronostic|pronostic de la rédaction|prediction|our prediction|expert pick|tip)\s*[:：-]\s*([^.!?\n]{3,180})",
        r"(?:pick|sélection)\s*[:：-]\s*([^.!?\n]{3,180})",
    )
    for pattern in patterns:
        match = re.search(pattern, text, re.I)
        if match:
            value = re.sub(r"\s+", " ", match.group(1)).strip(" .:-")
            if value and not re.search(r"\b(bonus|inscription|publicité|pariez maintenant)\b", value, re.I):
                return value[:180]
    return None

MONTHS = {
    "janvier":1,"jan":1,"février":2,"fevrier":2,"févr":2,"févr.":2,"mars":3,
    "avril":4,"avr":4,"mai":5,"juin":6,"juillet":7,"juil":7,"août":8,"aout":8,
    "septembre":9,"sept":9,"octobre":10,"oct":10,"novembre":11,"nov":11,
    "décembre":12,"decembre":12,"déc":12,"déc.":12,"dec":12,"dec.":12,
}

def _page_date_hint(text: str, stamp: str) -> dt.date | None:
    current = _date(stamp)
    default_year = current.year if current else dt.datetime.now(UTC).year
    match = re.search(r"(?<!\d)(20\d{2})[-/](\d{1,2})[-/](\d{1,2})", text)
    if match:
        try: return dt.date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
        except ValueError: pass
    match = re.search(r"(?<!\d)(\d{1,2})[/-](\d{1,2})[/-](20\d{2})", text)
    if match:
        try: return dt.date(int(match.group(3)), int(match.group(2)), int(match.group(1)))
        except ValueError: pass
    match = re.search(r"(?<!\d)(\d{1,2})\s+([A-Za-zÀ-ÿ.]+)(?:\s+(20\d{2}))?", text, re.I)
    if match:
        month = MONTHS.get(match.group(2).lower())
        if month:
            year = int(match.group(3)) if match.group(3) else default_year
            try: return dt.date(year, month, int(match.group(1)))
            except ValueError: pass
    if re.search(r"\b(today|aujourd'hui|du jour)\b", text, re.I) and current:
        return current.date()
    return None

def _time_hint(text: str) -> tuple[int, int] | None:
    match = re.search(r"(?<!\d)(\d{1,2})\s*h\s*(\d{2})(?!\d)", text, re.I)
    if not match:
        match = re.search(r"(?<!\d)(\d{1,2}):(\d{2})(?!\d)", text)
    if not match:
        return None
    hour, minute = int(match.group(1)), int(match.group(2))
    return (hour, minute) if hour < 24 and minute < 60 else None

def _match_visible_event(home: str, away: str, date_hint: dt.date | None,
                         time_hint: tuple[int, int] | None, events: list[dict],
                         sport: str, stamp: str):
    when = None
    if date_hint:
        hour, minute = time_hint or (12, 0)
        when = dt.datetime.combine(date_hint, dt.time(hour, minute), tzinfo=UTC)
    if when:
        return _match_event({"home":home,"away":away,"startsAt":when.isoformat()}, events, sport)
    current = _date(stamp) or dt.datetime.now(UTC)
    h, a = _norm(home), _norm(away)
    candidates = []
    for event in events:
        if sport != "multi" and event.get("sport") != sport:
            continue
        start = _date(event.get("startsAt"))
        if not start or event.get("status") not in {"scheduled","finished","live"}:
            continue
        if abs((start-current).total_seconds()) > 48*3600:
            continue
        eh, ea = _norm(event.get("home","")), _norm(event.get("away",""))
        direct = difflib.SequenceMatcher(None,h,eh).ratio() >= .88 and difflib.SequenceMatcher(None,a,ea).ratio() >= .88
        reverse = difflib.SequenceMatcher(None,h,ea).ratio() >= .88 and difflib.SequenceMatcher(None,a,eh).ratio() >= .88
        if direct or reverse:
            candidates.append((event, reverse and not direct))
    return candidates[0] if len(candidates)==1 else (None,False)

def _visible_fixture_records(source: dict, url: str, page: _Page,
                             events: list[dict], stamp: str) -> list[dict]:
    records = []
    text = " ".join(page.text)
    normalized_text = _norm(text)
    date_hint = _page_date_hint(text, stamp)
    if source["id"] == "365scores":
        seen = set()
        for clock in re.finditer(r"(?<!\d)(\d{1,2}):(\d{2})(?!\d)", text):
            hour, minute = int(clock.group(1)), int(clock.group(2))
            if hour > 23 or minute > 59:
                continue
            window = _norm(text[max(0,clock.start()-110):min(len(text),clock.end()+110)])
            for event in events:
                if event.get("sport") != "football" or event.get("status") != "scheduled" or event["id"] in seen:
                    continue
                start = _date(event.get("startsAt"))
                if not start or (date_hint and start.date() != date_hint):
                    continue
                if abs(start.hour*60+start.minute-(hour*60+minute)) > 12*60:
                    continue
                if _norm(event.get("home","")) in window and _norm(event.get("away","")) in window:
                    records.append(_record(source,"fixture",{"eventId":event["id"],"metric":"kickoff_confirmation",
                        "value":f"{hour:02d}:{minute:02d}","startsAt":event["startsAt"],"url":url},stamp))
                    seen.add(event["id"])
    if source["id"] in {"flashscore","followyourplayer"}:
        for _, label in page.links:
            match = re.search(r"^(.+?)\s+(?:[-–]|\bVS\b|\bvs\b)\s+(.+)$", label.strip(), re.I)
            if not match:
                continue
            event, _ = _match_visible_event(match.group(1),match.group(2),date_hint,
                _time_hint(label),events,source["sport"],stamp)
            if event:
                records.append(_record(source,"fixture",{"eventId":event["id"],"metric":"fixture_confirmation",
                    "value":"visible public fixture","startsAt":event["startsAt"],"url":url},stamp))
    return records

def _market_pick(label: str, event: dict, reversed_teams: bool) -> tuple[str,str] | None:
    value = " ".join(label.lower().split())
    if re.search(r"\bover\s+([0-9]+(?:\.[0-9]+)?)",value):
        line = re.search(r"\bover\s+([0-9]+(?:\.[0-9]+)?)",value).group(1)
        return ("total", "over "+line)
    if re.search(r"\bunder\s+([0-9]+(?:\.[0-9]+)?)",value):
        line = re.search(r"\bunder\s+([0-9]+(?:\.[0-9]+)?)",value).group(1)
        return ("total", "under "+line)
    if re.search(r"both teams? to score|\bbtts\b|les deux équipes marquent",value):
        return ("btts","yes")
    if "double chance" in value:
        return ("double",label[:120])
    if "draw" == value.strip() or "match nul" in value:
        return ("result","draw")
    if "win" in value or "straight" in value:
        for side, team in (("home",event["home"]),("away",event["away"])):
            if _norm(team) in _norm(value):
                return ("result",side)
    return None

def _eagle_prediction_records(source: dict, url: str, page: _Page,
                              events: list[dict], stamp: str) -> list[dict]:
    records = []
    text = " ".join(page.text)
    date_hint = _page_date_hint(text,stamp)
    fixture_pattern = re.compile(
        r"(?:(\d{1,2}:\d{2})\s+)?([A-Z][A-Za-zÀ-ÿ0-9 .'-]{1,55}?)\s+V\.?S\.?\s+([A-Z][A-Za-zÀ-ÿ0-9 .'-]{1,55}?)(?=\s+(?:Over|Under|Both Teams?|Double Chance|Straight Win|Correct Score|Draw|[A-Z][A-Za-zÀ-ÿ .'-]+ Win|View Prediction)|$)",
        re.I,
    )
    for fixture in fixture_pattern.finditer(text):
        kickoff = tuple(map(int,fixture.group(1).split(":"))) if fixture.group(1) else None
        event, reversed_teams = _match_visible_event(fixture.group(2),fixture.group(3),date_hint,
            kickoff,events,source["sport"],stamp)
        if not event:
            continue
        context = text[fixture.end():fixture.end()+180]
        candidates = re.findall(
            r"(?:Over|Under)\s+[0-9]+(?:\.[0-9]+)?\s+Goals?|Both Teams? to Score|Double Chance|Straight Win|Correct Score|Draw|[A-Z][A-Za-zÀ-ÿ .'-]+ Win",
            context,re.I
        )
        for pick in candidates:
            normalized = _market_pick(pick,event,reversed_teams)
            if not normalized:
                continue
            market, selection = normalized
            records.append(_record(source,"prediction",{"eventId":event["id"],"market":market,
                "selection":selection,"label":pick[:160],"startsAt":event["startsAt"],"url":url},stamp))
    return records

def _match_from_slug(url: str, text: str, events: list[dict], sport: str, stamp: str):
    path = urllib.parse.unquote(urllib.parse.urlparse(url).path)
    slug = _norm(path.rsplit("/",1)[-1])
    date_hint = _page_date_hint(text,stamp)
    time_hint = _time_hint(text)
    candidates = []
    for event in events:
        if sport != "multi" and event.get("sport") != sport:
            continue
        home, away = _norm(event.get("home","")), _norm(event.get("away",""))
        if not home or not away or home not in slug or away not in slug:
            continue
        matched, reversed_teams = _match_visible_event(event["home"],event["away"],date_hint,time_hint,
            events,sport,stamp)
        if matched and matched.get("id") == event.get("id"):
            candidates.append((event,reversed_teams))
    return candidates[0] if len(candidates)==1 else (None,False)

def _match_detail_records(source: dict, url: str, page: _Page,
                          events: list[dict], stamp: str) -> list[dict]:
    text = " ".join(page.text)
    records = []
    if source["id"] == "stats360" and "/match/" in urllib.parse.urlparse(url).path:
        pair = re.search(r"([A-Z][A-Za-zÀ-ÿ0-9 .'-]{1,55}?)\s[-–]\s([A-Z][A-Za-zÀ-ÿ0-9 .'-]{1,55}?)\s*[·|:]",text)
        event = None
        if pair:
            event, _ = _match_visible_event(pair.group(1),pair.group(2),_page_date_hint(text,stamp),
                _time_hint(text),events,source["sport"],stamp)
        if not event:
            event, _ = _match_from_slug(url,text,events,source["sport"],stamp)
        if event:
            venue = None
            for index, item in enumerate(page.text[:-1]):
                if _norm(item) == "stade":
                    venue = page.text[index+1].strip()
                    break
            if not venue:
                match = re.search(r"\bStade\s+(.+?)(?:\s+Arbitre|\s+Analyse|$)",text,re.I)
                venue = match.group(1).strip() if match else None
            if venue:
                records.append(_record(source,"stat",{"eventId":event["id"],"metric":"venue",
                    "value":venue[:180],"startsAt":event["startsAt"],"url":url},stamp))
            comp = re.search(r"([A-Za-zÀ-ÿ0-9 .'-]+)\s+·\s+Journée\s+\d+",text)
            if comp:
                records.append(_record(source,"stat",{"eventId":event["id"],"metric":"competition_round",
                    "value":comp.group(0)[:120],"startsAt":event["startsAt"],"url":url},stamp))
    if source["id"] == "golsinyali" and "/match/" in urllib.parse.urlparse(url).path:
        pair = re.search(r"([A-Z][A-Za-zÀ-ÿ0-9 .'-]{1,55}?)\s+vs\s+([A-Z][A-Za-zÀ-ÿ0-9 .'-]{1,55}?)\s+Pronostic du match",text,re.I)
        event = None
        if pair:
            event, _ = _match_visible_event(pair.group(1),pair.group(2),_page_date_hint(text,stamp),
                _time_hint(text),events,source["sport"],stamp)
        if not event:
            event, _ = _match_from_slug(url,text,events,source["sport"],stamp)
        if event:
            summary = ""
            marker_index = next((i for i,item in enumerate(page.text) if "Résumé IA du Match" in item),None)
            if marker_index is not None:
                parts = []
                for item in page.text[marker_index+1:]:
                    if item.lower().startswith("source:"):
                        break
                    parts.append(item)
                summary = " ".join(parts).strip()
                if summary.lower().startswith("golsinyali ai "):
                    summary = summary[len("Golsinyali AI "):]
            if not summary:
                marker = re.search(r"Résumé IA du Match\s+(.+?)\s+Source:",text,re.I)
                if marker:
                    summary = marker.group(1).strip()
            if summary:
                records.append(_record(source,"analysis",{"eventId":event["id"],"metric":"AI match summary",
                    "value":summary[:1200],"startsAt":event["startsAt"],"url":url},stamp))
    return records

def _record(source: dict, category: str, value: dict, stamp: str) -> dict:
    row = {
        "sourceId": source["id"], "source": source["name"], "category": category,
        "eventId": value.get("eventId"), "entity": value.get("entity"),
        "metric": value.get("metric"), "value": value.get("value"),
        "market": value.get("market"), "selection": value.get("selection"),
        "probability": value.get("probability"), "odds": value.get("odds"),
        "label": value.get("label"), "startsAt": value.get("startsAt"),
        "url": value.get("url") or source["url"], "capturedAt": stamp,
    }
    stable = "|".join(str(row.get(k) or "") for k in ("sourceId","category","eventId","entity","metric","value","market","selection","url"))
    row["id"] = hashlib.sha256(stable.encode()).hexdigest()[:24]
    return row

def _table_market_records(source: dict, url: str, page: _Page, event: dict, stamp: str) -> list[dict]:
    """Read explicitly labelled prediction/odds columns from public HTML tables."""
    records = []
    odds_sources = {"oddspedia", "oddscore"}
    prediction_sources = {"sportsiqo", "timeform", "golsinyali", "eaglepredict", "stats360", "followyourplayer"}
    for table in page.tables[:8]:
        if len(table) < 2:
            continue
        headers = [str(value).strip().lower() for value in table[0]]
        odds_index = next((i for i, value in enumerate(headers)
                           if re.search(r"\b(odds?|cotes?|price|decimal)\b", value)), None)
        pick_index = next((i for i, value in enumerate(headers)
                           if re.search(r"\b(prediction|pronostic|tip|pick|selection|sélection)\b", value)), None)
        market_index = next((i for i, value in enumerate(headers)
                             if re.search(r"\b(market|bet type|type|market name)\b", value)), None)
        for row in table[1:25]:
            if odds_index is not None and source["id"] in odds_sources and odds_index < len(row):
                raw = row[odds_index].strip().replace(",", ".")
                match = re.search(r"(?<![\d.])([1-9]\d{0,2}(?:\.\d{1,3})?)(?!\d)", raw)
                if match:
                    price = float(match.group(1))
                    label = row[market_index] if market_index is not None and market_index < len(row) else ""
                    if 1.001 <= price <= 1000 and label:
                        records.append(_record(source, "odds", {
                            "eventId":event["id"], "market":label[:100], "odds":price,
                            "label":label[:160], "startsAt":event.get("startsAt"), "url":url
                        }, stamp))
            if pick_index is not None and source["id"] in prediction_sources and pick_index < len(row):
                pick = row[pick_index].strip()
                if not pick or len(pick) > 180 or re.search(r"\b(bonus|register|inscription|advert|publicité)\b", pick, re.I):
                    continue
                market_label = row[market_index].strip() if market_index is not None and market_index < len(row) else pick
                normalized = _market_pick(market_label, event, False)
                market, selection = normalized if normalized else ("external_text", pick)
                records.append(_record(source, "prediction", {
                    "eventId":event["id"], "market":market, "selection":selection,
                    "label":pick, "startsAt":event.get("startsAt"), "url":url
                }, stamp))
    return records


def _extract_page(source: dict, url: str, page: _Page, events: list[dict], stamp: str) -> list[dict]:
    docs = _json_documents(page)
    text = " ".join(page.text)
    records = []
    matched = []
    for event_row in _event_nodes(docs):
        event, reversed_teams = _match_event(event_row, events, source["sport"])
        if event:
            matched.append((event, reversed_teams, event_row))
            if event_row.get("homeScore") is not None and event_row.get("awayScore") is not None:
                records.append(_record(source, "result", {
                    "eventId":event["id"], "metric":"score", "value":f"{event_row['homeScore']}-{event_row['awayScore']}",
                    "startsAt":event["startsAt"], "url":url
                }, stamp))
    # Match a detail page from its own public slug when JSON-LD is absent.
    # This is deliberately restricted to URLs clearly identifying a match page.
    path = urllib.parse.urlparse(url).path.lower()
    if not matched and ("/match/" in path or "/matches/" in path or "/game/" in path):
        event, reversed_teams = _match_from_slug(url, text, events, source["sport"], stamp)
        if event:
            matched.append((event, reversed_teams, {}))
    pick = _explicit_pick(text)
    if pick and len({row[0]["id"] for row in matched}) == 1:
        event = matched[0][0]
        records.append(_record(source, "prediction", {
            "eventId":event["id"], "market":"external_text", "selection":pick, "label":pick,
            "startsAt":event["startsAt"], "url":url
        }, stamp))
    if len({row[0]["id"] for row in matched}) == 1:
        records.extend(_table_market_records(source, url, page, matched[0][0], stamp))
    # Accept only structured offers explicitly labelled as betting markets.
    for doc in docs:
        for node in _walk(doc):
            types = node.get("@type", [])
            types = [types] if isinstance(types, str) else types
            if not any(str(t).lower() in {"offer", "aggregateoffer"} for t in types):
                continue
            label = str(node.get("name") or node.get("description") or "")
            if not re.search(r"\b(1x2|moneyline|winner|over|under|btts|handicap|corners|cotes|odds)\b", label, re.I):
                continue
            try:
                price = float(node.get("price"))
            except (TypeError, ValueError):
                continue
            if not 1.001 <= price <= 1000 or len({row[0]["id"] for row in matched}) != 1:
                continue
            event = matched[0][0]
            records.append(_record(source, "odds", {
                "eventId":event["id"], "market":label[:100], "odds":price, "label":label[:160], "url":url
            }, stamp))
    if "stat" in source["category"] or source["id"] in {"fbref","whoscored","sofascore","fotmob"}:
        for table in page.tables[:8]:
            if len(table) < 2:
                continue
            headers = table[0]
            for row in table[1:25]:
                if len(row) < 2:
                    continue
                metric = row[0][:100]
                if not re.search(r"\b(xg|expected goals|shots|possession|passes|tackles|corners|goals|assists|rating|saves|fouls|cards|rebounds|points|aces|serve)\b", metric, re.I):
                    continue
                values = dict(zip(headers[1:], row[1:]))
                event_id = matched[0][0]["id"] if len({r[0]["id"] for r in matched}) == 1 else None
                for entity, value in list(values.items())[:4]:
                    if value:
                        records.append(_record(source, "stat", {
                            "eventId":event_id, "entity":entity[:100], "metric":metric,
                            "value":value[:100], "url":url
                        }, stamp))
    for doc in docs:
        for node in _walk(doc):
            types = node.get("@type", [])
            types = [types] if isinstance(types, str) else types
            job = str(node.get("jobTitle") or "").lower()
            is_athlete = source["id"] in {"transfermarkt","followyourplayer","stats360","fbref","whoscored"} and (
                any(str(t).lower() == "athlete" for t in types) or (
                    any(str(t).lower() == "person" for t in types)
                    and bool(re.search(r"player|footballer|athlete|joueur", job))
                )
            )
            if not is_athlete:
                continue
            name = node.get("name")
            if not name:
                continue
            details = " · ".join(str(node.get(k)) for k in ("jobTitle","nationality","birthDate") if node.get(k))
            records.append(_record(source, "player", {
                "entity":str(name)[:120], "metric":"profile", "value":details[:240], "url":str(node.get("url") or url)
            }, stamp))
    records.extend(_visible_fixture_records(source,url,page,events,stamp))
    if source["id"] == "eaglepredict":
        records.extend(_eagle_prediction_records(source,url,page,events,stamp))
    records.extend(_match_detail_records(source,url,page,events,stamp))
    return records

def collect_public_site_data(events: list[dict], stamp: str) -> tuple[list[dict], list[dict]]:
    """Collect available public structured data and explicit editorial picks."""
    records: dict[str, dict] = {}
    statuses = []
    for source in SOURCES:
        host = urllib.parse.urlparse(source["url"]).hostname
        pages = [source["url"]]
        count = 0
        fetched = 0
        visited_urls = []
        try:
            first_html = _fetch(source["url"], host)
            first = _Page()
            first.feed(first_html)
            fetched += 1
            pages.extend(_links_to_crawl(first, source["url"], source["category"], source["id"]))
            visited = set()
            queue = [(source["url"], first)]
            while queue and fetched <= 1 + MAX_DETAIL_PAGES:
                url, page = queue.pop(0)
                if url in visited:
                    continue
                visited.add(url)
                visited_urls.append(url)
                for row in _extract_page(source, url, page, events, stamp):
                    records[row["id"]] = row
                    count += 1
                if fetched <= MAX_DETAIL_PAGES:
                    for child in _links_to_crawl(page, url, source["category"], source["id"]):
                        if child not in visited and child not in {item[0] for item in queue} and fetched + len(queue) < 1 + MAX_DETAIL_PAGES:
                            queue.append((child, None))
                if queue and queue[0][1] is None:
                    next_url, _ = queue.pop(0)
                    try:
                        body = _fetch(next_url, host)
                        next_page = _Page()
                        next_page.feed(body)
                        fetched += 1
                        queue.insert(0,(next_url,next_page))
                        time.sleep(0.2)
                    except (PermissionError, urllib.error.URLError, TimeoutError, OSError, ValueError):
                        visited.add(next_url)
            state = "ok" if count else "limited"
            detail = f"{fetched} page(s) publique(s) consultée(s); {count} donnée(s) structurée(s) exploitable(s)."
            detail += " Pages: " + ", ".join(urllib.parse.urlparse(item).path for item in visited_urls)
            if not count:
                detail += " Aucun champ non publié sous une forme reconnue n'a été inventé."
            statuses.append({"id":f"public-site-{source['id']}","name":source["name"],"url":source["url"],
                "count":count,"state":state,"checkedAt":stamp,"detail":detail})
        except PermissionError as exc:
            statuses.append({"id":f"public-site-{source['id']}","name":source["name"],"url":source["url"],
                "count":0,"state":"disabled","checkedAt":stamp,"detail":str(exc)})
        except Exception as exc:
            statuses.append({"id":f"public-site-{source['id']}","name":source["name"],"url":source["url"],
                "count":0,"state":"error","checkedAt":stamp,"detail":f"Collecte suspendue ({type(exc).__name__})."})
    return list(records.values()), statuses

# Compatibility helpers retained for existing tests and callers.
def _jsonld_events(page_html: str) -> list[dict]:
    page = _Page()
    page.feed(page_html)
    return _event_nodes(_json_documents(page))

def collect_public_site_enrichment(events: list[dict], stamp: str) -> tuple[list[dict], list[dict]]:
    records, statuses = collect_public_site_data(events, stamp)
    matched_sources: dict[str, set[str]] = {}
    for row in records:
        if row.get("eventId"):
            matched_sources.setdefault(str(row["eventId"]), set()).add(row["source"])
    for event in events:
        names = matched_sources.get(str(event.get("id")), set())
        if names:
            event["sources"] = sorted(set(event.get("sources", [])) | names)
    return events, statuses
