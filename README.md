# SportPredict AI

Plateforme web privée d'analyse et de prédictions sportives : football, tennis, basketball et baseball.

## État actuel

Le dépôt contient une interface Next.js, une API Python/FastAPI, une connexion administrateur par mot de passe et une communication serveur-à-serveur protégée par un secret partagé.

Les données sportives et les probabilités réelles ne sont pas encore branchées. Le tableau de bord n'invente aucun match ni résultat : il affiche un état vide tant que les fournisseurs ne sont pas configurés.

## Prérequis

- Node.js 20.9 ou plus récent
- npm
- Python 3.11 à 3.13 recommandé

## Configuration des secrets

1. Copier `.env.example` vers `.env.local` à la racine du projet pour Next.js, puis vers `backend/.env` pour FastAPI. Utiliser les mêmes valeurs pour `INTERNAL_API_TOKEN` dans les deux fichiers.
2. Définir `ADMIN_USERNAME` avec ton identifiant administrateur.
3. Générer un hash bcrypt pour le mot de passe, puis le placer dans `ADMIN_PASSWORD_HASH`. Ne place jamais le mot de passe en clair dans le dépôt.
4. Générer deux secrets aléatoires distincts d'au moins 32 caractères pour `AUTH_SECRET` et `INTERNAL_API_TOKEN`.
5. Garder `.env.local` hors de Git. Le fichier est ignoré par `.gitignore`.

Pour générer un hash bcrypt après installation des dépendances Node :

```bash
node -e "const b=require('bcryptjs'); console.log(b.hashSync(process.argv[1], 12))" "REMPLACE_PAR_UN_MOT_DE_PASSE_LONG"
```

Pour générer des secrets aléatoires avec Node :

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copier le premier secret dans `AUTH_SECRET` et générer un autre secret distinct pour `INTERNAL_API_TOKEN`. Ne partage pas ces valeurs dans une conversation ou un dépôt.

## Démarrer le frontend

```bash
npm install
npm run dev
```

Ouvrir http://localhost:3000. Les pages privées redirigent vers /login tant que la session administrateur n'est pas valide.

## Démarrer le backend

Le backend lira `backend/.env` automatiquement. Vérifier que `INTERNAL_API_TOKEN` y correspond exactement à celui de `.env.local`, puis :

```bash
python -m venv .venv
# Windows PowerShell : .venv\Scripts\Activate.ps1
# macOS/Linux : source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
```

Le endpoint public est http://localhost:8000/health. Les routes /api/v1 nécessitent l'en-tête interne X-Internal-Token. Le frontend appelle le backend côté serveur avec `BACKEND_API_URL` et `INTERNAL_API_TOKEN`.

## Sécurité et limites

- Le cookie de session est HttpOnly, SameSite Strict et Secure en production.
- Les mots de passe sont vérifiés à partir d'un hash bcrypt.
- Les routes de l'application sont protégées par middleware.
- L'API métier exige un secret interne partagé.
- Prévoir une limitation des tentatives de connexion au niveau de l'hébergeur ou d'un service de protection avant une mise en production.
- Un dépôt GitHub privé ne rend pas automatiquement le site déployé privé. Configurer les variables secrètes sur l'hébergeur et tester l'accès sans session avant tout usage.
- Les fournisseurs sportifs, les modèles de prédiction et le contrôle automatique des résultats restent à intégrer.

Aucune probabilité ne garantit un résultat ou un gain.
