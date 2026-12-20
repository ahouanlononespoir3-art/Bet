"""Collect public 1xBet fixture metadata from pages only (no odds or markets).

The collector checks robots.txt before every page family, uses a conservative
request rate, and never calls undocumented/private JSON endpoints or logs in.
It parses only data embedded in the public HTML response.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.robotparser
import urllib.request
from html.parser import HTMLParser
from typing import Any

BASE = "https://1xbet.bj"
UA = "MONEY-public-fixture-collector/1.0 (+https://money-sportpredict.vercel.app; contact: site operator)"
MAX_BYTES = 8 * 1024 * 1024
MAX_PAGES = 10
DELAY_SECONDS = 1.5
SPORT_PATHS = {
    "football": "/fr/line/football",
    "basketball": "/fr/line/basketball",
    "tennis": "/fr/line/tennis",
    "hockey": "/fr/line/ice-hockey",
    "volleyball": "/fr/line/volleyball",
    "baseball": "/fr/line/baseball",
    "table-tennis": "/fr/line/table-tennis",
    "handball": "/fr/line/handball",
    "cricket": "/fr/line/cricket",
    "rugby": "/fr/line/rugby",
}
FINAL = {"finished", "final", "ended", "ft", "complete", "completed"}
POSTPONED = {"postponed", "cancelled", "canceled", "abandoned"}


def _text(value: Any) -> str:
    if isinstance(value, dict):
        for key in ("name", "title", "default", "shortName", "alternateName"):
            if value.get(key):
                return _text(value[key])
        return ""
    if isinstance(value, list):
        return " ".join(filter(None, (_text(x) for x in value)))
    return re.sub(r"\\s+", " ", str(value or "")).strip()


def _date(value: Any) -> str | None:
    if isinstance(value, (int, float)):
        value = dt.datetime.fromtimestamp(value / 1000 if value > 10_000_000_000 else value, dt.timezone.utc).isoformat()
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = dt.datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            return None
        return parsed.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    except (ValueError, OverflowError, OSError):
        return None


def _robots() -> urllib.robotparser.RobotFileParser:
    request = urllib.request.Request(BASE + "/robots.txt", headers={"User-Agent": UA, "Accept": "text/plain"})
    with urllib.request.urlopen(request, timeout=15) as response:
        if response.status != 200:
            raise RuntimeError("robots.txt non accessible; collecte suspendue.")
        body = response.read(256 * 1024).decode("utf-8", "replace")
    parser = urllib.robotparser.RobotFileParser()
    parser.set_url(BASE + "/robots.txt")
    parser.parse(body.splitlines())
    return parser


def _fetch_page(url: str) -> str:
    request = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "fr,en;q=0.8",
    })
    with urllib.request.urlopen(request, timeout=20) as response:
        if response.status != 200:
            raise RuntimeError(f"HTTP {response.status}")
        if "text/html" not in response.headers.get("Content-Type", "").lower():
            raise RuntimeError("La réponse n'est pas une page HTML.")
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise RuntimeError("Page supérieure à la limite de 8 Mo.")
    return raw.decode("utf-8", "replace")


class _Scripts(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_script = False
        self.script_type = ""
        self.parts: list[str] = []
        self.scripts: list[tuple[str, str]] = []

    def handle_starttag(self, tag, attrs):
        if tag.lower() == "script":
            attrs = dict(attrs)
            self.in_script = True
            self.script_type = attrs.get("type", "").lower()
            self.parts = []

    def handle_data(self, data):
        if self.in_script:
            self.parts.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "script" and self.in_script:
            self.scripts.append((self.script_type, "".join(self.parts)))
            self.in_script = False


def _team(value: Any) -> str:
    if isinstance(value, dict):
        return _text(value.get("name") or value.get("alternateName") or value.get("competitor") or value.get("team"))
    return _text(value)


def _event_candidates(obj: Any, inherited_sport: str, output: list[dict], depth: int = 0):
    if depth > 12:
        return
    if isinstance(obj, list):
        for item in obj[:5000]:
            _event_candidates(item, inherited_sport, output, depth + 1)
        return
    if not isinstance(obj, dict):
        return

    home = obj.get("homeTeam") or obj.get("home_team") or obj.get("competitor1") or obj.get("team1")
    away = obj.get("awayTeam") or obj.get("away_team") or obj.get("competitor2") or obj.get("team2")
    start = _date(obj.get("startDate") or obj.get("startTime") or obj.get("startsAt") or obj.get("start_time") or obj.get("date"))
    home_name, away_name = _team(home), _team(away)
    if home_name and away_name and home_name != away_name and start:
        comp = obj.get("superEvent") or obj.get("competition") or obj.get("league") or obj.get("tournament") or {}
        score_obj = obj.get("score") or obj.get("scores") or {}
        score = None
        if isinstance(score_obj, dict):
            h = score_obj.get("home") or score_obj.get("homeScore") or score_obj.get("homeTeam")
            a = score_obj.get("away") or score_obj.get("awayScore") or score_obj.get("awayTeam")
            try:
                if h is not None and a is not None:
                    score = [int(_text(h)), int(_text(a))]
            except (ValueError, TypeError):
                score = None
        status_raw = _text(obj.get("status") or obj.get("eventStatus") or obj.get("state")).lower()
        status = "postponed" if status_raw in POSTPONED else "finished" if status_raw in FINAL and score else "scheduled"
        output.append({
            "sport": inherited_sport,
            "competitionName": _text(comp) or "Compétition non renseignée",
            "home": home_name,
            "away": away_name,
            "startsAt": start,
            "status": status,
            "score": score,
        })
        return

    for key, value in obj.items():
        # Only recurse through public-page embedded structured data, never URLs/endpoints.
        if isinstance(value, (dict, list)):
            _event_candidates(value, inherited_sport, output, depth + 1)


def _extract(html: str, sport: str) -> list[dict]:
    parser = _Scripts()
    parser.feed(html)
    found: list[dict] = []
    for kind, raw in parser.scripts:
        raw = raw.strip()
        if not raw or len(raw) > MAX_BYTES:
            continue
        if "ld+json" in kind:
            try:
                _event_candidates(json.loads(raw), sport, found)
            except (ValueError, TypeError):
                pass
        elif "json" in kind or raw.startswith("{") or raw.startswith("["):
            # Parse only serialized state already delivered in the public HTML document.
            try:
                parsed = json.loads(raw)
            except (ValueError, TypeError):
                continue
            _event_candidates(parsed, sport, found)

    unique: dict[str, dict] = {}
    for row in found:
        key = "|".join((row["sport"], row["competitionName"].lower(), row["home"].lower(), row["away"].lower(), row["startsAt"][:10]))
        unique[key] = row
    return list(unique.values())


def scrape_public_events(stamp: str) -> tuple[list[dict], dict]:
    provider = {
        "id": "1xbet-public-scrape",
        "name": "1xBet — pages publiques (sans cotes)",
        "url": BASE + "/fr/line",
        "count": 0,
        "state": "disabled",
        "checkedAt": stamp,
        "detail": "Collecte non exécutée.",
    }
    try:
        robots = _robots()
        events: dict[str, dict] = {}
        checked = 0
        blocked = []
        errors = []
        for sport, path in list(SPORT_PATHS.items())[:MAX_PAGES]:
            url = BASE + path
            if not robots.can_fetch(UA, url):
                blocked.append(sport)
                continue
            try:
                html = _fetch_page(url)
                rows = _extract(html, sport)
                for row in rows:
                    raw = "|".join((row["sport"], row["competitionName"].lower(), row["home"].lower(), row["away"].lower(), row["startsAt"][:10]))
                    ident = hashlib.sha256(raw.encode()).hexdigest()[:20]
                    events[ident] = {
                        "id": ident, **row, "competition": re.sub(r"[^a-z0-9]+", "-", row["competitionName"].lower()).strip("-")[:80] or sport,
                        "timeKnown": True, "sources": ["1xbet-public-scrape"],
                    }
                checked += 1
            except urllib.error.HTTPError as exc:
                if exc.code in (403, 429, 503):
                    errors.append(f"{sport}: HTTP {exc.code}; arrêt par précaution")
                    break
                errors.append(f"{sport}: HTTP {exc.code}")
            except Exception as exc:
                errors.append(f"{sport}: {type(exc).__name__}")
            time.sleep(DELAY_SECONDS)
        provider.update({
            "count": len(events),
            "state": "ok" if events else "limited" if blocked or errors else "error",
            "detail": f"{checked} pages publiques lues; {len(events)} événements structurés. "
                      f"Aucune cote/marché collecté. "
                      + (f"Robots bloque: {', '.join(blocked)}. " if blocked else "")
                      + (f"Incidents: {'; '.join(errors[:4])}." if errors else ""),
        })
        return list(events.values()), provider
    except Exception as exc:
        provider.update({"state": "error", "detail": f"Collecte suspendue: {type(exc).__name__}: {str(exc)[:180]}"})
        return [], provider
