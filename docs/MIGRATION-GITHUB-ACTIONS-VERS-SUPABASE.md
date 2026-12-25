# Migration GitHub Actions vers Supabase — audit et plan de bascule

Date de l'audit : 2026-12-25
Projet Supabase : `FootPredict` (`dwjddmtnunnvilkfwwua`)
Dépôt : `ahouanlononespoir3-art/sportpredict-ai`

## Décision de sécurité

Aucun workflow GitHub Actions n'est désactivé et aucun calendrier Supabase ne déclenche encore de collecte. La bascule est volontairement bloquée tant que le traitement Supabase ne produit pas un instantané équivalent, validé et consommé par l'application. Cela évite une interruption des données et des pronostics.

Les extensions PostgreSQL `pg_cron` (1.6.4) et `pg_net` (0.20.4) sont installées dans le projet. Le schéma `cron` et le schéma `net` existent. Aucun job cron n'est actuellement enregistré, aucun Edge Function n'est déployé et le Vault ne contient pas encore les secrets nécessaires au collecteur.

## Audit des trois workflows

| Workflow | Travail réel | Remplaçable par Supabase ? | Décision |
|---|---|---|---|
| `.github/workflows/refresh-data.yml` | Collecte multi-sources Python, contrôle du connecteur 1xBet, exécution de `npm run refresh`, fusion des rencontres/pronostics/cotes, recalcul des prévisions, écriture de `data/snapshot.json` et `data/api-sports-cache.json` dans Git | Oui à terme, après portage et changement de la livraison des données | À migrer progressivement ; ne pas couper maintenant |
| `.github/workflows/autonomous-training.yml` | Entraînement Python d'un réseau MLP par sport, validation chronologique, comparaison Brier, promotion prudente, écriture de `data/learned-models.json` et archivage | Pas de manière fiable dans une Edge Function Supabase standard | Garder sur un runner adapté ou choisir ultérieurement un service de calcul dédié |
| `.github/workflows/ci.yml` | Tests, backtest, compilation Python, pytest, ESLint, TypeScript et build Next.js | Non : ce sont des contrôles du dépôt et de l'application | Garder GitHub Actions |

## Dépendances constatées du collecteur

- `scripts/refresh.ts` appelle `scripts/collect.py` via un processus Python, lit le fichier JSON existant, fusionne l'historique, conserve les prévisions, calcule les nouvelles prévisions avec `src/lib/money/engine`, puis remplace atomiquement `data/snapshot.json`.
- `scripts/collect.py` importe `api_sports.py`, `external_tips.py`, `one_xbet_authorized_feed.py` et `public_site_sources.py`.
- Le collecteur utilise notamment `concurrent.futures`, `urllib`, `html.parser`, `zoneinfo`, des fichiers JSON locaux, des verrous et un cache journalier des quotas API-Sports.
- Le quota API-Sports est réservé et sauvegardé avant chaque requête ; si la sauvegarde échoue, la requête est bloquée. Ce comportement doit rester atomique après migration.
- Le workflow de collecte utilise les secrets/variables GitHub suivants : `FOOTBALL_DATA_TOKEN`, `FOOTBALL_API_NINJAS_KEY`, `FOOTBALL_API_NINJAS_LEAGUES`, `API_FOOTBALL_KEY`, `FOOTBALL_IMPORT_LEAGUES`, `MONEY_TIPS_JSON_URLS`, `MONEY_TIP_SOURCE_WEIGHTS` et `ONE_XBET_FEED_COUNT`.
- Le code actuel ne se contente pas d'appeler des API : il analyse des flux publics et des pages HTML, rapproche les équipes et dates, puis conserve les données historiques. Une simple fonction cron HTTP ne serait donc pas un remplacement fonctionnel.

## Limites du runtime Supabase Edge Functions

La documentation officielle consultée indique notamment : 256 MB de mémoire, 2 secondes de CPU par worker, et une durée maximale de 150 secondes sur le plan Free (400 secondes sur Pro et au-dessus). Le traitement Python actuel ne peut pas être exécuté directement dans ce runtime ; il doit être porté en TypeScript/Deno et découpé en lots adaptés. L'entraînement neural Python ne doit pas être déplacé tel quel dans une Edge Function.

## État de la base Supabase

Le projet possède déjà des tables métier : `fixtures`, `predictions`, `external_predictions`, `sports_data_records`, `prediction_sources`, `prediction_source_runs`, `job_runs`, `model_versions`, `odds_snapshots` et `openligadb_cache`. Plusieurs sont protégées par RLS. Elles ont leurs propres contrats relationnels et identifiants UUID ; elles ne doivent pas être remplies avec des JSON bruts sans mapping, règles de propriété, idempotence et tests.

