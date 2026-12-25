# Audit complet MONEY — état initial

**Date de référence : 25 décembre 2026**  
**Dépôt audité :** `ahouanlononespoir3-art/sportpredict-ai`  
**Branche de référence :** `main` — commit `58ce1bd5699892e0bfc55ae7dfaca27c37980cd4`  
**Production Vercel :** projet `money-sportpredict`, dernier déploiement observé `READY`, commit `58ce1bd`  
**Périmètre :** arborescence Git complète (123 fichiers suivis), configuration, workflows, sources, moteur, API, stockage, pages et composants. Les gros instantanés JSON (plus de 38 Mo combinés) sont identifiés comme données, pas recopiés ligne par ligne dans ce rapport.

> Ce document est l'audit de référence initial. La page de production n'a pas encore pu être parcourue visuellement page par page dans un navigateur connecté pendant cette session : l'outil navigateur n'a pas pu accéder au contexte du navigateur. Le déploiement Vercel est bien `READY`, mais cela ne prouve ni la qualité fonctionnelle des pages ni leur score Lighthouse. Aucune mesure Lighthouse n'est donc inventée.

## 1. Synthèse exécutive

MONEY dispose d'une base Next.js 15 / React 19 / TypeScript, d'une interface française, d'une PWA, de pages sport/compétition/match, d'un moteur probabiliste, de tests et de tâches GitHub Actions. Ce n'est toutefois pas encore une plateforme de niveau Forebet / SofaScore / FotMob / Action Network.

Les risques dominants sont la qualité et la traçabilité des résultats réglés, l'absence d'un enregistrement immuable par pronostic, la cohérence des marchés et des statistiques, l'absence de validation de l'autorisation de réutilisation des flux 1xBet, le stockage par gros fichier JSON versionné dans Git, et la faiblesse du protocole de preuve de performance. La couverture multi-sport existe dans les types et les collecteurs, mais le moteur TypeScript est essentiellement un modèle générique à priors par sport, et le backend Python reste explicitement football-only.

### État vérifié

| Domaine | État observé |
|---|---|
| Production | Dernier déploiement Vercel `READY` sur `main`, commit `58ce1bd` |
| Code | 123 fichiers suivis sur `main` |
| Données versionnées | `data/snapshot.json` ≈ 27,2 Mo ; `data/api-sports-cache.json` ≈ 10,9 Mo |
| Tests | Scripts de test présents côté TS et Python ; exécution complète non relancée pendant cet audit initial |
| CI | Jobs lint/typecheck/build/tests configurés ; workflow récent de la branche d'amélioration a échoué avant ses étapes, sans journaux exploitables |
| PR existante | PR #80 ouverte, non fusionnée, branche `feat/multi-market-neural-learning` |
| Sources externes | Collecteurs HTML/API présents ; preuve contractuelle de réutilisation commerciale/publique non établie pour chaque site |
| 1xBet | Flux publics utilisés dans le collecteur et la route live ; aucune autorisation écrite de réutilisation du flux n'a été trouvée dans le dépôt |
| Lighthouse | Non mesuré ; objectif mobile ≥ 90 non démontré |

## 2. Constats classés par gravité

## Critique (P0)

