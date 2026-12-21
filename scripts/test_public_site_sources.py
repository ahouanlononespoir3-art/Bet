import unittest

from scripts.public_site_sources import SOURCES, _jsonld_events, _norm


class PublicSiteSourceTests(unittest.TestCase):
    def test_be_soccer_is_excluded_until_authorised(self):
        self.assertFalse(any("besoccer" in source["url"].lower() for source in SOURCES))

    def test_approved_sources_are_registered(self):
        ids = {source["id"] for source in SOURCES}
        self.assertIn("365scores", ids)
        self.assertIn("sofascore", ids)
        self.assertIn("followyourplayer", ids)
        self.assertIn("eaglepredict", ids)

    def test_extracts_only_structured_event_metadata(self):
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


if __name__ == "__main__":
    unittest.main()
