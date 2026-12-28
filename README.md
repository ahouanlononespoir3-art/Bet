# MONEY · analyses sportives

Plateforme gratuite et indépendante d’estimations sportives, en français et adaptée au téléphone. MONEY n’accepte pas de paris. Les probabilités sont des estimations sans garantie de gain.

## Démarrer en local

1. Installer Node.js 24 et Python 3.
2. Dans le dossier du projet, lancer npm ci.
3. Lancer npm run refresh pour collecter les rencontres et générer les prévisions de départ.
4. Lancer npm run dev et ouvrir http://localhost:3000.

Les pages publiques sont accessibles sans compte. /admin est réservé à l’administrateur et requiert ADMIN_USERNAME, ADMIN_PASSWORD_HASH et un AUTH_SECRET d’au moins 32 caractères. Configurez ces secrets dans l’hébergement. N’utilisez jamais la même valeur que dans un autre compte.

## Sources gratuites

- OpenFootball, fichiers JSON ouverts des résultats et calendriers de football, licence CC0.
- OpenLigaDB, résultats et horaires de football complémentaires, avec attribution et licence ODbL.
- TheSportsDB, événements de saison NBA, MLB, NHL et NFL avec quota public limité. Les erreurs de quota ne bloquent pas la collecte.
- NHL, calendrier officiel de la semaine et résultats finaux via l’API calendrier autorisée, une requête par collecte.
- football-data.org, API gratuite facultative. Ajouter FOOTBALL_DATA_TOKEN comme secret GitHub Actions.
- API-Sports, connecteur facultatif partagé via API_FOOTBALL_KEY pour football, NBA, basket, baseball, hockey, AFL, rugby et NFL. Les routes sportives sont v3.football.api-sports.io, v2.nba.api-sports.io et v1.{basketball,baseball,hockey,afl,rugby,american-football}.api-sports.io. Si une saison récente est refusée ou ne renvoie aucun match, la collecte essaie automatiquement les deux saisons précédentes.
- API Ninjas reste facultative et inactive sans FOOTBALL_API_NINJAS_KEY.

Les collecteurs utilisent des API et flux autorisés ainsi que des fichiers publics, limitent les requêtes et enregistrent l’état des sources. OpenLigaDB est attribué dans l’interface. Consultez les conditions en vigueur des fournisseurs.

## Prévisions et transparence

Le football utilise les scores historiques d’une compétition, une distribution de Poisson et un classement Elo. Le basketball, le baseball, le hockey, le football américain, le football australien et le rugby reçoivent une estimation du vainqueur et des seuils de total et de handicap. Les seuils de ces marchés sont des lignes statistiques, pas des cotes.

Chaque événement a un choix principal, des marchés supplémentaires adaptés au sport, un score de confiance distinct de la probabilité, une explication et une provenance. Lorsque les données manquent, le modèle produit une estimation de secours de confiance faible. Les scores passés ne sont jamais utilisés avant leur résultat.

L’accord présenté dans une fiche compare les modèles Poisson/Forme et Elo. Les fournisseurs actifs apportent des calendriers et des résultats, pas des pronostics indépendants. L’application ne prétend pas à un consensus de pronostiqueurs externes.

Les combinés utilisent des rencontres distinctes et les probabilités du choix principal. Leur produit suppose l’indépendance et reste indicatif. Une cote n’est affichée que si elle a été fournie. Aucune cote cible n’est fabriquée.

## Mise à jour automatique

GitHub Actions lance l’actualisation toutes les six heures et enregistre le nouvel instantané. Les commits sur main déclenchent un déploiement Vercel si le dépôt est relié à l’application. Un lancement manuel est disponible dans l’onglet Actions. Les tests web et backend sont aussi exécutés sur les branches de travail et les demandes de fusion.

Secrets GitHub facultatifs : FOOTBALL_DATA_TOKEN, FOOTBALL_API_NINJAS_KEY, API_FOOTBALL_KEY. Une même clé API-Sports sert aux routes sportives listées ci-dessus.

Variables GitHub facultatives : FOOTBALL_API_NINJAS_LEAGUES avec cinq compétitions maximum par collecte, et FOOTBALL_IMPORT_LEAGUES avec cinq paires identifiant:saison maximum.

Les données déjà intégrées restent consultables quand un fournisseur échoue. La collecte ne remplace pas un instantané valable par une réponse vide.

## API

- GET /api/v1?resource=upcoming
- GET /api/v1?resource=history
- GET /api/v1?resource=sources

Toutes les routes lisent le dernier instantané et répondent en JSON.

## PWA, favoris et notifications

Le site propose l’installation PWA et une page hors ligne. Les favoris restent sur l’appareil. Les rappels push utilisent le service worker, Supabase et une tâche GitHub Actions toutes les cinq minutes ; sans configuration, les rappels locaux restent disponibles lorsque le site est ouvert.

Pour activer les notifications push :

1. Appliquer `supabase/migrations/20261228230000_money_web_push.sql` au projet Supabase.
2. Générer une paire de clés avec `npx web-push generate-vapid-keys`. Garder la clé privée secrète.
3. Dans Vercel, définir `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` et `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
4. Dans les secrets GitHub, définir `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et `VAPID_SUBJECT` (par exemple `mailto:admin@example.com`).
5. Dans les variables GitHub Actions, définir `MONEY_PUSH_ENABLED` à `true`.

Les clés VAPID publique et privée doivent provenir de la même paire. Ne jamais exposer la clé privée ou la clé `service_role` dans le navigateur ou dans Git. L’envoi périodique s’exécute uniquement après activation explicite de la variable GitHub.

## Import CSV

Un fichier CSV peut charger des calendriers et résultats vérifiés avec npm run import:csv -- --file chemin/rencontres.csv. Un modèle vide est fourni dans data/import-template.csv. Les colonnes obligatoires sont sport, competition, home, away, startsAt, status, homeScore et awayScore. La date doit être ISO, les scores sont renseignés uniquement après un résultat vérifié. L’import actualise l’instantané local, puis doit être commité et déployé.

## Ajouter une source ou un sport

Le guide détaillé est disponible dans docs/SOURCES-ET-SPORTS.md. Toute nouvelle source doit respecter sa licence, utiliser un quota borné, signaler sa provenance et préserver un chemin de secours.

## Vérifier les changements

- npm test vérifie le moteur, les dates, les résultats et les combinés.
- npm run typecheck vérifie les types.
- npm run lint vérifie le style du code.
- npm run backtest génère PERFORMANCE.md.

Le backend FastAPI et ses connecteurs historiques restent dans backend/ pour compatibilité. L’interface actuelle lit un instantané mis à jour par GitHub Actions. Les secrets d’administration doivent être configurés séparément dans Vercel.
