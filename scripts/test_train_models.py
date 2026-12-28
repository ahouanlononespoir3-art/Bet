"""Regression tests for MONEY's leakage-safe neural training contract."""
from train_models import FEATURE_NAMES, HIDDEN_SIZE, brier, feature_vector, init_net, predict


def event(event_id, date, home, away, score, sport="football", time_known=True):
    return {
        "id": event_id, "sport": sport, "competition": "test-league",
        "home": home, "away": away, "startsAt": date,
        "status": "finished", "score": score, "timeKnown": time_known,
    }


def test_feature_contract_is_fourteen_and_finite():
    history = [
        event("1", "2024-01-01T12:00:00Z", "A", "B", [2, 0]),
        event("2", "2024-01-05T12:00:00Z", "C", "A", [1, 1]),
    ]
    target = event("target", "2024-01-10T12:00:00Z", "A", "C", [0, 0])
    features = feature_vector(target, history)
    assert len(FEATURE_NAMES) == 14
    assert len(features) == len(FEATURE_NAMES)
    assert all(isinstance(value, (int, float)) for value in features)


def test_feature_vector_excludes_same_kickoff_and_future_results():
    prior = event("prior", "2024-01-01T12:00:00Z", "A", "B", [3, 0])
    same_time = event("same", "2024-01-10T12:00:00Z", "A", "C", [0, 9])
    future = event("future", "2024-01-11T12:00:00Z", "A", "D", [0, 99])
    target = event("target", "2024-01-10T12:00:00Z", "A", "C", [1, 0])
    expected = feature_vector(target, [prior])
    actual = feature_vector(target, [prior, same_time, future])
    assert actual == expected


def test_brier_evaluates_predictor_once_per_observation():
    calls = []
    rows = [([0.2, 0.8], 1), ([0.7, 0.3], 0)]

    def predictor(features):
        calls.append(features)
        return features

    score = brier(rows, predictor)
    assert len(calls) == len(rows)
    assert abs(score - 0.13) < 1e-12


def test_brier_rejects_invalid_probability_vectors():
    try:
        brier([([0.2, 0.2], 0)], lambda features: features)
    except ValueError as error:
        assert "sum to one" in str(error)
    else:
        raise AssertionError("Invalid probability vector must be rejected")


def test_trained_topology_matches_interactive_explorer():
    import random

    network = init_net(len(FEATURE_NAMES), HIDDEN_SIZE, 3, random.Random(7))
    probabilities = predict(network, [0.5] * len(FEATURE_NAMES))
    assert len(network["w1"]) == 8
    assert all(len(row) == 14 for row in network["w1"])
    assert len(network["w2"]) == 3
    assert all(len(row) == 8 for row in network["w2"])
    assert len(probabilities) == 3
    assert abs(sum(probabilities) - 1.0) < 1e-9

def test_information_cutoff_matches_live_engine_four_and_twenty_four_hours():
    target = event("target", "2024-01-10T12:00:00Z", "A", "Z", [0, 0])
    recent_known = event("recent-known", "2024-01-10T10:00:00Z", "A", "B", [0, 99], time_known=True)
    old_known = event("old-known", "2024-01-10T06:00:00Z", "A", "C", [3, 0], time_known=True)
    recent_unknown = event("recent-unknown", "2024-01-09T12:00:00Z", "A", "D", [0, 99], time_known=False)
    old_unknown = event("old-unknown", "2024-01-09T11:00:00Z", "A", "E", [2, 0], time_known=False)

    expected = feature_vector(target, [old_known, old_unknown])
    actual = feature_vector(target, [recent_known, old_known, recent_unknown, old_unknown])
    assert actual == expected
