# Performance MONEY

## Évaluation chronologique multi-sports

Chaque sport est évalué séparément, sur les 1 000 derniers résultats disponibles au maximum. Les paramètres appris et les fréquences de référence sont limités aux rencontres antérieures au coup d’envoi. Les rencontres ayant exactement le même horaire ne s’entraînent pas mutuellement.

Le benchmark est une prévision simple fondée sur la fréquence historique des issues du même sport, avec lissage de Laplace. Le Brier et le log loss sont des scores probabilistes (plus bas = meilleur). Une absence de données suffisantes n’est pas interprétée comme une performance nulle.

| Sport | Matchs | Réussite MONEY | Réussite fréquence | Brier MONEY | Brier fréquence | Log loss MONEY | Log loss fréquence |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Football | 1000 | 73.0 % | 43.6 % | 0.6425 | 0.6524 | 1.0640 | 1.0786 |
| Basketball | 989 | 65.3 % | 56.0 % | 0.4556 | 0.4933 | 0.6478 | 0.6864 |
| Tennis | 6 | 33.3 % | 50.0 % | 0.5000 | 0.5616 | 0.6931 | 0.7757 |
| Baseball | 998 | 50.7 % | 52.0 % | 0.4979 | 0.4998 | 0.6910 | 0.6930 |
| Hockey sur glace | 995 | 59.2 % | 58.6 % | 0.4866 | 0.4868 | 0.6797 | 0.6799 |
| Football américain | 320 | 60.9 % | 54.1 % | 0.4682 | 0.5035 | 0.6609 | 0.6971 |
| Football australien (AFL) | 105 | 68.6 % | 61.0 % | 0.4618 | 0.4827 | 0.7731 | 0.7022 |
| Rugby | 0 | — | — | — | — | — | — |
| Volleyball | 17 | 64.7 % | 64.7 % | 0.5000 | 0.5101 | 0.6931 | 0.7065 |
| Tennis de table | 0 | — | — | — | — | — | — |
| Handball | 725 | 73.2 % | 56.4 % | 0.4513 | 0.5489 | 0.7921 | 0.8926 |
| MMA | 0 | — | — | — | — | — | — |

## Ensemble des sports

| Indicateur | MONEY |
| --- | ---: |
| Rencontres évaluées | 5155 |
| Réussite du meilleur choix | 63.7 % |
| Réussite du benchmark fréquence | 53.4 % |
| Brier multiclasses | 0.5065 (benchmark 0.5325) |
| Log loss | 0.7669 (benchmark 0.7927) |
| Données disponibles jusqu’au | 2026-12-27 |

## Limites

Ce backtest reconstruit les estimations avec le moteur actuel : il ne représente pas exactement les pronostics historiques affichés aux utilisateurs. Les volumes de données diffèrent fortement selon les sports. Les résultats avec moins de 50 rencontres restent exploratoires et ne justifient pas un réglage automatique des paramètres. Aucun modèle n’est déclaré supérieur sans amélioration cohérente des scores probabilistes sur un échantillon indépendant.
