"""Explainable football engine using recent form, global history and head-to-head."""
from math import exp, factorial

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.models import SportEvent

MODEL_VERSION = "football-poisson-baseline-v3"
TEAM_MATCH_WINDOW = 10
HEAD_TO_HEAD_WINDOW = 5
MIN_TEAM_MATCHES = 5
MIN_LEAGUE_MATCHES = 30
MIN_PUBLISH_PROBABILITY = 0.62
HEAD_TO_HEAD_MAX_WEIGHT = 0.15
RECENCY_DECAY = 0.88
SHRINKAGE_MATCHES = 5.0


def _poisson_distribution(expected_goals: float, max_goals: int = 10) -> list[float]:
    lam = max(0.05, min(float(expected_goals), 8.0))
    values = [exp(-lam) * lam**goals / factorial(goals) for goals in range(max_goals + 1)]
    values[-1] += max(0.0, 1.0 - sum(values))
    return values


def _same_team(first: str, second: str) -> bool:
    return first.strip().casefold() == second.strip().casefold()


def _team_is_home(match: SportEvent, team_name: str) -> bool:
    return _same_team(match.home_name, team_name)


def _weighted_average(values: list[float]) -> float:
    """Give the newest observation weight 1 and older observations a decay."""
    if not values:
        return 0.0
    weights = [RECENCY_DECAY ** (len(values) - index - 1) for index in range(len(values))]
    return sum(value * weight for value, weight in zip(values, weights)) / sum(weights)


def _shrink(value: float, sample_size: int, baseline: float) -> float:
    """Stabilize small team samples toward the global football baseline."""
    strength = sample_size / (sample_size + SHRINKAGE_MATCHES)
    return strength * value + (1.0 - strength) * baseline


def _match_summary(match: SportEvent, team_name: str) -> dict:
    is_home = _team_is_home(match, team_name)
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
        if _same_team(match.home_name, team_name) or _same_team(match.away_name, team_name)
    ]
    matches.sort(key=lambda match: (match.starts_at, match.id))
    return matches[-TEAM_MATCH_WINDOW:]


def _head_to_head_matches(events: list[SportEvent], home_name: str, away_name: str) -> list[SportEvent]:
    matches = [
        match for match in events
        if (
            _same_team(match.home_name, home_name) and _same_team(match.away_name, away_name)
        ) or (
            _same_team(match.home_name, away_name) and _same_team(match.away_name, home_name)
        )
    ]
    matches.sort(key=lambda match: (match.starts_at, match.id))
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


def _records(matches: list[SportEvent], team_name: str) -> tuple[list[float], list[float]]:
    scored, conceded = [], []
    for match in matches:
        is_home = _team_is_home(match, team_name)
        scored.append(float(match.home_score if is_home else match.away_score))
        conceded.append(float(match.away_score if is_home else match.home_score))
    return scored, conceded


def _venue_averages(matches: list[SportEvent], team_name: str, venue: str) -> tuple[float | None, float | None, int]:
    selected = [
        match for match in matches
        if (_team_is_home(match, team_name) if venue == "home" else not _team_is_home(match, team_name))
    ]
    scored, conceded = _records(selected, team_name)
    if not selected:
        return None, None, 0
    return _weighted_average(scored), _weighted_average(conceded), len(selected)


