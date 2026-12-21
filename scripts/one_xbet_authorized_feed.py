"""Public 1xBet fixture and decimal-odds importer for scheduled refresh runs."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import re
import urllib.error
import urllib.request
from typing import Any

DEFAULT_FEED_URL = (
    "https://1xbet.bj/service-api/main-live-feed/v3/games1x2"
    "?cfView=3&count=20&country=25&fcountry=25&gr=662&grMode=4&lng=fr&ref=242"
)
LIVE_FEED_URL = os.getenv("ONE_XBET_FEED_URL", DEFAULT_FEED_URL)
PREMATCH_DEFAULT_URL = DEFAULT_FEED_URL.replace("/main-live-feed/", "/main-line-feed/").replace("count=20", "count=500")
PREMATCH_FEED_URL = os.getenv("ONE_XBET_PREMATCH_FEED_URL", PREMATCH_DEFAULT_URL)
FEED_MAX_EVENTS = max(1, min(50, int(os.getenv("ONE_XBET_FEED_COUNT", "50"))))
USER_AGENT = "MONEY-authorized-fixture-feed/1.0 (+https://money-sportpredict.vercel.app)"
MAX_BYTES = 8 * 1024 * 1024
SPORTS = {
    "football": "football",
    "soccer": "football",
    "basketball": "basketball",
    "tennis": "tennis",
    "volleyball": "volleyball",
    "baseball": "baseball",
    "ice hockey": "hockey",
    "hockey": "hockey",
    "table tennis": "table-tennis",
    "handball": "handball",
    "rugby": "rugby",
    "american football": "american-football",
    "australian football": "australian-football",
}
STAT_ALLOWLIST = {
    "xg", "attaques", "attaques dangereuses", "possession %",
    "tirs cadrés", "tirs non cadrés", "corner", "corners",
    "cartons jaunes", "red card", "carton rouge", "penalty",
    "arrêts", "saves", "key passes", "passing accuracy %",
    "crosses", "fautes", "offsides",
}


def _diagnostic(exc: Exception) -> str:
    """Return a concise transport/parser error without exposing response bodies or credentials."""
    if isinstance(exc, urllib.error.HTTPError):
        return f"HTTP {exc.code}"
    if isinstance(exc, urllib.error.URLError):
        reason = exc.reason
        reason_text = str(reason) if reason else "raison réseau non précisée"
        return f"URLError: {type(reason).__name__}: {reason_text[:140]}"
    if isinstance(exc, json.JSONDecodeError):
        return f"JSON invalide (ligne {exc.lineno}, colonne {exc.colno})"
    message = re.sub(r"https?://[^\s'\"]+", "[URL masquée]", str(exc))
    message = re.sub(r"(?i)(token|key|password|authorization)=?[^&\s]+", r"\1=[masqué]", message)
    message = re.sub(r"\s+", " ", message).strip()
    return f"{type(exc).__name__}: {message[:140]}" if message else type(exc).__name__


def _clean(value: Any) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value)).strip()


def _utc_timestamp(value: Any) -> str | None:
    try:
        stamp = int(value)
        return dt.datetime.fromtimestamp(stamp, tz=dt.timezone.utc).isoformat().replace("+00:00", "Z")
    except (TypeError, ValueError, OverflowError, OSError):
        return None


def _score(event: dict) -> list[int] | None:
    scores = event.get("scores")
    if not isinstance(scores, dict):
        return None
    a, b = scores.get("scoreOpp1"), scores.get("scoreOpp2")
    if a is None or b is None:
        full = _clean(scores.get("fullScore"))
        match = re.fullmatch(r"(\d+)\s*[-:]\s*(\d+)", full)
        if not match:
            return None
        a, b = match.groups()
    try:
        return [int(a), int(b)]
    except (TypeError, ValueError):
        return None


def _live_stats(event: dict) -> dict[str, dict[str, float | int | str]]:
    scores = event.get("scores")
    tablo = scores.get("tabloStats") if isinstance(scores, dict) else None
    if not isinstance(tablo, dict):
        return {}
    result = {}
    for rows in tablo.values():
        if not isinstance(rows, list):
            continue
        for row in rows:
            if not isinstance(row, dict):
                continue
            name = _clean(row.get("name")).lower()
            if name not in STAT_ALLOWLIST:
                continue
            values = {}
            for key, target in (("s1", "home"), ("s2", "away")):
                raw = _clean(row.get(key))
                if not raw:
                    continue
                try:
                    number = float(raw.replace(",", "."))
                    values[target] = int(number) if number.is_integer() else number
                except ValueError:
                    values[target] = raw[:40]
            if values:
                result[name] = values
    return result


def normalize_feed(payload: Any, now: dt.datetime | None = None) -> list[dict]:
    """Convert the provider response to a strict allowlist; market arrays are never read."""
    now = now or dt.datetime.now(dt.timezone.utc)
    rows = payload if isinstance(payload, list) else payload.get("games", []) if isinstance(payload, dict) else []
    if not isinstance(rows, list):
        return []
    normalized = []
    for row in rows[:500]:
        if not isinstance(row, dict):
            continue
        sport_obj = row.get("sport") if isinstance(row.get("sport"), dict) else {}
        sport_label = _clean(sport_obj.get("nameEng") or sport_obj.get("name")).strip()
        sport = SPORTS.get(sport_label.lower())
        liga = row.get("liga") if isinstance(row.get("liga"), dict) else {}
        opp1 = row.get("opponent1") if isinstance(row.get("opponent1"), dict) else {}
        opp2 = row.get("opponent2") if isinstance(row.get("opponent2"), dict) else {}
        home = _clean(opp1.get("fullNameEng") or opp1.get("fullName"))
        away = _clean(opp2.get("fullNameEng") or opp2.get("fullName"))
        starts_at = _utc_timestamp(row.get("startTs"))
        if not sport or not home or not away or not starts_at:
            continue
        start_dt = dt.datetime.fromisoformat(starts_at.replace("Z", "+00:00"))
        stats_info = row.get("statisticInfo") if isinstance(row.get("statisticInfo"), dict) else {}
        scores = row.get("scores") if isinstance(row.get("scores"), dict) else {}
        score = _score(row)
        status_code = stats_info.get("status")
        timer = scores.get("timer") if isinstance(scores.get("timer"), dict) else {}
        if str(status_code) == "3" and (timer.get("timeRun") or scores.get("statusLineStr")):
            status = "live"
        elif start_dt > now:
            status = "scheduled"
            score = None
        elif score is not None:
            status = "finished"
        else:
            status = "scheduled"
        comp_name = _clean(liga.get("nameEng") or liga.get("name")) or "Compétition non renseignée"
        comp_country = _clean(liga.get("countryName"))
        comp_id = _clean(liga.get("id"))
        event_id = _clean(row.get("id"))
        const_id = _clean(row.get("constId"))
        info = row.get("matchInfo") if isinstance(row.get("matchInfo"), dict) else {}
        item = {
            "sport": sport,
            "competition": re.sub(r"[^a-z0-9]+", "-", comp_name.lower()).strip("-")[:80] or sport,
            "competitionName": comp_name,
            "home": home,
            "away": away,
            "startsAt": starts_at,
            "timeKnown": True,
            "status": status,
            "sources": ["1xbet-authorized-feed"],
            "sourceIds": {"1xbet": event_id, "const": const_id},
        }
        if comp_country:
            item["competitionCountry"] = comp_country
        if comp_id:
            item["competitionSourceId"] = comp_id
        if score is not None:
            item["score"] = score
        if status == "live":
            item["liveStats"] = _live_stats(row)
            period = _clean(scores.get("currentPeriodName") or sport_obj.get("timeName"))
            clock = _clean(scores.get("statusLineStr"))
            if period:
                item["livePeriod"] = period[:60]
            if clock:
                item["liveClock"] = clock[:40]
        stage = _clean(info.get("tournamentStage"))
        if stage:
            item["stage"] = stage[:80]
        venue = _clean(info.get("location"))
        if venue:
            item["venue"] = venue[:100]
        normalized.append(item)
    return normalized


def _feed_url(url: str) -> str:
    """Keep the provider's supported event limit without changing other parameters."""
    from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
    parts = urlsplit(url)
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    query["count"] = str(FEED_MAX_EVENTS)
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))




