import unittest

from scripts.api_sports import normalize_formula1_race, normalize_mma_fight, normalize_game


class AddedApiSportsTests(unittest.TestCase):
    def test_formula_one_race_is_metadata_not_a_fake_match(self):
        race = normalize_formula1_race({
            "id": 2604, "date": "2026-11-01T20:00:00+00:00",
            "status": "Completed", "season": 2026, "type": "Race",
            "competition": {"name": "Mexico Grand Prix", "location": {"country": "Mexico"}},
            "circuit": {"name": "Autodromo Hermanos Rodriguez"},
        })
        self.assertEqual(race["name"], "Mexico Grand Prix")
        self.assertEqual(race["country"], "Mexico")
        self.assertEqual(race["status"], "finished")
        self.assertEqual(race["startsAt"], "2026-11-01T20:00:00Z")

    def test_mma_fight_normalizes_two_fighters_and_status(self):
        fight = normalize_mma_fight({
            "id": 42, "date": "2026-12-22", "time": "20:00",
            "status": {"short": "NS", "long": "Not Started"},
            "category": {"name": "Lightweight"},
            "fighters": [{"name": "Fighter A"}, {"name": "Fighter B"}],
        })
        self.assertEqual(fight["home"], "Fighter A")
        self.assertEqual(fight["away"], "Fighter B")
        self.assertEqual(fight["competitionName"], "Lightweight")
        self.assertEqual(fight["status"], "scheduled")
        self.assertIsNone(fight["score"])

    def test_handball_and_volleyball_use_common_game_normalizer(self):
        for sport in ("handball", "volleyball"):
            event = normalize_game({
                "date": "2026-12-22T18:00:00+00:00",
                "status": {"short": "FT", "long": "Finished"},
                "league": {"id": 4, "name": "National League"},
                "teams": {"home": {"name": "Home"}, "away": {"name": "Away"}},
                "scores": {"home": 3, "away": 1},
            }, sport)
            self.assertEqual(event["score"], [3, 1])
            self.assertEqual(event["status"], "finished")


if __name__ == "__main__":
    unittest.main()
