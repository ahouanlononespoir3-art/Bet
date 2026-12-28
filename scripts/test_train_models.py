import train_models as trainer


def test_brier_evaluates_predictor_once_per_observation():
    calls = []

    def predictor(features):
        calls.append(1)
        return [0.8, 0.2] if features[0] < 0.5 else [0.2, 0.8]

    score = trainer.brier([([0.1], 0), ([0.9], 1)], predictor)
    assert len(calls) == 2
    assert abs(score - 0.08) < 1e-12


def test_chronological_partitions_are_disjoint_and_ordered():
    rows = [(float(index), [index / 100], index % 2) for index in range(240)]
    partitions = trainer.chronological_partitions(rows)
    assert partitions is not None
    train, tuning, test = partitions
    assert train[-1][0] < tuning[0][0]
    assert tuning[-1][0] < test[0][0]
    assert len(train) >= 100
    assert len(tuning) >= 30
    assert len(test) >= 30
    assert train + tuning + test == rows


def test_chronological_partitions_reject_small_samples():
    rows = [(float(index), [0.0], index % 2) for index in range(150)]
    assert trainer.chronological_partitions(rows) is None


def test_features_exclude_results_after_prediction_cutoff():
    target = {
        "sport": "football", "home": "A", "away": "B",
        "startsAt": "2026-06-10T12:00:00Z",
    }
    history = [
        {"sport": "football", "home": "A", "away": "B", "startsAt": "2026-06-01T12:00:00Z",
         "status": "finished", "score": [2, 0]},
        {"sport": "football", "home": "A", "away": "C", "startsAt": "2026-06-11T12:00:00Z",
         "status": "finished", "score": [0, 5]},
        {"sport": "football", "home": "A", "away": "D", "startsAt": "2026-06-10T10:30:00Z",
         "timeKnown": True, "status": "finished", "score": [4, 0]},
    ]
    features = trainer.feature_vector(target, history)
    assert len(features) == 14
    assert abs(features[-1] - 0.01) < 1e-12
