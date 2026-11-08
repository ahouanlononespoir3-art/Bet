"""Orchestrate provider imports and persist normalized fixtures."""
from sqlalchemy.orm import Session

from backend.repositories.events import upsert_event
from backend.services.providers.api_football import ApiFootballProvider


async def import_football_history(db: Session) -> dict:
    provider = ApiFootballProvider()
    if not provider.is_configured():
        raise RuntimeError("Clé API-Football non configurée.")
    events = await provider.fetch_events("football")
    inserted_or_updated = 0
    finished = 0
    for event in events:
        upsert_event(db, event)
        inserted_or_updated += 1
        if event.status == "finished":
            finished += 1
    db.commit()
    return {
        "provider": provider.name,
        "sport": "football",
        "received": len(events),
        "inserted_or_updated": inserted_or_updated,
        "finished_matches": finished,
        "note": "Import idempotent : relancer la même synchronisation met à jour les rencontres existantes.",
    }
