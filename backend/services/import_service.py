"""Orchestrate current-season and historical football imports."""
from sqlalchemy.orm import Session

from backend.repositories.events import upsert_event
from backend.services.providers.api_football import ApiFootballProvider
from backend.services.providers.api_ninjas import ApiNinjasFootballProvider


async def import_football_history(db: Session) -> dict:
    providers = [
        ApiNinjasFootballProvider(),  # Current season on the free plan.
        ApiFootballProvider(),        # Historical seasons where the plan permits.
    ]
    provider_reports: list[dict] = []
    all_events = []

    for provider in providers:
        if not provider.is_configured():
            provider_reports.append({
                "provider": provider.name,
                "configured": False,
                "received": 0,
                "error": None,
            })
            continue
        try:
            events = await provider.fetch_events("football")
            all_events.extend(events)
            provider_reports.append({
                "provider": provider.name,
                "configured": True,
                "received": len(events),
                "error": None,
            })
        except Exception as exc:
            provider_reports.append({
                "provider": provider.name,
                "configured": True,
                "received": 0,
                "error": str(exc)[:500],
            })

    successful = [item for item in provider_reports if item["configured"] and item["error"] is None]
    if not successful:
        details = "; ".join(
            f'{item["provider"]}: {item["error"] or "clé non configurée"}'
            for item in provider_reports
        )
        raise RuntimeError("Aucun fournisseur football n'a pu être interrogé. " + details)

    inserted_or_updated = 0
    finished = 0
    for event in all_events:
        upsert_event(db, event)
        inserted_or_updated += 1
        if event.status == "finished":
            finished += 1
    db.commit()

    return {
        "sport": "football",
        "received": len(all_events),
        "inserted_or_updated": inserted_or_updated,
        "finished_matches": finished,
        "providers": provider_reports,
        "note": (
            "Import idempotent par fournisseur et identifiant externe. "
            "Éviter de configurer la même compétition et la même saison chez "
            "les deux fournisseurs pour ne pas compter deux fois certains matchs."
        ),
    }
