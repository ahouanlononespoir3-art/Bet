"""Normalize API-Sports game responses into MONEY's common event shape."""
from __future__ import annotations

import datetime as dt
import re
from typing import Any

UTC = dt.timezone.utc
FINISHED = {"FT", "AET", "PEN", "AOT", "AP", "AW", "AWD"}
POSTPONED = {"POST", "PST", "CANC", "SUSP", "INTR", "ABD", "CANCELLED", "CANCELED", "ABANDONED"}


def api_quota_remaining(cache: dict[str, Any], api_host: str, daily_budget: int) -> int:
    """Return the remaining daily quota for one API-Sports host, not the whole account."""
    requests = cache.get("requests_by_api", {}) if isinstance(cache, dict) else {}
    try:
        used = max(0, int(requests.get(api_host, 0))) if isinstance(requests, dict) else 0
        budget = max(0, int(daily_budget))
    except (TypeError, ValueError):
        return 0
    return max(0, budget - used)


def _number(value: Any) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not number.is_integer() or number < 0:
        return None
    return int(number)


def _side_score(scores: Any, side: str) -> int | None:
    if not isinstance(scores, dict):
        return None
    value = scores.get(side)
    if isinstance(value, dict):
        for key in ("total", "points", "runs", "score"):
            score = _number(value.get(key))
            if score is not None:
                return score
        return None
    return _number(value)


def _start_time(game: dict[str, Any]) -> tuple[str, bool] | None:
    timestamp = game.get("timestamp")
    raw = game.get("date")
    if isinstance(raw, dict):
        timestamp = timestamp or raw.get("timestamp")
    if timestamp is not None:
        try:
            value = dt.datetime.fromtimestamp(float(timestamp), UTC)
            return value.isoformat().replace("+00:00", "Z"), True
        except (OverflowError, OSError, TypeError, ValueError):
            pass

    if isinstance(raw, dict):
        date_value, time_value = raw.get("date"), raw.get("time")
        raw = f"{date_value}T{time_value}:00Z" if isinstance(date_value, str) and isinstance(time_value, str) else raw.get("start")
    if not isinstance(raw, str) or not raw:
        return None
    if len(raw) == 10:
        return raw + "T00:00:00Z", False
    try:
        value = dt.datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if value.tzinfo is None:
        # Without an offset, keep the calendar date and mark the kickoff unknown.
        return value.date().isoformat() + "T00:00:00Z", False
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z"), True


def is_nfl_league(name: str) -> bool:
    return bool(re.search(r"\bNFL\b|National Football League", name, re.IGNORECASE))


def is_season_access_error(payload: Any) -> bool:
    """Identify plan/season errors without exposing provider messages."""
    errors = payload.get("errors") if isinstance(payload, dict) else None
    return isinstance(errors, dict) and any(errors.get(key) for key in ("plan", "season"))


def select_leagues(rows: Any, sport: str) -> list[dict[str, Any]]:
    """Choose a small set of relevant competitions for season-based APIs."""
    if not isinstance(rows, list):
        return []
    leagues = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        nested = row.get("league")
        league = nested if isinstance(nested, dict) else row
        league_id = league.get("id", row.get("id"))
        name = league.get("name", row.get("name"))
        if league_id is not None and isinstance(name, str):
            leagues.append({**row, "id": league_id, "name": name})
    if sport == "american-football":
        leagues = [row for row in leagues if is_nfl_league(row["name"])]
        leagues.sort(key=lambda row: (row["name"].casefold() != "nfl", row["name"]))
        return leagues[:1]
    if sport == "australian-football":
        leagues = [row for row in leagues if re.search(r"\bAFL\b|Australian Football League", row["name"], re.IGNORECASE)]
        leagues.sort(key=lambda row: (row["name"].casefold() != "afl", row["name"]))
        return leagues[:1]
    if sport == "hockey":
        priorities = (
            r"\bNHL\b|National Hockey League",
            r"\bKHL\b",
            r"\bSHL\b|Swedish Hockey League",
            r"\bLiiga\b",
            r"National League",
            r"\bDEL\b|Deutsche Eishockey Liga",
            r"\bAHL\b|American Hockey League",
            r"ICE Hockey League",
        )
        selected = []
        for pattern in priorities:
            match = next((row for row in leagues if re.search(pattern, row["name"], re.IGNORECASE)), None)
            if match and match not in selected:
                selected.append(match)
        return selected[:5]
    priorities = ("six nations", "premiership", "top 14", "united rugby", "rugby championship")
    selected = []
    for pattern in priorities:
        selected.extend(row for row in leagues if pattern in row["name"].casefold() and row not in selected)
    return (selected or sorted(leagues, key=lambda row: row["name"]))[:2]


