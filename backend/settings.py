from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    cors_origins: str = "http://localhost:3000"
    internal_api_token: str = ""
    database_url: str = "sqlite:///./sportpredict.db"
    api_football_key: str = ""
    football_import_leagues: str = ""
    api_football_base_url: str = "https://v3.football.api-sports.io"
    football_api_ninjas_key: str = ""
    football_api_ninjas_leagues: str = "epl,laliga,bundesliga,seriea,ligue1,ucl,uel,mls"
    api_ninjas_base_url: str = "https://api.api-ninjas.com"
    model_config = SettingsConfigDict(env_file="backend/.env", extra="ignore")


settings = Settings()
