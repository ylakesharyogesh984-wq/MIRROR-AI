"""Health-check routes for verifying API and SQLite availability."""

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException

from app.config import settings
from app.database import check_db_health

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check() -> dict:
    """Return service, database, and Gemini SDK readiness status."""
    is_prod = settings.app_env.lower() == "production"
    try:
        db_info = check_db_health()
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail={
                "status": "degraded",
                "service": settings.app_name,
                "database": {
                    "status": "error",
                    "detail": "Database unavailable" if is_prod else str(exc),
                },
            },
        ) from exc

    if is_prod:
        db_info = {k: v for k, v in db_info.items() if k != "path"}

    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "environment": settings.app_env,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "database": db_info,
        "gemini": {
            "sdk": "google-genai",
            "model": settings.gemini_model,
            "api_key_configured": settings.gemini_configured,
        },
    }
