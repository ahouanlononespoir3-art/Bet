from datetime import datetime, timedelta, timezone

from backend.database import Base
from backend.models import SportEvent
from backend.services.prediction_engine import analyze_football_event
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool


def make_db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return Session(engine)


def add_event(db, sport, home, away, days_ago, home_score=None, away_score=None, status="scheduled"):
    event = SportEvent(
        sport=sport,
        home_name=home,
        away_name=away,
        starts_at=datetime.now(timezone.utc) - timedelta(days=days_ago),
        status=status,
        home_score=home_score,
        away_score=away_score,
        source="test",
        source_event_id=f"{sport}-{home}-{away}-{days_ago}",
    )
    db.add(event)
    db.flush()
    return event


def test_engine_abstains_when_history_is_insufficient():
    with make_db() as db:
        upcoming = add_event(db, "football", "Alpha", "Beta", -1)
        result = analyze_football_event(db, upcoming)
        assert result["publishable"] is False
        assert result["recommendations"] == []
        assert "Historique insuffisant" in result["reason"]


def test_engine_returns_valid_probabilities_with_sufficient_history():
    with make_db() as db:
        for index in range(30):
            add_event(
                db,
                "football",
                "Alpha" if index % 2 == 0 else "Gamma",
                "Beta" if index % 2 == 0 else "Delta",
                40 - index,
                2 if index % 3 else 1,
                0 if index % 3 else 1,
                "finished",
            )
        upcoming = add_event(db, "football", "Alpha", "Beta", -1)
        result = analyze_football_event(db, upcoming)
        assert result["sample"]["historical_matches"] == 30
        assert result["sample"]["home_team_matches"] == 15
        assert result["sample"]["away_team_matches"] == 15
        assert result["sample"]["head_to_head_matches"] == 5
        assert result["head_to_head"]["used_in_estimation"] is True
        assert len(result["recent_form"]["home_team"]["matches"]) == 10
        assert result["recent_form"]["home_team"]["matches"][0]["opponent"]
        assert result["head_to_head"]["matches"][0]["score"]
        for pick in result["recommendations"]:
            assert 0.62 <= pick["probability"] <= 1.0
            assert pick["model_version"] if "model_version" in pick else result["model_version"]


def test_engine_does_not_apply_football_model_to_other_sports():
    with make_db() as db:
        upcoming = add_event(db, "tennis", "Player A", "Player B", -1)
        result = analyze_football_event(db, upcoming)
        assert result["publishable"] is False
        assert result["recommendations"] == []
