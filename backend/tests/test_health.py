"""Tests for MIRROR AI backend foundation and health-check API."""

from fastapi.testclient import TestClient

from app.main import app


def test_root_endpoint() -> None:
    """Verify root endpoint returns service metadata."""
    with TestClient(app) as client:
        response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["service"] == "MIRROR AI API"
    assert data["health"] == "/health"


def test_health_endpoint() -> None:
    """Verify health endpoint confirms SQLite connectivity and Gemini SDK config."""
    with TestClient(app) as client:
        response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["database"]["status"] == "connected"
    assert data["database"]["engine"] == "sqlite"
    assert data["gemini"]["sdk"] == "google-genai"


def test_health_endpoint_production_redacts_path_and_secrets(monkeypatch) -> None:
    """Verify production /health hides filesystem paths and never leaks GEMINI_API_KEY."""
    from dataclasses import replace
    from app import config as app_config
    from app.routes import health as health_route

    patched = replace(
        app_config.settings,
        app_env="production",
        gemini_api_key="super-secret-gemini-key",
    )
    monkeypatch.setattr(app_config, "settings", patched)
    monkeypatch.setattr(health_route, "settings", patched)

    with TestClient(app) as client:
        response = client.get("/health")
    assert response.status_code == 200
    body_text = response.text
    assert "super-secret-gemini-key" not in body_text
    data = response.json()
    assert data["environment"] == "production"
    assert "path" not in data["database"]
    assert data["gemini"]["api_key_configured"] is True
