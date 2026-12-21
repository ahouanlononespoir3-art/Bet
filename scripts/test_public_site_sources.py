import unittest

from scripts.public_site_sources import (
    SOURCES, _Page, _eagle_prediction_records, _extract_page, _jsonld_events, _links_to_crawl, _match_detail_records, _match_visible_event, _norm, _visible_fixture_records,
)


class PublicSiteSourceTests(unittest.TestCase):
    def test_be_soccer_is_excluded_until_authorised(self):
        self.assertFalse(any("besoccer" in source["url"].lower() for source in SOURCES))

    def test_approved_sources_are_registered(self):
        ids = {source["id"] for source in SOURCES}
        self.assertIn("365scores", ids)
        self.assertIn("sofascore", ids)
        self.assertIn("followyourplayer", ids)
        self.assertIn("eaglepredict", ids)
        self.assertEqual(len(SOURCES), 16)

    def test_extracts_structured_event_metadata(self):
        html = '''<script type="application/ld+json">
        {"@context":"https://schema.org","@type":"SportsEvent","name":"Chelsea - Arsenal",
         "startDate":"2026-12-22T19:00:00Z",
         "homeTeam":{"@type":"SportsTeam","name":"Chelsea"},
         "awayTeam":{"@type":"SportsTeam","name":"Arsenal"}}
        </script>'''
        rows = _jsonld_events(html)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["home"], "Chelsea")
        self.assertEqual(rows[0]["away"], "Arsenal")

    def test_ignores_unstructured_or_incomplete_markup(self):
        html = '''<script type="application/ld+json">
        {"@type":"SportsEvent","name":"Unknown fixture"}
        </script>'''
        self.assertEqual(_jsonld_events(html), [])

    def test_normalization_is_accent_insensitive(self):
        self.assertEqual(_norm("Atlético Madrid"), "atletico madrid")

    def test_discovers_only_same_host_relevant_links(self):
        page = _Page()
        page.feed('<a href="/football/odds">Odds</a><a href="https://evil.test/odds">bad</a>')
        links = _links_to_crawl(page, "https://oddspedia.com/fr", "odds")
        self.assertEqual(links, ["https://oddspedia.com/football/odds"])

    def test_extracts_explicit_prediction_odds_result_stats_and_player(self):
        source = next(row for row in SOURCES if row["id"] == "fbref")
        page = _Page()
        page.feed('''
          <p>Notre pronostic : Chelsea gagne</p>
          <table><tr><th>Statistique</th><th>Chelsea</th><th>Arsenal</th></tr>
          <tr><td>Expected goals xG</td><td>1.8</td><td>1.1</td></tr></table>
          <script type="application/ld+json">
          {
            "@context":"https://schema.org",
            "@type":"SportsEvent",
            "name":"Chelsea - Arsenal",
            "startDate":"2026-12-22T19:00:00Z",
            "homeTeam":{"@type":"SportsTeam","name":"Chelsea"},
            "awayTeam":{"@type":"SportsTeam","name":"Arsenal"},
            "homeTeamScore":2,"awayTeamScore":1,
            "offers":{"@type":"Offer","name":"Over 2.5 odds","price":"1.85"},
            "performer":{"@type":"Athlete","name":"Example Player","jobTitle":"Forward"}
          }
          </script>
        ''')
        events = [{
            "id":"fixture-1","sport":"football","home":"Chelsea","away":"Arsenal",
            "startsAt":"2026-12-22T19:00:00Z","status":"scheduled"
        }]
        rows = _extract_page(source, source["url"], page, events, "2026-12-21T00:00:00Z")
        categories = {row["category"] for row in rows}
        self.assertIn("prediction", categories)
        self.assertIn("odds", categories)
        self.assertIn("result", categories)
        self.assertIn("stat", categories)
        self.assertIn("player", categories)
        self.assertTrue(all(row["url"].startswith("https://") for row in rows))
        self.assertTrue(all(row["eventId"] == "fixture-1" for row in rows if row["category"] != "player"))

    def test_eagle_predict_visible_pick_is_matched_and_normalized(self):
        source = next(row for row in SOURCES if row["id"] == "eaglepredict")
        page = _Page()
        page.feed("<p>Today's Football Predictions - Monday, 21/12/2026</p>"
                  "<a><span>21:00</span><span>Chelsea</span><span>V.S</span><span>Aston Villa</span></a>"
                  "<p>Over 2.5 Goals</p>")
        events = [{
            "id":"fixture-1","sport":"football","home":"Chelsea","away":"Aston Villa",
            "startsAt":"2026-12-21T21:00:00Z","status":"scheduled"
        }]
        rows = _eagle_prediction_records(source, source["url"], page, events, "2026-12-21T10:00:00Z")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["eventId"], "fixture-1")
        self.assertEqual(rows[0]["market"], "total")
        self.assertEqual(rows[0]["selection"], "over 2.5")

    def test_goal_signal_public_ai_summary_is_stored_as_analysis_not_as_pick(self):
        source = next(row for row in SOURCES if row["id"] == "golsinyali")
        page = _Page()
        page.feed("<h1>Chelsea vs Aston Villa Pronostic du match — English Premier League — 21 décembre 2026</h1>"
                  "<p>21:00 Coup d'envoi</p><h2>Résumé IA du Match</h2>"
                  "<p>Chelsea a marqué lors de ses cinq derniers matchs.</p>"
                  "<p>Source: Golsinyali.com</p>")
        events = [{
            "id":"fixture-1","sport":"football","home":"Chelsea","away":"Aston Villa",
            "startsAt":"2026-12-21T21:00:00Z","status":"scheduled"
        }]
        rows = _match_detail_records(source, "https://www.golsinyali.com/fr/match/3004003/chelsea-aston-villa",
                                     page, events, "2026-12-21T10:00:00Z")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["category"], "analysis")
        self.assertIn("Chelsea a marqué", rows[0]["value"])

    def test_stats360_public_match_page_adds_venue_and_round(self):
        source = next(row for row in SOURCES if row["id"] == "stats360")
        page = _Page()
        page.feed("<p>Chelsea - Aston Villa · Premier League : score, compo & analyse IA</p>"
                  "<p>Premier League · Journée 16</p><p>Coup d'envoi Lundi 21 décembre · 21h00</p>"
                  "<p>Stade Stamford Bridge, Londres</p><p>Arbitre John Doe</p>")
        events = [{
            "id":"fixture-1","sport":"football","home":"Chelsea","away":"Aston Villa",
            "startsAt":"2026-12-21T21:00:00Z","status":"scheduled"
        }]
        rows = _match_detail_records(source, "https://stats360.games/match/chelsea-vs-aston-villa-1557521",
                                     page, events, "2026-12-21T10:00:00Z")
        self.assertTrue(any(row["metric"] == "venue" for row in rows))
        self.assertTrue(any(row["metric"] == "competition_round" for row in rows))

    def test_365scores_fixture_label_matches_using_visible_day_and_time(self):
        source = next(row for row in SOURCES if row["id"] == "365scores")
        page = _Page()
        page.feed("<p>mer., 23 déc.</p><a href='/match/123'><span>Al Masry</span><span>15:00</span><span>El Gouna</span></a>")
        events = [{
            "id":"fixture-2","sport":"football","home":"Al Masry","away":"El Gouna",
            "startsAt":"2026-12-23T15:00:00Z","status":"scheduled"
        }]
        rows = _visible_fixture_records(source, source["url"], page, events, "2026-12-21T10:00:00Z")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["eventId"], "fixture-2")
        self.assertEqual(rows[0]["category"], "fixture")

    def test_stats360_match_slug_fallback_matches_when_heading_is_missing(self):
        source = next(row for row in SOURCES if row["id"] == "stats360")
        page = _Page()
        page.feed("<p>Coup d'envoi Lundi 21 décembre · 21h00</p>"
                  "<p>Stade Stamford Bridge, Londres</p><p>Arbitre John Doe</p>")
        events = [{
            "id":"fixture-1","sport":"football","home":"Chelsea","away":"Aston Villa",
            "startsAt":"2026-12-21T21:00:00Z","status":"scheduled"
        }]
        rows = _match_detail_records(source, "https://stats360.games/match/chelsea-vs-aston-villa-1557521",
                                     page, events, "2026-12-21T20:00:00Z")
        self.assertTrue(any(row["metric"] == "venue" for row in rows))

    def test_goal_signal_match_slug_fallback_keeps_analysis_separate(self):
        source = next(row for row in SOURCES if row["id"] == "golsinyali")
        page = _Page()
        page.feed("<p>21 décembre 2026 21:00</p><h2>Résumé IA du Match</h2>"
                  "<p>Chelsea a marqué lors de ses cinq derniers matchs.</p>"
                  "<p>Source: Golsinyali.com</p>")
        events = [{
            "id":"fixture-1","sport":"football","home":"Chelsea","away":"Aston Villa",
            "startsAt":"2026-12-21T21:00:00Z","status":"scheduled"
        }]
        rows = _match_detail_records(source, "https://www.golsinyali.com/fr/match/3004003/chelsea-aston-villa",
                                     page, events, "2026-12-21T20:00:00Z")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["category"], "analysis")

    def test_unique_live_fixture_can_be_matched_without_visible_kickoff(self):
        events = [{
            "id":"fixture-live","sport":"football","home":"Chelsea","away":"Aston Villa",
            "startsAt":"2026-12-21T20:00:00Z","status":"live"
        }]
        event, reversed_teams = _match_visible_event(
            "Chelsea","Aston Villa",None,None,events,"football","2026-12-21T20:10:00Z"
        )
        self.assertEqual(event["id"],"fixture-live")
        self.assertFalse(reversed_teams)

    def test_author_person_is_not_misclassified_as_player(self):
        source = next(row for row in SOURCES if row["id"] == "oddscore")
        page = _Page()
        page.feed('<script type="application/ld+json">{"@type":"Person","name":"Site Author","jobTitle":"Editor"}</script>')
        self.assertEqual(_extract_page(source, source["url"], page, [], "2026-12-21T10:00:00Z"), [])

    def test_rejects_ambiguous_or_unmatched_fixture_data(self):
        source = next(row for row in SOURCES if row["id"] == "365scores")
        page = _Page()
        page.feed('''<script type="application/ld+json">
        {"@type":"SportsEvent","startDate":"2026-12-22T19:00:00Z",
         "homeTeam":{"name":"Unknown A"},"awayTeam":{"name":"Unknown B"}}
        </script>''')
        events = [{
            "id":"fixture-1","sport":"football","home":"Chelsea","away":"Arsenal",
            "startsAt":"2026-12-22T19:00:00Z","status":"scheduled"
        }]
        self.assertEqual(_extract_page(source, source["url"], page, events, "2026-12-21T00:00:00Z"), [])


    def test_extracts_explicit_odds_from_public_market_table(self):
        source = next(row for row in SOURCES if row["id"] == "oddspedia")
        page = _Page()
        page.feed("<table><tr><th>Market</th><th>Odds</th></tr>"
                  "<tr><td>Over 2.5 Goals</td><td>1.87</td></tr></table>")
        events = [{
            "id":"fixture-odds","sport":"football","home":"Chelsea","away":"Arsenal",
            "startsAt":"2026-12-22T19:00:00Z","status":"scheduled"
        }]
        # A single unambiguous event page is required before table values are attached.
        page.feed('<script type="application/ld+json">{"@type":"SportsEvent","startDate":"2026-12-22T19:00:00Z","homeTeam":{"name":"Chelsea"},"awayTeam":{"name":"Arsenal"}}</script>')
        rows = _extract_page(source, source["url"], page, events, "2026-12-21T10:00:00Z")
        odds = [row for row in rows if row["category"] == "odds"]
        self.assertEqual(len(odds), 1)
        self.assertEqual(odds[0]["odds"], 1.87)
        self.assertEqual(odds[0]["eventId"], "fixture-odds")

    def test_extracts_explicit_prediction_from_labeled_public_table(self):
        source = next(row for row in SOURCES if row["id"] == "sportsiqo")
        page = _Page()
        page.feed("<table><tr><th>Market</th><th>Prediction</th></tr>"
                  "<tr><td>Over 2.5 Goals</td><td>Over 2.5</td></tr></table>")
        page.feed('<script type="application/ld+json">{"@type":"SportsEvent","startDate":"2026-12-22T19:00:00Z","homeTeam":{"name":"Chelsea"},"awayTeam":{"name":"Arsenal"}}</script>')
        events = [{
            "id":"fixture-pick","sport":"football","home":"Chelsea","away":"Arsenal",
            "startsAt":"2026-12-22T19:00:00Z","status":"scheduled"
        }]
        rows = _extract_page(source, source["url"], page, events, "2026-12-21T10:00:00Z")
        picks = [row for row in rows if row["category"] == "prediction"]
        self.assertEqual(len(picks), 1)
        self.assertEqual(picks[0]["market"], "total")
        self.assertEqual(picks[0]["selection"], "over 2.5")
        self.assertEqual(picks[0]["eventId"], "fixture-pick")


if __name__ == "__main__":
    unittest.main()