BET_NAMES_URL = "https://v2l.traincdn.com/genfiles/cms/betstemplates/betsNames_full_en.js"


def load_bet_name_maps() -> tuple[dict, dict]:
    """Load public 1xBet market/outcome labels; odds collection still works without them."""
    request = urllib.request.Request(
        BET_NAMES_URL,
        headers={"User-Agent": USER_AGENT, "Accept": "text/javascript,*/*"},
    )
    try:
        with urllib.request.urlopen(request, timeout=12) as response:
            raw = response.read(6 * 1024 * 1024 + 1)
        if len(raw) > 6 * 1024 * 1024:
            return {}, {}
        source = raw.decode("utf-8", "replace")
        matches = []
        for variable in ("betsModel", "betsModelGroup"):
            match = re.search(
                rf"(?:var|let|const)\s+{variable}\s*=\s*(\{{.*?\}})\s*;",
                source, re.DOTALL,
            )
            if not match:
                return {}, {}
            matches.append(json.loads(match.group(1)))
        if isinstance(matches[0], dict) and isinstance(matches[1], dict):
            return matches[0], matches[1]
    except Exception:
        pass
    return {}, {}


def _market_label(value: Any) -> str:
    label = _clean(value)
    lowered = label.casefold()
    translations = {
        "1x2": "Résultat du match",
        "winner": "Vainqueur du match",
        "result": "Résultat du match",
        "total": "Total",
        "over/under": "Plus/Moins",
        "both teams to score": "Les deux équipes marquent",
        "double chance": "Double chance",
        "handicap": "Handicap",
        "total 1": "Total équipe domicile",
        "total 2": "Total équipe extérieure",
    }
    return translations.get(lowered, label[:120])