## Ordre de migration recommandé

1. **Contrat de données** : définir le mapping entre `Snapshot` (`MoneyEvent`, `Prediction`, `ExternalTip`, `Provider`, `BookmakerOdd`, `PublicSourceRecord`) et les tables Supabase existantes. Vérifier les règles RLS, l'historique, les doublons et les mises à jour des résultats.
2. **Secrets** : transférer les clés nécessaires dans Supabase Secrets/Vault par une procédure sécurisée. Les valeurs des secrets GitHub ne sont pas lisibles par le connecteur ; elles ne doivent jamais être copiées dans le code ou dans les logs.
3. **Quota et cache API-Sports** : implémenter une réservation atomique par jour et par hôte/API, ainsi qu'un cache de réponses partagé entre exécutions. Tester concurrence, échec réseau, changement de jour et échec d'écriture avant toute requête payante/quota.
4. **Portage du connecteur 1xBet et des flux structurés** : convertir les normalisations et contrôles en TypeScript/Deno, avec limites de taille, délais, contrôle des erreurs et tests de fixtures enregistrées.
5. **Sources HTML publiques** : porter séparément le crawler, respecter les règles d'accès et les limites de requêtes ; traiter chaque source indépendamment pour qu'une source défaillante ne fasse pas échouer le lot entier.
6. **Fusion et prédictions** : porter les règles de rapprochement et le moteur de prévision ou appeler une logique compatible déjà disponible. Conserver l'instantané précédent si le lot est incomplet ou invalide.
7. **Persistance et lecture par le site** : remplacer la dépendance aux fichiers JSON versionnés par une lecture Supabase compatible avec le site, ou fournir une stratégie de publication équivalente. Ne pas considérer le simple commit du JSON dans Git comme remplacé tant que le site lit encore ce fichier.
8. **Cron en mode observation** : exécuter manuellement puis sur un calendrier non productif ; comparer les nombres de rencontres, sources, pronostics, cotes, historiques et quotas à une exécution GitHub Actions de référence.
9. **Bascule** : désactiver le workflow de collecte uniquement après plusieurs cycles concordants, reprise après échec vérifiée, absence de doublons, quotas cohérents et lecture du site validée.
10. **Apprentissage** : conserver l'entraînement sur un runner Python tant qu'un calcul managé compatible avec ses besoins et son coût n'a pas été choisi et testé.
11. **CI** : garder GitHub Actions pour les contrôles de code et les builds.

## Critères obligatoires avant de désactiver un workflow

- Aucune clé API exposée côté navigateur, dans Git ou dans les logs.
- Quotas partagés et atomiques ; aucune requête API-Sports ne part si sa réservation n'est pas persistée.
- Un échec partiel ne remplace jamais le dernier jeu de données valide.
- Idempotence et absence de doublons sur les rencontres, pronostics, cotes et données publiques.
- Historique terminé conservé ; résultats finaux et horaires fiables non écrasés par des données incomplètes.
- Contrôles automatiques et comparaison de sortie réussis sur plusieurs cycles.
- Le site MONEY lit effectivement la nouvelle source de données.
- Plan de retour arrière documenté et testé.

## État au moment de cet audit

- [x] Extensions `pg_cron` et `pg_net` activées.
- [x] Schéma `cron` présent.
- [x] Tables métier Supabase existantes recensées.
- [x] Trois workflows GitHub Actions audités.
- [ ] Secrets du collecteur transférés vers Supabase.
- [ ] Collecteur Python porté en TypeScript/Deno.
- [ ] Cache et quotas API-Sports atomiques dans Supabase.
- [ ] Données MONEY écrites dans les tables Supabase avec mapping validé.
- [ ] Site MONEY basculé vers la lecture Supabase.
- [ ] Edge Function de collecte déployée et testée.
- [ ] Cron de collecte configuré et comparé.
- [ ] Entraînement autonome migré vers un calcul compatible.
- [ ] Workflows de collecte et d'entraînement désactivés après validation.


## Mise en place technique — 25 décembre 2026

Depuis l'audit initial, une première brique de migration a été ajoutée au projet Supabase et versionnée dans le dépôt :

