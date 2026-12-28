"""Regression tests for MONEY's chronological neural-training features."""
import importlib.util
import math
from pathlib import Path

MODULE_PATH = Path(__file__).with_name("train_models.py")
SPEC = importlib.util.spec_from_file_location("money_train_models", MODULE_PATH)
TRAINER = importlib.util.module_from_spec(SPEC)
assert SPEC and SPEC.loader
SPEC.loader.exec_module(TRAINER)


def event(event_id, home, away, starts_at, score, sport="football"):
    return {
        "id": event_id,
        "home": home,
        "away": away,
        "startsAt": starts_at,
        "status": "finished",
        "score": score,
        "sport": sport,
        "competition": "league-a",
    }


def test_feature_vector_has_engine_contract_width_and_ignores_future_results():
    fixture = {
        "home": "Alpha",
        "away": "Beta",
        "sport": "football",
        "startsAt": "2026-12-20T18:00:00Z",
    }
    past = event("p1", "Alpha", "Gamma", "2026-12-10T18:00:00Z", [2, 0])
    future = event("f1", "Alpha", "Beta", "2026-12-21T18:00:00Z", [0, 9])
    without_future = TRAINER.feature_vector(fixture, [past])
    with_future = TRAINER.feature_vector(fixture, [past, future])
    assert len(without_future) == 14
    assert with_future == without_future


def test_neural_training_is_deterministic_and_outputs_valid_probabilities():
    rows = [
        ([0.8, 0.2, 0.1, 0.7], 0),
        ([0.1, 0.7, 0.8, 0.6], 1),
        ([0.7, 0.3, 0.2, 0.8], 0),
        ([0.2, 0.8, 0.7, 0.9], 1),
    ]
    first = TRAINER.train(rows, 4, 0.01, 2, 1234, 2)
    second = TRAINER.train(rows, 4, 0.01, 2, 1234, 2)
    assert first == second
    probabilities = TRAINER.predict(first, rows[0][0])
    assert len(probabilities) == 2
    assert all(math.isfinite(value) and 0 <= value <= 1 for value in probabilities)
    assert abs(sum(probabilities) - 1.0) < 1e-9


def test_brier_scoring_calls_predictor_once_per_observation():
    rows = [([0.2], 0), ([0.8], 1)]
    calls = []

    def predictor(_features):
        calls.append(1)
        return [0.5, 0.5]

    score = TRAINER.brier(rows, predictor)
    assert score == 0.5
    assert len(calls) == len(rows)


def test_future_dated_finished_events_are_excluded_from_training():
    cutoff = TRAINER.parse_date("2026-12-28T12:00:00Z")
    past = event("past", "Alpha", "Gamma", "2026-12-20T18:00:00Z", [2, 0])
    future = event("future", "Alpha", "Beta", "2030-01-01T18:00:00Z", [0, 8])
    selected = TRAINER.eligible_finished_events([past, future], cutoff)
    assert [row["id"] for row in selected] == ["past"]
