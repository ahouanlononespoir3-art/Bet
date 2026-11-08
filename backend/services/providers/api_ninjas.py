"""API Ninjas provider for current-season football fixtures and results.

The free plan exposes current-season schedules and final results for supported
competitions. Live scores/minute are intentionally not used.
"""
from datetime import datetime
from typing import Any

import httpx

from backend.schemas import NormalizedEvent
from backend.settings import settings
from backend.services.providers.base import SportsDataProvider


LEAGUE_NAMES = {
    "epl": "Premier League",
    "laliga": "La Liga",
    "bundesliga": "Bundesliga",
    "seriea": "Serie A",
    "ligue1": "Ligue 1",
    "ucl": "Ligue des champions",
    "uel": "Ligue Europa",
    "mls": "Major League Soccer",
}


class ApiNinjasFootballProvider(SportsDataProvider):
    name = "api-ninjas"

    def __init__(self) -> None:
        self.api_key = settings.football_api_ninjas_key.strip()
        self.base_url = settings.api_ninjas_base_url.rstrip("/")

    def is_configured(self) -> bool:
        return bool(self.api_key)

    def supported_sports(self) -> list[str]:
        return ["football"]

    @staticmethod
    def configured_leagues() -> list[str]:
        leagues = [
            item.strip().lower()
            for item in settings.football_api_ninjas_leagues.split(",")
            if item.strip()
        ]
        invalid = sorted(set(leagues) - set(LEAGUE_NAMES))
        if invalid:
            raise ValueError(
                "Compétition(s) API Ninjas non reconnue(s) : "
                + ", ".join(invalid)
                + ". Valeurs prises en charge par cette configuration : "
                + ", ".join(LEAGUE_NAMES)
            )
        return list(dict.fromkeys(leagues))

    @staticmethod
    def _normalize_match(item: dict[str, Any], league_code: str) -> NormalizedEvent | None:
        home = item.get("home_team") or {}
        away = item.get("away_team") or {}
        kickoff = item.get("start_time")
        game_id = item.get("game_id")
        if not kickoff or not game_id or not home.get("name") or not away.get("name"):
            return None

        starts_at = datetime.fromisoformat(str(kickoff).replace("Z", "+00:00"))
        source_status = str(item.get("status") or "scheduled").lower()
        is_finished = source_status == "final"
        status = "finished" if is_finished else (
            "cancelled" if source_status in {"postponed", "canceled"} else "scheduled"
        )
        home_score = item.get("home_score") if is_finished else None
        away_score = item.get("away_score") if is_finished else None
        if is_finished and (home_score is None or away_score is None):
            # Never treat an incomplete final response as a valid result.
            status = "scheduled"
            home_score = away_score = None

        season = item.get("season")
        league_name = LEAGUE_NAMES.get(league_code, league_code.upper())
        raw = {
            "league": {
                "id": league_code,
                "name": league_name,
                "season": season,
                "country": None,
            },
            "provider_payload": item,
        }
        return NormalizedEvent(
            sport="football",
            home_name=str(home["name"])[:180],
            away_name=str(away["name"])[:180],
            starts_at=starts_at,
            source="api-ninjas",
            source_event_id=str(game_id)[:120],
            competition_name=league_name,
            status=status,
            home_score=float(home_score) if home_score is not None else None,
            away_score=float(away_score) if away_score is not None else None,
            raw_payload=raw,
        )

    async def fetch_events(self, sport: str) -> list[NormalizedEvent]:
        if sport != "football":
            raise ValueError("API Ninjas ne fournit ici que les données de football.")
        if not self.is_configured():
            raise RuntimeError("Clé FOOTBALL_API_NINJAS_KEY absente dans backend/.env.")
        leagues = self.configured_leagues()
        if not leagues:
            raise RuntimeError("Aucune compétition API Ninjas configurée.")

        headers = {"X-Api-Key": self.api_key}
        timeout = httpx.Timeout(30.0, connect=10.0)
        events: list[NormalizedEvent] = []
        async with httpx.AsyncClient(headers=headers, timeout=timeout) as client:
            for league in leagues:
                offset = 0
                while True:
                    response = await client.get(
                        f"{self.base_url}/v1/soccermatches",
                        params={"league": league, "offset": offset},
                    )
                    response.raise_for_status()
                    payload = response.json()
                    if not isinstance(payload, list):
                        raise RuntimeError(
                            f"Réponse API Ninjas inattendue pour la compétition {league}."
                        )
                    for item in payload:
                        if isinstance(item, dict):
                            event = self._normalize_match(item, league)
                            if event is not None:
                                events.append(event)
                    # The documented default page size is 50. Stop on a short page.
                    if len(payload) < 50:
                        break
                    offset += len(payload)
        return events
