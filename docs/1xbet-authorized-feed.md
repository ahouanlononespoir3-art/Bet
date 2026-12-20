# Connecteur 1xBet — rencontres et cotes publiques

MONEY lit des flux sportifs publics 1xBet Bénin, sans connexion à un compte, sans cookie de session et sans contournement de contrôle d'accès.

## Flux utilisés

- Prématch principal : `/service-api/main-line-feed/v3/games1x2`
- Direct : `/service-api/main-live-feed/v3/games1x2`
- Calendrier étendu : `/service-api/LineFeed/Get1x2_VZip`, interrogé séparément pour les sports Football, Tennis, Basketball, Baseball, Volleyball et Hockey sur glace.
- Les flux v3 sont plafonnés à 50 événements par requête; les demandes supérieures ont renvoyé HTTP 400.
- Le calendrier étendu demande jusqu'à 100 événements par sport avec `tf=1500000`; la période réellement disponible dépend de la réponse du fournisseur.

Variables facultatives : `ONE_XBET_FEED_URL`, `ONE_XBET_PREMATCH_FEED_URL`, `ONE_XBET_FEED_COUNT`.

## Données importées

Les rencontres sont normalisées par sport, compétition, équipes, date/heure UTC, état et score. Les statistiques en direct ne sont conservées que pour les champs explicitement autorisés.

Les cotes décimales sont extraites des groupes `eventGroups` et `centralBlockEventGroups` du flux v3, ainsi que des sélections `E` du calendrier étendu. MONEY lit les identifiants de marché, les types de sélection, les coefficients et les paramètres de ligne, puis utilise les tables publiques de noms 1xBet lorsqu'elles sont accessibles. Le marché 1X2 dispose également d'un libellé de secours explicite.

Les rencontres des flux v3 et du calendrier étendu sont rapprochées par sport, compétition, équipes et date. Les identifiants des deux flux sont conservés pour rattacher les cotes. Les cotes sont ensuite associées à l'identifiant MONEY de la rencontre.

Seules les valeurs décimales valides sont enregistrées; aucun payload brut n'est conservé.

## Limites

- Le paramètre de calendrier étendu demande une fenêtre large, mais ne garantit pas à lui seul une couverture complète de sept jours. Le dernier coup d'envoi réellement reçu est vérifiable dans `data/snapshot.json`.
- Le flux v3 ne garantit pas l'intégralité des marchés détaillés de chaque fiche 1xBet; seuls les marchés effectivement présents dans ses groupes sont importés.
- Les cotes sont des prix observés par le bookmaker, pas des probabilités garanties ni des conseils de mise. Elles servent de référence de marché et au calcul des cotes cumulées des combinés; elles ne modifient pas les probabilités MONEY.
- Aucun pari n'est placé depuis MONEY.

Le workflow « Actualisation sportive » actualise les données périodiquement et réconcilie les commits concurrents avant de publier le snapshot.
