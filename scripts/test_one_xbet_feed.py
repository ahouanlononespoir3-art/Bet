import os
import unittest
from unittest.mock import patch

from one_xbet_feed import load_one_xbet_feed


class OneXBetFeedTests(unittest.TestCase):
    def setUp(self):
        self.payload = {
            "events": [{
                "id": "xbet-123",
                "sport": "football",
                "competition": {"id": "pl", "name": "Premier League"},
                "homeTeam": {"id": "ars", "name": "Arsenal"},
                "awayTeam": {"id": "che", "name": "Chelsea"},
                "startTime": "2027-01-10T16:30:00Z",
                "status": "scheduled",
                "markets": [{
                    "id": "1x2", "name": "1X2",
                    "selections": [
                        {"id": "1", "name": "Arsenal", "odds": 2.1},
                        {"id": "x", "name": "Draw", "odds": 3.4},
                        {"id": "2", "name": "Chelsea", "odds": 3.6}
                    ]
                }, {
                    "id": "total", "name": "Total goals", "line": 2.5,
                    "outcomes": [{"name": "Over", "price": 1.9}, {"name": "Under", "price": 1.95}]
                }]
            }]
        }

    def test_normalizes_all_markets_and_odds(self):
        existing = [{
            "id": "money-event-1", "sport": "football", "status": "scheduled",
            "home": "Arsenal", "away": "Chelsea", "startsAt": "2027-01-10T16:30:00Z"
        }]
        with patch.dict(os.environ, {"MONEY_1XBET_FEED_URL": "https://feed.example/authorized.json"}), \
             patch("one_xbet_feed._fetch_feed", return_value=self.payload):
            fixtures, odds, provider, metadata = load_one_xbet_feed(existing, "2027-01-01T00:00:00Z")
        self.assertEqual(fixtures, [])
        self.assertEqual(len(odds), 5)
        self.assertTrue(all(row["eventId"] == "money-event-1" for row in odds))
        self.assertEqual(provider["state"], "ok")
        self.assertEqual(metadata["oddsCount"], 5)
        self.assertEqual({row["market"] for row in odds}, {"1X2", "Total goals"})

    def test_adds_supported_new_fixture_with_matching_stable_id(self):
        with patch.dict(os.environ, {"MONEY_1XBET_FEED_URL": "https://feed.example/authorized.json"}), \
             patch("one_xbet_feed._fetch_feed", return_value=self.payload):
            fixtures, odds, provider, metadata = load_one_xbet_feed([], "2027-01-01T00:00:00Z")
        self.assertEqual(len(fixtures), 1)
        self.assertEqual(fixtures[0]["id"], odds[0]["eventId"])
        self.assertIn("1xbet-authorized", fixtures[0]["sources"])
        self.assertEqual(provider["state"], "ok")

    def test_disabled_without_authorized_feed_url(self):
        with patch.dict(os.environ, {}, clear=True):
            fixtures, odds, provider, metadata = load_one_xbet_feed([], "2027-01-01T00:00:00Z")
        self.assertEqual(fixtures, [])
        self.assertEqual(odds, [])
        self.assertEqual(provider["state"], "disabled")


if __name__ == "__main__":
    unittest.main()
