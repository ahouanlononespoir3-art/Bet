"""Import an explicitly authorized 1xBet sports-data feed.

This adapter deliberately consumes only a feed URL and credentials supplied by the
operator under a written data licence. It does not scrape the public website, inspect
private endpoints, automate a browser, or bypass access controls.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import ipaddress
import json
import os
import re
import socket
import unicodedata
import urllib.parse
import urllib.request
from typing import Any

MAX_BYTES = 20 * 1024 * 1024
MAX_EVENTS = 20_000
MAX_ODDS = 100_000
UTC = dt.timezone.utc

SPORTS = {
    "football": "football", "soccer": "football",
    "basketball": "basketball", "tennis": "tennis",
    "baseball": "baseball", "hockey": "hockey", "ice hockey": "hockey", "hockey sur glace": "hockey",
    "american football": "american-football", "football américain": "american-football", "nfl": "american-football",
    "australian football": "australian-football", "football australien": "australian-football", "afl": "australian-football",
    "rugby": "rugby",
}
FINAL = {"finished", "final", "ended", "ft", "complete", "completed"}
POSTPONED = {"postponed", "cancelled", "canceled", "abandoned", "suspended"}


def _date(value: Any) -> str | None:
    if isinstance(value, (int, float)):
        # Unix timestamps are accepted in seconds or milliseconds.
        stamp = value / 1000 if value > 10_000_000_000 else value
        try:
            return dt.datetime.fromtimestamp(stamp, UTC).isoformat().replace("+00:00", "Z")
        except (OverflowError, OSError, ValueError):
            return None
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = dt.datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=UTC)
        return parsed.astimezone(UTC).isoformat().replace("+00:00", "Z")
    except ValueError:
        return None


def _text(value: Any) -> str:
    if isinstance(value, dict):
        for key in ("name", "title", "label", "default", "shortName"):
            if value.get(key):
                return str(value[key]).strip()
    return str(value).strip() if value is not None else ""


def _sport(value: Any) -> str:
    key = _text(value).lower().replace("-", " ").replace("_", " ")
    return SPORTS.get(key, key.replace(" ", "-"))


def _team_key(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    value = re.sub(r"[^a-z0-9 ]", " ", value)
    value = re.sub(r"\b(fc|afc|cf|sc|club)\b", " ", value)
    value = " ".join(value.split())
    aliases = {
        "bayern munich": "bayern munchen", "borussia dortmund": "dortmund",
        "bayer 04 leverkusen": "bayer leverkusen", "paris sg": "paris saint germain",
        "psg": "paris saint germain", "internazionale": "inter milan",
        "inter": "inter milan", "ac milan": "milan", "as monaco": "monaco",
    }
    return aliases.get(value, value)


def _safe_host(host: str) -> bool:
    if not host:
        return False
    try:
        addresses = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
        return bool(addresses) and all(
            ipaddress.ip_address(item[4][0].split("%")[0]).is_global for item in addresses
        )
    except (OSError, ValueError):
        return False


def _fetch_feed(url: str, token: str) -> Any:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or not _safe_host(parsed.hostname or ""):
        raise ValueError("L'URL du flux doit être HTTPS et pointer vers un hôte public.")
    headers = {"Accept": "application/json", "User-Agent": "MONEY-authorized-feed/1.0"}
    if token:
        headers["Authorization"] = "Bearer " + token
    request = urllib.request.Request(url, headers=headers)
    opener = urllib.request.build_opener()
    with opener.open(request, timeout=25) as response:
        if urllib.parse.urlparse(response.geturl()).hostname != parsed.hostname:
            raise ValueError("Redirection vers un autre hôte refusée.")
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("Flux trop volumineux (maximum 20 Mo par collecte).")
    return json.loads(raw.decode("utf-8"))


def _event_rows(payload: Any) -> list[dict]:
    if isinstance(payload, list):
        return [row for row in payload if isinstance(row, dict)]
    if not isinstance(payload, dict):
        return []
    for key in ("events", "fixtures", "matches", "items"):
        rows = payload.get(key)
        if isinstance(rows, list):
            return [row for row in rows if isinstance(row, dict)]
    for key in ("data", "response", "result"):
        nested = payload.get(key)
        rows = _event_rows(nested)
        if rows:
            return rows
    return []


def _participants(row: dict) -> tuple[str, str]:
    home = row.get("homeTeam") or row.get("home_team") or row.get("home") or row.get("team1")
    away = row.get("awayTeam") or row.get("away_team") or row.get("away") or row.get("team2")
    return _text(home), _text(away)


def _market_rows(event: dict) -> list[dict]:
    for key in ("markets", "odds", "bets", "marketGroups"):
        rows = event.get(key)
        if isinstance(rows, list):
            return [item for item in rows if isinstance(item, dict)]
    return []


def _selections(market: dict) -> list[dict]:
    for key in ("selections", "outcomes", "values", "runners", "options"):
        rows = market.get(key)
        if isinstance(rows, list):
            return [item if isinstance(item, dict) else {"name": item} for item in rows]
    # Some feeds encode a market as a selection->price dictionary.
    for key in ("odds", "prices"):
        rows = market.get(key)
        if isinstance(rows, dict):
            return [{"name": name, "odds": price} for name, price in rows.items()]
    return []


def _price(selection: dict) -> float | None:
    for key in ("odds", "price", "value", "coefficient", "decimalOdds", "odd"):
        try:
            raw = selection.get(key)
            if isinstance(raw, dict):
                raw = raw.get("decimal") or raw.get("value") or raw.get("price") or raw.get("odds")
            value = float(raw)
            if 1.0001 <= value <= 100_000:
                return value
        except (TypeError, ValueError):
            continue
    return None


def _match_event(home: str, away: str, sport: str, starts: str, events: list[dict]) -> tuple[str | None, bool]:
    try:
        target = dt.datetime.fromisoformat(starts.replace("Z", "+00:00"))
    except ValueError:
        return None, False
    def norm(value: str) -> str:
        return _team_key(value)
    candidates = []
    for event in events:
        if event.get("sport") != sport or event.get("status") != "scheduled":
            continue
        other = _date(event.get("startsAt"))
        if not other:
            continue
        delta = abs((dt.datetime.fromisoformat(other.replace("Z", "+00:00")) - target).total_seconds())
        if delta > 12 * 3600:
            continue
        direct = norm(home) == norm(event.get("home", "")) and norm(away) == norm(event.get("away", ""))
        reverse = norm(home) == norm(event.get("away", "")) and norm(away) == norm(event.get("home", ""))
        if direct or reverse:
            candidates.append((event.get("id"), reverse and not direct))
    return candidates[0] if len(candidates) == 1 else (None, False)


def load_one_xbet_feed(events: list[dict], stamp: str) -> tuple[list[dict], list[dict], dict, dict]:
    """Return newly discovered fixtures, all normalized odds, provider status, and feed metadata."""
    url = os.getenv("MONEY_1XBET_FEED_URL", "").strip()
    token = os.getenv("MONEY_1XBET_FEED_TOKEN", "")
    provider = {
        "id": "1xbet-authorized", "name": "1xBet — flux autorisé",
        "url": "https://1xbet.bj/fr", "count": 0, "state": "disabled",
        "checkedAt": stamp, "detail": "Flux officiel/autorisé non configuré. Renseigner MONEY_1XBET_FEED_URL et, si nécessaire, MONEY_1XBET_FEED_TOKEN.",
    }
    metadata = {"provider": "1xbet", "capturedAt": stamp, "feedConfigured": bool(url), "eventCount": 0, "oddsCount": 0}
    if not url:
        return [], [], provider | {"state": "disabled"}, metadata
    try:
        payload = _fetch_feed(url, token)
        rows = _event_rows(payload)
        if not rows:
            raise ValueError("Aucun tableau d'événements reconnu dans le JSON reçu.")
        new_events: list[dict] = []
        odds_rows: list[dict] = []
        for row in rows[:MAX_EVENTS]:
            home, away = _participants(row)
            starts = _date(row.get("startsAt") or row.get("startTime") or row.get("start_time") or row.get("date") or row.get("timestamp"))
            sport = _sport(row.get("sport") or row.get("sportName") or row.get("sport_name"))
            if not home or not away or not starts:
                continue
            event_id = str(row.get("id") or row.get("eventId") or row.get("event_id") or row.get("fixtureId") or "")
            competition = row.get("competition") or row.get("league") or row.get("tournament") or {}
            competition_name = _text(competition) or "Compétition non renseignée"
            competition_id = str(competition.get("id") or competition.get("leagueId") or "") if isinstance(competition, dict) else ""
            status_raw = str(row.get("status") or row.get("state") or "").lower()
            score_obj = row.get("score") or row.get("scores") or {}
            score = None
            if isinstance(score_obj, dict):
                home_score = score_obj.get("home", score_obj.get("homeScore"))
                away_score = score_obj.get("away", score_obj.get("awayScore"))
                if home_score is not None and away_score is not None:
                    try: score = [int(home_score), int(away_score)]
                    except (TypeError, ValueError): score = None
            event_status = "postponed" if status_raw in POSTPONED else "finished" if status_raw in FINAL and score else "scheduled"
            matched_id, reversed_teams = _match_event(home, away, sport, starts, events + new_events)
            competition_key = competition_id or competition_name.lower().replace(" ", "-")
            canonical = "|".join((sport, competition_key, _team_key(home), _team_key(away), starts[:10]))
            stable_id = matched_id or hashlib.sha256(canonical.encode()).hexdigest()[:20]
            if not matched_id and sport in SPORTS.values():
                new_events.append({
                    "id": stable_id, "sport": sport, "competition": competition_key,
                    "competitionName": competition_name, "home": home, "away": away, "startsAt": starts,
                    "timeKnown": True, "status": event_status, "sources": ["1xbet-authorized"],
                    **({"score": score} if score is not None else {}),
                })
            for market in _market_rows(row):
                market_name = _text(market.get("name") or market.get("marketName") or market.get("type") or market.get("market"))
                market_id = str(market.get("id") or market.get("marketId") or market.get("typeId") or "")
                for selection in _selections(market):
                    price = _price(selection)
                    if price is None:
                        continue
                    selection_name = _text(selection.get("name") or selection.get("label") or selection.get("outcome") or selection.get("type"))
                    if not selection_name:
                        continue
                    line = selection.get("line", selection.get("handicap", market.get("line", market.get("handicap"))))
                    updated_at = _date(selection.get("updatedAt") or market.get("updatedAt") or row.get("updatedAt")) or stamp
                    odds_rows.append({
                        "id": hashlib.sha256(f"{stable_id}|{market_id}|{selection_name}|{line}|{price}|{updated_at}".encode()).hexdigest()[:24],
                        "eventId": stable_id, "sourceEventId": event_id, "sport": sport,
                        "competition": competition_name, "home": home, "away": away, "startsAt": starts,
                        "marketId": market_id, "market": market_name or "Marché non nommé",
                        "selectionId": str(selection.get("id") or selection.get("selectionId") or ""),
                        "selection": selection_name, "line": str(line) if line is not None else None,
                        "odds": price, "status": str(selection.get("status") or market.get("status") or row.get("status") or "active"),
                        "updatedAt": updated_at,
                        "bookmaker": "1xBet", "reversedTeams": reversed_teams,
                    })
                    if len(odds_rows) >= MAX_ODDS:
                        break
                if len(odds_rows) >= MAX_ODDS:
                    break
            if len(odds_rows) >= MAX_ODDS:
                break
        metadata.update({"eventCount": len(rows), "oddsCount": len(odds_rows)})
        provider.update({"count": len(odds_rows), "state": "ok", "detail": f"Flux autorisé reçu : {len(rows)} événements, {len(odds_rows)} cotes normalisées. Données brutes non publiées."})
        return new_events, odds_rows, provider, metadata
    except Exception as exc:
        provider.update({"state": "error", "detail": f"Flux configuré mais collecte impossible ({type(exc).__name__}: {str(exc)[:180]})."})
        return [], [], provider, metadata
