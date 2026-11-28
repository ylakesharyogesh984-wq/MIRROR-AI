"""Application configuration loaded from environment variables."""

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")


@dataclass(frozen=True)
class Settings:
    """Immutable application configuration settings."""

    app_name: str
    app_env: str
    app_version: str
    host: str
    port: int
    database_path: Path
    gemini_api_key: str
    gemini_model: str
    cors_origins: list[str]
    max_vision_image_bytes: int
    vision_rate_limit_per_minute: int
    chat_rate_limit_per_minute: int
    max_chat_input_chars: int
    max_chat_context_messages: int
    max_chat_output_tokens: int
    document_rate_limit_per_minute: int
    max_document_bytes: int
    max_document_summary_chars: int
    max_document_output_tokens: int

    @property
    def gemini_configured(self) -> bool:
        """Return True if a non-placeholder Gemini API key is set."""
        key = self.gemini_api_key.strip()
        return bool(key) and key != "your_gemini_api_key_here"


def get_settings() -> Settings:
    """Build settings from environment variables."""
    raw_db_path = os.getenv("DATABASE_PATH", "./data/mirror_ai.db")
    db_path = Path(raw_db_path)
    if not db_path.is_absolute():
        db_path = (BACKEND_DIR / db_path).resolve()

    raw_origins = os.getenv("CORS_ORIGINS", "*")
    cors_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]
    if not cors_origins:
        cors_origins = ["*"]

    return Settings(
        app_name=os.getenv("APP_NAME", "MIRROR AI API"),
        app_env=os.getenv("APP_ENV", "development"),
        app_version=os.getenv("APP_VERSION", "0.1.0"),
        host=os.getenv("HOST", "0.0.0.0"),
        port=int(os.getenv("PORT", "8000")),
        database_path=db_path,
        gemini_api_key=os.getenv("GEMINI_API_KEY", ""),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
        cors_origins=cors_origins,
        max_vision_image_bytes=int(os.getenv("MAX_VISION_IMAGE_BYTES", str(4 * 1024 * 1024))),
        vision_rate_limit_per_minute=int(os.getenv("VISION_RATE_LIMIT_PER_MINUTE", "10")),
        chat_rate_limit_per_minute=int(os.getenv("CHAT_RATE_LIMIT_PER_MINUTE", "20")),
        max_chat_input_chars=int(os.getenv("MAX_CHAT_INPUT_CHARS", "2000")),
        max_chat_context_messages=int(os.getenv("MAX_CHAT_CONTEXT_MESSAGES", "6")),
        max_chat_output_tokens=int(os.getenv("MAX_CHAT_OUTPUT_TOKENS", "450")),
        document_rate_limit_per_minute=int(os.getenv("DOCUMENT_RATE_LIMIT_PER_MINUTE", "10")),
        max_document_bytes=int(os.getenv("MAX_DOCUMENT_BYTES", str(10 * 1024 * 1024))),
        max_document_summary_chars=int(os.getenv("MAX_DOCUMENT_SUMMARY_CHARS", "10000")),
        max_document_output_tokens=int(os.getenv("MAX_DOCUMENT_OUTPUT_TOKENS", "750")),
    )


settings = get_settings()