def _selection_label(template: Any, home: str, away: str, line: Any = None) -> str:
    label = _clean(template)
    if not label:
        return ""
    label = label.replace("^1^", home).replace("^2^", away)
    if line is not None:
        label = label.replace("()", _clean(line))
    label = re.sub(r"\bteam\s+1\b", home, label, flags=re.IGNORECASE)
    label = re.sub(r"\bteam\s+2\b", away, label, flags=re.IGNORECASE)
    lowered = label.casefold().strip()
    if lowered in {"draw", "tie", "x"}:
        return "Match nul"
    if lowered in {"yes", "oui"}:
        return "Oui"
    if lowered in {"no", "non"}:
        return "Non"
    if lowered.startswith("over "):
        return "Plus de " + label[5:]
    if lowered == "over":
        return "Plus de"
    if lowered.startswith("under "):
        return "Moins de " + label[6:]
    if lowered == "under":
        return "Moins de"
    return label[:120]


def _decimal_price(selection: dict) -> float | None:
    for key in ("cf", "odds", "price", "coefficient", "decimalOdds", "odd", "value"):
        raw = selection.get(key)
        if isinstance(raw, dict):
            raw = raw.get("decimal") or raw.get("value") or raw.get("price")
        try:
            price = float(str(raw).replace(",", "."))
        except (TypeError, ValueError):
            continue
        if 1.01 <= price <= 1000:
            return price
    return None


