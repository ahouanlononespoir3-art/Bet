# Feuille de route — SportPredict AI

## Phase 1 — Fondations
- [x] Créer le dépôt privé et la structure frontend/backend.
- [x] Poser le premier tableau de bord de démonstration.
- [ ] Installer et exécuter le projet en local.
- [ ] Vérifier les contrôles qualité (lint, TypeScript, build).
- [ ] Définir la configuration de développement et les environnements.

## Phase 2 — Données sportives
- [ ] Choisir et documenter les fournisseurs de données pour chaque discipline.
- [ ] Créer les modèles de données : sports, compétitions, équipes/joueurs, rencontres.
- [ ] Importer les calendriers et statistiques avec gestion des quotas.
- [ ] Conserver la provenance, l'heure de collecte et la fraîcheur des données.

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
- [ ] Mettre en place une authentification administrateur obligatoire.
- [ ] Protéger toutes les routes et l'API.
- [ ] Ajouter sauvegardes, journalisation et surveillance.
- [ ] Tester sur mobile et préparer le déploiement privé.

## Principes
- Aucune probabilité n'est une certitude.
- Ne jamais inventer des données ou des résultats.
- Ne pas modifier rétroactivement les prédictions enregistrées.
- Les combinés doivent tenir compte des dépendances entre événements.
- Le dépôt privé ne suffit pas à protéger une application déployée : l'authentification reste obligatoire.
