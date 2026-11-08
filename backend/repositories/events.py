from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models import Competition, SportEvent
from backend.schemas import NormalizedEvent


def upsert_event(db: Session, item: NormalizedEvent) -> SportEvent:
    """Insert/update competition and source event without duplicating either."""
    competition_id = None
    league = (item.raw_payload or {}).get("league") or {}
    source_competition_id = league.get("id")
    if source_competition_id is not None and item.competition_name:
        competition = db.scalar(
            select(Competition).where(
                Competition.sport == item.sport,
                Competition.source == item.source,
                Competition.source_competition_id == str(source_competition_id),
            )
        )
        if competition is None:
            competition = Competition(
                sport=item.sport,
                name=str(item.competition_name)[:180],
                country=(league.get("country") or None),
                season=str(league.get("season")) if league.get("season") is not None else None,
                source=item.source,
                source_competition_id=str(source_competition_id),
            )
            db.add(competition)
            db.flush()
        else:
            competition.name = str(item.competition_name)[:180]
            competition.country = league.get("country") or None
            competition.season = str(league.get("season")) if league.get("season") is not None else None
        competition_id = competition.id

    event = db.scalar(
        select(SportEvent).where(
            SportEvent.source == item.source,
            SportEvent.source_event_id == item.source_event_id,
        )
    )
    values = item.model_dump(exclude={"competition_name"})
    values["competition_id"] = competition_id
    if event is None:
        event = SportEvent(**values)
        db.add(event)
    else:
        for key, value in values.items():
            setattr(event, key, value)
    db.flush()
    return event
