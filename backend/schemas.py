from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


Sport = Literal["football", "tennis", "basketball", "baseball"]


class NormalizedEvent(BaseModel):
    sport: Sport
    home_name: str = Field(min_length=1, max_length=180)
    away_name: str = Field(min_length=1, max_length=180)
    starts_at: datetime
    source: str = Field(min_length=1, max_length=60)
    source_event_id: str = Field(min_length=1, max_length=120)
    competition_name: str | None = Field(default=None, max_length=180)
    status: str = Field(default="scheduled", max_length=24)
    home_score: float | None = None
    away_score: float | None = None
    raw_payload: dict = Field(default_factory=dict)


class ProviderHealth(BaseModel):
    provider: str
    configured: bool
    sports: list[Sport]
    note: str