def normalize_odds(
    event: dict,
    stamp: str,
    bets_model: dict | None = None,
    bets_model_group: dict | None = None,
) -> list[dict]:
    """Normalize the real 1xBet eventGroups shape (groupId/events/type/cf)."""
    bets_model = bets_model or {}
    bets_model_group = bets_model_group or {}
    groups = []
    for key in ("eventGroups", "centralBlockEventGroups"):
        value = event.get(key)
        if isinstance(value, list):
            groups.extend(value)
    event_id = _clean(event.get("id"))
    if not event_id:
        return []
    sport_obj = event.get("sport") if isinstance(event.get("sport"), dict) else {}
    liga = event.get("liga") if isinstance(event.get("liga"), dict) else {}
    opp1 = event.get("opponent1") if isinstance(event.get("opponent1"), dict) else {}
    opp2 = event.get("opponent2") if isinstance(event.get("opponent2"), dict) else {}
    home = _clean(opp1.get("fullNameEng") or opp1.get("fullName"))
    away = _clean(opp2.get("fullNameEng") or opp2.get("fullName"))
    output: dict[str, dict] = {}

    def add_selection(group_id: Any, market: str, node: dict) -> None:
        price = _decimal_price(node)
        selection_type = node.get("type")
        if price is None or selection_type is None:
            return
        line = node.get("parameter", node.get("P"))
        model = bets_model.get(str(selection_type), {})
        template = model.get("N") if isinstance(model, dict) else None
        selection = _selection_label(template, home, away, line)
        if not selection and str(group_id) == "1":
            selection = {"1": home, "2": "Match nul", "3": away}.get(str(selection_type), "")
        if not selection:
            params = node.get("eventParams")
            params = params.get("params") if isinstance(params, dict) else None
            selection = _clean(params[0]) if isinstance(params, list) and params else f"Sélection #{selection_type}"
        updated = _utc_timestamp(node.get("updatedAt")) or stamp
        ident = hashlib.sha256(
            f"{event_id}|{group_id}|{selection_type}|{line}|{price}".encode()
        ).hexdigest()[:24]
        output[ident] = {
            "id": ident,
            "eventId": event_id,
            "sourceEventId": event_id,
            "marketId": _clean(group_id),
            "market": market[:120],
            "selectionId": _clean(selection_type),
            "selection": selection[:120],
            "line": _clean(line) if line is not None else None,
            "odds": price,
            "status": _clean(node.get("status") or "active")[:40],
            "updatedAt": updated,
            "source": "1xbet",
        }

    def walk_selections(node: Any, group_id: Any, market: str, depth: int = 0) -> None:
        if depth > 10:
            return
        if isinstance(node, list):
            for child in node[:1000]:
                walk_selections(child, group_id, market, depth + 1)
            return
        if not isinstance(node, dict):
            return
        if "cf" in node and "type" in node:
            add_selection(group_id, market, node)
            return
        for child in node.values():
            if isinstance(child, (dict, list)):
                walk_selections(child, group_id, market, depth + 1)

    for group in groups:
        if not isinstance(group, dict):
            continue
        group_id = group.get("groupId", group.get("shortGroupId"))
        group_model = bets_model_group.get(str(group_id), {})
        raw_market = group_model.get("N") if isinstance(group_model, dict) else None
        market = _market_label(raw_market or ("Résultat du match" if str(group_id) == "1" else f"Marché #{group_id}"))
        walk_selections(group.get("events", []), group_id, market)
    return list(output.values())[:5000]


def _fetch_one_feed(feed_name: str, url: str, stamp: str, bets_model: dict, bets_model_group: dict) -> tuple[list[dict], list[dict], dict]:
    provider = {
        "id": f"1xbet-{feed_name}-feed",
        "name": f"1xBet — {'prématch' if feed_name == 'prematch' else 'direct'}",
        "url": "https://1xbet.bj/fr",
        "count": 0,
        "state": "disabled",
        "checkedAt": stamp,
        "detail": "Collecte non exécutée.",
    }
    request = urllib.request.Request(
        _feed_url(url),
        headers={"User-Agent": USER_AGENT, "Accept": "application/json", "Accept-Language": "fr"},
    )
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            if response.status != 200:
                raise RuntimeError(f"HTTP {response.status}")
            raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise RuntimeError("Réponse supérieure à la limite de 8 Mo.")
        payload = json.loads(raw.decode("utf-8", "replace"))
        rows = payload if isinstance(payload, list) else payload.get("games", []) if isinstance(payload, dict) else []
        if not isinstance(rows, list):
            rows = []
        events = normalize_feed(payload)
        odds = [odd for row in rows[:500] if isinstance(row, dict) for odd in normalize_odds(row, stamp, bets_model, bets_model_group)]
        provider.update({
            "count": len(events),
            "state": "ok" if events else "limited",
            "detail": (
                f"Flux {feed_name} lu; {len(events)} rencontres normalisées et "
                f"{len(odds)} cotes décimales normalisées (limite demandée: {FEED_MAX_EVENTS})."
            ),
        })
        provider["oddsCount"] = len(odds)
        return events, odds, provider
    except urllib.error.HTTPError as exc:
        state = "limited" if exc.code in (403, 429, 503) else "error"
        provider.update({"state": state, "detail": f"Flux {feed_name} indisponible (HTTP {exc.code}); aucune tentative de contournement."})
    except Exception as exc:
        provider.update({"state": "error", "detail": f"Flux {feed_name} non importé ({_diagnostic(exc)}); aucune donnée brute journalisée."})
    return [], [], provider



