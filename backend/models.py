from datetime import datetime, timezone

from sqlalchemy import CheckConstraint, DateTime, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import JSON

from backend.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Competition(Base):
    __tablename__ = "competitions"
    __table_args__ = (UniqueConstraint("sport", "source", "source_competition_id", name="uq_competition_source"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sport: Mapped[str] = mapped_column(String(24), index=True)
    name: Mapped[str] = mapped_column(String(180))
    country: Mapped[str | None] = mapped_column(String(100), nullable=True)
    season: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source: Mapped[str] = mapped_column(String(60))
    source_competition_id: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class Competitor(Base):
    __tablename__ = "competitors"
    __table_args__ = (UniqueConstraint("sport", "source", "source_competitor_id", name="uq_competitor_source"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sport: Mapped[str] = mapped_column(String(24), index=True)
    kind: Mapped[str] = mapped_column(String(16))  # team or athlete
    name: Mapped[str] = mapped_column(String(180))
    country: Mapped[str | None] = mapped_column(String(100), nullable=True)
    source: Mapped[str] = mapped_column(String(60))
    source_competitor_id: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class SportEvent(Base):
    __tablename__ = "sport_events"
    __table_args__ = (
        UniqueConstraint("source", "source_event_id", name="uq_event_source"),
        Index("ix_event_sport_start", "sport", "starts_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sport: Mapped[str] = mapped_column(String(24), index=True)
    competition_id: Mapped[int | None] = mapped_column(ForeignKey("competitions.id"), nullable=True)
    home_competitor_id: Mapped[int | None] = mapped_column(ForeignKey("competitors.id"), nullable=True)
    away_competitor_id: Mapped[int | None] = mapped_column(ForeignKey("competitors.id"), nullable=True)
    home_name: Mapped[str] = mapped_column(String(180))
    away_name: Mapped[str] = mapped_column(String(180))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    status: Mapped[str] = mapped_column(String(24), default="scheduled", index=True)
    home_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    away_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    source: Mapped[str] = mapped_column(String(60))
    source_event_id: Mapped[str] = mapped_column(String(120))
    raw_payload: Mapped[dict] = mapped_column(JSON, default=dict)
    collected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    predictions: Mapped[list["Prediction"]] = relationship(back_populates="event")


class Prediction(Base):
    __tablename__ = "predictions"
    __table_args__ = (
        CheckConstraint("probability >= 0 AND probability <= 1", name="ck_prediction_probability"),
        Index("ix_prediction_created", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("sport_events.id"), index=True)
    market: Mapped[str] = mapped_column(String(60))
    selection: Mapped[str] = mapped_column(String(120))
    probability: Mapped[float] = mapped_column(Float)
    confidence: Mapped[str] = mapped_column(String(20))
    rationale: Mapped[str] = mapped_column(Text, default="")
    model_version: Mapped[str] = mapped_column(String(60))
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    settled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    event: Mapped[SportEvent] = relationship(back_populates="predictions")
