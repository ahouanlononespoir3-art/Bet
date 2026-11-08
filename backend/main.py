from contextlib import asynccontextmanager
import hmac
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.database import get_db, init_db
from backend.models import Prediction, SportEvent
from backend.settings import settings
from backend.services.prediction_engine import analyze_football_event
from backend.services.import_service import import_football_history
from backend.services.providers.api_football import ApiFootballProvider
from backend.services.providers.api_ninjas import ApiNinjasFootballProvider


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="SportPredict AI API",
    description="API interne d'analyse sportive et de probabilités.",
    version="0.4.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Internal-Token"],
)


def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    expected = settings.internal_api_token
    if not expected or not x_internal_token or not hmac.compare_digest(expected, x_internal_token):
        raise HTTPException(status_code=401, detail="Accès interne non autorisé.")


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "application": "SportPredict AI API", "database": "initialized"}


@app.get("/api/v1", dependencies=[Depends(require_internal_token)])
def api_root() -> dict[str, str]:
    return {"name": "SportPredict AI", "version": "0.4.0", "message": "API et base de données initialisées."}


@app.get("/api/v1/providers", dependencies=[Depends(require_internal_token)])
def providers_status() -> dict:
    historical = ApiFootballProvider()
    current = ApiNinjasFootballProvider()
    try:
        historical_leagues = len(historical.configured_leagues())
        historical_config_error = None
    except ValueError as exc:
        historical_leagues = 0
        historical_config_error = str(exc)
    try:
        current_leagues = current.configured_leagues()
        current_config_error = None
    except ValueError as exc:
        current_leagues = []
        current_config_error = str(exc)

    return {
        "providers": [
            {
                "name": current.name,
                "purpose": "Matchs et résultats de la saison en cours",
                "configured": current.is_configured(),
                "sports": current.supported_sports(),
                "configured_leagues": current_leagues,
                "configuration_error": current_config_error,
                "free_plan_note": "Le forfait gratuit couvre la saison actuelle des compétitions prises en charge ; les scores en direct sont masqués.",
            },
            {
                "name": historical.name,
                "purpose": "Historique des saisons accessibles avec le forfait API-Football",
                "configured": historical.is_configured(),
                "sports": historical.supported_sports(),
                "configured_leagues": historical_leagues,
                "configuration_error": historical_config_error,
                "free_plan_note": "Les saisons disponibles dépendent du forfait et du compte.",
            },
        ]
    }


@app.post("/api/v1/import/football", dependencies=[Depends(require_internal_token)])
async def import_football(db: Session = Depends(get_db)) -> dict:
    try:
        return await import_football_history(db)
    except (RuntimeError, ValueError) as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=502, detail=f"Échec de l'import fournisseur : {exc}") from exc


@app.get("/api/v1/events", dependencies=[Depends(require_internal_token)])
def list_events(
    sport: str | None = Query(default=None, pattern="^(football|tennis|basketball|baseball)$"),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[dict]:
    query = select(SportEvent).order_by(SportEvent.starts_at.asc()).limit(limit)
    if sport:
        query = query.where(SportEvent.sport == sport)
    events = db.scalars(query).all()
    return [
        {
            "id": event.id,
            "sport": event.sport,
            "home": event.home_name,
            "away": event.away_name,
            "starts_at": event.starts_at.isoformat(),
            "status": event.status,
            "home_score": event.home_score,
            "away_score": event.away_score,
            "source": event.source,
            "collected_at": event.collected_at.isoformat(),
        }
        for event in events
    ]


@app.get("/api/v1/events/{event_id}/analysis", dependencies=[Depends(require_internal_token)])
def analyze_event(event_id: int, db: Session = Depends(get_db)) -> dict:
    event = db.get(SportEvent, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Rencontre introuvable.")
    return analyze_football_event(db, event)


@app.get("/api/v1/dashboard", dependencies=[Depends(require_internal_token)])
def dashboard_data(db: Session = Depends(get_db)) -> dict:
    total_events = db.scalar(select(func.count(SportEvent.id))) or 0
    settled = db.scalar(select(func.count(Prediction.id)).where(Prediction.status.in_(["won", "lost"]))) or 0
    wins = db.scalar(select(func.count(Prediction.id)).where(Prediction.status == "won")) or 0
    reliable = db.scalar(select(func.count(Prediction.id)).where(Prediction.status == "pending")) or 0
    win_rate = (wins / settled * 100) if settled else None

    sports = []
    for key, name in [
        ("football", "Football"),
        ("tennis", "Tennis"),
        ("basketball", "Basketball"),
        ("baseball", "Baseball"),
    ]:
        count = db.scalar(select(func.count(SportEvent.id)).where(SportEvent.sport == key)) or 0
        sports.append({"key": key, "name": name, "enabled": count > 0, "events": count})

    rows = db.execute(
        select(Prediction, SportEvent)
        .join(SportEvent, Prediction.event_id == SportEvent.id)
        .where(Prediction.status == "pending")
        .order_by(Prediction.created_at.desc())
        .limit(20)
    ).all()
    predictions = [
        {
            "id": str(prediction.id),
            "sport": event.sport,
            "competition": "Compétition à renseigner",
            "home": event.home_name,
            "away": event.away_name,
            "starts_at": event.starts_at.isoformat(),
            "market": prediction.market,
            "selection": prediction.selection,
            "probability": round(prediction.probability * 100, 1),
            "confidence": prediction.confidence,
        }
        for prediction, event in rows
    ]
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "metrics": {
            "events_analyzed": total_events,
            "reliable_predictions": reliable,
            "settled_predictions": settled,
            "wins": wins,
            "win_rate": round(win_rate, 1) if win_rate is not None else None,
        },
        "sports": sports,
        "predictions": predictions,
        "message": "Connecteurs football API Ninjas (saison actuelle) et API-Football (historique) disponibles. Configurez au moins une clé pour importer les rencontres.",
    }
