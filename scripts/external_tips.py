"""Load structured external tips from approved JSON feeds and match them to fixtures."""
from __future__ import annotations

import datetime as dt
import difflib
import json
import os
import re
import urllib.request
from urllib.parse import urlparse
import unicodedata
from pathlib import Path

UTC = dt.timezone.utc
MAX_FEED_BYTES = 2_000_000
MAX_TIPS_PER_FEED = 2_000
ALIASES = {"man united": "manchester united", "man utd": "manchester united", "man city": "manchester city", "psg": "paris saint germain"}


def _norm(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    value = re.sub(r"[^a-z0-9 ]", " ", value)
    value = re.sub(r"\b(fc|afc|cf|sc|club|the)\b", " ", value)
    value = " ".join(value.split())
    return ALIASES.get(value, value)


def _similar(left: str, right: str) -> bool:
    a, b = _norm(left), _norm(right)
    if not a or not b:
        return False
    return a == b or difflib.SequenceMatcher(None, a, b).ratio() >= 0.88


def _parse_date(value: str) -> dt.datetime | None:
    try:
        parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.replace(tzinfo=UTC) if parsed.tzinfo is None else parsed.astimezone(UTC)
    except (TypeError, ValueError):
        return None


def _load_json(url: str) -> object:
    request = urllib.request.Request(url, headers={
        "User-Agent": "MONEY-Sports/1.0 (external tip feed importer)",
        "Accept": "application/json",
    })
    with urllib.request.urlopen(request, timeout=12) as response:
        raw = response.read(MAX_FEED_BYTES + 1)
    if len(raw) > MAX_FEED_BYTES:
        raise ValueError("Feed JSON trop volumineux (limite 2 Mo).")
    return json.loads(raw.decode("utf-8"))


def _selection(value: str, home: str, away: str, reversed_teams: bool) -> str | None:
    token = _norm(value)
    if token in {"1", "home", "domicile", "v1", "team 1"} or _similar(value, home):
        result = "home"
    elif token in {"x", "draw", "nul", "match nul"}:
        result = "draw"
    elif token in {"2", "away", "exterieur", "v2", "team 2"} or _similar(value, away):
        result = "away"
    else:
        return None
    if reversed_teams and result in {"home", "away"}:
        return "away" if result == "home" else "home"
    return result


def _match_tip(row: dict, events: list[dict]) -> tuple[dict, bool] | tuple[None, bool]:
    sport = str(row.get("sport", "")).strip().lower()
    home, away = str(row.get("home", "")).strip(), str(row.get("away", "")).strip()
    starts = _parse_date(str(row.get("startsAt", row.get("starts_at", ""))))
    if not sport or not home or not away or starts is None:
        return None, False
    candidates = []
    for event in events:
        if event.get("sport") != sport or event.get("status") != "scheduled":
            continue
        event_start = _parse_date(event.get("startsAt", ""))
        if event_start is None or abs((event_start - starts).total_seconds()) > 12 * 3600:
            continue
        direct = _similar(home, event.get("home", "")) and _similar(away, event.get("away", ""))
        reverse = _similar(home, event.get("away", "")) and _similar(away, event.get("home", ""))
        if direct or reverse:
            candidates.append((event, reverse and not direct))
    if len(candidates) != 1:
        return None, False
    return candidates[0]


def load_external_tips(events: list[dict], stamp: str, local_path: str = "data/external-tips.json") -> tuple[list[dict], list[dict]]:
    """Return matched tips and provider status rows; never fails the main fixture collection."""
    feeds: list[tuple[str, object]] = []
    statuses: list[dict] = []
    local = Path(local_path)
    if local.exists():
        try:
            payload = json.loads(local.read_text(encoding="utf-8"))
            feeds.append(("Import manuel MONEY", payload))
        except Exception as exc:
            statuses.append({"id": "external-manual", "name": "Pronostics externes",
                "url": "", "count": 0, "state": "error", "checkedAt": stamp,
                "detail": f"Fichier JSON invalide ({type(exc).__name__})."})
    urls = [x.strip() for x in os.getenv("MONEY_TIPS_JSON_URLS", "").split(",") if x.strip()]
    for index, url in enumerate(urls[:5], start=1):
        try:
            feeds.append((url, _load_json(url)))
            statuses.append({"id": f"external-json-{index}", "name": f"Flux pronostics externe {index}",
                "url": url, "count": 0, "state": "ok", "checkedAt": stamp,
                "detail": "Flux JSON récupéré; appariement en cours."})
        except Exception as exc:
            statuses.append({"id": f"external-json-{index}", "name": f"Flux pronostics externe {index}",
                "url": url, "count": 0, "state": "error", "checkedAt": stamp,
                "detail": f"Flux temporairement indisponible ({type(exc).__name__})."})

    try:
        configured_weights = json.loads(os.getenv("MONEY_TIP_SOURCE_WEIGHTS", "{}"))
        if not isinstance(configured_weights, dict):
            configured_weights = {}
    except ValueError:
        configured_weights = {}

    matched: dict[tuple, dict] = {}
    manual_count = 0
    for source_hint, payload in feeds:
        rows = payload.get("tips", []) if isinstance(payload, dict) else payload
        if not isinstance(rows, list):
            continue
        for row in rows[:MAX_TIPS_PER_FEED]:
            if not isinstance(row, dict):
                continue
            event_and_reverse = _match_tip(row, events)
            if not event_and_reverse or not event_and_reverse[0]:
                continue
            event, reversed_teams = event_and_reverse
            source = str(row.get("source") or source_hint)[:100]
            market_raw = str(row.get("market") or "result").strip().lower()
            market = "result" if market_raw in {"1x2", "winner", "vainqueur", "result", "résultat"} else market_raw
            raw_selection = str(row.get("selection") or row.get("pick") or "").strip()
            selection = _selection(raw_selection, str(row.get("home")), str(row.get("away")), reversed_teams) if market == "result" else raw_selection[:120]
            if not selection:
                continue
            try:
                probability = float(row["probability"]) if row.get("probability") is not None else None
                if probability is not None and probability > 1:
                    probability /= 100
                if probability is not None and not 0 < probability <= 1:
                    probability = None
            except (TypeError, ValueError):
                probability = None
            try:
                weight = float(configured_weights.get(source, row.get("weight", 1)))
            except (TypeError, ValueError):
                weight = 1
            weight = max(0.1, min(2.0, weight))
            source_url = str(row.get("url") or "")[:500]
            if source_url and urlparse(source_url).scheme != "https":
                source_url = ""
            tip = {
                "eventId": event["id"], "source": source, "market": market,
                "selection": selection, "label": str(row.get("label") or raw_selection)[:180],
                "probability": probability, "publishedAt": str(row.get("publishedAt") or row.get("published_at") or "")[:40],
                "url": source_url, "weight": weight,
            }
            key = (tip["eventId"], tip["source"], tip["market"], tip["selection"])
            matched[key] = tip
            manual_count += 1

    tips = list(matched.values())
    manual_state = "ok" if manual_count else "disabled"
    statuses.append({"id": "external-manual", "name": "Pronostics externes — import manuel",
        "url": "", "count": manual_count, "state": manual_state, "checkedAt": stamp,
        "detail": f"{manual_count} pronostic(s) externe(s) apparié(s) aux rencontres. Les flux distants se configurent avec MONEY_TIPS_JSON_URLS."})
    for status in statuses:
        if status["id"].startswith("external-json-") and status["state"] == "ok":
            status["count"] = sum(1 for tip in tips if tip["source"] == status["url"])
    return tips, statuses
