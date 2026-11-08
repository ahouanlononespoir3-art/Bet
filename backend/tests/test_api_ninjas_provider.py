from backend.services.providers.api_ninjas import ApiNinjasFootballProvider


def test_normalize_finished_current_season_match():
    event = ApiNinjasFootballProvider._normalize_match(
        {
            "game_id": "epl-2026-test-match",
            "start_time": "2026-11-08T16:30:00Z",
            "status": "final",
            "season": 2026,
            "home_team": {"name": "Arsenal"},
            "away_team": {"name": "Chelsea"},
            "home_score": 2,
            "away_score": 1,
        },
        "epl",
    )

    assert event is not None
    assert event.source == "api-ninjas"
    assert event.source_event_id == "epl-2026-test-match"
    assert event.status == "finished"
    assert event.home_score == 2
    assert event.away_score == 1
    assert event.raw_payload["league"]["season"] == 2026


def test_normalize_live_match_does_not_use_live_score_on_free_plan():
    event = ApiNinjasFootballProvider._normalize_match(
        {
            "game_id": "epl-2026-live-match",
            "start_time": "2026-11-09T16:30:00Z",
            "status": "in_progress",
            "home_team": {"name": "Arsenal"},
            "away_team": {"name": "Chelsea"},
            "home_score": 1,
            "away_score": 0,
        },
        "epl",
    )

    assert event is not None
    assert event.status == "scheduled"
    assert event.home_score is None
    assert event.away_score is None


def test_normalize_match_without_final_score_does_not_mark_finished():
    event = ApiNinjasFootballProvider._normalize_match(
        {
            "game_id": "epl-2026-incomplete",
            "start_time": "2026-11-08T16:30:00Z",
            "status": "final",
            "home_team": {"name": "Arsenal"},
            "away_team": {"name": "Chelsea"},
            "home_score": None,
            "away_score": None,
        },
        "epl",
    )

    assert event is not None
    assert event.status == "scheduled"
    assert event.home_score is None
