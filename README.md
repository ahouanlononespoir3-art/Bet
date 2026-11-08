# SportPredict AI

Plateforme web privée d'analyse et de prédictions sportives : football, tennis, basketball et baseball.

## État du projet

La première fondation technique est en cours de mise en place. Le dépôt contient :
- une interface Next.js / TypeScript ;
- une API Python / FastAPI indépendante ;
- une documentation de démarrage et une feuille de route.

> Les probabilités affichées dans l'interface sont des exemples de démonstration, pas des prédictions réelles. Aucune garantie de résultat ou de gain.

## Prérequis

- Node.js 20.9 ou plus récent
- npm
- Python 3.11 à 3.13 recommandé

## Démarrer le frontend

```bash
npm install
npm run dev
```

Ouvrir http://localhost:3000.

## Démarrer le backend

Dans un autre terminal :

```bash
python -m venv .venv
# Windows PowerShell : .venv\Scripts\Activate.ps1
# macOS/Linux : source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
```

Documentation API : http://localhost:8000/docs.

## Configuration

Copier `.env.example` vers `.env.local` pour le frontend et ajouter les variables nécessaires. Ne jamais versionner de clés API ou mots de passe.

## Confidentialité

Le dépôt GitHub est privé. Cela ne rend pas automatiquement une application déployée privée : une authentification obligatoire sera mise en place avant tout déploiement public.

## Prochaines étapes

Voir [docs/ROADMAP.md](docs/ROADMAP.md).
