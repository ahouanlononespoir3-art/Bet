# Ajouter une source ou un sport

## Source de calendriers et résultats

1. Vérifier que la source autorise l’accès automatisé et documenter la licence et l’attribution.
2. Ajouter un collecteur dans scripts/collect.py. Donner un nom stable au fournisseur, limiter les requêtes et définir un délai maximal.
3. Convertir chaque résultat en un événement commun avec sport, compétition, équipes, date ISO, précision de l’heure, statut, score et identifiant stable.
4. Fusionner deux observations seulement si le sport, la compétition, les équipes et la date concordent. Garder chaque fournisseur dans la liste de provenance.
5. Capturer les erreurs, indiquer l’état et conserver les données précédentes.
6. Ajouter la clé facultative aux secrets GitHub Actions, jamais dans Git.
7. Ajouter un test de normalisation et documenter la licence dans le README.

### API-Sports

Le secret GitHub `API_FOOTBALL_KEY` sert à ces hôtes documentés avec l’en-tête `x-apisports-key` : API-Football (`v3.football.api-sports.io`), NBA (`v2.nba.api-sports.io`), Basketball (`v1.basketball.api-sports.io`), Baseball (`v1.baseball.api-sports.io`), Hockey (`v1.hockey.api-sports.io`), AFL (`v1.afl.api-sports.io`), Rugby (`v1.rugby.api-sports.io`) et NFL (`v1.american-football.api-sports.io`). API-NBA emploie son format de données v2, distinct de la structure API-Basketball v1.

Le collecteur tente la saison en cours, puis au maximum les deux précédentes si l’API signale une restriction de saison ou ne renvoie aucun match. Cela permet d’utiliser les saisons historiques encore accessibles gratuitement et d’enrichir l’historique des équipes; les calendriers à venir restent fournis par les sources qui donnent accès à la saison courante. Pour Hockey, AFL, rugby et NFL, il récupère d’abord les compétitions disponibles pour la saison puis demande les matchs avec leur identifiant de ligue. Hockey cible au plus cinq compétitions majeures (NHL, KHL, SHL, Liiga et National League quand elles sont disponibles). `FOOTBALL_IMPORT_LEAGUES` peut remplacer les cinq ligues par défaut avec au plus cinq valeurs `id:saison`; une saison explicitement configurée est utilisée telle quelle. Baseball cible la MLB et NFL filtre les matchs NFL des autres compétitions. Chaque sport a son propre quota API-Sports; les erreurs de quota n’effacent pas les événements précédents. Les événements reçus restent étiquetés par fournisseur.

API-Sports annonce un palier gratuit de 100 requêtes par jour et par API; les quotas et les compétitions disponibles dépendent du compte et peuvent changer. Vérifier le tableau de bord du compte avant d’augmenter la fréquence ou le nombre de compétitions.

### Hockey NHL

Le collecteur utilise le calendrier NHL `https://api-web.nhle.com/v1/schedule/now` (une requête par collecte planifiée, toutes les six heures), pour les rencontres de saison régulière et de séries. Les horaires et scores finaux sont normalisés et attribués à `nhl-api`; une rencontre est fusionnée avec API-Hockey si les équipes, la compétition et le jour concordent. L’activation est couverte par l’autorisation obtenue par le propriétaire du projet. La route est fournie par le service NHL et peut évoluer; le collecteur conserve alors les autres sources si elle est indisponible.

Ne pas contourner les limites, les contrôles d’accès ou les règles de collecte. Attendre la prochaine fenêtre si le quota est atteint.

## Importer un CSV

Utiliser data/import-template.csv comme en-tête, sans lignes fictives. Compléter la source à l’origine de chaque calendrier dans un fichier de travail, vérifier les scores et exporter les colonnes du modèle. Les dates peuvent inclure un fuseau, par exemple 2027-01-15T20:00:00Z. Lancer npm run import:csv -- --file chemin/rencontres.csv, examiner la source Import CSV puis commiter et déployer l’instantané. L’import accepte 10 000 rencontres et des fichiers de 5 Mo maximum.

## Ajouter un sport

1. Ajouter le sport et son icône dans src/lib/money/types.ts.
2. Ajouter sa source dans scripts/collect.py. Ne pas activer un sport sans calendriers et résultats vérifiables.
3. Définir la méthode et les marchés dans src/lib/money/engine.ts. Les unités et les issues diffèrent selon le sport.
4. Ajouter le règlement des marchés correspondants et des tests de score, d’annulation et d’absence de données.
5. Renseigner les limites de la source et du modèle dans le README et le rapport de performance.

## Développer un marché

Un marché doit avoir une probabilité calculée à partir d’un historique connu avant le départ. Sa confiance reste séparée de sa probabilité. Son règlement doit couvrir un match nul, un score manquant ou un report lorsque c’est applicable. Les seuils statistiques ne sont pas des cotes.