def normalize_game(game: Any, sport: str) -> dict[str, Any] | None:
    """Extract a fixture without inventing missing dates, teams, or final scores."""
    if not isinstance(game, dict):
        return None
    nested_game = game.get("game")
    if isinstance(nested_game, dict):
        game = {**game, **nested_game}
    teams = game.get("teams") or {}
    home = teams.get("home") or {}
    away = teams.get("away") or teams.get("visitors") or {}
    home_name = home.get("name") if isinstance(home, dict) else home
    away_name = away.get("name") if isinstance(away, dict) else away
    if not isinstance(home_name, str) or not isinstance(away_name, str):
        return None

    start = _start_time(game)
    if start is None:
        return None
    starts_at, time_known = start

    league = game.get("league") or {}
    league_name = league.get("name") if isinstance(league, dict) else None
    if sport == "basketball" and isinstance(league, str) and league.casefold() == "standard":
        league_name = "NBA"
    league_name = league_name if isinstance(league_name, str) and league_name.strip() else sport
    league_id = league.get("id") if isinstance(league, dict) else None
    label = league_name.strip()
    normalized_name = label.casefold()
    if sport == "basketball" and "nba" in normalized_name:
        competition = "nba"
        label = "NBA"
    elif sport == "baseball" and ("mlb" in normalized_name or "major league baseball" in normalized_name):
        competition = "mlb"
        label = "MLB"
    elif sport == "american-football" and is_nfl_league(label):
        competition = "nfl"
        label = "NFL"
    elif sport == "hockey" and re.search(r"\bNHL\b|National Hockey League", label, re.IGNORECASE):
        competition = "nhl"
        label = "NHL"
    else:
        prefix = {"australian-football": "afl", "american-football": "nfl"}.get(sport, sport)
        competition = f"{prefix}-{league_id}" if league_id is not None else prefix

    status_obj = game.get("status") or {}
    if isinstance(status_obj, dict):
        short = str(status_obj.get("short") or "").upper()
        long = str(status_obj.get("long") or "").casefold()
    else:
        short = str(status_obj).upper()
        long = ""
    score_obj = game.get("scores") or game.get("score")
    home_score = _side_score(score_obj, "home")
    away_score = _side_score(score_obj, "away")
    if away_score is None:
        away_score = _side_score(score_obj, "visitors")
    is_finished = short in FINISHED or "finished" in long or long == "final"
    if sport == "basketball" and short == "3":
        is_finished = True
    if sport == "basketball" and short in {"4", "6"}:
        short = "POST" if short == "4" else "CANC"
    if short in POSTPONED or "postpon" in long or "cancel" in long or "abandon" in long:
        event_status = "postponed"
        score = None
    elif is_finished and home_score is not None and away_score is not None:
        event_status = "finished"
        score = [home_score, away_score]
    else:
        event_status = "scheduled"
        score = None

    return {
        "competition": competition,
        "competitionName": label,
        "home": home_name.strip(),
        "away": away_name.strip(),
        "startsAt": starts_at,
        "timeKnown": time_known,
        "status": event_status,
        "score": score,
    }


def normalize_nba_game(game: Any) -> dict[str, Any] | None:
    """Normalize API-NBA v2's visitors/points and nested date schema."""
    if not isinstance(game, dict):
        return None
    return normalize_game(game, "basketball")
