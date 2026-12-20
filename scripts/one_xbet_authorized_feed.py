"""Authorized 1xBet sports feed importer for fixtures and normalized decimal odds."""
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
FEED_MAX_EVENTS = max(1, min(20, int(os.getenv("ONE_XBET_FEED_COUNT", "20"))))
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
}
STAT_ALLOWLIST = {
    "xg", "attaques", "attaques dangereuses", "possession %",
    "tirs cadrés", "tirs non cadrés", "corner", "corners",
    "cartons jaunes", "red card", "carton rouge", "penalty",
    "arrêts", "saves", "key passes", "passing accuracy %",
    "crosses", "fautes", "offsides",
}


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



def _market_label(value: Any) -> str:
    if isinstance(value, dict):
        for key in ("name", "nameEng", "title", "label", "default"):
            if value.get(key):
                return _clean(value[key])[:120]
    return _clean(value)[:120]



def _structure_only(value: Any, depth: int = 0) -> Any:
    """Describe market JSON keys and container sizes without exposing scalar values."""
    if depth >= 7:
        return type(value).__name__
    if isinstance(value, dict):
        return {str(key)[:60]: _structure_only(child, depth + 1)
                for key, child in list(value.items())[:18]}
    if isinstance(value, list):
        return {"type": "list", "length": len(value),
                "sample": _structure_only(value[0], depth + 1) if value else None}
    return type(value).__name__


def _decimal_price(selection: dict) -> float | None:
    for key in ("odds", "price", "coefficient", "decimalOdds", "odd", "value"):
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


def normalize_odds(event: dict, stamp: str) -> list[dict]:
    """Extract only clearly labelled decimal prices from event odds groups."""
    groups = []
    for key in ("eventGroups", "centralBlockEventGroups"):
        value = event.get(key)
        if isinstance(value, list):
            groups.extend(value)
    event_id = _clean(event.get("id"))
    if not event_id:
        return []
    output: dict[str, dict] = {}
    def walk(node: Any, market: str, line: Any = None, depth: int = 0):
        if depth > 8:
            return
        if isinstance(node, list):
            for child in node[:500]:
                walk(child, market, line, depth + 1)
            return
        if not isinstance(node, dict):
            return
        next_market = market
        for key in ("marketName", "market", "nameEng", "name", "title", "caption"):
            candidate = node.get(key)
            if isinstance(candidate, str) and candidate.strip() and not any(
                k in node for k in ("odds", "price", "coefficient", "decimalOdds", "odd", "value")
            ):
                next_market = candidate.strip()[:120]
                break
        next_line = node.get("line", node.get("handicap", node.get("total", line)))
        price = _decimal_price(node)
        selection = ""
        for key in ("selection", "outcome", "label", "shortName", "name", "nameEng", "title"):
            candidate = node.get(key)
            if isinstance(candidate, str) and candidate.strip():
                selection = candidate.strip()[:120]
                break
        if price is not None and selection and market:
            updated = _utc_timestamp(node.get("updatedAt")) or stamp
            ident = hashlib.sha256(f"{event_id}|{market}|{selection}|{next_line}|{price}".encode()).hexdigest()[:24]
            output[ident] = {
                "id": ident, "eventId": event_id, "sourceEventId": event_id,
                "marketId": _clean(node.get("marketId") or node.get("typeId") or ""),
                "market": market[:120], "selectionId": _clean(node.get("selectionId") or node.get("id") or ""), "selection": selection,
                "line": _clean(next_line) if next_line is not None else None,
                "odds": price, "status": _clean(node.get("status") or "active")[:40],
                "updatedAt": updated, "source": "1xbet",
            }
        for child in node.values():
            if isinstance(child, (dict, list)):
                walk(child, next_market, next_line, depth + 1)
    for group in groups:
        if isinstance(group, dict):
            label = _market_label(group.get("marketName") or group.get("name") or group.get("title") or group.get("market"))
            if label:
                walk(group, label, group.get("line"))
    return list(output.values())[:5000]


def _fetch_one_feed(feed_name: str, url: str, stamp: str) -> tuple[list[dict], list[dict], dict]:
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
        odds = [odd for row in rows[:500] if isinstance(row, dict) for odd in normalize_odds(row, stamp)]
        market_shape = {}
        if rows and isinstance(rows[0], dict):
            for key in ("eventGroups", "centralBlockEventGroups"):
                if key in rows[0]:
                    market_shape[key] = _structure_only(rows[0][key])
        shape_text = json.dumps(market_shape, ensure_ascii=False, separators=(",", ":"))[:2400]
        provider.update({
            "count": len(events),
            "state": "ok" if events else "limited",
            "detail": (
                f"Flux {feed_name} lu; {len(events)} rencontres normalisées et "
                f"{len(odds)} cotes reconnues (limite demandée: {FEED_MAX_EVENTS}). "
                f"Structure marchés (clés/types seulement): {shape_text}"
            ),
        })
        provider["oddsCount"] = len(odds)
        return events, odds, provider
    except urllib.error.HTTPError as exc:
        state = "limited" if exc.code in (403, 429, 503) else "error"
        provider.update({"state": state, "detail": f"Flux {feed_name} indisponible (HTTP {exc.code}); aucune tentative de contournement."})
    except Exception as exc:
        provider.update({"state": "error", "detail": f"Flux {feed_name} non importé ({type(exc).__name__}); aucune donnée brute journalisée."})
    return [], [], provider


def fetch_authorized_events(stamp: str) -> tuple[list[dict], list[dict], list[dict]]:
    """Read both public sports feeds and retain normalized fixture and odds fields only."""
    prematch, prematch_odds, prematch_provider = _fetch_one_feed("prematch", PREMATCH_FEED_URL, stamp)
    live, live_odds, live_provider = _fetch_one_feed("live", LIVE_FEED_URL, stamp)

    # Merge duplicate events from both feeds. Live status, score and statistics take precedence.
    merged: dict[tuple[str, str, str, str], dict] = {}
    for event in prematch + live:
        key = (
            event["sport"], event["competition"],
            event["home"].casefold(), event["away"].casefold(),
        )
        previous = merged.get(key)
        if previous is None or event.get("status") == "live" or (
            event.get("status") == "finished" and previous.get("status") != "live"
        ):
            merged[key] = event
        elif previous:
            sources = set(previous.get("sources", [])) | set(event.get("sources", []))
            previous["sources"] = sorted(sources)
    odds = {row["id"]: row for row in prematch_odds + live_odds}
    return list(merged.values()), [prematch_provider, live_provider], list(odds.values())
