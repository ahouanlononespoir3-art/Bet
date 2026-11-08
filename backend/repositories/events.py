from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models import SportEvent
from backend.schemas import NormalizedEvent


def upsert_event(db: Session, item: NormalizedEvent) -> SportEvent:
    """Insert or refresh a source event while preserving its stable internal ID."""
    event = db.scalar(
        select(SportEvent).where(
            SportEvent.source == item.source,
            SportEvent.source_event_id == item.source_event_id,
        )
    )
    values = item.model_dump(exclude={"competition_name"})
    if event is None:
        event = SportEvent(**values)
        db.add(event)
    else:
        for key, value in values.items():
            setattr(event, key, value)
    db.flush()
    return event
