# SportPredict AI

Plateforme web privée d'analyse et de prédictions sportives : football, tennis, basketball et baseball.

## État actuel

Le dépôt contient une interface Next.js, une API Python/FastAPI, une connexion administrateur et une base SQLAlchemy. SQLite est utilisé par défaut en développement ; PostgreSQL est prévu pour le déploiement.

Les modèles couvrent les compétitions, les équipes/joueurs, les rencontres et les pronostics. L'import d'une rencontre est idempotent pour une même source et un même identifiant externe.

Le moteur football v3 est un modèle statistique explicable (Poisson), pas encore une IA entraînée. Pour une rencontre à venir, il examine :
- les 10 derniers matchs terminés disponibles de chaque équipe, du plus récent au plus ancien ;
- les adversaires, scores, buts marqués/encaissés, résultats et lieux de chaque match ;
- les totaux et moyennes de buts, ainsi que la forme récente pondérée ;
- les performances domicile/extérieur lorsqu'il existe assez de données ;
- les 5 dernières confrontations directes, avec une pondération limitée ;
- l'historique global des matchs de football terminés présents dans la base, toutes compétitions confondues.

Le moteur calcule des buts attendus puis des probabilités pour 1X2, plus/moins de buts et les deux équipes marquent. Il s'abstient si l'historique global compte moins de 30 matchs ou si une équipe compte moins de 5 matchs. Le seuil de publication de 62 % est provisoire et n'est pas une garantie de réussite.

Les connecteurs vers les fournisseurs sportifs restent à intégrer. Sans données historiques réelles et suffisamment complètes dans la base, le moteur ne peut pas produire de pronostics réels.

## Prérequis

- Node.js 20.9 ou plus récent
- npm
- Python 3.11 à 3.13 recommandé

## Secrets et configuration

1. Copier `.env.example` vers `.env.local` à la racine pour Next.js et vers `backend/.env` pour FastAPI.
2. Définir le même `INTERNAL_API_TOKEN` dans les deux fichiers.
3. Définir `ADMIN_USERNAME`, un hash bcrypt dans `ADMIN_PASSWORD_HASH` et un `AUTH_SECRET` aléatoire d'au moins 32 caractères dans `.env.local`.
4. Pour le backend, définir `DATABASE_URL=sqlite:///./sportpredict.db` (défaut) ou une URL PostgreSQL.
5. Ne jamais publier les fichiers de secrets.

Générer un hash bcrypt après installation des dépendances Node :

```bash
node -e "const b=require('bcryptjs'); console.log(b.hashSync(process.argv[1], 12))" "REMPLACE_PAR_UN_MOT_DE_PASSE_LONG"
```

Générer un secret aléatoire :

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Démarrer le frontend

```bash
npm install
npm run dev
```

Ouvrir http://localhost:3000.

## Démarrer le backend

```bash
python -m venv .venv
# Windows PowerShell : .venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
```

La base SQLite et ses tables sont initialisées au démarrage. L'API de santé est disponible sur `/health`. Les routes `/api/v1` nécessitent l'en-tête interne `X-Internal-Token`.

## Routes internes

- `GET /api/v1/dashboard` : métriques, sports et pronostics en attente.
- `GET /api/v1/events` : rencontres enregistrées.
- `GET /api/v1/events?sport=football` : filtre par discipline.
- `GET /api/v1/events/{id}/analysis` : analyse détaillée d'une rencontre, forme récente, confrontations directes et probabilités.

## Qualité et limites

- Les tests backend sont dans `backend/tests`.
- Chaque rencontre conserve la source et l'identifiant externe.
- Les migrations de schéma versionnées restent à ajouter avant une exploitation durable.
- Les fournisseurs de données réelles et le contrôle automatique des résultats restent à intégrer.
- Le modèle football doit être évalué sur des données historiques hors échantillon (Brier Score, calibration et comparaison à une référence) avant de considérer ses probabilités comme fiables.
- Les moteurs tennis, basketball et baseball ne sont pas encore implémentés.
- Un dépôt privé ne rend pas automatiquement le site déployé privé.
- Les probabilités ne garantissent jamais un résultat ou un gain.
