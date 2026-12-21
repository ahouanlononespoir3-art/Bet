# Pronostics externes dans MONEY

MONEY peut afficher des pronostics provenant de sources tierces lorsqu'ils sont fournis sous forme de JSON structuré. Un calendrier, un score ou une cote ne sont jamais interprétés comme un pronostic.

## 1. Import manuel

Le fichier `data/external-tips.json` est lu à chaque collecte. Ajoutez-y uniquement des pronostics réels que vous avez le droit de réutiliser. Le fichier livré dans le dépôt est volontairement vide : aucune sélection tierce n'est inventée.

## 2. Collecte des pages publiques autorisées

Les adaptateurs `scripts/authorised_site_tips.py` examinent les pages publiques de Forebet, SportyTrader et Rue des Joueurs lors de chaque actualisation. Ils suivent les liens de pronostics publics, respectent `robots.txt`, limitent le volume et la fréquence des requêtes, et n'essaient jamais de se connecter ni de contourner un contrôle d'accès. Les pages dont la structure ou les informations ne sont pas reconnues sont ignorées. Une page inaccessible ou bloquée est signalée comme erreur dans l'onglet Sources. Les pronostics sont associés à un match uniquement si les équipes, le sport et l'horaire correspondent sans ambiguïté. Aucune probabilité ni cote n'est inventée.

La collecte dépend du HTML public et peut nécessiter une adaptation si l'éditeur modifie son site. Les collecteurs ne garantissent pas qu'un pronostic sera trouvé à chaque actualisation.

## 3. Sources publiques consultables

L'onglet **Sources** propose des liens directs vers les pages publiques de Forebet, SportyTrader et Rue des Joueurs. Ces liens ouvrent les pages chez leurs éditeurs : MONEY ne copie pas leurs pronostics et ne prétend pas les avoir collectés.

**Important :** les éditeurs ont indiqué qu'une collecte pouvait être effectuée avec les moyens techniques disponibles, sans fournir d'API. Cette implémentation reste limitée aux pages publiques accessibles et aux limites techniques normales. Ne pas contourner les protections, les connexions ou les API privées.

Liens :
- Forebet : https://www.forebet.com/football-predictions?lang=en
- SportyTrader : https://www.sportytrader.com/pronostics/
- Rue des Joueurs : https://www.ruedesjoueurs.com/component/content/category/408-football.html

## 4. Flux JSON publics

Le collecteur accepte jusqu'à cinq URL HTTPS, séparées par des virgules, dans la variable GitHub Actions `MONEY_TIPS_JSON_URLS` (Settings → Secrets and variables → Actions → Variables).

Pondérations facultatives par source : `MONEY_TIP_SOURCE_WEIGHTS`, sous forme de JSON, par exemple `{"Tipster A":1.2,"Site B":0.8}`. Les poids sont bornés entre 0,1 et 2 ; aucune source n'est exclue automatiquement.

## 5. Format attendu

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

## 6. Appariement et intégrité

- Le sport doit correspondre exactement et le coup d'envoi doit être à moins de 12 heures.
- Les noms sont normalisés ; l'inversion domicile/extérieur est reconnue et corrigée pour les marchés 1X2.
- Les correspondances ambiguës ou incomplètes sont ignorées, jamais attribuées au hasard.
- Seuls les pronostics 1X2 sont agrégés au vote du modèle. Les autres marchés sont affichés séparément sur la fiche du match.
- Une probabilité externe absente reste inconnue. MONEY ne fabrique ni pronostic, ni probabilité, ni cote.
- Les URL sources sont conservées uniquement lorsqu'elles utilisent HTTPS.

## 7. Limites et actualisation

- Les flux sont récupérés lors de la prochaine collecte automatique (toutes les six heures) ou lors d'un lancement manuel du workflow.
- Le collecteur ne se connecte pas à un compte Telegram ou bookmaker.
- Les pages HTML sont lues uniquement par les adaptateurs autorisés, de manière conservatrice. Telegram est exclu de MONEY.
- Une URL publique HTTPS est nécessaire ; aucun identifiant privé ne doit être commité dans le dépôt.
- Les sources, leur état et la date de dernière collecte sont visibles dans l'onglet Sources.
