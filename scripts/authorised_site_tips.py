"""Conservative public-page adapters for explicitly authorised prediction publishers.

Only public HTML is requested. No login, private endpoint, proxy, CAPTCHA bypass,
or browser fingerprint evasion is used. Unrecognised markup is skipped rather than guessed.
"""
from __future__ import annotations

import datetime as dt
import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from html.parser import HTMLParser

UTC = dt.timezone.utc
_ROBOTS: dict[str, urllib.robotparser.RobotFileParser] = {}
SOURCES = {
    "sportytrader": {
        "name": "SportyTrader",
        "listing": "https://www.sportytrader.com/pronostics/",
        "host": "www.sportytrader.com",
    },
    "ruedesjoueurs": {
        "name": "Rue des Joueurs",
        "listing": "https://www.ruedesjoueurs.com/component/content/category/408-football.html",
        "host": "www.ruedesjoueurs.com",
    },
    "forebet": {
        "name": "Forebet",
        "listing": "https://www.forebet.com/football-predictions?lang=en",
        "host": "www.forebet.com",
    },
}
MONTHS = {
    "janvier": 1, "jan": 1, "février": 2, "fevrier": 2, "févr.": 2,
    "mars": 3, "avril": 4, "avr": 4, "mai": 5, "juin": 6, "juillet": 7,
    "août": 8, "aout": 8, "septembre": 9, "sept": 9, "octobre": 10,
    "novembre": 11, "décembre": 12, "decembre": 12,
}


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.text = []
        self.links = []
        self._link = None
        self.meta = {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag.lower() == "a":
            self._link = [attrs.get("href", ""), []]
        if tag.lower() == "meta":
            key = attrs.get("property") or attrs.get("name")
            if key and attrs.get("content"):
                self.meta[key.lower()] = attrs["content"]

    def handle_data(self, data):
        value = " ".join(data.split())
        if value:
            self.text.append(value)
            if self._link is not None:
                self._link[1].append(value)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._link is not None:
            self.links.append((self._link[0], " ".join(self._link[1])))
            self._link = None


def _get(url: str, host: str) -> str:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != host:
        raise ValueError("URL externe non autorisée pour cet adaptateur.")
    robots = _ROBOTS.get(host)
    if robots is None:
        robots = urllib.robotparser.RobotFileParser()
        robots.set_url(f"https://{host}/robots.txt")
        try:
            robots.read()
        except urllib.error.URLError:
            raise PermissionError("robots.txt indisponible; collecte suspendue.")
        _ROBOTS[host] = robots
    if not robots.can_fetch("MONEY-Sports/1.0", url):
        raise PermissionError("Accès non autorisé par robots.txt.")
    request = urllib.request.Request(url, headers={
        "User-Agent": "MONEY-Sports/1.0 (authorised public prediction collection)",
        "Accept": "text/html,application/xhtml+xml",
    })
    with urllib.request.urlopen(request, timeout=15) as response:
        raw = response.read(2_000_001)
    if len(raw) > 2_000_000:
        raise ValueError("Page trop volumineuse.")
    return raw.decode("utf-8", "replace")


def _date(text: str, now: dt.datetime) -> str | None:
    iso = re.search(r"(?<!\d)(20\d{2})[-/](\d{1,2})[-/](\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?", text)
    if iso:
        y, m, d = map(int, iso.group(1, 2, 3))
        hh, mm = int(iso.group(4) or 12), int(iso.group(5) or 0)
        try:
            return dt.datetime(y, m, d, hh, mm, tzinfo=UTC).isoformat().replace("+00:00", "Z")
        except ValueError:
            return None
    fr = re.search(r"(\d{1,2})\s+([A-Za-zÀ-ÿ.]+)\s+(20\d{2})(?:[, ]+(?:à\s*)?(\d{1,2}):(\d{2}))?", text, re.I)
    if not fr:
        return None
    month = MONTHS.get(fr.group(2).lower())
    if not month:
        return None
    try:
        return dt.datetime(int(fr.group(3)), month, int(fr.group(1)),
                           int(fr.group(4) or 12), int(fr.group(5) or 0),
                           tzinfo=UTC).isoformat().replace("+00:00", "Z")
    except ValueError:
        return None


def _teams(text: str) -> tuple[str, str] | None:
    title = re.sub(r"^.*?pronostic(?:s)?\s+", "", text, flags=re.I)
    title = re.sub(r"\s*[-–|].*$", "", title).strip()
    for sep in (" - ", " vs ", " vs. ", " / "):
        if sep in title.lower():
            parts = re.split(re.escape(sep), title, maxsplit=1, flags=re.I)
            if len(parts) == 2 and all(len(x.strip()) > 1 for x in parts):
                return parts[0].strip(), parts[1].strip()
    return None


def _pick(text: str) -> str | None:
    # Select only explicit editorial pick labels; never infer a pick from article prose.
    patterns = [
        r"(?:Le pronostic\s*:?|Notre pronostic\s*:?|Pronostic de la rédaction\s*:?)\s*([^.!?]{4,180})",
        r"(?:Prediction\s*:?|Our prediction\s*:?)\s*([^.!?]{4,180})",
    ]
    for pattern in patterns:
        match = re.search(pattern, text, re.I)
        if match:
            value = re.sub(r"\s+", " ", match.group(1)).strip(" .:-")
            if value and not value.lower().startswith(("pariez", "bonus", "en savoir")):
                return value[:180]
    return None


def _candidate_links(source: str, page: Page, base: str) -> list[str]:
    result = []
    for href, label in page.links:
        url = urllib.parse.urljoin(base, html.unescape(href))
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme != "https" or parsed.hostname != SOURCES[source]["host"]:
            continue
        path = parsed.path.lower()
        if source == "sportytrader" and re.match(r"^/pronostics/[^/]+-\d+/?$", path):
            result.append(url)
        elif source == "ruedesjoueurs" and re.match(r"^/pronostic/[^/]+-\d+\.html$", path):
            result.append(url)
        elif source == "forebet" and ("match" in path or "prediction" in path):
            result.append(url)
    return list(dict.fromkeys(result))[:15]


def _extract(source: str, url: str, page_html: str, now: dt.datetime, events: list[dict]) -> dict | None:
    page = Page()
    page.feed(page_html)
    text = " ".join(page.text)
    # The detail-page title is the most reliable source of team names.
    title = page.meta.get("og:title") or " ".join(page.text[:30])
    starts = _date(text[:3500], now)
    if not starts:
        return None
    # Match visible team names against known fixtures; ambiguous matches are skipped.
    from external_tips import _match_tip
    matched_events = []
    haystack = " " + re.sub(r"[^a-z0-9]+", " ", text.lower()) + " "
    for event in events:
        if event.get("sport") != "football":
            continue
        home = re.sub(r"[^a-z0-9]+", " ", event.get("home", "").lower()).strip()
        away = re.sub(r"[^a-z0-9]+", " ", event.get("away", "").lower()).strip()
        if home and away and f" {home} " in haystack and f" {away} " in haystack:
            probe = {"sport": "football", "home": event["home"], "away": event["away"], "startsAt": starts}
            if _match_tip(probe, [event])[0] is not None:
                matched_events.append(event)
    if len(matched_events) != 1:
        return None
    teams = (matched_events[0]["home"], matched_events[0]["away"])
    pick = _pick(text)
    if not pick:
        return None
    pick = re.split(r"\b(?:PARIEZ MAINTENANT|BONUS OFFERT|EN DÉTAILS)\b", pick, flags=re.I)[0].strip()
    if not pick:
        return None
    # Keep the original editorial wording as a distinct external market. MONEY's
    # normaliser may classify it later; do not fabricate a selection or probability.
    return {
        "sport": "football",
        "home": teams[0],
        "away": teams[1],
        "startsAt": starts,
        "source": SOURCES[source]["name"],
        "market": "external_text",
        "selection": pick,
        "label": pick,
        "probability": None,
        "publishedAt": page.meta.get("article:published_time", ""),
        "url": url,
    }


def collect_authorised_site_tips(events: list[dict], stamp: str) -> tuple[list[dict], list[dict]]:
    now = dt.datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    tips, statuses = [], []
    for source, config in SOURCES.items():
        count = 0
        try:
            listing_html = _get(config["listing"], config["host"])
            listing = Page()
            listing.feed(listing_html)
            urls = _candidate_links(source, listing, config["listing"])
            parsed_rows = []
            for url in urls:
                try:
                    row = _extract(source, url, _get(url, config["host"]), now, events)
                    if row:
                        parsed_rows.append(row)
                    time.sleep(2.0)
                except (urllib.error.URLError, TimeoutError, ValueError, PermissionError):
                    continue
            # Reuse the canonical fixture matcher; unmatched and ambiguous pages are discarded.
            from external_tips import _match_tip
            for row in parsed_rows:
                matched = _match_tip(row, events)
                if matched[0] is None:
                    continue
                event, reversed_teams = matched
                if reversed_teams:
                    row["home"], row["away"] = row["away"], row["home"]
                row["eventId"] = event["id"]
                # Store the canonical fixture kickoff (UTC), not the publisher local time.
                if event.get("startsAt"):
                    row["startsAt"] = event["startsAt"]
                if not row.get("publishedAt"):
                    row["publishedAt"] = None
                tips.append(row)
                count += 1
            statuses.append({
                "id": f"external-site-{source}", "name": config["name"],
                "url": config["listing"], "count": count, "state": "ok",
                "checkedAt": stamp,
                "detail": f"{len(urls)} page(s) candidate(s), {count} pronostic(s) apparié(s).",
            })
        except Exception as exc:
            statuses.append({
                "id": f"external-site-{source}", "name": config["name"],
                "url": config["listing"], "count": 0, "state": "error",
                "checkedAt": stamp,
                "detail": f"Collecte suspendue ({type(exc).__name__}).",
            })
    return tips, statuses
