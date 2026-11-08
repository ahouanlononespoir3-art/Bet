# Feuille de route — SportPredict AI

## Phase 1 — Fondations
- [x] Créer le dépôt privé et la structure frontend/backend.
- [x] Poser le tableau de bord sans fausses données.
- [x] Ajouter l'authentification administrateur et protéger les routes.
- [x] Préparer la communication frontend/backend.
- [ ] Installer et exécuter le projet en local.
- [ ] Vérifier lint, TypeScript, build et tests backend.

## Phase 2 — Données sportives
- [x] Définir les modèles communs : compétitions, équipes/joueurs, rencontres et pronostics.
- [x] Ajouter SQLite pour le développement et PostgreSQL pour le déploiement.
- [x] Ajouter une fonction d'import idempotente pour éviter les doublons de rencontres.
- [x] Ajouter les routes internes de lecture des rencontres et les métriques du tableau de bord.
- [ ] Choisir et documenter les fournisseurs de données pour chaque discipline.
- [ ] Créer les connecteurs réels et importer calendriers, statistiques et résultats.
- [ ] Conserver provenance, heure de collecte et fraîcheur des données.
- [ ] Ajouter des migrations de schéma versionnées.

## Phase 3 — Analyse et prédictions
- [ ] Commencer par le football.
- [ ] Construire des modèles de base mesurables avant les modèles complexes.
- [ ] Produire probabilités, niveau de confiance et explications.
- [ ] Ne pas publier de sélection lorsque les données sont insuffisantes.
- [ ] Étendre ensuite au tennis, basketball et baseball.

## Phase 4 — Historique et évaluation
- [ ] Enregistrer chaque prédiction avec horodatage immuable.
- [ ] Vérifier automatiquement les résultats.
- [ ] Mesurer taux de réussite, Brier Score et calibration.
- [ ] Évaluer les modèles sur des données non utilisées pour l'entraînement.

## Phase 5 — Accès privé et exploitation
- [x] Mettre en place une authentification administrateur obligatoire dans le code.
- [x] Protéger les routes et l'API interne.
- [ ] Configurer les secrets sur l'hébergeur et valider le déploiement privé.
- [ ] Ajouter sauvegardes, journalisation et surveillance.
- [ ] Tester sur mobile.

## Principes
- Aucune probabilité n'est une certitude.
- Ne jamais inventer des données ou des résultats.
- Ne pas modifier rétroactivement les prédictions enregistrées.
- Les combinés doivent tenir compte des dépendances entre événements.
- Un dépôt GitHub privé ne rend pas automatiquement le site déployé privé.
