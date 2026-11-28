"""Automated tests for Personal Memory, Saved Items, Preferences, and Unified Local History."""

from dataclasses import replace
from pathlib import Path

from fastapi.testclient import TestClient

from app import config as app_config
from app import database as app_database
from app import rate_limit as app_rate_limit
from app.main import app
from app.services import chat_service


class _FakeModels:
    def __init__(self, handler) -> None:
        self._handler = handler

    def generate_content(self, **kwargs):
        return self._handler(**kwargs)


class _FakeGenAIClient:
    def __init__(self, handler) -> None:
        self.models = _FakeModels(handler)


class _FakeResponse:
    def __init__(self, text: str) -> None:
        self.text = text


def _configure_memory_env(monkeypatch, tmp_path: Path, *, api_key: str = "test-key"):
    db_file = tmp_path / "memory_test.db"
    patched = replace(
        app_config.settings,
        database_path=db_file,
        gemini_api_key=api_key,
    )
    monkeypatch.setattr(app_config, "settings", patched)
    monkeypatch.setattr(app_database, "settings", patched)
    monkeypatch.setattr(app_rate_limit, "settings", patched)
    monkeypatch.setattr(chat_service, "settings", patched)
    app_rate_limit.chat_rate_limiter.reset()
    app_database.init_db(db_file)


def test_memory_crud_dedup_search_and_clear(monkeypatch, tmp_path: Path) -> None:
    """Verify save, rename/edit, dedup, local search, preferences, and clear without AI calls."""
    _configure_memory_env(monkeypatch, tmp_path)

    def _forbid(_key):
        raise AssertionError("Gemini must not be called for memory/history CRUD")

    monkeypatch.setattr(chat_service, "get_genai_client", _forbid)

    with TestClient(app) as client:
        # 1. Create and deduplicate via source_key
        r1 = client.post(
            "/memory/items",
            json={
                "title": "CalDigit Desk Dock",
                "content": "Uses Thunderbolt 4 CalDigit TS4 dock for dual 4K monitors.",
                "category": "Note",
                "source": "User Note",
                "source_key": "note:dock-1",
            },
        )
        assert r1.status_code == 200
        item_id = r1.json()["item"]["id"]

        dup = client.post(
            "/memory/items",
            json={
                "title": "Duplicate Attempt",
                "content": "Should return existing row.",
                "source_key": "note:dock-1",
            },
        )
        assert dup.status_code == 200
        assert dup.json()["item"]["id"] == item_id

        # 2. Rename & edit note
        renamed = client.patch(
            f"/memory/items/{item_id}",
            json={"title": "Studio Thunderbolt Dock", "is_memory_active": True},
        )
        assert renamed.status_code == 200
        assert renamed.json()["item"]["title"] == "Studio Thunderbolt Dock"

        # 3. Local search across history without AI
        search = client.get("/memory/history?q=Thunderbolt&kind=all")
        assert search.status_code == 200
        assert len(search.json()["saved"]) == 1

        # 4. Preferences persistence
        prefs = client.patch(
            "/memory/preferences",
            json={"display_name": "Aarav", "memory_enabled": False},
        )
        assert prefs.status_code == 200
        assert prefs.json()["preferences"]["display_name"] == "Aarav"
        assert prefs.json()["preferences"]["memory_enabled"] is False

        # 5. Delete item and clear memory
        assert client.delete(f"/memory/items/{item_id}").status_code == 200
        assert len(client.get("/memory/items").json()["items"]) == 0
        assert client.delete("/memory/history?scope=all").status_code == 200


def test_memory_injection_respects_relevance_and_opt_out(monkeypatch, tmp_path: Path) -> None:
    """Verify saved memory is injected only when enabled AND relevant to the prompt."""
    _configure_memory_env(monkeypatch, tmp_path, api_key="test-key")
    captured_instructions: list[str] = []

    def _mock_generate(**kwargs):
        captured_instructions.append(kwargs["config"].system_instruction)
        return _FakeResponse("Answered cleanly.")

    monkeypatch.setattr(
        chat_service,
        "get_genai_client",
        lambda _key: _FakeGenAIClient(_mock_generate),
    )

    with TestClient(app) as client:
        client.post(
            "/memory/items",
            json={
                "title": "Workspace Dock",
                "content": "Studio setup uses a CalDigit TS4 dock on desk.",
                "category": "Note",
                "is_memory_active": True,
            },
        )
        conv_id = client.post("/chat/conversations", json={}).json()["conversation"]["id"]

        # 1. Relevant query with memory enabled -> memory injected
        client.post(
            f"/chat/conversations/{conv_id}/messages",
            json={"content": "Which dock is on my studio desk?", "language": "en"},
        )
        assert "CalDigit TS4" in captured_instructions[-1]

        # 2. Unrelated query with memory enabled -> memory NOT injected
        client.post(
            f"/chat/conversations/{conv_id}/messages",
            json={"content": "Give me a quick pasta recipe", "language": "en"},
        )
        assert "CalDigit TS4" not in captured_instructions[-1]

        # 3. Relevant query with memory disabled -> memory NOT injected
        client.patch("/memory/preferences", json={"memory_enabled": False})
        client.post(
            f"/chat/conversations/{conv_id}/messages",
            json={"content": "Which dock is on my studio desk?", "language": "en"},
        )
        assert "CalDigit TS4" not in captured_instructions[-1]
