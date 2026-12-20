# Pronostics externes dans MONEY

MONEY peut agréger les pronostics structurés de tipsters et de sites externes, en plus de ses modèles Poisson/Elo. Un calendrier ou un score publié par un fournisseur n'est jamais présenté comme un pronostic.

## Sources acceptées

- Import manuel dans `data/external-tips.json`.
- Jusqu'à cinq flux JSON externes configurés dans le secret GitHub Actions `MONEY_TIPS_JSON_URLS` (URLs séparées par des virgules).
- Pondération facultative par source avec `MONEY_TIP_SOURCE_WEIGHTS`, au format JSON, par exemple `{"Tipster Alpha":1.2,"Site Beta":0.8}`. La pondération est bornée entre 0,1 et 2 et ne supprime jamais une source.

Le flux doit exposer soit un tableau JSON, soit un objet contenant `tips`. Chaque pronostic contient au minimum `sport`, `home`, `away`, `startsAt` (date ISO avec fuseau), `selection` et `market`. Champs optionnels : `source`, `label`, `probability` (0–1 ou 0–100), `publishedAt`, `url`, `weight`.

Exemple :

```json
{
  "tips": [
    {
      "sport": "football",
      "home": "Arsenal",
      "away": "Chelsea",
      "startsAt": "2027-01-10T16:30:00Z",
      "market": "1x2",
      "selection": "home",
      "label": "Victoire Arsenal",
      "probability": 0.62,
      "source": "Tipster Alpha",
      "publishedAt": "2027-01-09T18:00:00Z",
      "url": "https://example.org/pronostic/123"
    }
  ]
}
```

## Appariement et intégrité

- Correspondance sport + deux équipes + coup d'envoi à moins de 12 heures.
- Les équipes sont comparées sans tenir compte des accents, des suffixes de club et des petites différences d'écriture.
- Une inversion domicile/extérieur est reconnue et corrigée pour les marchés 1X2.
- Les correspondances ambiguës ou incomplètes sont ignorées, jamais attribuées au hasard.
- Les marchés externes non-1X2 sont conservés et affichés sur la fiche match; seuls les pronostics 1X2 sont agrégés dans le vote du modèle.
- Une probabilité externe manquante reste inconnue. MONEY ne fabrique ni probabilité, ni cote.
- La date de publication, le nom de la source et son lien sont conservés lorsqu'ils sont fournis.

## Telegram et sites web

Pour un canal Telegram public ou un site qui ne fournit pas de flux JSON, il faut un adaptateur autorisé qui transforme ses pronostics en ce format JSON. Ne pas contourner les restrictions d'accès ni scraper un site qui l'interdit. Les identifiants et jetons privés ne doivent jamais être enregistrés dans le dépôt.
