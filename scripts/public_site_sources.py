"""Authorised public-site enrichment using only visible public HTML and JSON-LD.

This first adapter pass discovers structured fixture metadata on approved sites.
It does not guess statistics, odds, scores, or predictions when markup is absent.
No login, private API, CAPTCHA bypass, proxy, or anti-bot evasion is used.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from html.parser import HTMLParser

UTC = dt.timezone.utc
MAX_PAGE_BYTES = 1_500_000
ROBOTS: dict[str, urllib.robotparser.RobotFileParser] = {}

# BeSoccer is intentionally excluded: no permission has been obtained.
# Understat's GitHub project is a software library, not a public data page;
# it is not scraped here and its code licence does not grant data rights.
SOURCES = [
    {"id":"365scores","name":"365Scores","url":"https://www.365scores.com/fr/football/match-fixtures","category":"fixtures_results","sport":"multi"},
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

class _JSONLD(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_script = False
        self.parts: list[str] = []
        self.documents: list[str] = []
    def handle_starttag(self, tag, attrs):
        if tag.lower() == "script" and dict(attrs).get("type","").lower() == "application/ld+json":
            self.in_script = True
            self.parts = []
    def handle_data(self, data):
        if self.in_script:
            self.parts.append(data)
    def handle_endtag(self, tag):
        if tag.lower() == "script" and self.in_script:
            self.documents.append("".join(self.parts))
            self.in_script = False

def _robots_allowed(url: str) -> bool:
    host = urllib.parse.urlparse(url).hostname
    if not host:
        return False
    parser = ROBOTS.get(host)
    if parser is None:
        parser = urllib.robotparser.RobotFileParser()
        parser.set_url(f"https://{host}/robots.txt")
        try:
            request = urllib.request.Request(parser.url, headers={"User-Agent":"MONEY-Sports/1.0"})
            with urllib.request.urlopen(request, timeout=10) as response:
                parser.parse(response.read(256_000).decode("utf-8","replace").splitlines())
        except (urllib.error.URLError, TimeoutError, OSError):
            return False
        ROBOTS[host] = parser
    return parser.can_fetch("MONEY-Sports/1.0", url)

def _fetch_public_html(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname or not _robots_allowed(url):
        raise PermissionError("Page HTTPS non autorisée par robots.txt ou robots.txt inaccessible.")
    request = urllib.request.Request(url, headers={
        "User-Agent":"MONEY-Sports/1.0 (authorised public-page collection)",
        "Accept":"text/html,application/xhtml+xml",
    })
    with urllib.request.urlopen(request, timeout=15) as response:
        raw = response.read(MAX_PAGE_BYTES + 1)
    if len(raw) > MAX_PAGE_BYTES:
        raise ValueError("Page dépassant la limite de taille.")
    return raw.decode("utf-8","replace")

def _walk_json(value):
    if isinstance(value, dict):
        yield value
        for child in value.values():
            yield from _walk_json(child)
    elif isinstance(value, list):
        for child in value:
            yield from _walk_json(child)

def _jsonld_events(page_html: str) -> list[dict]:
    parser = _JSONLD()
    parser.feed(page_html)
    rows = []
    for raw in parser.documents:
        try:
            payload = json.loads(raw)
        except (ValueError, TypeError):
            continue
        for node in _walk_json(payload):
            types = node.get("@type", [])
            types = [types] if isinstance(types, str) else types
            if not any(str(t).lower() in {"sportsevent","event","match"} for t in types):
                continue
            home = node.get("homeTeam") or node.get("competitor")
            away = node.get("awayTeam")
            if isinstance(home, dict): home = home.get("name")
            if isinstance(away, dict): away = away.get("name")
            start = node.get("startDate")
            if home and away and start:
                rows.append({"home":str(home),"away":str(away),"startsAt":str(start)})
    return rows

def _norm(value: str) -> str:
    import unicodedata
    value = unicodedata.normalize("NFKD", value).encode("ascii","ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+"," ",value).strip()

def collect_public_site_enrichment(events: list[dict], stamp: str) -> tuple[list[dict], list[dict]]:
    """Cross-check known fixtures from JSON-LD and report truthful per-site health."""
    matched_sources: dict[str, set[str]] = {}
    statuses = []
    for source in SOURCES:
        count = 0
        try:
            page = _fetch_public_html(source["url"])
            rows = _jsonld_events(page)
            for row in rows:
                try:
                    when = dt.datetime.fromisoformat(row["startsAt"].replace("Z","+00:00"))
                    if when.tzinfo is None: when = when.replace(tzinfo=UTC)
                    when = when.astimezone(UTC)
                except ValueError:
                    continue
                for event in events:
                    if source["sport"] != "multi" and event.get("sport") != source["sport"]:
                        continue
                    if _norm(row["home"]) != _norm(event.get("home","")) or _norm(row["away"]) != _norm(event.get("away","")):
                        continue
                    try:
                        event_time = dt.datetime.fromisoformat(event["startsAt"].replace("Z","+00:00"))
                        if event_time.tzinfo is None: event_time = event_time.replace(tzinfo=UTC)
                        if abs((event_time.astimezone(UTC)-when).total_seconds()) > 12*3600:
                            continue
                    except (ValueError, TypeError, KeyError):
                        continue
                    matched_sources.setdefault(str(event.get("id")), set()).add(source["name"])
                    count += 1
            statuses.append({"id":f"public-site-{source['id']}","name":source["name"],"url":source["url"],
                "count":count,"state":"ok","checkedAt":stamp,
                "detail":f"Page publique consultée; {count} rencontre(s) déjà connue(s) confirmée(s) via JSON-LD. Aucun champ absent n'est inventé."})
        except PermissionError as exc:
            statuses.append({"id":f"public-site-{source['id']}","name":source["name"],"url":source["url"],
                "count":0,"state":"disabled","checkedAt":stamp,"detail":str(exc)})
        except Exception as exc:
            statuses.append({"id":f"public-site-{source['id']}","name":source["name"],"url":source["url"],
                "count":0,"state":"error","checkedAt":stamp,"detail":f"Page non exploitable ({type(exc).__name__})."})
        time.sleep(1.0)
    for event in events:
        names = matched_sources.get(str(event.get("id")), set())
        if names:
            event["sources"] = sorted(set(event.get("sources", [])) | names)
    return events, statuses
