import hmac
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    cors_origins: str = "http://localhost:3000"
    internal_api_token: str = ""
    model_config = SettingsConfigDict(env_file="backend/.env", extra="ignore")


settings = Settings()
app = FastAPI(title="SportPredict AI API", description="API interne d'analyse sportive et de probabilités.", version="0.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()],
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["Content-Type", "X-Internal-Token"],
)


def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    expected = settings.internal_api_token
    if not expected or not x_internal_token or not hmac.compare_digest(expected, x_internal_token):
        raise HTTPException(status_code=401, detail="Accès interne non autorisé.")


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "application": "SportPredict AI API"}


@app.get("/api/v1", dependencies=[Depends(require_internal_token)])
def api_root() -> dict[str, str]:
    return {"name": "SportPredict AI", "version": "0.2.0", "message": "API interne opérationnelle."}


@app.get("/api/v1/dashboard", dependencies=[Depends(require_internal_token)])
def dashboard_data() -> dict:
    # Aucune rencontre ou probabilité fictive n'est publiée.
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "metrics": {"events_analyzed": 0, "reliable_predictions": 0, "settled_predictions": 0, "wins": 0, "win_rate": None},
        "sports": [
            {"key": "football", "name": "Football", "enabled": False, "events": 0},
            {"key": "tennis", "name": "Tennis", "enabled": False, "events": 0},
            {"key": "basketball", "name": "Basketball", "enabled": False, "events": 0},
            {"key": "baseball", "name": "Baseball", "enabled": False, "events": 0},
        ],
        "predictions": [],
        "message": "Les fournisseurs de données sportives ne sont pas encore configurés.",
    }
}