def analyze_football_event(db: Session, event: SportEvent) -> dict:
    """Analyze a future football fixture using only matches completed before kickoff."""
    if event.sport != "football":
        return {
            "event_id": event.id, "sport": event.sport, "model_version": MODEL_VERSION,
            "publishable": False,
            "reason": "Ce modèle de première version est réservé au football.",
            "recommendations": [],
        }

    query = (
        select(SportEvent)
        .where(
            SportEvent.sport == "football",
            SportEvent.id != event.id,
            SportEvent.home_score.is_not(None),
            SportEvent.away_score.is_not(None),
            func.lower(func.trim(SportEvent.status)).in_(["finished", "completed", "ft", "ended", "full time", "match finished"]),
            SportEvent.starts_at < event.starts_at,
        )
        .order_by(SportEvent.starts_at.asc(), SportEvent.id.asc())
    )
    history = list(db.scalars(query).all())
    history.sort(key=lambda match: (match.starts_at, match.id))
    historical_matches = len(history)

    home_matches = _team_recent_matches(history, event.home_name)
    away_matches = _team_recent_matches(history, event.away_name)
    h2h_matches = _head_to_head_matches(history, event.home_name, event.away_name)

    home_scored, home_conceded = _records(home_matches, event.home_name)
    away_scored, away_conceded = _records(away_matches, event.away_name)

    home_match_count, away_match_count = len(home_matches), len(away_matches)
    insufficient_reasons = []
    if historical_matches < MIN_LEAGUE_MATCHES:
        insufficient_reasons.append(
            f"historique global {historical_matches}/{MIN_LEAGUE_MATCHES} matchs terminés"
        )
    if home_match_count < MIN_TEAM_MATCHES:
        insufficient_reasons.append(f"{event.home_name} : {home_match_count}/{MIN_TEAM_MATCHES} matchs")
    if away_match_count < MIN_TEAM_MATCHES:
        insufficient_reasons.append(f"{event.away_name} : {away_match_count}/{MIN_TEAM_MATCHES} matchs")

    def team_report(name: str, matches: list[SportEvent], scored: list[float], conceded: list[float]) -> dict:
        summaries = [_match_summary(match, name) for match in reversed(matches)]
        home_for, home_against, home_n = _venue_averages(matches, name, "home")
        away_for, away_against, away_n = _venue_averages(matches, name, "away")
        return {
            "name": name,
            "matches_count": len(matches),
            "matches": summaries,
            "last_match": summaries[0] if summaries else None,
            "goals_for_total": round(sum(scored), 2),
            "goals_against_total": round(sum(conceded), 2),
            "goals_for_average": round(sum(scored) / len(scored), 2) if scored else None,
            "goals_against_average": round(sum(conceded) / len(conceded), 2) if conceded else None,
            "recent_weighted_goals_for": round(_weighted_average(scored), 2) if scored else None,
            "recent_weighted_goals_against": round(_weighted_average(conceded), 2) if conceded else None,
            "home_venue": {
                "matches": home_n,
                "goals_for_average": round(home_for, 2) if home_for is not None else None,
                "goals_against_average": round(home_against, 2) if home_against is not None else None,
            },
            "away_venue": {
                "matches": away_n,
                "goals_for_average": round(away_for, 2) if away_for is not None else None,
                "goals_against_average": round(away_against, 2) if away_against is not None else None,
            },
        }

    recent_form = {
        "home_team": team_report(event.home_name, home_matches, home_scored, home_conceded),
        "away_team": team_report(event.away_name, away_matches, away_scored, away_conceded),
    }

    h2h_summary = []
    h2h_home_goals, h2h_away_goals = [], []
    for match in reversed(h2h_matches):
        event_home_was_home = _same_team(match.home_name, event.home_name)
        goals_home = float(match.home_score if event_home_was_home else match.away_score)
        goals_away = float(match.away_score if event_home_was_home else match.home_score)
        h2h_home_goals.append(goals_home)
        h2h_away_goals.append(goals_away)
        h2h_summary.append({
            "date": match.starts_at.isoformat(),
            "home": match.home_name,
            "away": match.away_name,
            "score": f"{int(match.home_score)}-{int(match.away_score)}",
            "event_home_team_goals": goals_home,
            "event_away_team_goals": goals_away,
            "event_home_team_result": "nul" if goals_home == goals_away else ("victoire" if goals_home > goals_away else "défaite"),
        })

    global_home_avg = (
        sum(float(match.home_score) for match in history) / historical_matches
        if historical_matches else 0.0
    )
    global_away_avg = (
        sum(float(match.away_score) for match in history) / historical_matches
        if historical_matches else 0.0
    )
    global_per_team = (global_home_avg + global_away_avg) / 2 if historical_matches else 0.0

    global_history = {
        "matches": historical_matches,
        "home_goals_average": round(global_home_avg, 2) if historical_matches else None,
        "away_goals_average": round(global_away_avg, 2) if historical_matches else None,
        "average_goals_per_team": round(global_per_team, 2) if historical_matches else None,
        "average_total_goals": round(global_home_avg + global_away_avg, 2) if historical_matches else None,
        "scope": "Tous les matchs de football terminés présents dans la base avant le coup d'envoi (toutes compétitions confondues).",
    }

    sample = {
        "historical_matches": historical_matches,
        "home_team_matches": home_match_count,
        "away_team_matches": away_match_count,
        "head_to_head_matches": len(h2h_matches),
        "team_window": TEAM_MATCH_WINDOW,
        "head_to_head_window": HEAD_TO_HEAD_WINDOW,
    }

    if insufficient_reasons:
        return {
            "event_id": event.id, "sport": "football", "model_version": MODEL_VERSION,
            "publishable": False,
            "reason": "Données insuffisantes : " + "; ".join(insufficient_reasons) + ".",
            "sample": sample,
            "global_history": global_history,
            "recent_form": recent_form,
            "head_to_head": {
                "matches": h2h_summary, "used_in_estimation": False, "weight": 0,
                "note": "Confrontations affichées à titre informatif ; échantillon global insuffisant.",
            },
            "recommendations": [],
        }

    # Shrink recent team rates toward the global baseline before comparing attack and defence.
    home_attack = _shrink(_weighted_average(home_scored), home_match_count, global_home_avg)
    home_defence = _shrink(_weighted_average(home_conceded), home_match_count, global_away_avg)
    away_attack = _shrink(_weighted_average(away_scored), away_match_count, global_away_avg)
    away_defence = _shrink(_weighted_average(away_conceded), away_match_count, global_home_avg)

    home_lambda = (home_attack / max(global_home_avg, 0.05)) * (away_defence / max(global_home_avg, 0.05)) * global_home_avg
    away_lambda = (away_attack / max(global_away_avg, 0.05)) * (home_defence / max(global_away_avg, 0.05)) * global_away_avg

    # Venue-specific evidence is blended in only when each side has at least two observations.
    home_venue_for, _, home_venue_n = _venue_averages(home_matches, event.home_name, "home")
    _, away_venue_against, away_venue_n = _venue_averages(away_matches, event.away_name, "away")
    if home_venue_n >= 2 and away_venue_n >= 2:
        venue_lambda = (
            _shrink(home_venue_for, home_venue_n, global_home_avg)
            + _shrink(away_venue_against, away_venue_n, global_home_avg)
        ) / 2
        home_lambda = 0.70 * home_lambda + 0.30 * venue_lambda

    h2h_used = len(h2h_matches) >= 2
    h2h_weight = min(HEAD_TO_HEAD_MAX_WEIGHT, 0.05 * len(h2h_matches)) if h2h_used else 0.0
    if h2h_used:
        home_lambda = (1 - h2h_weight) * home_lambda + h2h_weight * _weighted_average(h2h_home_goals)
        away_lambda = (1 - h2h_weight) * away_lambda + h2h_weight * _weighted_average(h2h_away_goals)

    home_lambda = max(0.05, min(home_lambda, 5.0))
    away_lambda = max(0.05, min(away_lambda, 5.0))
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

    confidence = "high" if min(home_match_count, away_match_count) >= 8 and historical_matches >= 100 else "medium"
    recommendations = [
        {
            **candidate,
            "confidence": confidence if candidate["probability"] >= 0.70 else "medium",
            "rationale": (
                f"Analyse des {home_match_count} derniers matchs de {event.home_name} et "
                f"{away_match_count} derniers matchs de {event.away_name}, pondérés selon la récence ; "
                f"historique global de {historical_matches} matchs ; "
                f"{len(h2h_matches)} confrontation(s) directe(s) "
                f"{'(pondération ' + str(round(h2h_weight * 100)) + ' %)' if h2h_used else '(non intégrées)'}."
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
            "Sélections statistiques retenues au-dessus du seuil provisoire de 62 %."
            if recommendations else "Aucune sélection ne dépasse le seuil provisoire de 62 %."
        ),
        "expected_goals": {"home": round(home_lambda, 2), "away": round(away_lambda, 2)},
        "sample": sample,
        "global_history": global_history,
        "recent_form": recent_form,
        "head_to_head": {
            "matches": h2h_summary,
            "used_in_estimation": h2h_used,
            "weight": round(h2h_weight, 2),
            "event_home_team_goals_average": round(sum(h2h_home_goals) / len(h2h_home_goals), 2) if h2h_used else None,
            "event_away_team_goals_average": round(sum(h2h_away_goals) / len(h2h_away_goals), 2) if h2h_used else None,
        },
        "methodology": {
            "team_window": TEAM_MATCH_WINDOW,
            "recency_decay": RECENCY_DECAY,
            "global_shrinkage_matches": SHRINKAGE_MATCHES,
            "venue_split_applied": home_venue_n >= 2 and away_venue_n >= 2,
            "publication_threshold": MIN_PUBLISH_PROBABILITY,
            "warning": "Probabilités statistiques provisoires, non calibrées ; elles ne garantissent aucun résultat.",
        },
        "recommendations": recommendations,
    }
