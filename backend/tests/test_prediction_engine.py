from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from backend.database import Base
from backend.models import SportEvent
from backend.services.prediction_engine import analyze_football_event


def make_db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    return Session(engine)


def add_event(
    db, sport, home, away, days_ago, home_score=None, away_score=None, status="scheduled"
):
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


def populate_history(db):
    for index in range(30):
        add_event(
            db,
            "football",
            "Alpha" if index % 2 == 0 else "Gamma",
            "Beta" if index % 2 == 0 else "Delta",
            40 - index,
            2 if index % 3 else 1,
            0 if index % 3 else 1,
            "FT" if index == 0 else "finished",
        )


def test_engine_abstains_when_history_is_insufficient():
    with make_db() as db:
        upcoming = add_event(db, "football", "Alpha", "Beta", -1)
        result = analyze_football_event(db, upcoming)
        assert result["publishable"] is False
        assert result["recommendations"] == []
        assert "Données insuffisantes" in result["reason"]


def test_engine_returns_probabilities_and_full_recent_match_details():
    with make_db() as db:
        populate_history(db)
        upcoming = add_event(db, "football", "Alpha", "Beta", -1)
        result = analyze_football_event(db, upcoming)

        assert result["sample"]["historical_matches"] == 30
        assert result["sample"]["home_team_matches"] == 10
        assert result["sample"]["away_team_matches"] == 10
        assert result["sample"]["head_to_head_matches"] == 5
        assert result["head_to_head"]["used_in_estimation"] is True
        assert len(result["recent_form"]["home_team"]["matches"]) == 10
        assert len(result["recent_form"]["away_team"]["matches"]) == 10

        last_home = result["recent_form"]["home_team"]["last_match"]
        assert last_home["opponent"] == "Beta"
        assert last_home["venue"] in {"domicile", "extérieur"}
        assert last_home["score"]
        assert last_home["goals_for"] >= 0
        assert last_home["goals_against"] >= 0
        assert last_home["result"] in {"victoire", "nul", "défaite"}

        assert result["recent_form"]["home_team"]["goals_for_total"] >= 0
        assert result["recent_form"]["home_team"]["goals_against_total"] >= 0
        assert result["global_history"]["matches"] == 30
        assert result["global_history"]["average_total_goals"] > 0
        assert result["head_to_head"]["matches"][0]["score"]
        assert result["methodology"]["team_window"] == 10

        for pick in result["recommendations"]:
            assert 0.62 <= pick["probability"] <= 1.0


def test_engine_ignores_matches_after_fixture_kickoff():
    with make_db() as db:
        populate_history(db)
        upcoming = add_event(db, "football", "Alpha", "Beta", -1)
        add_event(db, "football", "Alpha", "Beta", -2, 9, 0, "finished")
        result = analyze_football_event(db, upcoming)
        assert result["sample"]["historical_matches"] == 30
        assert result["sample"]["home_team_matches"] == 10


def test_engine_does_not_apply_football_model_to_other_sports():
    with make_db() as db:
        upcoming = add_event(db, "tennis", "Player A", "Player B", -1)
        result = analyze_football_event(db, upcoming)
        assert result["publishable"] is False
        assert result["recommendations"] == []
