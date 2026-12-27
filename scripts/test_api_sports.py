import unittest

from scripts.api_sports import api_quota_remaining, is_nfl_league, is_season_access_error, is_thesportsdb_final_status, normalize_game, normalize_nba_game, normalize_mma_fight, normalize_formula1_race, select_leagues


class ApiSportsNormalizationTests(unittest.TestCase):
    def test_basketball_final_scores_use_total_points_and_utc_timestamp(self):
        event = normalize_game({
            "timestamp": 1792180800,
            "status": {"short": "FT", "long": "Game Finished"},
            "league": {"id": 12, "name": "NBA"},
            "teams": {"home": {"name": "Boston Celtics"}, "away": {"name": "Chicago Bulls"}},
            "scores": {"home": {"total": 112}, "away": {"total": 101}},
        }, "basketball")
        self.assertIsNotNone(event)
        self.assertEqual(event["competition"], "nba")
        self.assertEqual(event["score"], [112, 101])
        self.assertEqual(event["status"], "finished")
        self.assertTrue(event["timeKnown"])

    def test_normalized_team_logo_urls_are_preserved_for_frontend(self):
        event = normalize_game({
            "date": "2026-12-22T18:00:00+00:00",
            "status": {"short": "NS", "long": "Not Started"},
            "league": {"id": 39, "name": "Premier League"},
            "teams": {
                "home": {"name": "Arsenal", "logo": "https://media.api-sports.io/football/teams/42.png"},
                "away": {"name": "Chelsea", "logo": "https://media.api-sports.io/football/teams/49.png"},
            },
        }, "football")
        self.assertEqual(event["homeLogo"], "https://media.api-sports.io/football/teams/42.png")
        self.assertEqual(event["awayLogo"], "https://media.api-sports.io/football/teams/49.png")

    def test_basketball_live_periods_are_never_final(self):
        for period in ("Q1", "Q2", "Q3", "Q4", "OT", "HT", "BT"):
            event = normalize_game({
                "date": "2026-12-22T18:00:00+00:00",
                "status": {"short": period, "long": "In Play"},
                "league": {"id": 12, "name": "NBA"},
                "teams": {"home": {"name": "Home"}, "away": {"name": "Away"}},
                "scores": {"home": {"total": 36}, "away": {"total": 28}},
            }, "basketball")
            self.assertEqual(event["status"], "scheduled", period)
            self.assertIsNone(event["score"], period)

    def test_api_nba_v2_numeric_states_are_scoped_to_nba_v2(self):
        base = {
            "date": {"start": "2026-12-18T01:30:00.000Z"},
            "league": "standard",
            "teams": {"home": {"name": "Boston Celtics"}, "visitors": {"name": "Chicago Bulls"}},
            "scores": {"home": {"points": 112}, "visitors": {"points": 101}},
        }
        live = normalize_nba_game({**base, "status": {"short": 2, "long": "In Play"}})
        final = normalize_nba_game({**base, "status": {"short": 3, "long": "Finished"}})
        postponed = normalize_nba_game({**base, "status": {"short": 4, "long": "Postponed"}})
        self.assertEqual(live["status"], "scheduled")
        self.assertIsNone(live["score"])
        self.assertEqual(final["status"], "finished")
        self.assertEqual(final["score"], [112, 101])
        self.assertEqual(postponed["status"], "postponed")
        self.assertIsNone(postponed["score"])

    def test_thesportsdb_requires_an_explicit_final_status(self):
        for status in (None, "", "Q3", "Q4", "OT", "IN7", "Postponed", "In Progress"):
            self.assertFalse(is_thesportsdb_final_status(status), status)
        for status in ("FT", "AOT", "Final", "Finished", "Completed", "Game Finished"):
            self.assertTrue(is_thesportsdb_final_status(status), status)

    def test_team_logo_urls_reject_non_https_values(self):
        event = normalize_game({
            "date": "2026-12-22T18:00:00+00:00",
            "status": {"short": "NS", "long": "Not Started"},
            "league": {"id": 39, "name": "Premier League"},
            "teams": {
                "home": {"name": "Arsenal", "logo": "javascript:alert(1)"},
                "away": {"name": "Chelsea", "logo": "http://example.com/chelsea.png"},
            },
        }, "football")
        self.assertIsNone(event["homeLogo"])
        self.assertIsNone(event["awayLogo"])

    def test_api_nba_v2_visitors_points_and_nested_date_shape(self):
        event = normalize_nba_game({
            "date": {"start": "2026-12-18T01:30:00.000Z"},
            "status": {"short": 3, "long": "Finished"},
            "league": "standard",
            "teams": {"home": {"name": "Boston Celtics"}, "visitors": {"name": "Chicago Bulls"}},
            "scores": {"home": {"points": 112}, "visitors": {"points": 101}},
        })
        self.assertEqual(event["competition"], "nba")
        self.assertEqual(event["score"], [112, 101])
        self.assertEqual(event["status"], "finished")
        self.assertEqual(event["away"], "Chicago Bulls")

    def test_api_nfl_nested_game_metadata_and_date_timestamp(self):
        event = normalize_game({
            "game": {
                "date": {"date": "2025-09-30", "time": "00:15", "timestamp": 1759191300},
                "status": {"short": "FT", "long": "Finished"},
            },
            "league": {"id": 1, "name": "NFL"},
            "teams": {"home": {"name": "Denver Broncos"}, "away": {"name": "Cincinnati Bengals"}},
            "scores": {"home": {"total": 28}, "away": {"total": 3}},
        }, "american-football")
        self.assertEqual(event["competition"], "nfl")
        self.assertEqual(event["startsAt"], "2025-09-30T00:15:00Z")
        self.assertEqual(event["score"], [28, 3])
        self.assertEqual(event["status"], "finished")

    def test_baseball_final_scores_accept_scalar_runs(self):
        event = normalize_game({
            "date": "2026-07-10T20:10:00+00:00",
            "status": {"short": "FT", "long": "Finished"},
            "league": {"id": 1, "name": "MLB"},
            "teams": {"home": {"name": "Boston Red Sox"}, "away": {"name": "New York Yankees"}},
            "scores": {"home": 4, "away": 3},
        }, "baseball")
        self.assertEqual(event["competition"], "mlb")
        self.assertEqual(event["score"], [4, 3])

    def test_hockey_final_scores_and_major_league_selection(self):
        event = normalize_game({
            "date": "2026-12-20T19:00:00+00:00",
            "status": {"short": "AP", "long": "After Penalties"},
            "league": {"id": 57, "name": "NHL"},
            "teams": {"home": {"name": "Boston Bruins"}, "away": {"name": "New York Rangers"}},
            "scores": {"home": 3, "away": 2},
        }, "hockey")
        self.assertEqual(event["competition"], "nhl")
        self.assertEqual(event["score"], [3, 2])
        self.assertEqual(event["status"], "finished")

        leagues = [
            {"id": 57, "name": "NHL"}, {"id": 35, "name": "KHL"},
            {"id": 16, "name": "SHL"}, {"id": 18, "name": "Liiga"},
            {"id": 3, "name": "National League"}, {"id": 2, "name": "DEL"},
            {"id": 99, "name": "Junior Cup"},
        ]
        selected = select_leagues(leagues, "hockey")
        self.assertEqual([row["name"] for row in selected], ["NHL", "KHL", "SHL", "Liiga", "National League"])

    def test_rugby_scheduled_date_only_does_not_claim_a_kickoff_time(self):
        event = normalize_game({
            "date": "2026-12-22",
            "status": {"short": "NS", "long": "Not Started"},
            "league": {"id": 4, "name": "Premiership Rugby"},
            "teams": {"home": {"name": "Bath"}, "away": {"name": "Saracens"}},
            "scores": {"home": {"total": None}, "away": {"total": None}},
        }, "rugby")
        self.assertEqual(event["competition"], "rugby-4")
        self.assertFalse(event["timeKnown"])
        self.assertIsNone(event["score"])
        self.assertEqual(event["status"], "scheduled")

    def test_afl_and_nfl_leagues_keep_distinct_competitions(self):
        afl = normalize_game({
            "date": "2026-09-01T10:00:00Z",
            "status": {"short": "AOT", "long": "After Over Time"},
            "league": {"id": 1, "name": "AFL"},
            "teams": {"home": {"name": "Sydney"}, "away": {"name": "Brisbane"}},
            "scores": {"home": {"total": 88}, "away": {"total": 82}},
        }, "australian-football")
        self.assertEqual(afl["competition"], "afl-1")
        self.assertEqual(afl["score"], [88, 82])
        self.assertTrue(is_nfl_league("NFL"))
        self.assertTrue(is_nfl_league("National Football League"))
        self.assertFalse(is_nfl_league("NCAA"))

    def test_incomplete_rows_are_skipped_and_postponements_are_voidable(self):
        self.assertIsNone(normalize_game({"teams": {}}, "basketball"))
        event = normalize_game({
            "date": "2026-12-10",
            "status": {"short": "POST", "long": "Postponed"},
            "league": {"id": 12, "name": "NBA"},
            "teams": {"home": {"name": "Atlanta Hawks"}, "away": {"name": "Brooklyn Nets"}},
        }, "basketball")
        self.assertEqual(event["status"], "postponed")
        self.assertIsNone(event["score"])

    def test_plan_and_season_access_errors_are_detected_without_reading_messages(self):
        self.assertTrue(is_season_access_error({"errors": {"plan": "restricted season"}}))
        self.assertTrue(is_season_access_error({"errors": {"season": "unavailable"}}))
        self.assertFalse(is_season_access_error({"errors": []}))

    def test_league_selection_keeps_nfl_separate_and_prioritizes_major_rugby(self):
        football = [{"league": {"id": 1, "name": "NFL"}}, {"league": {"id": 2, "name": "NCAA"}}]
        nfl = select_leagues(football, "american-football")
        self.assertEqual([(row["id"], row["name"]) for row in nfl], [(1, "NFL")])
        australian = [{"id": 3, "name": "AFL"}, {"id": 4, "name": "AFLW"}, {"id": 5, "name": "Australian Football League"}]
        self.assertEqual(select_leagues(australian, "australian-football"), [australian[0]])
        rugby = [{"id": 7, "name": "Amateur Cup"}, {"id": 8, "name": "Top 14"}, {"id": 9, "name": "Six Nations"}]
        self.assertEqual([row["name"] for row in select_leagues(rugby, "rugby")], ["Six Nations", "Top 14"])


    def test_api_sports_daily_quota_is_independent_per_host(self):
        cache = {
            "requests_total": 95,
            "requests_by_api": {
                "v3.football.api-sports.io": 90,
                "v1.volleyball.api-sports.io": 5,
            },
        }
        self.assertEqual(api_quota_remaining(cache, "v3.football.api-sports.io", 90), 0)
        self.assertEqual(api_quota_remaining(cache, "v1.volleyball.api-sports.io", 90), 85)
        self.assertEqual(api_quota_remaining(cache, "v1.handball.api-sports.io", 90), 90)



    def test_mma_completed_status_and_fighter_array(self):
        event = normalize_mma_fight({
            "date": "2026-12-20", "time": "20:00",
            "status": {"short": "FT", "long": "Completed"},
            "category": {"name": "Welterweight"},
            "fighters": [{"name": "Fighter A"}, {"name": "Fighter B"}],
        })
        self.assertEqual(event["status"], "finished")
        self.assertEqual(event["home"], "Fighter A")
        self.assertIsNone(event["score"])

    def test_formula1_race_metadata(self):
        race = normalize_formula1_race({
            "id": 2604, "date": "2026-11-01T20:00:00+00:00",
            "status": "Completed", "season": 2026, "type": "Race",
            "competition": {"name": "Mexico Grand Prix", "location": {"country": "Mexico"}},
            "circuit": {"name": "Autodromo Hermanos Rodriguez"},
        })
        self.assertEqual(race["name"], "Mexico Grand Prix")
        self.assertEqual(race["country"], "Mexico")
        self.assertEqual(race["status"], "finished")

    def test_handball_and_volleyball_normalization(self):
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
