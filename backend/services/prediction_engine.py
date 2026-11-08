"""Baseline football model based on recent completed match scores.

This is a transparent statistical baseline, not a trained or calibrated AI model.
It abstains when the local history is too small.
"""
from collections import defaultdict
from math import exp, factorial

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models import SportEvent

MODEL_VERSION = "football-poisson-baseline-v1"
TEAM_MATCH_WINDOW = 10
MIN_TEAM_MATCHES = 5
MIN_LEAGUE_MATCHES = 30
MIN_PUBLISH_PROBABILITY = 0.62


def _poisson_distribution(expected_goals: float, max_goals: int = 10) -> list[float]:
    """Return P(0)..P(max_goals), assigning the tiny remaining tail to max_goals."""
    lam = max(0.05, min(expected_goals, 8.0))
    values = [exp(-lam) * lam**goals / factorial(goals) for goals in range(max_goals + 1)]
    values[-1] += max(0.0, 1.0 - sum(values))
    return values


def _team_recent_records(events: list[SportEvent], team_name: str) -> list[tuple[float, float]]:
    records: list[tuple[float, float]] = []
    for event in events:
        if event.home_name == team_name:
            records.append((float(event.home_score), float(event.away_score)))
        elif event.away_name == team_name:
            records.append((float(event.away_score), float(event.home_score)))
    return records[-TEAM_MATCH_WINDOW:]


def _market_probabilities(home_lambda: float, away_lambda: float) -> dict[tuple[str, str], float]:
    home_dist = _poisson_distribution(home_lambda)
    away_dist = _poisson_distribution(away_lambda)
    home_win = draw = away_win = over_15 = over_25 = btts_yes = 0.0

    for home_goals, p_home in enumerate(home_dist):
        for away_goals, p_away in enumerate(away_dist):
            probability = p_home * p_away
            if home_goals > away_goals:
                home_win += probability
            elif home_goals == away_goals:
                draw += probability
            else:
                away_win += probability
            if home_goals + away_goals >= 2:
                over_15 += probability
            if home_goals + away_goals >= 3:
                over_25 += probability
            if home_goals > 0 and away_goals > 0:
                btts_yes += probability

    return {
        ("1X2", "Victoire domicile"): home_win,
        ("1X2", "Match nul"): draw,
        ("1X2", "Victoire extérieur"): away_win,
        ("Total buts", "Plus de 1,5"): over_15,
        ("Total buts", "Plus de 2,5"): over_25,
        ("Total buts", "Moins de 2,5"): 1.0 - over_25,
        ("Les deux équipes marquent", "Oui"): btts_yes,
        ("Les deux équipes marquent", "Non"): 1.0 - btts_yes,
    }


def analyze_football_event(db: Session, event: SportEvent) -> dict:
    """Analyse one scheduled football event using only earlier completed fixtures."""
    if event.sport != "football":
        return {
            "event_id": event.id,
            "sport": event.sport,
            "model_version": MODEL_VERSION,
            "publishable": False,
            "reason": "Ce modèle de première version est réservé au football.",
            "recommendations": [],
        }

    completed_query = (
        select(SportEvent)
        .where(
            SportEvent.sport == "football",
            SportEvent.id != event.id,
            SportEvent.home_score.is_not(None),
            SportEvent.away_score.is_not(None),
            SportEvent.status.in_(["finished", "completed", "ft", "ended"]),
            SportEvent.starts_at < event.starts_at,
        )
        .order_by(SportEvent.starts_at.asc())
    )
    history = list(db.scalars(completed_query).all())
    historical_matches = len(history)
    home_records = _team_recent_records(history, event.home_name)
    away_records = _team_recent_records(history, event.away_name)

    if historical_matches < MIN_LEAGUE_MATCHES:
        reason = f"Historique insuffisant : {historical_matches}/{MIN_LEAGUE_MATCHES} matchs de football terminés dans la base."
    elif len(home_records) < MIN_TEAM_MATCHES or len(away_records) < MIN_TEAM_MATCHES:
        reason = (
            "Historique insuffisant pour les équipes : "
            f"{event.home_name} ({len(home_records)}/{MIN_TEAM_MATCHES}), "
            f"{event.away_name} ({len(away_records)}/{MIN_TEAM_MATCHES})."
        )
    else:
        reason = ""

    if reason:
        return {
            "event_id": event.id,
            "sport": "football",
            "model_version": MODEL_VERSION,
            "publishable": False,
            "reason": reason,
            "sample": {
                "historical_matches": historical_matches,
                "home_team_matches": len(home_records),
                "away_team_matches": len(away_records),
            },
            "recommendations": [],
        }

    league_goals_per_team = sum(
        float(match.home_score) + float(match.away_score) for match in history
    ) / (2 * historical_matches)

    home_scored = sum(record[0] for record in home_records) / len(home_records)
    home_conceded = sum(record[1] for record in home_records) / len(home_records)
    away_scored = sum(record[0] for record in away_records) / len(away_records)
    away_conceded = sum(record[1] for record in away_records) / len(away_records)

    home_lambda = (home_scored * away_conceded / league_goals_per_team) * 1.08
    away_lambda = (away_scored * home_conceded / league_goals_per_team) * 0.92
    probabilities = _market_probabilities(home_lambda, away_lambda)

    candidates = sorted(
        (
            {"market": market, "selection": selection, "probability": round(probability, 4)}
            for (market, selection), probability in probabilities.items()
            if probability >= MIN_PUBLISH_PROBABILITY
        ),
        key=lambda item: item["probability"],
        reverse=True,
    )[:3]

    confidence = "high" if min(len(home_records), len(away_records)) >= 8 else "medium"
    recommendations = [
        {
            **candidate,
            "confidence": confidence if candidate["probability"] >= 0.70 else "medium",
            "rationale": (
                f"Basé sur {len(home_records)} matchs récents de {event.home_name} "
                f"et {len(away_records)} de {event.away_name}. "
                "Estimation Poisson à partir des buts marqués et encaissés."
            ),
        }
        for candidate in candidates
    ]

    return {
        "event_id": event.id,
        "sport": "football",
        "model_version": MODEL_VERSION,
        "publishable": bool(recommendations),
        "reason": (
            "Sélections retenues uniquement au-dessus du seuil statistique interne."
            if recommendations
            else "Aucune sélection ne dépasse le seuil de publication de 62 %."
        ),
        "expected_goals": {
            "home": round(home_lambda, 2),
            "away": round(away_lambda, 2),
        },
        "sample": {
            "historical_matches": historical_matches,
            "home_team_matches": len(home_records),
            "away_team_matches": len(away_records),
        },
        "recommendations": recommendations,
    }
