"""Automated tests for Personal AI Chat persistence, bounded context, and cost controls."""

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


def _configure_chat_env(
    monkeypatch,
    tmp_path: Path,
    *,
    api_key: str = "test-key",
    rate_limit: int = 20,
    max_context: int = 4,
):
    db_file = tmp_path / "chat_test.db"
    patched = replace(
        app_config.settings,
        database_path=db_file,
        gemini_api_key=api_key,
        chat_rate_limit_per_minute=rate_limit,
        max_chat_input_chars=200,
        max_chat_context_messages=max_context,
        max_chat_output_tokens=450,
    )
    monkeypatch.setattr(app_config, "settings", patched)
    monkeypatch.setattr(app_database, "settings", patched)
    monkeypatch.setattr(app_rate_limit, "settings", patched)
    monkeypatch.setattr(chat_service, "settings", patched)
    app_rate_limit.chat_rate_limiter.reset()
    app_database.init_db(db_file)


def test_conversation_crud_without_calling_gemini(monkeypatch, tmp_path: Path) -> None:
    """Creating, listing, renaming, and deleting conversations must not call Gemini."""
    _configure_chat_env(monkeypatch, tmp_path)

    def _forbid_call(_key):
        raise AssertionError("Gemini should not be called during conversation CRUD")

    monkeypatch.setattr(chat_service, "get_genai_client", _forbid_call)

    with TestClient(app) as client:
        created = client.post("/chat/conversations", json={"title": "Morning Notes", "language": "auto"})
        assert created.status_code == 200
        conv_id = created.json()["conversation"]["id"]

        listed = client.get("/chat/conversations")
        assert listed.status_code == 200
        assert len(listed.json()["conversations"]) == 1

        renamed = client.patch(f"/chat/conversations/{conv_id}", json={"title": "Renamed Notes"})
        assert renamed.status_code == 200
        assert renamed.json()["conversation"]["title"] == "Renamed Notes"

        bad_rename = client.patch(f"/chat/conversations/{conv_id}", json={"title": "   "})
        assert bad_rename.status_code == 400

        deleted = client.delete(f"/chat/conversations/{conv_id}")
        assert deleted.status_code == 200
        assert client.get(f"/chat/conversations/{conv_id}").status_code == 404


def test_send_receive_hindi_english_persistence_regenerate_and_save(monkeypatch, tmp_path: Path) -> None:
    """Test sending messages in English/Hindi, SQLite persistence, regeneration, and saving."""
    _configure_chat_env(monkeypatch, tmp_path, max_context=4)
    seen_context_lengths: list[int] = []

    def _mock_generate(**kwargs):
        contents = kwargs["contents"]
        # Prior history items plus the current prompt
        seen_context_lengths.append(len(contents) - 1)
        last_text = contents[-1].parts[0].text
        sys_instr = kwargs["config"].system_instruction
        if "Devanagari" in sys_instr and "Always respond in clear, natural Hindi" in sys_instr:
            return _FakeResponse("**नमस्ते!** मैं आपकी सहायता के लिए तैयार हूँ।")
        if "regenerate" in last_text.lower() or len(seen_context_lengths) > 2:
            return _FakeResponse("**Updated response:** Clear, concise explanation.")
        return _FakeResponse(f"**Reply:** Received `{last_text}`")

    monkeypatch.setattr(
        chat_service,
        "get_genai_client",
        lambda _key: _FakeGenAIClient(_mock_generate),
    )

    with TestClient(app) as client:
        conv_id = client.post("/chat/conversations", json={}).json()["conversation"]["id"]

        # 1. English message
        r1 = client.post(
            f"/chat/conversations/{conv_id}/messages",
            json={"content": "Explain FastAPI briefly", "language": "en"},
        )
        assert r1.status_code == 200
        data1 = r1.json()
        assert data1["conversation"]["title"] == "Explain FastAPI briefly"
        assert "Reply:" in data1["assistant_message"]["content"]
        first_ai_id = data1["assistant_message"]["id"]

        # 2. Hindi message
        r2 = client.post(
            f"/chat/conversations/{conv_id}/messages",
            json={"content": "मुझे एक छोटा सुझाव दें", "language": "hi"},
        )
        assert r2.status_code == 200
        assert "नमस्ते" in r2.json()["assistant_message"]["content"]

        # 3. Additional messages to verify bounded context (max_context=4)
        for i in range(3):
            ok = client.post(
                f"/chat/conversations/{conv_id}/messages",
                json={"content": f"Follow up {i}", "language": "auto"},
            )
            assert ok.status_code == 200

        # Context sent to Gemini must be capped at 4 prior messages
        assert max(seen_context_lengths) == 4

        # 4. Explicit regenerate on first assistant message
        regen = client.post(
            f"/chat/conversations/{conv_id}/messages/{first_ai_id}/regenerate",
            json={"language": "en"},
        )
        assert regen.status_code == 200
        assert "Updated response" in regen.json()["assistant_message"]["content"]

        # 5. Save message toggle
        saved = client.patch(f"/chat/messages/{first_ai_id}/save")
        assert saved.status_code == 200
        assert saved.json()["message"]["is_saved"] is True

        # 6. Persistence check
        fetched = client.get(f"/chat/conversations/{conv_id}")
        assert fetched.status_code == 200
        assert len(fetched.json()["conversation"]["messages"]) == 10


def test_chat_validation_errors_upstream_failure_and_rate_limit(monkeypatch, tmp_path: Path) -> None:
    """Verify validation, missing key, upstream failures (no orphan messages), and 429 rate limit."""
    _configure_chat_env(monkeypatch, tmp_path, api_key="")

    with TestClient(app) as client:
        conv_id = client.post("/chat/conversations", json={"title": "Errors"}).json()["conversation"]["id"]

        empty = client.post(f"/chat/conversations/{conv_id}/messages", json={"content": "   "})
        assert empty.status_code == 400

        too_long = client.post(f"/chat/conversations/{conv_id}/messages", json={"content": "a" * 205})
        assert too_long.status_code == 400

        no_key = client.post(f"/chat/conversations/{conv_id}/messages", json={"content": "Hello"})
        assert no_key.status_code == 503

        # Ensure failed Gemini request did not persist an orphaned user message
        conv = client.get(f"/chat/conversations/{conv_id}").json()["conversation"]
        assert len(conv["messages"]) == 0

    _configure_chat_env(monkeypatch, tmp_path, api_key="test-key", rate_limit=2)
    monkeypatch.setattr(
        chat_service,
        "get_genai_client",
        lambda _key: _FakeGenAIClient(lambda **_kw: _FakeResponse("OK")),
    )

    with TestClient(app) as client:
        conv_id = client.post("/chat/conversations", json={"title": "Limits"}).json()["conversation"]["id"]
        assert client.post(f"/chat/conversations/{conv_id}/messages", json={"content": "Hi 1"}).status_code == 200
        assert client.post(f"/chat/conversations/{conv_id}/messages", json={"content": "Hi 2"}).status_code == 200
        blocked = client.post(f"/chat/conversations/{conv_id}/messages", json={"content": "Hi 3"})
        assert blocked.status_code == 429
        assert blocked.json()["detail"]["error"] == "rate_limit_exceeded"