LEFT_MENU_URL = (
    "https://1xbet.bj/service-api/main-live-feed/v3/leftMenuSports"
    "?fcountry=25&gr=662&lng=fr&ref=242"
)
# Fallback IDs are taken from the public leftMenuSports response, not guessed.
LEGACY_SPORTS = (
    ("football", 1, "Football"),
    ("tennis", 4, "Tennis"),
    ("basketball", 3, "Basketball"),
    ("hockey", 2, "Ice Hockey"),
    ("volleyball", 6, "Volleyball"),
    ("table-tennis", 10, "Table Tennis"),
    ("american-football", 13, "American Football"),
    ("handball", 8, "Handball"),
)


def discover_legacy_sports(payload: Any) -> tuple[tuple[str, int, str], ...]:
    """Read real sport IDs from the public TOP/A-Z menu, excluding virtual sections."""
    supported: dict[int, tuple[str, int, str]] = {}
    sections = payload if isinstance(payload, list) else []
    for section in sections:
        if not isinstance(section, dict):
            continue
        section_id = section.get("menuSectionId")
        section_name = _clean(section.get("menuSectionName")).casefold()
        if section_id not in (1, 2, "1", "2") and section_name not in {"top", "category a-z"}:
            continue
        rows = section.get("sports")
        if not isinstance(rows, list):
            continue
        for row in rows:
            if not isinstance(row, dict):
                continue
            name = _clean(row.get("nameEng"))
            sport_key = SPORTS.get(name.casefold())
            try:
                sport_id = int(row.get("id"))
                games_count = int(row.get("gamesCount") or 0)
            except (TypeError, ValueError):
                continue
            if not sport_key or sport_id <= 0 or games_count <= 0:
                continue
            # One API sport can appear in both TOP and A-Z; keep one entry per ID.
            supported.setdefault(sport_id, (sport_key, sport_id, name))
    return tuple(sorted(supported.values(), key=lambda item: (item[0], item[1])))


def _legacy_feed_url(sport_id: int) -> str:
    from urllib.parse import urlencode
    params = {
        "sports": str(sport_id),
        "count": "100",
        "lng": "fr",
        "tf": "1500000",
        "tz": "0",
        "country": "25",
        "partner": "242",
        "ref": "242",
        "mode": "4",
        "getEmpty": "true",
    }
    return "https://1xbet.bj/service-api/LineFeed/Get1x2_VZip?" + urlencode(params)


def _walk_legacy_nodes(value: Any):
    if isinstance(value, list):
        for child in value[:2000]:
            yield from _walk_legacy_nodes(child)
    elif isinstance(value, dict):
        yield value