### C-01 — Un statut générique « finished » suffit à régler un pronostic
- **Preuves :** `src/lib/money/engine.ts`, fonction `settle` ; `src/lib/money/data.ts`, fonction `history` ; `src/lib/money/types.ts`, type `EventStatus`.
- **Constat :** le modèle d'événement ne conserve que `scheduled | live | finished | postponed`. Le règlement accepte `status === "finished"` et deux nombres de score, sans preuve finale propre au sport. Deux erreurs concrètes ont été repérées dans `scripts/api_sports.py` : lignes 214–216, le code NBA `short == "3"` force `is_finished = True` (ce code représente une période de match, pas le statut final) ; lignes 217–218, les codes `4` et `6` sont transformés en report/annulation. Dans `scripts/collect.py`, lignes 250–253, TheSportsDB transforme tout score en résultat final dès que cinq heures se sont écoulées depuis le coup d'envoi, sans vérifier un statut final du fournisseur. Ces deux chemins peuvent transformer des scores intermédiaires en scores finaux.
- **Impact :** un score partiel peut être interprété comme un résultat définitif et faire perdre à tort un pronostic ; l'historique et les taux deviennent faux.
- **Solution :** introduire un statut fournisseur détaillé et une preuve de finalité normalisée par sport ; régler uniquement après un statut final confirmé. Basket : fin du 4e quart-temps ou prolongation ; volley : sets gagnants atteints ; tennis : match terminé ; hockey/baseball : statut final fournisseur. Sinon conserver `pending`. Journaliser la source, l'horodatage et la version du règlement. Ajouter des tests de score partiel, prolongation, abandon, report, walkover et résultat corrigé.
- **Priorité :** bloquer tout nouveau règlement automatique non confirmé, puis recalculer tout l'historique depuis les statuts bruts vérifiables. Ne pas transformer une donnée inconnue en perte.

### C-02 — Les pronostics ne sont pas stockés comme des enregistrements immuables individuels
- **Preuves :** `src/lib/money/types.ts` définit un `Prediction` par événement avec un tableau `picks[]` ; `src/lib/money/data.ts` regroupe une prévision par événement ; `src/components/performance.tsx` reconstruit les résultats depuis les tableaux de marchés.
- **Constat :** un objet de prévision contient plusieurs sélections, mais il n'existe pas dans le modèle public un identifiant/état/horodatage de règlement indépendant et durable pour chaque sélection. La page historique construit une ligne par prévision et la fonction `history()` choisit son premier pick pour le statut de la ligne, alors que l'interface détaille ensuite plusieurs picks.
- **Impact :** décompte ambigu entre pronostics principaux et sélections ; impossible de garantir un seul enregistrement par pronostic, d'auditer une correction ou de retrouver précisément la cote disponible à l'instant de publication.
- **Solution :** table relationnelle `predictions` (une ligne par sélection publiée) avec `event_id`, sport/compétition, marché, sélection, ligne, probabilité, confiance, modèle/version, `published_at`, cote capturée et source de cote, statut, `settled_at`, preuve de résultat et historique d'audit. Une prévision publiée ne doit jamais être écrasée ; toute correction crée une nouvelle version traçable.

### C-03 — Réutilisation du flux 1xBet non autorisée de façon démontrable
- **Preuves :** `scripts/collect.py` importe `fetch_authorized_events` depuis `scripts/one_xbet_authorized_feed.py` ; `scripts/one_xbet_feed.py`, `scripts/one_xbet_public_scraper.py` ; `src/app/api/v1/live/route.ts` appelle directement le flux public 1xBet ; `docs/1xbet-authorized-feed.md` décrit techniquement les endpoints, mais ne contient aucun contrat, licence de données ou autorisation écrite du titulaire.
- **Constat :** le qualificatif « authorized » dans le nom du module ou la documentation interne ne prouve pas un droit de collecte, de stockage et de republication. Les conditions publiques retrouvées de 1xBet ne constituent pas une licence explicite de réutilisation des données sportives par MONEY.
- **Impact :** risque contractuel, de blocage, de collecte non conforme et de dépendance à une API non documentée.
- **Solution :** désactiver les appels 1xBet en prématch, live et collecte tant qu'une autorisation écrite couvrant l'usage, la conservation, l'affichage et les territoires concernés n'est pas obtenue. Remplacer par API officielles et jeux ouverts dont les licences autorisent explicitement l'usage prévu. Conserver les cotes uniquement si un fournisseur licencié les fournit ; sinon ne pas les afficher.
- **Décision d'audit :** 1xBet n'est pas considéré comme une source autorisée à ce stade.

