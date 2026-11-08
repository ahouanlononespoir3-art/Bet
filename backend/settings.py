from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    cors_origins: str = "http://localhost:3000"
    internal_api_token: str = ""
    database_url: str = "sqlite:///./sportpredict.db"
    model_config = SettingsConfigDict(env_file="backend/.env", extra="ignore")


settings = Settings()