- Schéma interne `money_internal`, non accessible à `anon` et `authenticated`.
- Table `api_sports_daily_quota` : compteur par jour UTC et par hôte API-Sports.
- Table `api_sports_response_cache` : cache JSON par jour et clé SHA-256 de requête.
- Fonction de réservation transactionnelle avec verrou consultatif : chaque réservation est atomique, la limite est bornée à 95 et vaut 90 par défaut ; la limite ne peut pas être augmentée en cours de journée.
- Fonctions SQL de cache et RPC dans le schéma public, exécutables uniquement par `service_role`.
- Edge Function `money-api-sports-quota` déployée avec JWT obligatoire et contrôle supplémentaire du jeton service-role. Actions disponibles : `reserve`, `cache_get`, `cache_put`.
- Edge Function `money-api-sports-fetch` déployée : elle n'accepte que les hôtes API-Sports autorisés, calcule une clé SHA-256 de l'URL, consulte le cache avant tout appel, réserve le quota atomiquement avant le réseau, envoie la clé dans l'en-tête et enregistre la réponse JSON. Limite de réponse mise en cache : 1 Mo. Elle attend le secret `API_FOOTBALL_KEY` dans les secrets Edge Functions.

Les migrations correspondantes sont versionnées dans `supabase/migrations/` avec les versions exactes enregistrées dans l'historique Supabase : `20261225212921`, `20261225212944` et `20261225213014`. Un test transactionnel vérifie les deux réservations permises, le refus de la troisième, et le cycle d'écriture/lecture du cache ; le rollback empêche de conserver des données de test.

Vérifications exécutées sur le projet :
- Réservation de quota et cache testés par assertions SQL.
- Aucune donnée de test persistante après le test.
- `anon` et `authenticated` : aucun accès au schéma interne.
- `service_role` : accès au schéma interne.
- Les deux Edge Functions sont listées en état `ACTIVE`, avec `verify_jwt=true`.

Cette brique est une fondation réutilisable, pas encore le collecteur complet. Les fonctions ont été déployées et leur présence vérifiée, mais elles n'ont pas encore été appelées en HTTP de bout en bout : le secret `API_FOOTBALL_KEY` n'a pas été transféré au projet Supabase. Aucun appel API-Sports réel n'a donc été effectué par Supabase.

### Étape suivante

Transférer le secret `API_FOOTBALL_KEY` dans les secrets Edge Functions via le tableau de bord Supabase, puis exécuter un test HTTP contrôlé sur une requête API-Sports à faible coût. Ensuite, porter les appels API-Sports du collecteur en TypeScript/Deno pour utiliser cette fonction avant chaque appel réseau, puis écrire le cache partagé. Il faudra ensuite porter les autres sources, le rapprochement des rencontres, la fusion et le moteur de prévision, puis connecter la lecture du site à Supabase. Ne programmer le Cron qu'après ces validations.

**Conclusion :** Supabase dispose désormais d'un registre atomique de quota et d'un cache journalier protégés, ainsi que d'une Edge Function de service pour les utiliser. Le remplacement complet du collecteur et des workflows n'est pas encore réalisé. La CI reste sur GitHub Actions et l'entraînement Python reste sur un runner adapté.


### Stockage canonique transitoire du snapshot

Une table `public.money_snapshot_state` a été créée dans Supabase pour permettre une transition sans casser immédiatement le contrat JSON de l'application :

- Une seule ligne (`singleton = 1`) contient le snapshot complet validé.
- Le payload doit être un objet JSON ; `schema_version` versionne son contrat.
- RLS est activé ; `anon` et `authenticated` n'ont aucun privilège SQL, seul `service_role` peut lire/écrire.
- La table est vide à ce stade : aucun snapshot existant n'a été déplacé et le site continue de lire `data/snapshot.json`.

Cette étape évite de forcer prématurément un mapping des nombreuses propriétés du snapshot vers les tables relationnelles existantes. Elle ne constitue pas encore une bascule de production.


### Fonction de réception du snapshot

L'Edge Function `money-snapshot-store` est maintenant déployée (`ACTIVE`, `verify_jwt=true`) et son code est versionné dans `supabase/functions/money-snapshot-store/index.ts`.

- Accepte uniquement les requêtes POST authentifiées avec le jeton service-role exact.
- Valide le contrat minimal du snapshot : date, listes d'événements/prévisions/sources, identifiants, équipes, horaires et statuts.
- Refuse les snapshots vides/incomplets et les payloads de plus de 8 Mio.
- Effectue un upsert idempotent dans la ligne unique `public.money_snapshot_state`.
- N'expose jamais le contenu du snapshot dans la réponse HTTP ou les logs.

La fonction est déployée mais n'a pas encore été appelée de bout en bout. Aucun snapshot n'a été copié et le site n'utilise pas encore cette table. Le test HTTP réel attend la mise en place d'un appelant de confiance ; ne pas publier le jeton service-role dans le navigateur.
