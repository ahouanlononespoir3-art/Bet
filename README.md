# SportPredict AI

Plateforme web privée d'analyse et de prédictions sportives : football, tennis, basketball et baseball.

## État actuel

Le dépôt contient une interface Next.js, une API Python/FastAPI, une connexion administrateur et une base de données SQLAlchemy. SQLite est utilisé par défaut en développement ; PostgreSQL est prévu pour le déploiement.

Les modèles de données couvrent les compétitions, les équipes/joueurs, les rencontres et les pronostics. L'import de rencontres est idempotent : une même rencontre provenant d'une même source met à jour son enregistrement au lieu de créer un doublon.

**Les connecteurs vers des fournisseurs sportifs et le moteur de prédiction ne sont pas encore branchés.** Le tableau de bord n'invente donc aucun match ni aucune probabilité.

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

## Qualité et limites

- Les tests backend sont dans `backend/tests`.
- Le modèle conserve la source et l'identifiant externe de chaque rencontre.
- Les migrations de schéma versionnées restent à ajouter avant une exploitation durable.
- Les fournisseurs de données sportives, modèles de prédiction et contrôles automatiques des résultats restent à intégrer.
- Un dépôt privé ne rend pas automatiquement le site déployé privé.
- Les probabilités ne garantissent jamais un résultat ou un gain.