def _legacy_groups(row: dict) -> list[dict]:
    grouped: dict[str, dict] = {}
    for node in _walk_legacy_nodes(row.get("E", [])):
        if not all(key in node for key in ("G", "T", "C")):
            continue
        group_id = _clean(node.get("G"))
        group = grouped.setdefault(group_id, {"groupId": group_id, "events": []})
        group["events"].append({
            "type": node.get("T"),
            "cf": node.get("C"),
            "parameter": node.get("P"),
        })
    for group_node in _walk_legacy_nodes(row.get("GE", [])):
        group_id = group_node.get("G", group_node.get("groupId"))
        nested = group_node.get("E", group_node.get("events"))
        if group_id is not None and isinstance(nested, (list, dict)):
            group = grouped.setdefault(_clean(group_id), {"groupId": group_id, "events": []})
            group["events"].append(nested)
    return list(grouped.values())


def normalize_legacy_row(
    row: dict,
    sport_name: str,
    stamp: str,
    bets_model: dict | None = None,
    bets_model_group: dict | None = None,
) -> tuple[dict | None, list[dict]]:
    event_id = _clean(row.get("I") or row.get("id"))
    home = _clean(row.get("O1") or row.get("O1E") or row.get("O1N"))
    away = _clean(row.get("O2") or row.get("O2E") or row.get("O2N"))
    start_raw = row.get("S") or row.get("startTs")
    starts_at = _utc_timestamp(start_raw)
    if not event_id or not home or not away or not starts_at:
        return None, []
    start_dt = dt.datetime.fromisoformat(starts_at.replace("Z", "+00:00"))
    if start_dt <= dt.datetime.now(dt.timezone.utc):
        return None, []
    competition_name = _clean(row.get("LE") or row.get("LEng") or row.get("L")) or "Compétition non renseignée"
    country_name = _clean(row.get("LC") or row.get("countryName"))
    raw_event = {
        "id": event_id,
        "startTs": start_raw,
        "sport": {"name": sport_name},
        "liga": {"name": competition_name, "id": row.get("LI"), "countryName": country_name},
        "opponent1": {"fullName": home},
        "opponent2": {"fullName": away},
        "eventGroups": _legacy_groups(row),
    }
    normalized = normalize_feed([raw_event])
    if not normalized:
        return None, []
    event = normalized[0]
    event["sources"] = sorted(set(event.get("sources", [])) | {"1xbet-weekly-feed"})
    event.setdefault("sourceIds", {})["1xbetLegacy"] = event_id
    odds = normalize_odds(raw_event, stamp, bets_model, bets_model_group)
    return event, odds


