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
- TheSportsDB, événements de la saison NBA, MLB, NHL et NFL avec quota public limité. Les erreurs de quota ne bloquent pas la collecte.
- football-data.org, API gratuite facultative. Ajouter FOOTBALL_DATA_TOKEN comme secret GitHub Actions.
- API Ninjas et API-Football, connecteurs historiques conservés et désactivés sans clé. Ils ne sont sollicités que si leurs clés sont renseignées. N’utilisez qu’un accès gratuit et respectez les limites de votre compte.

Aucun site privé n’est scrapé. Les collecteurs utilisent les API documentées et les fichiers publics, limitent les requêtes et enregistrent l’état des sources. OpenLigaDB est attribué dans l’interface. Consultez les conditions en vigueur des fournisseurs.

## Prévisions et transparence

Le football utilise les scores historiques d’une compétition, une distribution de Poisson et un classement Elo. Le basketball, le baseball, le hockey et le football américain reçoivent une estimation du vainqueur et des seuils de total et de handicap. Les seuils de ces marchés sont des lignes statistiques, pas des cotes.

Chaque événement a un choix principal, des marchés supplémentaires adaptés au sport, un score de confiance distinct de la probabilité, une explication et une provenance. Lorsque les données manquent, le modèle produit une estimation de secours de confiance faible. Les scores passés ne sont jamais utilisés avant leur résultat.

L’accord présenté dans une fiche compare les modèles Poisson/Forme et Elo. Les fournisseurs actifs apportent des calendriers et des résultats, pas des pronostics indépendants. L’application ne prétend pas à un consensus de pronostiqueurs externes.

Les combinés utilisent des rencontres distinctes et les probabilités du choix principal. Leur produit suppose l’indépendance et reste indicatif. Une cote n’est affichée que si elle a été fournie. Aucune cote cible n’est fabriquée.

## Mise à jour automatique

GitHub Actions lance l’actualisation toutes les six heures et enregistre le nouvel instantané. Les commits sur main déclenchent un déploiement Vercel si le dépôt est relié à l’application. Un lancement manuel est disponible dans l’onglet Actions. Les tests web et backend sont aussi exécutés sur les branches de travail et les demandes de fusion.

Secrets GitHub facultatifs : FOOTBALL_DATA_TOKEN, FOOTBALL_API_NINJAS_KEY, API_FOOTBALL_KEY.

Variables GitHub facultatives : FOOTBALL_API_NINJAS_LEAGUES avec cinq compétitions maximum par collecte, et FOOTBALL_IMPORT_LEAGUES avec cinq paires identifiant:saison maximum.

Les données déjà intégrées restent consultables quand un fournisseur échoue. La collecte ne remplace pas un instantané valable par une réponse vide.

## API

- GET /api/v1?resource=upcoming
- GET /api/v1?resource=history
- GET /api/v1?resource=sources

Toutes les routes lisent le dernier instantané et répondent en JSON.

## PWA, favoris et notifications

Le site propose l’installation PWA et une page hors ligne. Les favoris restent sur l’appareil. Le service worker peut afficher une notification push reçue. L’inscription et l’envoi automatique exigent un stockage durable et des clés VAPID, encore absents.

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
