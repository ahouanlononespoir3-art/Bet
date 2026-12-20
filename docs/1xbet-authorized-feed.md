# Connecteur 1xBet — flux de données autorisé

MONEY ne récupère pas les données en automatisant le site public 1xbet.bj. Le connecteur consomme uniquement un flux JSON documenté et autorisé par 1xBet ou par son fournisseur licencié. Il ne contourne ni authentification, ni anti-bot, ni limitation technique.

## Configuration

Dans GitHub → Settings → Secrets and variables → Actions → New repository secret, ajouter :

- `MONEY_1XBET_FEED_URL` : URL HTTPS du flux JSON autorisé.
- `MONEY_1XBET_FEED_TOKEN` : jeton d'accès si le fournisseur en exige un.

Le workflow Actualisation sportive transmet ces secrets au collecteur. Ne pas placer de jeton dans le dépôt, dans une URL publique, dans un fichier JSON versionné ou dans les journaux. La collecte est désactivée si l'URL n'est pas configurée.

## Format JSON reconnu

Le flux doit exposer une liste d'événements à la racine ou sous `events`, `fixtures`, `matches`, `items`, `data`, `response` ou `result`.

Exemple indicatif (adapter au schéma réellement fourni par 1xBet) :

```json
{
  "events": [
    {
      "id": "event-123",
      "sport": "football",
      "competition": { "id": "league-1", "name": "Premier League" },
      "homeTeam": { "id": "team-1", "name": "Arsenal" },
      "awayTeam": { "id": "team-2", "name": "Chelsea" },
      "startTime": "2027-01-10T16:30:00Z",
      "status": "scheduled",
      "markets": [
        {
          "id": "market-1",
          "name": "1X2",
          "selections": [
            { "id": "home", "name": "Arsenal", "odds": 2.10, "status": "active" },
            { "id": "draw", "name": "Draw", "odds": 3.40, "status": "active" },
            { "id": "away", "name": "Chelsea", "odds": 3.60, "status": "active" }
          ]
        }
      ]
    }
  ]
}
```

Le connecteur comprend les alias usuels de sport, les dates ISO ou timestamps Unix, les identifiants d'événement/compétition/marché/sélection, les lignes de handicap/total, les cotes décimales, le statut et l'horodatage de mise à jour. Les événements correspondants sont rapprochés des rencontres MONEY par sport, équipes et heure (tolérance de 12 heures). Les rencontres nouvelles d'un sport pris en charge peuvent être ajoutées au calendrier.

## Stockage et limites

- Les cotes normalisées sont conservées dans `data/snapshot.json` avec l'identifiant de l'événement, le marché, la sélection, la ligne, la cote et l'heure de mise à jour.
- L'historique des cotes est conservé jusqu'à 365 jours, dans une limite de 250 000 lignes pour garder le dépôt exploitable.
- Jusqu'à 20 000 événements et 100 000 cotes sont traités par exécution ; taille maximale du flux : 20 Mo.
- Les données brutes complètes du flux et les en-têtes d'authentification ne sont pas enregistrés dans le dépôt.
- La fiche de match affiche jusqu'aux 100 dernières cotes 1xBet du match.
- Les cotes sont des prix observés, pas des probabilités garanties ni des conseils de mise.

## Activation réelle

Le code est prêt à recevoir le flux, mais il ne peut pas inventer l'URL, le format exact ni le jeton. Après réception de la documentation technique / URL officielle autorisée, configurer les deux secrets, puis lancer manuellement le workflow Actualisation sportive et vérifier que la source `1xbet-authorized` passe à `ok` avec des cotes non nulles.
