# Audit initial de MONEY

## Périmètre

Audit du dépôt sportpredict-ai au commit 134c953, de ses routes Next.js, du middleware, des modèles SQLAlchemy, des imports, du moteur football, des tests, de la configuration et du workflow qualité. Le dossier local MONEY-site est une copie sans historique Git. Le travail se poursuit sur refonte-v2, sans modifier cette copie.

## Points forts à renforcer

- Interface française responsive, Next.js et TypeScript, API FastAPI et modèles SQLAlchemy existants.
- Authentification administrateur avec cookie signé HttpOnly, secrets séparés du code et fichier .env ignoré.
- Connecteurs football normalisés, import idempotent par fournisseur, historique récent et modèle de Poisson explicable.
- Tests du moteur, des imports et du stockage, contrôle automatique de qualité.

## Risques et insuffisances

- Le tableau de bord dépend d’une API externe non déployée et affiche un écran vide si elle manque. SQLite local ne persiste pas sur les fonctions Vercel.
- Seul le football dispose d’un moteur. Les autres sports sont des cartes sans navigation ni données.
- Les événements de plusieurs fournisseurs sont dédupliqués uniquement par identifiant fournisseur. Les noms peuvent varier et les mêmes rencontres gonfler les historiques.
- Le modèle s’abstient en cas de données faibles, ne combine pas de sources de pronostics et ne calibre pas les probabilités. Le seuil de 62 % n’est pas une validation statistique.
- Les prédictions ne sont pas enregistrées ni réglées automatiquement. Aucun backtest hors échantillon, suivi public ou calcul de combinés.
- Pas de limitation de tentatives de connexion, pas de comptes utilisateurs, PWA, favoris, contrôle de fraîcheur ni surveillance des quotas centralisée.
- Le middleware protège aussi les ressources publiques et l’accueil. L’indexation est désactivée. Les métadonnées et parcours restent limités.
- Les erreurs des fournisseurs peuvent contenir des détails sensibles. Certains appels exposent une configuration d’import via une route d’écriture.
- Les offres gratuites ont des restrictions de couverture, de licence et de fréquence. Vercel Hobby est réservé à un usage personnel ou non commercial. Les données publiques ne sont pas automatiquement réutilisables.

## Plan priorisé

1. Séparer une interface publique de l’administration, sécuriser les écritures et préserver les secrets. Garder la branche historique récupérable.
2. Rendre l’application autonome sur Vercel avec données ouvertes réelles, cache et gestion des pannes. Préparer un stockage PostgreSQL durable et des tâches planifiées.
3. Construire un format commun, des adaptateurs par sport et des estimations explicites de secours. Préserver la distinction confiance et probabilité.
4. Ajouter navigation sport, compétition et match, analyses, combinés simulés sans cotes inventées, historique, statistiques, favoris et sources.
5. Enregistrer et régler les prévisions, évaluer chronologiquement, pondérer les sources selon les résultats et afficher les limites.
6. Tester calculs, sécurité, import, compilation et parcours mobile et ordinateur. Déployer une préversion, vérifier puis fusionner si stable.

## Sources et hébergement

Les sources sont retenues après vérification des conditions et des quotas. Les sources nécessitant une clé restent facultatives. L’offre gratuite de football-data.org propose des résultats différés et dix appels par minute. OpenLigaDB impose l’attribution ODbL. Vercel Hobby est réservé à un usage personnel non commercial. Aucun achat ni abonnement n’est autorisé.
