import logging
import os
from pathlib import Path
from dotenv import load_dotenv

logger = logging.getLogger("nyaysaathi.config")

_BASE_DIR = Path(__file__).resolve().parent
load_dotenv(_BASE_DIR / ".env")
load_dotenv(_BASE_DIR.parent / ".env")


def _parse_csv(value: str) -> list[str]:
    return [item.strip() for item in (value or "").split(",") if item.strip()]


class Settings:
    def __init__(self) -> None:
        self.gemini_api_keys: list[str] = _parse_csv(os.getenv("GEMINI_API_KEY", ""))
        self.gemini_api_key: str = self.gemini_api_keys[0] if self.gemini_api_keys else ""
        models = _parse_csv(os.getenv("GEMINI_MODELS", ""))
        self.gemini_model: str = models[0] if models else "gemini-2.5-flash-lite"
        self.cors_allowed_origins: list[str] = _parse_csv(os.getenv("CORS_ALLOWED_ORIGINS", "")) or ["*"]
        self.sqlite_db_path: str = str(_BASE_DIR / "uploaded_docs.db")

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key)

    def validate(self) -> None:
        if not self.gemini_configured:
            logger.warning(
                "[Config Warning] GEMINI_API_KEY is not set. AI endpoints will fail until GEMINI_API_KEY is configured in backend/.env."
            )


settings = Settings()
settings.validate()

