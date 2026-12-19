# Ajouter une source ou un sport

## Source de calendriers et résultats

1. Vérifier que la source autorise l’accès automatisé et documenter la licence et l’attribution.
2. Ajouter un collecteur dans scripts/collect.py. Donner un nom stable au fournisseur, limiter les requêtes et définir un délai maximal.
3. Convertir chaque résultat en un événement commun avec sport, compétition, équipes, date ISO, précision de l’heure, statut, score et identifiant stable.
4. Fusionner deux observations seulement si le sport, la compétition, les équipes et la date concordent. Garder chaque fournisseur dans la liste de provenance.
5. Capturer les erreurs, indiquer l’état et conserver les données précédentes.
6. Ajouter la clé facultative aux secrets GitHub Actions, jamais dans Git.
7. Ajouter un test de normalisation et documenter la licence dans le README.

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
