"""API-Football (API-Sports) provider. Fetches historical/season fixtures without odds."""
from datetime import datetime, timezone
from typing import Any

import httpx

from backend.schemas import NormalizedEvent
from backend.settings import settings
from backend.services.providers.base import SportsDataProvider


class ApiFootballProvider(SportsDataProvider):
    name = "api-football"

    def __init__(self) -> None:
        self.api_key = settings.api_football_key.strip()
        self.base_url = settings.api_football_base_url.rstrip("/")

    def is_configured(self) -> bool:
        return bool(self.api_key)

    def supported_sports(self) -> list[str]:
        return ["football"]

    @staticmethod
    def configured_leagues() -> list[tuple[int, int]]:
        """Read LEAGUE_ID:SEASON pairs, e.g. 39:2024,61:2024."""
        entries: list[tuple[int, int]] = []
        for item in settings.football_import_leagues.split(","):
            item = item.strip()
            if not item:
                continue
            try:
                league, season = item.split(":", maxsplit=1)
                league_id, season_year = int(league), int(season)
            except (ValueError, TypeError) as exc:
                raise ValueError(
                    f"Configuration de ligue invalide '{item}'. Format attendu : ID:SAISON."
                ) from exc
            if league_id <= 0 or not 1900 <= season_year <= 2100:
                raise ValueError(f"Identifiants de ligue/saison invalides : '{item}'.")
            entries.append((league_id, season_year))
        return entries

    async def _get_fixtures(
        self, client: httpx.AsyncClient, league_id: int, season: int
    ) -> list[dict[str, Any]]:
        response = await client.get(
            f"{self.base_url}/fixtures",
            params={"league": league_id, "season": season},
        )
        response.raise_for_status()
        payload = response.json()
        errors = payload.get("errors")
        if errors:
            raise RuntimeError(f"API-Football (ligue {league_id}, saison {season}) : {errors}")
        return payload.get("response", [])

    async def fetch_events(self, sport: str) -> list[NormalizedEvent]:
        if sport != "football":
            raise ValueError("API-Football ne fournit ici que les données de football.")
        if not self.is_configured():
            raise RuntimeError("Clé API_FOOTBALL_KEY absente dans backend/.env.")
        leagues = self.configured_leagues()
        if not leagues:
            raise RuntimeError(
                "Aucune ligue configurée. Définir FOOTBALL_IMPORT_LEAGUES, par exemple 39:2024."
            )

        headers = {"x-apisports-key": self.api_key}
        timeout = httpx.Timeout(30.0, connect=10.0)
        normalized: list[NormalizedEvent] = []
        async with httpx.AsyncClient(headers=headers, timeout=timeout) as client:
            for league_id, season in leagues:
                fixtures = await self._get_fixtures(client, league_id, season)
                for item in fixtures:
                    fixture = item.get("fixture") or {}
                    teams = item.get("teams") or {}
                    goals = item.get("goals") or {}
                    home = teams.get("home") or {}
                    away = teams.get("away") or {}
                    kickoff = fixture.get("date")
                    if not kickoff or not home.get("name") or not away.get("name"):
                        continue

                    status_info = fixture.get("status") or {}
                    status_short = str(status_info.get("short") or "NS").upper()
                    is_finished = status_short in {"FT", "AET", "PEN"}
                    fulltime = (item.get("score") or {}).get("fulltime") or {}
                    home_score = goals.get("home") if is_finished else None
                    away_score = goals.get("away") if is_finished else None
                    if is_finished and (home_score is None or away_score is None):
                        continue

                    competition = item.get("league") or {}
                    normalized.append(
                        NormalizedEvent(
                            sport="football",
                            home_name=str(home["name"])[:180],
                            away_name=str(away["name"])[:180],
                            starts_at=datetime.fromisoformat(kickoff.replace("Z", "+00:00")),
                            source=self.name,
                            source_event_id=str(fixture.get("id")),
                            competition_name=competition.get("name"),
                            status="finished" if is_finished else (
                                "cancelled" if status_short in {"CANC", "ABD", "PST", "WO"} else "scheduled"
                            ),
                            home_score=float(home_score) if home_score is not None else None,
                            away_score=float(away_score) if away_score is not None else None,
                            raw_payload=item,
                        )
                    )
        return normalized
