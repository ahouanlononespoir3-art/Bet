"""Explainable football baseline using recent form, head-to-head and global history."""
from math import exp, factorial

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models import SportEvent

MODEL_VERSION = "football-poisson-baseline-v2"
TEAM_MATCH_WINDOW = 10
HEAD_TO_HEAD_WINDOW = 5
MIN_TEAM_MATCHES = 5
MIN_LEAGUE_MATCHES = 30
MIN_PUBLISH_PROBABILITY = 0.62
HEAD_TO_HEAD_WEIGHT = 0.20


def _poisson_distribution(expected_goals: float, max_goals: int = 10) -> list[float]:
    lam = max(0.05, min(expected_goals, 8.0))
    values = [exp(-lam) * lam**goals / factorial(goals) for goals in range(max_goals + 1)]
    values[-1] += max(0.0, 1.0 - sum(values))
    return values


def _match_summary(match: SportEvent, team_name: str) -> dict:
    is_home = match.home_name == team_name
    goals_for = float(match.home_score if is_home else match.away_score)
    goals_against = float(match.away_score if is_home else match.home_score)
    opponent = match.away_name if is_home else match.home_name
    result = "nul" if goals_for == goals_against else ("victoire" if goals_for > goals_against else "défaite")
    return {
        "date": match.starts_at.isoformat(),
        "opponent": opponent,
        "venue": "domicile" if is_home else "extérieur",
        "score": f"{int(match.home_score)}-{int(match.away_score)}",
        "goals_for": goals_for,
        "goals_against": goals_against,
        "result": result,
    }


def _team_recent_matches(events: list[SportEvent], team_name: str) -> list[SportEvent]:
    matches = [
        match for match in events
        if match.home_name == team_name or match.away_name == team_name
    ]
    return matches[-TEAM_MATCH_WINDOW:]


def _head_to_head_matches(
    events: list[SportEvent], home_name: str, away_name: str
) -> list[SportEvent]:
    matches = [
        match for match in events
        if {match.home_name, match.away_name} == {home_name, away_name}
    ]
    return matches[-HEAD_TO_HEAD_WINDOW:]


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
    """Analyze an upcoming fixture without using any result from its future."""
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
        .order_by(SportEvent.starts_at.asc(), SportEvent.id.asc())
    )
    history = list(db.scalars(completed_query).all())
    historical_matches = len(history)

    home_matches = _team_recent_matches(history, event.home_name)
    away_matches = _team_recent_matches(history, event.away_name)
    h2h_matches = _head_to_head_matches(history, event.home_name, event.away_name)

    home_records = [
        (float(match.home_score), float(match.away_score))
        if match.home_name == event.home_name
        else (float(match.away_score), float(match.home_score))
        for match in home_matches
    ]
    away_records = [
        (float(match.home_score), float(match.away_score))
        if match.home_name == event.away_name
        else (float(match.away_score), float(match.home_score))
        for match in away_matches
    ]

    if historical_matches < MIN_LEAGUE_MATCHES:
        reason = (
            f"Historique insuffisant : {historical_matches}/{MIN_LEAGUE_MATCHES} "
            "matchs de football terminés dans la base."
        )
    elif len(home_records) < MIN_TEAM_MATCHES or len(away_records) < MIN_TEAM_MATCHES:
        reason = (
            "Historique insuffisant pour les équipes : "
            f"{event.home_name} ({len(home_records)}/{MIN_TEAM_MATCHES}), "
            f"{event.away_name} ({len(away_records)}/{MIN_TEAM_MATCHES})."
        )
    else:
        reason = ""

    recent_form = {
        "home_team": {
            "name": event.home_name,
            "matches": [_match_summary(match, event.home_name) for match in reversed(home_matches)],
            "goals_for_average": round(sum(record[0] for record in home_records) / len(home_records), 2),
            "goals_against_average": round(sum(record[1] for record in home_records) / len(home_records), 2),
        },
        "away_team": {
            "name": event.away_name,
            "matches": [_match_summary(match, event.away_name) for match in reversed(away_matches)],
            "goals_for_average": round(sum(record[0] for record in away_records) / len(away_records), 2),
            "goals_against_average": round(sum(record[1] for record in away_records) / len(away_records), 2),
        },
    }

    h2h_home_goals = []
    h2h_away_goals = []
    h2h_summary = []
    for match in reversed(h2h_matches):
        home_is_event_home = match.home_name == event.home_name
        home_goals = float(match.home_score if home_is_event_home else match.away_score)
        away_goals = float(match.away_score if home_is_event_home else match.home_score)
        h2h_home_goals.append(home_goals)
        h2h_away_goals.append(away_goals)
        h2h_summary.append({
            "date": match.starts_at.isoformat(),
            "home": match.home_name,
            "away": match.away_name,
            "score": f"{int(match.home_score)}-{int(match.away_score)}",
            "event_home_team_goals": home_goals,
            "event_away_team_goals": away_goals,
        })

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
                "head_to_head_matches": len(h2h_matches),
            },
            "recent_form": recent_form,
            "head_to_head": {
                "matches": h2h_summary,
                "used_in_estimation": False,
                "note": "Les confrontations sont affichées, mais l'historique général est encore insuffisant.",
            },
            "recommendations": [],
        }

    global_goals_per_team = sum(
        float(match.home_score) + float(match.away_score) for match in history
    ) / (2 * historical_matches)

    home_scored = sum(record[0] for record in home_records) / len(home_records)
    home_conceded = sum(record[1] for record in home_records) / len(home_records)
    away_scored = sum(record[0] for record in away_records) / len(away_records)
    away_conceded = sum(record[1] for record in away_records) / len(away_records)

    home_lambda = (home_scored * away_conceded / global_goals_per_team) * 1.08
    away_lambda = (away_scored * home_conceded / global_goals_per_team) * 0.92

    h2h_used = len(h2h_matches) >= 2
    if h2h_used:
        h2h_home_average = sum(h2h_home_goals) / len(h2h_home_goals)
        h2h_away_average = sum(h2h_away_goals) / len(h2h_away_goals)
        home_lambda = (1 - HEAD_TO_HEAD_WEIGHT) * home_lambda + HEAD_TO_HEAD_WEIGHT * h2h_home_average
        away_lambda = (1 - HEAD_TO_HEAD_WEIGHT) * away_lambda + HEAD_TO_HEAD_WEIGHT * h2h_away_average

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
                f"Basé sur les {len(home_records)} derniers matchs de {event.home_name}, "
                f"les {len(away_records)} derniers matchs de {event.away_name}, "
                f"{len(h2h_matches)} confrontation(s) directe(s) "
                f"{'(pondération 20 %)' if h2h_used else '(non utilisées : moins de 2 disponibles)'}, "
                "et la moyenne globale des buts enregistrés."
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
            "head_to_head_matches": len(h2h_matches),
        },
        "global_history": {
            "matches": historical_matches,
            "average_goals_per_team": round(global_goals_per_team, 2),
            "scope": "Tous les matchs terminés de football présents dans la base avant le coup d'envoi.",
        },
        "recent_form": recent_form,
        "head_to_head": {
            "matches": h2h_summary,
            "used_in_estimation": h2h_used,
            "weight": HEAD_TO_HEAD_WEIGHT if h2h_used else 0,
            "event_home_team_goals_average": round(sum(h2h_home_goals) / len(h2h_home_goals), 2) if h2h_used else None,
            "event_away_team_goals_average": round(sum(h2h_away_goals) / len(h2h_away_goals), 2) if h2h_used else None,
        },
        "recommendations": recommendations,
    }
