# Pronostics externes dans MONEY

MONEY peut afficher des pronostics provenant de sources tierces lorsqu'ils sont fournis sous forme de JSON structuré. Un calendrier, un score ou une cote ne sont jamais interprétés comme un pronostic.

## 1. Import manuel

Le fichier `data/external-tips.json` est lu à chaque collecte. Ajoutez-y uniquement des pronostics réels que vous avez le droit de réutiliser. Le fichier livré dans le dépôt est volontairement vide : aucune sélection tierce n'est inventée.

## 2. Flux JSON publics

Le collecteur accepte jusqu'à cinq URL HTTPS, séparées par des virgules, dans la variable GitHub Actions `MONEY_TIPS_JSON_URLS` (Settings → Secrets and variables → Actions → Variables).

Pondérations facultatives par source : `MONEY_TIP_SOURCE_WEIGHTS`, sous forme de JSON, par exemple `{"Tipster A":1.2,"Site B":0.8}`. Les poids sont bornés entre 0,1 et 2 ; aucune source n'est exclue automatiquement.

## 3. Format attendu

```json
{
  "tips": [
    {
      "sport": "football",
      "home": "Arsenal",
      "away": "Chelsea",
      "startsAt": "2027-01-10T16:30:00Z",
      "source": "Nom de la source",
      "market": "result",
      "selection": "home",
      "label": "Victoire Arsenal",
      "probability": 0.62,
      "publishedAt": "2027-01-10T09:00:00Z",
      "url": "https://example.com/prediction/123",
      "weight": 1
    }
  ]
}
```

Un flux peut aussi être directement un tableau JSON. Chaque pronostic doit contenir le sport, les deux équipes, l'heure ISO avec fuseau, le marché et la sélection. Une probabilité peut être exprimée entre 0 et 1 ou en pourcentage.

## 4. Appariement et intégrité

- Le sport doit correspondre exactement et le coup d'envoi doit être à moins de 12 heures.
- Les noms sont normalisés ; l'inversion domicile/extérieur est reconnue et corrigée pour les marchés 1X2.
- Les correspondances ambiguës ou incomplètes sont ignorées, jamais attribuées au hasard.
- Seuls les pronostics 1X2 sont agrégés au vote du modèle. Les autres marchés sont affichés séparément sur la fiche du match.
- Une probabilité externe absente reste inconnue. MONEY ne fabrique ni pronostic, ni probabilité, ni cote.
- Les URL sources sont conservées uniquement lorsqu'elles utilisent HTTPS.

## 5. Limites et actualisation

- Les flux sont récupérés lors de la prochaine collecte automatique (toutes les six heures) ou lors d'un lancement manuel du workflow.
- Le collecteur ne se connecte pas à un compte Telegram ou bookmaker.
- Les pages web non structurées ne sont pas aspirées automatiquement. Un flux Telegram doit être exporté ou converti vers ce format avec l'autorisation de sa source.
- Une URL publique HTTPS est nécessaire ; aucun identifiant privé ne doit être commité dans le dépôt.
- Les sources, leur état et la date de dernière collecte sont visibles dans l'onglet Sources.
