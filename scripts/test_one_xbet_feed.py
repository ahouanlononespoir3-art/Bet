import datetime as dt
import unittest

from one_xbet_authorized_feed import normalize_feed, normalize_odds, _feed_url


class AuthorizedOneXBetFeedTests(unittest.TestCase):
    def setUp(self):
        self.now = dt.datetime(2026, 12, 20, 17, 0, tzinfo=dt.timezone.utc)
        self.event = {
            "id": 781273518, "constId": 398932473,
            "sport": {"nameEng": "Football", "timeName": "Mi-temps"},
            "liga": {"id": 88637, "nameEng": "England. Premier League", "countryName": "Angleterre"},
            "opponent1": {"fullNameEng": "Arsenal"},
            "opponent2": {"fullNameEng": "Manchester United"},
            "startTs": 1797784200, "statisticInfo": {"status": 3},
            "scores": {"scoreOpp1": 2, "scoreOpp2": 0, "fullScore": "2-0",
                "currentPeriodName": "1ère mi-temps", "statusLineStr": "42 minutes",
                "timer": {"timeRun": True}, "tabloStats": {"0": [
                    {"name": "xG", "s1": "0.38", "s2": "0.35"},
                    {"name": "Possession %", "s1": "50", "s2": "50"},
                    {"name": "Tirs cadrés", "s1": "4", "s2": "2"}]}},
            "matchInfo": {"tournamentStage": "Tour 16", "location": "Emirates (Londres)"},
            "eventGroups": [{"market": "1X2", "odds": [1.2, 3.4, 5.6]}],
            "centralBlockEventGroups": [{"market": "Total", "price": 1.8}],
        }

    def test_fixture_and_live_stats_are_normalized_without_markets(self):
        event = normalize_feed([self.event], now=self.now)[0]
        self.assertEqual((event["sport"], event["home"], event["away"]), ("football", "Arsenal", "Manchester United"))
        self.assertEqual(event["status"], "live")
        self.assertEqual(event["score"], [2, 0])
        self.assertEqual(event["sourceIds"]["1xbet"], "781273518")
        self.assertEqual(event["liveStats"]["xg"], {"home": 0.38, "away": 0.35})
        self.assertNotIn("eventGroups", event)
        self.assertNotIn("centralBlockEventGroups", event)
        self.assertNotIn("odds", event)
        self.assertNotIn("markets", event)

    def test_normalizes_named_odds_from_both_market_containers(self):
        row = dict(self.event)
        row["eventGroups"] = [{
            "name": "1X2",
            "events": [
                {"name": "1", "odds": 2.15},
                {"name": "X", "odds": 3.2},
                {"name": "2", "odds": 3.7},
            ],
        }]
        row["centralBlockEventGroups"] = [{
            "marketName": "Total buts",
            "line": 2.5,
            "selections": [
                {"label": "Plus de 2,5", "price": 1.85},
                {"label": "Moins de 2,5", "price": 1.95},
            ],
        }]
        odds = normalize_odds(row, "2026-12-20T17:00:00Z")
        self.assertEqual(len(odds), 5)
        self.assertEqual({item["market"] for item in odds}, {"1X2", "Total buts"})
        self.assertTrue(all(1.01 <= item["odds"] <= 1000 for item in odds))
        self.assertTrue(all(item["sourceEventId"] == "781273518" for item in odds))

    def test_feed_limit_is_capped_at_twenty(self):
        url = _feed_url("https://1xbet.bj/service-api/main-live-feed/v3/games1x2?count=500&lng=fr")
        self.assertIn("count=20", url)
        self.assertIn("lng=fr", url)

    def test_multiple_sports(self):
        payload = []
        for index, sport in enumerate(("Basketball", "Volleyball", "Tennis", "Baseball")):
            row = dict(self.event)
            row["id"] = index + 1
            row["sport"] = {"nameEng": sport}
            payload.append(row)
        self.assertEqual({row["sport"] for row in normalize_feed(payload, now=self.now)},
                         {"basketball", "volleyball", "tennis", "baseball"})

    def test_future_event_is_scheduled_without_score(self):
        row = dict(self.event)
        row["startTs"] = 1893456000
        row["statisticInfo"] = {"status": 0}
        row["scores"] = {"scoreOpp1": None, "scoreOpp2": None, "timer": {"timeRun": False}}
        event = normalize_feed([row], now=self.now)[0]
        self.assertEqual(event["status"], "scheduled")
        self.assertNotIn("score", event)

    def test_prematch_feed_future_fixtures_keep_scheduled_status(self):
        row = dict(self.event)
        row["startTs"] = 1893456000
        row["statisticInfo"] = {"status": 0}
        row["scores"] = {"scoreOpp1": None, "scoreOpp2": None}
        event = normalize_feed([row], now=self.now)[0]
        self.assertEqual(event["status"], "scheduled")
        self.assertEqual(event["startsAt"], "2030-01-01T00:00:00Z")

    def test_unknown_sport_is_rejected(self):
        row = dict(self.event)
        row["sport"] = {"nameEng": "Unknown sport"}
        self.assertEqual(normalize_feed([row], now=self.now), [])


if __name__ == "__main__":
    unittest.main()
