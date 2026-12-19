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
- Le middleware initial protège aussi les ressources publiques et l’accueil. L’indexation est désactivée. Les métadonnées et parcours restent limités.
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

## Suivi après mise en œuvre

La branche refonte-v2 conserve l’ancienne branche et ajoute un site public qui fonctionne avec un instantané versionné. Le nouveau tableau de bord affiche les données d’OpenFootball, OpenLigaDB et TheSportsDB. Les intégrations API Ninjas, API-Football et football-data.org sont conservées comme options gratuites, sans clés présentes dans ce dépôt.

Le format partagé déduplique les événements par sport, compétition, équipes et date, contrôle les scores futurs, garde l’heure explicitement inconnue et conserve les noms des fournisseurs. Les prévisions à venir sont recalculées à chaque collecte. Les prévisions passées restent enregistrées et leurs résultats sont réglés à partir des scores publiés.

Le contrôle d’accès de l’administration se trouve maintenant dans src/middleware.ts, à l’emplacement détecté par Next.js pour ce projet. L’interface dispose de navigations par sport, compétition et événement, d’un tableau de bord, d’analyses, de marchés supplémentaires, de combinés sans cotes fabriquées, d’un historique, de statistiques par sport, marché, confiance et modèle, de favoris locaux, d’un état des sources et d’un guide. L’accès à l’administration est séparé de l’accès public. Les tentatives de connexion sont bornées par processus, ce qui ne remplace pas une limitation partagée entre instances.

Les contrôles exécutés comprennent les tests du moteur et de l’import CSV, le lint et la vérification TypeScript. Les dix tests du backend historique passent également dans un environnement Python isolé. Le premier test du backend n’a pas démarré faute de Pytest ; les dix tests ont ensuite réussi après installation des outils dans un environnement Python isolé. Le fichier ancien épingle psycopg-binary à une version sans paquet compatible avec Python 3.14. Le backend testé utilise SQLite, cette dépendance PostgreSQL n’était donc pas nécessaire. Une compilation Next.js de production a réussi.

Le test chronologique rétrospectif couvre 1 000 résultats de football. Le choix principal a obtenu 48,2 % de succès et un score de Brier binaire de 0,245, contre 0,250 pour une prévision constante à 50 %. Cet écart faible n’établit pas une supériorité statistique. Les probabilités ne sont pas calibrées de manière fiable.

## Limites restantes

- Les API actives transmettent des calendriers et des scores, pas des pronostics indépendants de tipsters. L’accord visible est calculé entre Poisson/Forme et Elo.
- La saison courante donne peu d’événements NBA, MLB, NHL et NFL. Baseball et plusieurs autres sports n’ont pas de match dans la fenêtre de quatorze jours au moment de cette collecte.
- Aucun fournisseur de cotes, météo, blessures, effectifs ou compositions gratuites n’a été vérifié et activé. Les cotes restent indisponibles et les combinés à objectifs 10, 20 ou 30 ne sont donc pas produits.
- L’abonnement et l’envoi des notifications push nécessitent encore un stockage partagé et des clés VAPID.
- L’instantané Git remplace une base PostgreSQL distante. GitHub Actions doit pouvoir écrire sur la branche et le projet Vercel doit être relié au dépôt pour les déploiements automatisés.
- Les clés des connecteurs facultatifs ne sont pas fournies. L’application fonctionne sans elles grâce aux sources publiques.
