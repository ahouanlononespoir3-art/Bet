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
- [x] Ajouter une fonction d'import idempotente pour éviter les doublons d'une même source.
- [x] Ajouter les routes internes de lecture des rencontres et les métriques du tableau de bord.
- [ ] Choisir et documenter les fournisseurs de données pour chaque discipline.
- [ ] Créer les connecteurs réels et importer calendriers, statistiques et résultats.
- [x] Conserver provenance, identifiant externe, JSON source et heure de collecte sur les rencontres importées.\n- [ ] Ajouter des alertes de fraîcheur des données.
- [ ] Ajouter des migrations de schéma versionnées.

## Phase 3 — Analyse et prédictions
- [x] Construire un premier moteur explicable dédié au football.
- [x] Analyser les 10 derniers matchs terminés de chaque équipe, du plus récent au plus ancien.
- [x] Exposer l'adversaire, la date, le score, les buts marqués/encaissés, le résultat et le lieu.
- [x] Calculer les totaux, moyennes et indicateurs de forme récente pondérés par récence.
- [x] Prendre en compte les performances domicile/extérieur lorsque l'échantillon est suffisant.
- [x] Exposer les 5 dernières confrontations directes et les pondérer de façon limitée si au moins 2 sont disponibles.
- [x] Calculer les moyennes de buts de l'historique global des matchs terminés présents en base.
- [x] Calculer les probabilités 1X2, Plus de 1,5, Plus de 2,5, Moins de 2,5 et BTTS avec une loi de Poisson.
- [x] S'abstenir si moins de 30 matchs globaux ou moins de 5 matchs pour l'une des équipes sont disponibles.
- [x] Ajouter des tests ciblant les dix derniers matchs, l'adversaire et l'exclusion des matchs postérieurs au coup d'envoi.
- [ ] Enregistrer les prédictions publiées et empêcher leur modification rétroactive.
- [ ] Évaluer le modèle (Brier Score, calibration, comparaison à une référence).
- [ ] Ajuster les seuils sur un historique hors échantillon.
- [ ] Étendre les modèles aux autres disciplines après validation de leurs données historiques.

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
- Un dépôt privé ne rend pas automatiquement le site déployé privé.

## Moteur football v3 — méthode et limites

Le moteur utilise les dix derniers matchs disponibles par équipe, pondère davantage les résultats récents, stabilise les moyennes d'équipe avec la moyenne globale, tient compte du lieu de la rencontre lorsque l'échantillon le permet et ajoute les cinq dernières confrontations directes avec une pondération plafonnée à 15 %. Il n'utilise que les rencontres terminées avant l'heure du match à analyser. Les seuils (30 matchs globaux, 5 par équipe et 62 % pour publier une sélection) sont des garde-fous provisoires, pas une preuve de fiabilité. Les données doivent être complétées par des fournisseurs réels et le modèle doit être évalué hors échantillon avant usage réel.


## Import football — connecteur initial
Le connecteur API-Football lit les rencontres d'une liste explicite de couples ligue/saison. Une requête est envoyée par couple, les scores ne sont conservés que si le statut fournisseur indique une fin de match, et les rencontres sont mises à jour de façon idempotente. La clé reste dans `backend/.env`, jamais dans le dépôt. Le forfait gratuit annonce 100 requêtes par jour et certaines saisons peuvent être indisponibles. L'import initial doit être déclenché manuellement et vérifié avant de faire confiance aux analyses.
