import unittest

from scripts.external_tips import _match_tip, _selection


class ExternalTipsTests(unittest.TestCase):
    def setUp(self):
        self.events = [{
            "id": "fixture-1",
            "sport": "football",
            "home": "Manchester United",
            "away": "Chelsea FC",
            "startsAt": "2027-01-10T16:30:00Z",
            "status": "scheduled",
        }]

    def test_matches_team_aliases_and_timezone(self):
        tip = {
            "sport": "football",
            "home": "Man United",
            "away": "Chelsea",
            "startsAt": "2027-01-10T17:00:00+01:00",
        }
        matched = _match_tip(tip, self.events)
        self.assertIsNotNone(matched[0])
        self.assertFalse(matched[1])

    def test_corrects_reversed_home_and_away(self):
        tip = {
            "sport": "football",
            "home": "Chelsea",
            "away": "Manchester United",
            "startsAt": "2027-01-10T16:30:00Z",
        }
        matched = _match_tip(tip, self.events)
        self.assertIsNotNone(matched[0])
        self.assertTrue(matched[1])
        self.assertEqual(_selection("home", "Chelsea", "Manchester United", True), "away")

    def test_rejects_unrelated_sport_or_time(self):
        wrong_sport = {
            "sport": "basketball",
            "home": "Manchester United",
            "away": "Chelsea",
            "startsAt": "2027-01-10T16:30:00Z",
        }
        wrong_time = {
            "sport": "football",
            "home": "Manchester United",
            "away": "Chelsea",
            "startsAt": "2027-01-11T08:30:00Z",
        }
        self.assertIsNone(_match_tip(wrong_sport, self.events)[0])
        self.assertIsNone(_match_tip(wrong_time, self.events)[0])


if __name__ == "__main__":
    unittest.main()
