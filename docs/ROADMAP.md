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
- [x] Ajouter une fonction d'import idempotente.
- [x] Ajouter les routes internes de lecture des rencontres et les métriques.
- [x] Choisir deux sources complémentaires pour le football : API Ninjas (saison actuelle) et API-Football (historique accessible).
- [x] Créer les connecteurs et l'import multi-fournisseur des calendriers et résultats football.
- [x] Conserver provenance, identifiant externe, JSON source et heure de collecte.
- [ ] Dédupliquer les rencontres entre fournisseurs lorsque des saisons se chevauchent.
- [ ] Ajouter des alertes de fraîcheur des données.
- [ ] Ajouter des migrations de schéma versionnées.

## Phase 3 — Analyse et prédictions
- [x] Construire un premier moteur explicable dédié au football.
- [x] Analyser les dix derniers matchs terminés de chaque équipe.
- [x] Exposer l'adversaire, la date, le score, les buts marqués/encaissés, le résultat et le lieu.
- [x] Calculer les totaux, moyennes et indicateurs de forme récente.
- [x] Prendre en compte les performances domicile/extérieur lorsque l'échantillon est suffisant.
- [x] Exposer les cinq dernières confrontations directes.
- [x] Calculer les moyennes de buts de l'historique global présent en base.
- [x] Calculer les probabilités 1X2, over/under et BTTS avec une loi de Poisson.
- [x] S'abstenir si l'échantillon global ou par équipe est trop faible.
- [ ] Enregistrer les prédictions publiées et empêcher leur modification rétroactive.
- [ ] Évaluer le modèle (Brier Score, calibration, comparaison à une référence).
- [ ] Ajuster les seuils sur un historique hors échantillon.
- [ ] Étendre les modèles aux autres disciplines après validation de leurs données.

## Phase 4 — Historique et évaluation
- [ ] Enregistrer chaque prédiction avec horodatage immuable.
- [ ] Vérifier automatiquement les résultats.
- [ ] Mesurer taux de réussite, Brier Score et calibration.
- [ ] Évaluer les modèles sur des données non utilisées pour l'entraînement.

## Phase 5 — Accès privé et exploitation
- [x] Mettre en place une authentification administrateur obligatoire.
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

## Import football multi-fournisseurs

API Ninjas récupère les calendriers et résultats de la saison courante des compétitions prises en charge par son offre gratuite. Les scores/minutes en direct ne sont pas fournis gratuitement. API-Football complète avec les saisons historiques autorisées par le compte. Le script importe chaque source disponible et rapporte les erreurs indépendamment. Éviter les chevauchements de compétitions/saisons entre les sources, car les identifiants externes ne sont pas communs. Les clés API restent dans backend/.env, jamais dans Git.