### C-04 — Les clés de source et les quotas ne sont pas suffisamment séparés des données versionnées
- **Preuves :** `.github/workflows/refresh-data.yml` injecte les secrets GitHub dans le collecteur ; `scripts/collect.py` écrit un cache de requêtes et réponses dans `data/api-sports-cache.json`, fichier suivi dans Git ; les gros instantanés sont aussi suivis dans Git.
- **Constat :** le cache de réponses API est versionné avec l'application. Même si le code montre un budget, cette approche propage des réponses de fournisseurs et des métadonnées d'usage dans l'historique Git, augmente fortement la taille du dépôt et n'est pas un stockage transactionnel de quota partagé.
- **Impact :** exposition durable de données potentiellement soumises à conditions, historique Git lourd, concurrence de collecteurs, difficulté de purge et risque de dépassement de quotas.
- **Solution :** retirer les caches de réponse du dépôt, utiliser un stockage partagé avec TTL et verrouillage atomique, conserver uniquement des métriques non sensibles, appliquer des budgets par fournisseur et par clé, et auditer l'historique Git pour détecter tout secret. Les secrets restent exclusivement dans les variables d'environnement Vercel/GitHub.


### C-05 — Une clé API réelle était inscrite dans le fichier d'exemple suivi par Git
- **Preuves :** `.env.example`, variable `API_FOOTBALL_KEY` (fichier suivi et accessible dans l'historique du dépôt).
- **Constat :** la variable d'exemple contenait une valeur non vide au lieu d'un placeholder. La valeur n'est pas reproduite dans ce rapport.
- **Impact :** la clé doit être considérée comme compromise, même si le dépôt est privé ; les anciens commits peuvent encore contenir la valeur.
- **Solution :** retirer la valeur du fichier courant, révoquer/renouveler la clé auprès du fournisseur, mettre à jour les secrets GitHub Actions et les variables Vercel, auditer les journaux d'usage et coordonner une purge de l'historique Git si nécessaire. Une simple suppression dans le dernier commit ne révoque pas la clé.
- **État :** PR #83 créée pour vider `API_FOOTBALL_KEY` dans `.env.example`. La rotation de la clé et la purge de l'historique restent à faire.

## Majeur (P1)

### M-01 — Le moteur multi-sport n'est pas réellement un ensemble de moteurs spécialisés
- **Preuves :** `src/lib/money/engine.ts` contient une seule fonction `analyze` et un profil `SPORT_MODEL_CONFIG` ; `backend/services/prediction_engine.py` retourne `publishable: false` pour tout sport autre que football.
- **Constat :** les sports partagent un moteur statistique générique avec quelques paramètres, seuils et priors spécifiques. Cela ne correspond pas à un moteur propre par sport et par règles de score.
- **Impact :** modèles inadaptés à des distributions différentes (sets, manches, points, prolongations, surfaces, formats) ; marchés et probabilités peu interprétables.
- **Solution :** définir un contrat commun `SportModel` et des moteurs isolés par sport ; validation des features, résultats et marchés selon le règlement officiel de chaque discipline. Activer un sport seulement si sa couverture et son volume historique passent des seuils mesurables.

### M-02 — Le seuil de publication à 46 % autorise des signaux quasi neutres
- **Preuves :** `src/lib/money/engine.ts` filtre plusieurs picks à `probability > 0.46` ; `src/lib/money/data.ts` filtre aussi les picks sauvegardés au même seuil ; `src/app/matches/[id]/page.tsx` affiche les picks au-dessus de 46 %.
- **Constat :** un seuil inférieur ou proche du hasard pour de nombreux marchés peut présenter un choix sans avantage démontré. La confiance est calculée par une formule heuristique, non par une mesure calibrée de fiabilité.
- **Impact :** « 50 % » peut être affiché comme pronostic exploitable, puis comptabilisé dans les statistiques.
- **Solution :** séparer calcul interne et publication ; exiger données suffisantes, marché défini, règle de règlement valide et probabilité calibrée ; sinon afficher « données insuffisantes » ou « pas de signal publiable ». Publier la probabilité et la confiance comme deux mesures distinctes, chacune avec sa méthode.

### M-03 — Les votes Poisson/Elo ne sont pas le même objet que le pronostic principal
- **Preuves :** `src/lib/money/engine.ts` calcule `modelVotes` à partir de `modelHome` et `elo`, puis calcule `h/d/a` séparément et trie `picks` par logique de marchés ; `src/app/matches/[id]/page.tsx` affiche les picks et les votes via le composant `Confidence`.
- **Constat :** les votes affichés sont des opinions de composantes internes et ne sont pas toujours dérivés de la distribution finale combinée ni du marché choisi.
- **Impact :** explication contradictoire : les votes peuvent indiquer une équipe alors que le meilleur pick concerne une autre issue ou un autre marché.
- **Solution :** construire la sélection principale à partir de la distribution finale calibrée ; afficher séparément les contributions de chaque modèle, sans les appeler consensus final. Ajouter des tests d'alignement entre probabilités, sélection, votes et libellé.

### M-04 — Le backtest est chronologique mais ne valide pas les prédictions réellement publiées
- **Preuves :** `scripts/backtest.ts` reconstruit les prédictions avec le moteur actuel ; le rapport précise lui-même que ce n'est pas exactement les prévisions historiques vues par les utilisateurs. `scripts/train_models.py` et `scripts/tests.ts` couvrent des cas unitaires, mais pas un registre complet immuable des versions publiées.
- **Constat :** l'évaluation est utile comme benchmark exploratoire, mais le backtest reconstruit le passé avec le code actuel. Le résultat ne peut pas prouver le rendement historique des prédictions réellement émises à l'époque.
- **Impact :** risque de surestimer la performance, de confondre précision du choix et qualité des probabilités, et de promouvoir des modèles sur des données non comparables.
- **Solution :** stocker chaque prévision au moment de sa publication et rejouer une évaluation rolling-origin strictement sans fuite ; séparer train/validation/test chronologiques ; publier Brier multiclasses, log loss, courbe de calibration, intervalles de confiance et benchmark par sport/marché. Geler le test final et ne pas l'utiliser pour l'entraînement.

### M-05 — Les marchés et leur règlement ne sont pas entièrement cohérents
- **Preuves :** `src/lib/money/engine.ts` calcule les marchés génériques ; `settle()` utilise des seuils par sport mais pas de ligne de marché persistée dans chaque sélection ; `src/app/matches/[id]/page.tsx` n'a pas d'alias de règlement pour toutes les familles de marchés.
- **Constat :** les lignes de total/handicap sont des valeurs codées dans le moteur et le règlement, et pas nécessairement des lignes offertes pour ce match. La sélection ne porte pas toujours une ligne explicite.
- **Impact :** un pick peut être affiché comme marché réel alors que sa ligne est une hypothèse interne ; résultat impossible à auditer.
- **Solution :** chaque sélection doit contenir `market_id`, `line`, `period`, `scope`, règles de prolongation, règles de push/void et version de règlement. Masquer tout marché sans données et définition de règlement validées.

### M-06 — Les combinés n'implémentent pas les objectifs demandés et ne garantissent pas un quota qualité
- **Preuves :** `src/lib/money/engine.ts`, fonction `combinations`, construit au plus six combinés de deux matchs à partir d'une liste triée ; `src/components/combination-lab.tsx` gère l'affichage et l'historique.
- **Constat :** la génération ne démontre pas six combinés normaux de qualité par jour, ni trois combinés à cotes cibles 10/20/30. Elle ne peut pas produire des cotes fiables sans cotes capturées à l'heure de publication.
- **Impact :** quotas non satisfaits ou combinés artificiels ; les probabilités composées supposent une indépendance qui n'est pas garantie.
- **Solution :** produire zéro combiné plutôt qu'un combiné dégradé ; filtrer qualité, corrélation, sport/compétition, doublons de match et heure de capture ; calculer la cote combinée uniquement à partir de cotes réellement horodatées et attribuées à une source. Les objectifs 10/20/30 restent indisponibles tant que les données ne permettent pas de les atteindre honnêtement.

### M-07 — Les statistiques mélangent des unités de comptage différentes
- **Preuves :** `src/components/performance.tsx` calcule les résultats principaux sur une ligne par événement et les marchés sur chaque pick ; la page affiche séparément ces volumes.
- **Constat :** la page compare des nombres de pronostics principaux, rencontres, et sélections de marché. Les intervalles de confiance ne sont pas calculés.
- **Impact :** les taux deviennent trompeurs lorsque les dénominateurs ne sont pas explicités ; petits échantillons surinterprétés.
- **Solution :** définir les unités « rencontre », « pronostic principal », « pronostic supplémentaire » et « sélection de combiné ». Chaque taux affiche son numérateur, dénominateur, période, statut de règlement et intervalle de confiance ; masquer les conclusions lorsque l'échantillon est trop faible.

### M-08 — Les cotes affichées ne sont pas une capture liée au pronostic publié
- **Preuves :** `src/lib/money/types.ts` contient `BookmakerOdd` avec `updatedAt`, mais `Prediction` ne contient aucune cote capturée ; `src/app/matches/[id]/page.tsx` recherche une cote actuelle dans l'instantané.
- **Constat :** la cote affichée est une observation du flux disponible au moment de la consultation, pas nécessairement la cote disponible au moment où le pronostic a été publié.
- **Impact :** ROI et rendement historiques non calculables ; comparaison de prix biaisée.
- **Solution :** snapshot de cote immuable au moment de publication avec bookmaker/source, marché, sélection, ligne, horodatage, âge de la cote et identifiant du flux. Ne calculer aucun ROI tant que cette capture n'existe pas.

### M-09 — L'accueil classe les pronostics par probabilité sans seuil de qualité suffisant
- **Preuves :** `src/app/page.tsx` trie les picks par probabilité et confiance et affiche le meilleur disponible.
- **Constat :** le filtre est basé sur la présence d'un pick, pas sur un statut de publication validé par la qualité des données et la calibration.
- **Impact :** une probabilité élevée mais mal calibrée ou issue d'un échantillon faible peut être mise en vedette.
- **Solution :** ne mettre en avant que les prévisions publiables et calibrées ; exclure les matchs commencés/terminés et afficher le statut de qualité et l'heure de mise à jour.

### M-10 — Les sports sans données sont affichés comme des catégories à zéro
- **Preuves :** `src/app/page.tsx` parcourt toutes les entrées de `sports` et affiche « n à venir » sans masquer les sports sans données.
- **Constat :** la navigation laisse penser que les sports sont activement couverts même quand aucun événement n'est disponible.
- **Impact :** promesse de couverture supérieure à la couverture réelle.
- **Solution :** afficher uniquement les sports disposant d'une source active, d'une fraîcheur acceptable et d'un calendrier ; expliquer pourquoi un sport est temporairement indisponible.

### M-11 — Gros instantanés JSON versionnés et calculs côté serveur à chaque rendu
- **Preuves :** `src/lib/money/data.ts` importe directement `data/snapshot.json` ; le dépôt contient un instantané d'environ 27,2 Mo et un cache API d'environ 10,9 Mo ; `src/app/[section]/page.tsx` alimente les composants d'historique/statistiques depuis les données du snapshot.
- **Constat :** l'ensemble du jeu de données est embarqué dans le bundle serveur et des listes historiques complètes sont transmises au client pour filtres et agrégations.
- **Impact :** cold start, taille du bundle, sérialisation, mémoire, transfert réseau et temps de réponse dégradés, surtout sur mobile et réseaux lents.
- **Solution :** migrer les événements, pronostics et règlements dans PostgreSQL ; faire les agrégations côté serveur avec pagination et filtres SQL ; cache ISR/revalidation ciblé ; ne jamais envoyer les lignes non nécessaires au navigateur. Mesurer Web Vitals et Lighthouse mobile avant/après.

### M-12 — Architecture PostgreSQL et migrations versionnées absentes du chemin actif
- **Preuves :** `backend/database.py` appelle `Base.metadata.create_all` ; `backend/models.py` contient des modèles SQLAlchemy ; `src/lib/money/data.ts` lit le snapshot JSON ; `src/app/api/combination-history/route.ts` utilise des RPC Supabase pour l'historique des combinés uniquement.
- **Constat :** le stockage principal de l'application n'est pas PostgreSQL ; aucun répertoire de migrations versionnées n'apparaît dans l'arborescence auditée.
- **Impact :** pas de transaction atomique entre événements, prévisions, cotes et règlements ; difficultés multi-utilisateurs et concurrence.
- **Solution :** migrations SQL versionnées, clés étrangères et contraintes d'unicité, journal d'audit, sauvegardes, index et politiques d'accès. Migrer d'abord en lecture parallèle puis basculer après réconciliation des volumes.

### M-13 — Les notifications push et comptes utilisateurs ne sont pas complets
- **Preuves :** `README.md` indique que les abonnements push et les clés VAPID sont absents ; favoris stockés localement ; l'authentification visible dans le dépôt est principalement l'accès administrateur.
- **Constat :** pas de tableau de bord multi-utilisateur synchronisé (favoris, alertes, historique personnel) ni de flux complet d'abonnement push.
- **Impact :** préférences perdues entre appareils ; fonctions de fidélisation annoncées mais non disponibles.
- **Solution :** comptes sécurisés, préférences par utilisateur, abonnements push persistés, envoi via tâche asynchrone et désinscription ; Telegram uniquement en canal optionnel explicitement demandé et configuré par l'utilisateur.

### M-14 — La conformité des sources web n'est pas documentée source par source
- **Preuves :** `scripts/public_site_sources.py`, `scripts/authorised_site_tips.py`, `scripts/collect.py`, `docs/SOURCES-ET-SPORTS.md`.
- **Constat :** présence d'un collecteur de sites web avec crawling et extraction HTML/JSON-LD. Le dépôt ne constitue pas une preuve suffisante des licences, droits de republication, conditions anti-scraping ou permissions pour chaque source et chaque catégorie de données.
- **Impact :** risque juridique et de blocage ; données collectées qui ne peuvent pas être republieés.
- **Solution :** registre de conformité par source : propriétaire, URL des conditions, licence, droit d'accès automatisé, droit de stockage, droit d'affichage/republication, attribution, fréquence autorisée, date de vérification, contact et statut. Source désactivée si une condition reste inconnue.

### M-15 — SEO et partage social incomplets
- **Preuves :** `src/app/layout.tsx` référence `/money-logo.svg` en Open Graph/Twitter avec dimensions 760×250 ; `src/app/robots.ts` et `src/app/sitemap.ts` existent.
- **Constat :** le visuel Open Graph est un SVG horizontal, pas une image PNG 1200×630 ; la présence des fichiers robots/sitemap ne garantit pas que le domaine canonique, l'indexation et les URLs de match fonctionnent correctement sur le site public.
- **Impact :** aperçu de partage dégradé et indexation incomplète.
- **Solution :** créer une image PNG 1200×630, métadonnées par match, canonical absolu, données structurées sportives pertinentes, test d'URL inspectée et contrôle des headers/noindex sur le domaine canonique.

### M-16 — Pages légales et informations de méthode à structurer
- **Preuves :** `src/app/[section]/page.tsx` regroupe des informations d'usage/confidentialité dans une page de section ; pas de routes dédiées visibles pour mentions légales, politique de confidentialité, méthodologie et jeu responsable.
- **Constat :** les informations sont partielles et intégrées à l'application plutôt que présentées comme documents versionnés et accessibles.
- **Impact :** transparence et conformité insuffisantes, surtout avec une audience multi-utilisateurs.
- **Solution :** pages dédiées : mentions légales (éditeur, hébergeur, contact), confidentialité/cookies et durées, méthodologie et limites, jeu responsable/18+ et conditions d'utilisation. Faire valider les mentions par un conseil local avant mise en ligne.

### M-17 — En-têtes de sécurité et limitation de débit à vérifier/renforcer
- **Preuves :** configuration Next.js `next.config.ts`, `src/middleware.ts`, routes d'authentification et routes API.
- **Constat :** le dépôt ne montre pas encore une politique complète démontrée de CSP, HSTS, Permissions-Policy, Referrer-Policy, protections anti-abus et rate limiting partagé. Une limitation en mémoire d'une fonction serverless ne suffit pas.
- **Impact :** risques XSS, abus d'API, force brute et comportements différents entre instances.
- **Solution :** CSP testée en mode report-only puis enforced, HSTS, nosniff, Referrer-Policy, Permissions-Policy, limites distribuées par IP/utilisateur, validation stricte des payloads et journalisation sans secrets.

## Mineur (P2)

### m-01 — Les explications du modèle sont parfois génériques
- **Preuves :** `src/lib/money/engine.ts` construit des avertissements généraux sur blessures, compositions et météo non intégrées.
- **Impact :** les utilisateurs ne voient pas clairement les facteurs réellement disponibles pour ce match.
- **Solution :** explication structurée par facteurs observés, contribution, source, date de collecte et facteur indisponible.

### m-02 — Le catalogue de marchés et les libellés ne sont pas encore centralisés
- **Preuves :** libellés et alias répartis dans `src/app/matches/[id]/page.tsx`, `src/components/performance.tsx` et `src/lib/money/engine.ts`.
- **Impact :** risque de divergence entre génération, affichage, statistiques et règlement.
- **Solution :** dictionnaire typé unique par sport et marché, avec règles de règlement testées.

### m-03 — La PWA ne constitue pas encore un mode hors ligne complet
- **Preuves :** `public/sw.js`, `public/offline.html`, `src/app/manifest.ts`, `README.md`.
- **Impact :** l'installation existe mais le contenu sportif et les alertes ne sont pas garantis hors ligne.
- **Solution :** stratégie cache explicite, fraîcheur affichée, purge contrôlée et tests offline/upgrade.

### m-04 — Dépendances GitHub Actions non épinglées par SHA
- **Preuves :** workflows utilisent des tags tels que `actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-artifact@v4`.
- **Impact :** dépendance à un tag mutable et surface de risque supply-chain.
- **Solution :** épingler les actions à des SHA vérifiés, avec commentaires de version.

## 3. Vérification des sources — décision provisoire

| Source / famille | Présence dans le code | Autorisation de réutilisation démontrée dans le dépôt | Décision |
|---|---|---|---|
| OpenFootball | Collecteur JSON public | Licence CC0 mentionnée dans README | Conserver sous réserve de vérifier la licence du dataset utilisé |
| OpenLigaDB | Connecteur API | ODbL/attribution mentionnées | Conserver avec attribution et obligations ODbL |
| TheSportsDB | Connecteur API | Conditions/quotas à vérifier précisément | Limiter jusqu'à validation |
| NHL API calendrier | Connecteur officiel | API officielle identifiée ; conditions de réutilisation à archiver | Conserver après vérification |
| API-Sports | Connecteurs multiples | Clé et plan gratuits ne prouvent pas un droit de republication | Désactiver si droits/quotas ne sont pas documentés |
| API Ninjas / football-data.org | Connecteurs facultatifs | Conditions de plan et droits d'affichage à vérifier | Optionnel, validation contractuelle requise |
| 1xBet | Collecte prématch/live et cotes | Aucune autorisation explicite de republication retrouvée | **Désactiver jusqu'à autorisation écrite** |
| Sites d'analyses/pronostics HTML | Crawling et extraction présents | Autorisation, robots, licence et droits de republication non prouvés source par source | **Désactiver les sources non validées** |
| Saisie manuelle / CSV | Import présent | Données fournies par l'opérateur | Conserver avec provenance et preuve d'origine |

## 4. Architecture cible et chantiers proposés

Chaque chantier doit être développé sur une branche dédiée, avec une PR distincte. Une PR n'est fusionnable que si les tests automatiques, la vérification TypeScript/lint, le build et la prévisualisation Vercel du commit exact sont verts.

1. **P0 — Fiabilité des statuts et règlement** : statut final par sport, validation source, migration/recalcul historique, tests de score partiel.
2. **P0 — Modèle de données pronostic** : enregistrement individuel immuable, horodatage, version du modèle, preuve de règlement, capture de cote.
3. **P0 — Conformité des sources** : registre de licence et de réutilisation ; retrait de 1xBet et des scrapers non autorisés.
4. **P1 — Moteurs par sport** : contrats de modèles et moteurs indépendants, règles de marchés par sport.
5. **P1 — Évaluation et calibration** : backtest rolling-origin des prédictions effectivement stockées, Brier/log loss, calibration et intervalles.
6. **P1 — Combinés responsables** : contraintes qualité/corrélation, aucune cible forcée, cotes horodatées uniquement.
7. **P1 — Données et performance** : PostgreSQL + migrations, pagination/agrégations serveur, cache revalidation, observabilité.
8. **P1 — Refonte UX mobile/PWA** : navigation par sport → championnat → match → pronostics, mode sombre, accessibilité WCAG AA, états vides et panne.
9. **P1 — Sécurité et multi-utilisateurs** : comptes, permissions, rate limit distribué, headers CSP/HSTS, audit log, sauvegardes.
10. **P2 — SEO, partage et conformité éditoriale** : PNG OG 1200×630, sitemap/robots/canonical vérifiés, pages légales et méthodologie.
11. **P2 — Alertes et suivi utilisateur** : favoris synchronisés, notifications push et historique personnel.

## 5. Règles d'acceptation mesurables

- **Règlement :** 100 % des pronostics réglés ont une preuve de statut final ; aucun score partiel ne peut devenir `loss`.
- **Historique :** une ligne par pronostic publié ; dénominateur = uniquement gagnés + perdus ; annulés/en attente affichés séparément.
- **Probabilités :** chaque valeur est traçable à un modèle/version et à un échantillon ; Brier/log loss et calibration comparés à un benchmark chronologique.
- **Confiance :** distincte de la probabilité, calibrée sur des résultats historiques ; « élevée » interdite sans validation statistique.
- **Cotes/ROI :** aucun ROI sans cote capturée avant le coup d'envoi et au moment de publication ; aucune cote synthétique.
- **Combinés :** aucun quota ne justifie une sélection de mauvaise qualité ; aucun match dupliqué dans un combiné.
- **Sources :** pas de collecte sans licence/autorisation documentée ; statut de source et dernière vérification visibles.
- **Performance :** Lighthouse mobile ≥ 90 sur les pages représentatives, mesuré sur une prévisualisation stable ; Core Web Vitals suivis.
- **Sécurité :** aucune clé dans le dépôt, tests de permissions et rate limit, migrations et sauvegardes vérifiées.
- **Déploiement :** preview Vercel du commit exact = `READY`, tests E2E essentiels passés ; seulement ensuite fusion et déploiement production.

## 6. État des livrables à la date de cet audit

- [x] Arborescence Git et configuration de référence inventoriées.
- [x] Audit initial documenté avec preuves par fichier et impacts.
- [x] Dernier déploiement de production identifié comme `READY`.
- [ ] Revue visuelle page par page du site public : bloquée par l'absence de contexte navigateur connecté.
- [ ] Exécution complète des tests et mesures Lighthouse de référence.
- [ ] Chantiers correctifs, tests de non-régression et PR séparées.
- [ ] Preview Vercel verte pour chaque PR.
- [ ] Fusion et déploiement production vérifié.
- [ ] Rapport final avant/après avec métriques mesurées.

**Aucune correction applicative n'est déclarée terminée par ce document.** Il fixe le diagnostic et les critères d'acceptation ; les étapes non cochées restent à réaliser.
