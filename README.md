# SportPredict AI

Plateforme web privée d'analyse et de prédictions sportives : football, tennis, basketball et baseball.

## État actuel

Le dépôt contient une interface Next.js, une API Python/FastAPI, une connexion administrateur et une base SQLAlchemy. SQLite est utilisé par défaut en développement ; PostgreSQL est prévu pour le déploiement.

Le moteur football v3 est un modèle statistique explicable (Poisson), pas encore une IA entraînée. Il examine les dix derniers matchs terminés de chaque équipe, les adversaires, les scores, les buts marqués/encaissés, la forme récente, les performances domicile/extérieur, les confrontations directes et les moyennes globales présentes en base. Il calcule des probabilités 1X2, over/under et BTTS, et s'abstient lorsque l'échantillon est trop faible. Le seuil de publication de 62 % est provisoire et ne garantit aucun résultat.

## Fournisseurs football

Deux fournisseurs complémentaires sont désormais intégrés :

1. API Ninjas : source principale pour les calendriers et résultats de la saison en cours sur les compétitions couvertes par son offre gratuite. La documentation indique notamment Premier League, Liga, Bundesliga, Serie A, Ligue 1, Ligue des champions, Ligue Europa et MLS. Le forfait gratuit ne fournit pas les scores/minutes en direct ; les résultats finaux sont disponibles après les matchs.
2. API-Football / API-Sports : source complémentaire pour les saisons historiques autorisées par le forfait du compte. Le forfait gratuit peut ne pas inclure la saison en cours.

La couverture et les quotas doivent être vérifiés dans les comptes fournisseurs. L'offre gratuite API Ninjas n'autorise pas l'utilisation commerciale. Consulte les conditions officielles avant toute utilisation publique ou commerciale.

Pour éviter de compter deux fois des rencontres dans les statistiques globales, configure API-Football uniquement sur des saisons historiques qui ne chevauchent pas les compétitions/saisons importées par API Ninjas.

## Prérequis

- Node.js 20.9 ou plus récent
- npm
- Python 3.11 à 3.13 recommandé

## Secrets et configuration

1. Copier le fichier .env.example vers .env.local à la racine pour Next.js et vers backend/.env pour FastAPI.
2. Définir le même INTERNAL_API_TOKEN dans les deux fichiers.
3. Définir ADMIN_USERNAME, le hash bcrypt ADMIN_PASSWORD_HASH et AUTH_SECRET dans .env.local.
4. Définir FOOTBALL_API_NINJAS_KEY dans backend/.env pour la saison en cours.
5. Facultatif : définir API_FOOTBALL_KEY et FOOTBALL_IMPORT_LEAGUES pour l'historique.
6. Ne jamais publier les fichiers contenant des secrets.

Créer une clé API Ninjas : https://api-ninjas.com/register

## Démarrer le frontend

~~~
npm install
npm run dev
~~~

Ouvrir http://localhost:3000.

## Démarrer le backend

~~~
python -m venv .venv
# Windows PowerShell : .venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
~~~

## Configuration des fournisseurs dans backend/.env

~~~
FOOTBALL_API_NINJAS_KEY=TA_CLE_API_NINJAS
FOOTBALL_API_NINJAS_LEAGUES=epl,laliga,bundesliga,seriea,ligue1,ucl,uel,mls
API_NINJAS_BASE_URL=https://api.api-ninjas.com

API_FOOTBALL_KEY=TA_CLE_API_FOOTBALL
FOOTBALL_IMPORT_LEAGUES=39:2024,61:2024
API_FOOTBALL_BASE_URL=https://v3.football.api-sports.io
~~~

Les valeurs API-Football sont des exemples : vérifie les identifiants de ligues et saisons accessibles dans ton compte. API Ninjas sélectionne automatiquement la saison courante lorsque le paramètre saison est omis.

## Importer les données

Depuis la racine du dépôt, après installation des dépendances :

~~~
python -m backend.import_football
~~~

L'import interroge chaque fournisseur configuré et enregistre les rencontres reçues. Une erreur chez l'un n'empêche pas l'import réussi de l'autre. L'import est idempotent par fournisseur et identifiant externe. Le connecteur API Ninjas parcourt les pages de 50 matchs pour chaque compétition configurée.

Le forfait gratuit API Ninjas masque les scores pendant les matchs en cours. Le système ne les utilise donc pas comme résultats terminés. Les matchs finalisés avec un score valide sont pris en compte.

## Routes internes

- GET /api/v1/dashboard : métriques et pronostics en attente.
- GET /api/v1/events : rencontres enregistrées.
- GET /api/v1/events/{id}/analysis : analyse détaillée d'une rencontre.
- GET /api/v1/providers : état de configuration des deux fournisseurs.
- POST /api/v1/import/football : import multi-fournisseur.

Toutes les routes /api/v1 nécessitent l'en-tête X-Internal-Token.

## Qualité et limites

- Les tests backend sont dans backend/tests.
- Les rencontres conservent leur source, identifiant externe, JSON source et heure de collecte.
- Les migrations de schéma versionnées restent à ajouter.
- Le contrôle automatique et la surveillance de fraîcheur des résultats restent à intégrer.
- Le modèle doit être évalué hors échantillon (Brier Score, calibration et comparaison à une référence) avant de considérer ses probabilités comme fiables.
- Les moteurs tennis, basketball et baseball ne sont pas encore implémentés.
- Un dépôt privé ne rend pas automatiquement le site déployé privé.
- Les probabilités ne garantissent jamais un résultat ou un gain.
