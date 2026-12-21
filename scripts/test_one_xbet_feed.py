import datetime as dt
import unittest

from one_xbet_authorized_feed import normalize_feed, normalize_odds, normalize_legacy_row, _feed_url, _legacy_feed_url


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

    def test_normalizes_real_1xbet_group_and_selection_shape(self):
        row = dict(self.event)
        row["eventGroups"] = [{
            "groupId": 1,
            "shortGroupId": 1,
            "events": [[
                {"type": 1, "cf": 2.15, "cfView": "2.15"},
                {"type": 2, "cf": 3.2, "cfView": "3.20"},
                {"type": 3, "cf": 3.7, "cfView": "3.70"},
            ]],
        }]
        row["centralBlockEventGroups"] = [{
            "groupId": 9,
            "shortGroupId": 9,
            "events": [[
                {"type": 9, "parameter": 2.5, "cf": 1.85, "cfView": "1.85"},
                {"type": 10, "parameter": 2.5, "cf": 1.95, "cfView": "1.95"},
            ]],
        }]
        bets_model = {
            "1": {"N": "^1^ gagne"},
            "2": {"N": "Draw"},
            "3": {"N": "^2^ gagne"},
            "9": {"N": "Over ()"},
            "10": {"N": "Under ()"},
        }
        bets_model_group = {"1": {"N": "1x2"}, "9": {"N": "Total buts"}}
        odds = normalize_odds(
            row, "2026-12-20T17:00:00Z", bets_model, bets_model_group
        )
        self.assertEqual(len(odds), 5)
        self.assertEqual({item["market"] for item in odds},
                         {"Résultat du match", "Total buts"})
        self.assertEqual({item["selection"] for item in odds},
                         {"Arsenal gagne", "Match nul", "Manchester United gagne",
                          "Plus de 2.5", "Moins de 2.5"})
        self.assertTrue(all(1.01 <= item["odds"] <= 1000 for item in odds))
        self.assertTrue(all(item["sourceEventId"] == "781273518" for item in odds))
        self.assertTrue(all(item["marketId"] for item in odds))
        self.assertTrue(all(item["selectionId"] for item in odds))

    def test_diagnostic_includes_useful_network_reason(self):
        import urllib.error
        from one_xbet_authorized_feed import _diagnostic
        error = urllib.error.URLError(TimeoutError("timed out"))
        self.assertIn("URLError", _diagnostic(error))
        self.assertIn("timed out", _diagnostic(error))

    def test_diagnostic_masks_urls_and_secret_parameters(self):
        from one_xbet_authorized_feed import _diagnostic
        error = RuntimeError("failed https://example.test/path?token=supersecret")
        detail = _diagnostic(error)
        self.assertNotIn("example.test", detail)
        self.assertNotIn("supersecret", detail)
        self.assertIn("[URL masquée]", detail)

    def test_diagnostic_reports_json_location_without_payload(self):
        import json
        from one_xbet_authorized_feed import _diagnostic
        try:
            json.loads("{invalid-secret-payload")
        except json.JSONDecodeError as error:
            detail = _diagnostic(error)
        self.assertIn("JSON invalide", detail)
        self.assertNotIn("invalid-secret-payload", detail)

    def test_feed_limit_is_capped_at_fifty(self):
        url = _feed_url("https://1xbet.bj/service-api/main-live-feed/v3/games1x2?count=500&lng=fr")
        self.assertIn("count=50", url)
        self.assertIn("lng=fr", url)


    def test_discovers_correct_sport_ids_from_public_left_menu(self):
        from one_xbet_authorized_feed import discover_legacy_sports
        payload = [
            {"menuSectionId": 2, "menuSectionName": "TOP", "sports": [
                {"nameEng": "Football", "id": 1, "gamesCount": 38},
                {"nameEng": "Tennis", "id": 4, "gamesCount": 2},
                {"nameEng": "Basketball", "id": 3, "gamesCount": 38},
                {"nameEng": "Ice Hockey", "id": 2, "gamesCount": 6},
                {"nameEng": "Volleyball", "id": 6, "gamesCount": 20},
                {"nameEng": "Table Tennis", "id": 10, "gamesCount": 25},
                {"nameEng": "American Football", "id": 13, "gamesCount": 1},
            ]},
            {"menuSectionId": 1, "menuSectionName": "Category A-Z", "sports": [
                {"nameEng": "Handball", "id": 8, "gamesCount": 1},
                {"nameEng": "FIFA", "id": 85, "gamesCount": 82},
            ]},
            {"menuSectionId": 9, "menuSectionName": "Киберстрим", "sports": [
                {"nameEng": "Football", "id": 1, "gamesCount": 15},
            ]},
            {"menuSectionId": 10, "menuSectionName": "1xPlay", "sports": [
                {"nameEng": "Football", "id": 1, "gamesCount": 15},
            ]},
        ]
        discovered = discover_legacy_sports(payload)
        self.assertEqual({(key, sport_id) for key, sport_id, _ in discovered}, {
            ("football", 1), ("tennis", 4), ("basketball", 3), ("hockey", 2),
            ("volleyball", 6), ("table-tennis", 10),
            ("american-football", 13), ("handball", 8),
        })
        self.assertEqual(len({item[1] for item in discovered}), len(discovered))

    def test_legacy_weekly_feed_url_does_not_request_virtual_sports(self):
        url = _legacy_feed_url(1)
        self.assertNotIn("virtualSports=true", url)

    def test_legacy_weekly_feed_url_uses_public_sport_schedule_parameters(self):
        url = _legacy_feed_url(1)
        self.assertIn("sports=1", url)
        self.assertIn("count=100", url)
        self.assertIn("tf=1500000", url)
        self.assertIn("country=25", url)
        self.assertIn("partner=242", url)

    def test_normalizes_legacy_weekly_event_and_1x2_odds(self):
        row = {
            "I": 987654321,
            "S": 1893456000,
            "O1": "Arsenal",
            "O2": "Manchester United",
            "LE": "England. Premier League",
            "LI": 88637,
            "E": [
                {"G": 1, "T": 1, "C": 2.15},
                {"G": 1, "T": 2, "C": 3.2},
                {"G": 1, "T": 3, "C": 3.7},
            ],
        }
        event, odds = normalize_legacy_row(
            row, "Football", "2026-12-20T17:00:00Z", {}, {}
        )
        self.assertIsNotNone(event)
        self.assertEqual(event["sport"], "football")
        self.assertEqual(event["status"], "scheduled")
        self.assertEqual(event["sourceIds"]["1xbetLegacy"], "987654321")
        self.assertEqual(len(odds), 3)
        self.assertEqual({item["market"] for item in odds}, {"Résultat du match"})
        self.assertEqual({item["selection"] for item in odds},
                         {"Arsenal", "Match nul", "Manchester United"})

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
