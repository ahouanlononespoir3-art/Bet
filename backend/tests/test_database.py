from datetime import datetime, timezone

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from backend.database import Base
from backend.models import Prediction, SportEvent
from backend.repositories.events import upsert_event
from backend.schemas import NormalizedEvent


def make_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    return Session(engine)


def test_event_upsert_updates_existing_source_record():
    with make_session() as db:
        first = NormalizedEvent(
            sport="football",
            home_name="Team A",
            away_name="Team B",
            starts_at=datetime(2026, 11, 10, 18, 0, tzinfo=timezone.utc),
            source="test",
            source_event_id="fixture-1",
        )
        saved = upsert_event(db, first)
        db.commit()
        original_id = saved.id

        updated = first.model_copy(update={"home_score": 2, "status": "finished"})
        saved_again = upsert_event(db, updated)
        db.commit()

        assert saved_again.id == original_id
        assert saved_again.home_score == 2
        assert saved_again.status == "finished"
        assert len(list(db.scalars(select(SportEvent)))) == 1


def test_prediction_probability_constraint_rejects_invalid_value():
    with make_session() as db:
        event = SportEvent(
            sport="football",
            home_name="Team A",
            away_name="Team B",
            starts_at=datetime(2026, 11, 10, 18, 0, tzinfo=timezone.utc),
            status="scheduled",
            source="test",
            source_event_id="fixture-2",
        )
        db.add(event)
        db.commit()
        db.add(Prediction(
            event_id=event.id,
            market="1X2",
            selection="home",
            probability=1.5,
            confidence="high",
            model_version="test",
        ))
        try:
            db.commit()
        except Exception:
            db.rollback()
        else:
            raise AssertionError("Une probabilité supérieure à 1 doit être rejetée.")
