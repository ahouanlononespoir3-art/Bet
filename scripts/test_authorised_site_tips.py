import datetime as dt
import unittest

from scripts.authorised_site_tips import Page, _candidate_links, _date, _pick


class AuthorisedSiteAdapterTests(unittest.TestCase):
    def test_sportytrader_detail_links_are_whitelisted(self):
        page = Page()
        page.feed('<a href="/pronostics/chelsea-aston-villa-395304/">Pronostic</a>'
                  '<a href="https://example.com/pronostic">external</a>')
        links = _candidate_links("sportytrader", page, "https://www.sportytrader.com/pronostics/")
        self.assertEqual(links, ["https://www.sportytrader.com/pronostics/chelsea-aston-villa-395304/"])

    def test_ruedesjoueurs_detail_links_are_whitelisted(self):
        page = Page()
        page.feed('<a href="/pronostic/chelsea-aston-villa-5795569.html">Chelsea</a>')
        links = _candidate_links("ruedesjoueurs", page, "https://www.ruedesjoueurs.com/")
        self.assertEqual(links, ["https://www.ruedesjoueurs.com/pronostic/chelsea-aston-villa-5795569.html"])

    def test_french_datetime_is_parsed(self):
        now = dt.datetime(2026, 12, 21, tzinfo=dt.timezone.utc)
        self.assertEqual(_date("Match prévu lundi 21 décembre 2026 à 21:00", now),
                         "2026-12-21T21:00:00Z")

    def test_explicit_editorial_pick_is_extracted(self):
        self.assertIn("Chelsea ne perd pas", _pick("Le pronostic : Chelsea ne perd pas & plus de 2,5 buts dans le match"))

    def test_unrecognised_pick_is_not_invented(self):
        self.assertIsNone(_pick("Chelsea devrait avoir la possession du ballon."))


if __name__ == "__main__":
    unittest.main()
