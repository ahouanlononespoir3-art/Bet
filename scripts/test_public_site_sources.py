import unittest

from scripts.public_site_sources import (
    SOURCES, _Page, _extract_page, _jsonld_events, _links_to_crawl, _norm,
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
            "performer":{"@type":"Person","name":"Example Player","jobTitle":"Forward"}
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


if __name__ == "__main__":
    unittest.main()
