# Connecteur 1xBet — rencontres et cotes publiques

MONEY lit les flux sportifs publics prématch et direct de 1xBet Bénin, sans connexion à un compte, sans cookie de session et sans contournement de contrôle d'accès. Les URLs par défaut sont définies dans `scripts/one_xbet_authorized_feed.py`.

## Flux utilisés

- Prématch : `/service-api/main-line-feed/v3/games1x2`
- Direct : `/service-api/main-live-feed/v3/games1x2`
- Limite de demande : 20 événements par flux. Le paramètre est volontairement plafonné à 20 pour éviter les réponses HTTP 400 observées avec des valeurs supérieures.
- Variables facultatives : `ONE_XBET_FEED_URL`, `ONE_XBET_PREMATCH_FEED_URL`, `ONE_XBET_FEED_COUNT`.

## Données importées

Les rencontres sont normalisées par sport, compétition, équipes, date/heure UTC, état et score. Les statistiques en direct ne sont conservées que pour les champs explicitement autorisés.

Les cotes sont extraites uniquement lorsqu'une sélection nommée contient un prix décimal identifiable dans `eventGroups` ou `centralBlockEventGroups`. Elles sont associées à l'identifiant MONEY de la rencontre, puis conservées dans `data/snapshot.json` pour l'affichage de la fiche match. Les prix non identifiables sont ignorés : aucune cote n'est inventée.

## Limites

- La limite de 20 événements ne garantit pas une couverture d'une semaine complète. La période disponible dépend de ce que 1xBet retourne dans le flux public.
- Le format des groupes de marchés peut varier selon le sport et évoluer côté fournisseur. Un flux qui ne contient pas de sélection nommée exploitable peut fournir des rencontres sans cotes reconnues.
- Les cotes sont des prix observés par le bookmaker, pas des probabilités garanties ni des conseils de mise.
- Les données brutes et les éventuels en-têtes ne sont jamais enregistrés dans le dépôt.
- Aucun pari n'est placé depuis MONEY.

Le workflow « Actualisation sportive » actualise les données périodiquement. Après une collecte, vérifier l'état des deux fournisseurs 1xBet et le nombre de cotes historisées dans l'instantané.
