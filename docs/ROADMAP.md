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
- [x] Commencer par un moteur de base dédié au football.
- [x] Calculer les probabilités 1X2, Plus de 1,5, Plus de 2,5, Moins de 2,5 et les deux équipes marquent avec une loi de Poisson.
- [x] Exposer les 10 derniers matchs de chaque équipe avec adversaire, score, buts marqués/encaissés et résultat.
- [x] Exposer les 5 dernières confrontations directes et les intégrer à 20 % de pondération lorsqu'au moins 2 sont disponibles.
- [x] Afficher les moyennes globales de buts de l'historique football présent dans la base.
- [x] Produire un niveau de confiance, un échantillon utilisé et une explication.
- [x] S'abstenir si moins de 30 matchs de football terminés disponibles dans la base ou moins de 5 matchs par équipe sont disponibles.
- [ ] Enregistrer les prédictions publiées et empêcher leur modification rétroactive.
- [ ] Évaluer le modèle (Brier Score, calibration, comparaison à une référence).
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
- Un dépôt GitHub privé ne rend pas automatiquement le site déployé privé.


### Moteur football v1
Le moteur actuel est un modèle statistique de référence, pas un modèle d'IA entraîné. Il utilise les buts marqués/encaissés sur les 10 derniers matchs disponibles par équipe, affiche l'adversaire et le score de chaque rencontre, ajoute les 5 dernières confrontations directes (pondérées à 20 % si au moins 2 sont disponibles), une moyenne de buts de l'historique local et une correction domicile/extérieur. Il ne produit une sélection que si l'historique comprend au moins 30 matchs terminés et 5 matchs pour chacune des deux équipes. Les sélections proposées doivent dépasser 62 %. Les seuils sont provisoires et devront être évalués sur des résultats historiques hors échantillon.