def fetch_legacy_week(stamp: str, bets_model: dict, bets_model_group: dict) -> tuple[list[dict], list[dict], dict]:
    provider = {
        "id": "1xbet-weekly-feed",
        "name": "1xBet — calendrier à venir",
        "url": "https://1xbet.bj/fr",
        "count": 0,
        "state": "limited",
        "checkedAt": stamp,
        "detail": "Flux hebdomadaire public non vérifié.",
        "oddsCount": 0,
    }
    events: list[dict] = []
    odds: dict[str, dict] = {}
    details: list[str] = []
    errors: list[str] = []
    sports_to_fetch = LEGACY_SPORTS
    menu_request = urllib.request.Request(
        LEFT_MENU_URL,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json", "Accept-Language": "fr"},
    )
    try:
        with urllib.request.urlopen(menu_request, timeout=12) as response:
            if response.status != 200:
                raise RuntimeError(f"HTTP {response.status}")
            menu_raw = response.read(2 * 1024 * 1024 + 1)
        if len(menu_raw) > 2 * 1024 * 1024:
            raise RuntimeError("Menu sportif supérieur à la limite de 2 Mo.")
        menu_payload = json.loads(menu_raw.decode("utf-8", "replace"))
        discovered = discover_legacy_sports(menu_payload)
        if discovered:
            sports_to_fetch = discovered
            details.append(f"menu public: {len(discovered)} sports disponibles")
        else:
            errors.append("menu public: aucun sport MONEY reconnu; IDs de secours utilisés")
    except Exception as exc:
        errors.append(f"menu public: {_diagnostic(exc)}; IDs de secours utilisés")
    for sport_key, sport_id, sport_name in sports_to_fetch:
        request = urllib.request.Request(
            _legacy_feed_url(sport_id),
            headers={"User-Agent": USER_AGENT, "Accept": "application/json", "Accept-Language": "fr"},
        )
        try:
            with urllib.request.urlopen(request, timeout=12) as response:
                if response.status != 200:
                    raise RuntimeError(f"HTTP {response.status}")
                raw = response.read(MAX_BYTES + 1)
            if len(raw) > MAX_BYTES:
                raise RuntimeError("Réponse supérieure à la limite de 8 Mo.")
            payload = json.loads(raw.decode("utf-8", "replace"))
            rows = payload.get("Value", []) if isinstance(payload, dict) else []
            if isinstance(rows, dict):
                rows = rows.get("Value", rows.get("Games", []))
            if not isinstance(rows, list):
                rows = []
            sport_count = 0
            sport_odds = 0
            for row in rows[:100]:
                if not isinstance(row, dict):
                    continue
                event, event_odds = normalize_legacy_row(
                    row, sport_name, stamp, bets_model, bets_model_group
                )
                if event is None:
                    continue
                event["sport"] = sport_key
                events.append(event)
                sport_count += 1
                sport_odds += len(event_odds)
                for odd in event_odds:
                    odds[odd["id"]] = odd
            details.append(f"{sport_name}: {sport_count} matchs")
        except urllib.error.HTTPError as exc:
            errors.append(f"{sport_name}: {_diagnostic(exc)}")
            if exc.code in (400, 403, 404, 429, 503):
                break
        except Exception as exc:
            errors.append(f"{sport_name}: {_diagnostic(exc)}")
    provider["count"] = len(events)
    provider["oddsCount"] = len(odds)
    provider["state"] = "ok" if events else ("error" if errors else "limited")
    provider["detail"] = (
        "Flux public Get1x2_VZip (horizon étendu): "
        + (", ".join(details) if details else "aucun événement reconnu")
        + f"; {len(events)} rencontres et {len(odds)} cotes normalisées."
        + ((" Erreurs: " + ", ".join(errors)) if errors else "")
    )
    return events, list(odds.values()), provider


def fetch_authorized_events(stamp: str) -> tuple[list[dict], list[dict], list[dict]]:
    """Read both public sports feeds and retain normalized fixture and odds fields only."""
    bets_model, bets_model_group = load_bet_name_maps()
    prematch, prematch_odds, prematch_provider = _fetch_one_feed("prematch", PREMATCH_FEED_URL, stamp, bets_model, bets_model_group)
    live, live_odds, live_provider = _fetch_one_feed("live", LIVE_FEED_URL, stamp, bets_model, bets_model_group)
    weekly, weekly_odds, weekly_provider = fetch_legacy_week(stamp, bets_model, bets_model_group)

    # Merge duplicate events while preserving both public-feed identifiers.
    merged: dict[tuple[str, str, str, str, str], dict] = {}
    for event in prematch + live + weekly:
        key = (
            event["sport"], event["competition"],
            event["home"].casefold(), event["away"].casefold(),
            event["startsAt"][:10],
        )
        previous = merged.get(key)
        if previous is None:
            merged[key] = event
            continue
        previous_ids = dict(previous.get("sourceIds", {}))
        new_ids = dict(event.get("sourceIds", {}))
        if previous_ids.get("1xbet") and new_ids.get("1xbet") and previous_ids["1xbet"] != new_ids["1xbet"]:
            previous_ids["1xbetV3"] = previous_ids["1xbet"]
        previous_ids.update(new_ids)
        previous["sourceIds"] = previous_ids
        previous["sources"] = sorted(set(previous.get("sources", [])) | set(event.get("sources", [])))
        if event.get("status") == "live" or (
            event.get("status") == "finished" and previous.get("status") != "live"
        ):
            event["sourceIds"] = previous_ids
            event["sources"] = previous["sources"]
            merged[key] = event
    odds = {row["id"]: row for row in prematch_odds + live_odds + weekly_odds}
    return list(merged.values()), [prematch_provider, live_provider, weekly_provider], list(odds.values())
