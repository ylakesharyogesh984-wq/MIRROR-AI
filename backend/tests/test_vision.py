"""Automated tests for Gemini Vision upload validation, SQLite persistence, and rate limiting."""

from dataclasses import replace
from pathlib import Path

from fastapi.testclient import TestClient

from app import config as app_config
from app import database as app_database
from app import rate_limit as app_rate_limit
from app.main import app
from app.services import vision_service


class _FakeModels:
    def __init__(self, handler) -> None:
        self._handler = handler

    def generate_content(self, **kwargs):
        return self._handler(**kwargs)


class _FakeGenAIClient:
    def __init__(self, handler) -> None:
        self.models = _FakeModels(handler)


class _FakeResponse:
    def __init__(self, parsed=None, text="") -> None:
        self.parsed = parsed
        self.text = text


def _configure_isolated_env(monkeypatch, tmp_path: Path, *, api_key: str = "test-key", rate_limit: int = 10):
    db_file = tmp_path / "vision_test.db"
    patched = replace(
        app_config.settings,
        database_path=db_file,
        gemini_api_key=api_key,
        max_vision_image_bytes=1024 * 1024,
        vision_rate_limit_per_minute=rate_limit,
    )
    monkeypatch.setattr(app_config, "settings", patched)
    monkeypatch.setattr(app_database, "settings", patched)
    monkeypatch.setattr(app_rate_limit, "settings", patched)
    monkeypatch.setattr(vision_service, "settings", patched)
    app_rate_limit.vision_rate_limiter.reset()
    vision_service.recent_image_cache.clear()
    app_database.init_db(db_file)


def test_upload_validation_rejects_bad_mime_empty_and_oversized(monkeypatch, tmp_path: Path) -> None:
    """Verify invalid MIME type, empty payload, and oversized image errors."""
    _configure_isolated_env(monkeypatch, tmp_path)

    with TestClient(app) as client:
        bad_mime = client.post(
            "/vision/analyze",
            files={"image": ("notes.txt", b"hello", "text/plain")},
            data={"mode": "Object", "language": "en"},
        )
        assert bad_mime.status_code == 400
        assert bad_mime.json()["detail"]["error"] == "validation_error"

        empty_img = client.post(
            "/vision/analyze",
            files={"image": ("empty.jpg", b"", "image/jpeg")},
            data={"mode": "Object", "language": "en"},
        )
        assert empty_img.status_code == 400

        oversized = client.post(
            "/vision/analyze",
            files={"image": ("huge.jpg", b"x" * (1024 * 1024 + 5), "image/jpeg")},
            data={"mode": "Object", "language": "en"},
        )
        assert oversized.status_code == 413


def test_missing_api_key_and_upstream_error_handling(monkeypatch, tmp_path: Path) -> None:
    """Verify missing key returns 503 and upstream SDK failure returns 502."""
    _configure_isolated_env(monkeypatch, tmp_path, api_key="")

    with TestClient(app) as client:
        no_key = client.post(
            "/vision/analyze",
            files={"image": ("item.jpg", b"\xff\xd8\xff\xe0test", "image/jpeg")},
            data={"mode": "Object", "language": "en"},
        )
        assert no_key.status_code == 503
        assert no_key.json()["detail"]["error"] == "gemini_not_configured"

    _configure_isolated_env(monkeypatch, tmp_path, api_key="test-key")

    def _failing_handler(**_kwargs):
        raise RuntimeError("Simulated Gemini outage")

    monkeypatch.setattr(
        vision_service,
        "get_genai_client",
        lambda _key: _FakeGenAIClient(_failing_handler),
    )

    with TestClient(app) as client:
        upstream_err = client.post(
            "/vision/analyze",
            files={"image": ("item.jpg", b"\xff\xd8\xff\xe0test", "image/jpeg")},
            data={"mode": "Object", "language": "en"},
        )
        assert upstream_err.status_code == 502
        assert upstream_err.json()["detail"]["error"] == "gemini_upstream_error"


def test_structured_vision_hindi_english_followup_save_and_delete(monkeypatch, tmp_path: Path) -> None:
    """Verify mocked Gemini Vision analysis, Hindi support, follow-ups, and SQLite CRUD."""
    _configure_isolated_env(monkeypatch, tmp_path, api_key="test-key")

    def _mock_generate(**kwargs):
        contents = kwargs["contents"]
        prompt_text = str(contents[-1])
        if "following-up" in prompt_text.lower() or "User Question:" in prompt_text:
            if "Hindi" in prompt_text:
                return _FakeResponse(text="यह 20V USB-C PD चार्जर के साथ सुरक्षित रूप से काम करता है।")
            return _FakeResponse(text="It supports up to 65W USB-C PD charging safely.")

        if "Hindi" in prompt_text:
            return _FakeResponse(
                parsed={
                    "title": "यूएसबी-सी पावर बोर्ड",
                    "what_is_in_image": "एक कॉम्पैक्ट यूएसबी-सी पीडी पावर कंट्रोलर बोर्ड।",
                    "detailed_explanation": "यह बोर्ड 20V तक पावर डिलीवरी नेगोशिएशन को संभालता है।",
                    "important_observations": ["साफ सोल्डर जॉइंट्स", "स्पष्ट वोल्टेज लेबल"],
                    "possible_uses": ["पोर्टेबल चार्जर परीक्षण", "एम्बेडेड प्रोटोटाइप पावर"],
                    "safety_or_care": "उच्च लोड पर हीट की जांच करें।",
                    "suggested_follow_ups": ["इसकी अधिकतम वाट क्षमता क्या है?"],
                }
            )

        return _FakeResponse(
            parsed={
                "title": "USB-C PD Controller",
                "what_is_in_image": "A compact USB-C Power Delivery controller PCB.",
                "detailed_explanation": "Features an IP2721 regulator stage with labeled voltage rails.",
                "important_observations": ["Clean reflow solder joints", "Two 0402 sense resistors"],
                "possible_uses": ["Bench 20V power supply", "Custom sensor node power"],
                "safety_or_care": "Avoid touching regulator under 65W sustained load.",
                "suggested_follow_ups": [
                    "Can it output 15V?",
                    "What thermal margin does it need?",
                ],
            }
        )

    monkeypatch.setattr(
        vision_service,
        "get_genai_client",
        lambda _key: _FakeGenAIClient(_mock_generate),
    )

    with TestClient(app) as client:
        # 1. Analyze in English
        res_en = client.post(
            "/vision/analyze",
            files={"image": ("pcb.jpg", b"\xff\xd8\xff\xe0fakejpeg", "image/jpeg")},
            data={"mode": "Object", "language": "en", "prompt": "Check power rating"},
        )
        assert res_en.status_code == 200
        scan = res_en.json()["scan"]
        scan_id = scan["id"]
        assert scan["title"] == "USB-C PD Controller"
        assert scan["language"] == "en"
        assert len(scan["important_observations"]) == 2
        assert len(scan["suggested_follow_ups"]) == 2
        assert scan["is_saved"] is False

        # 2. Analyze in Hindi
        res_hi = client.post(
            "/vision/analyze",
            files={"image": ("pcb_hi.png", b"\x89PNGfakepng", "image/png")},
            data={"mode": "Object", "language": "hi"},
        )
        assert res_hi.status_code == 200
        assert res_hi.json()["scan"]["language"] == "hi"
        assert "यूएसबी-सी" in res_hi.json()["scan"]["title"]

        # 3. Follow-up question on English scan
        res_fu = client.post(
            f"/vision/scans/{scan_id}/follow-up",
            json={"question": "How much wattage can it handle?", "language": "en"},
        )
        assert res_fu.status_code == 200
        assert "65W" in res_fu.json()["followup"]["answer"]

        # 4. Toggle save in SQLite
        res_save = client.patch(f"/vision/scans/{scan_id}/save")
        assert res_save.status_code == 200
        assert res_save.json()["scan"]["is_saved"] is True

        # 5. List scans (including follow-ups & saved_only filter)
        res_list = client.get("/vision/scans?saved_only=true")
        assert res_list.status_code == 200
        saved_scans = res_list.json()["scans"]
        assert len(saved_scans) == 1
        assert saved_scans[0]["id"] == scan_id
        assert len(saved_scans[0]["follow_ups"]) == 1

        # 6. Delete scan
        res_del = client.delete(f"/vision/scans/{scan_id}")
        assert res_del.status_code == 200
        assert res_del.json()["deleted"] is True


def test_vision_rate_limiting(monkeypatch, tmp_path: Path) -> None:
    """Verify rate limiter blocks excessive requests with HTTP 429."""
    _configure_isolated_env(monkeypatch, tmp_path, api_key="test-key", rate_limit=2)

    monkeypatch.setattr(
        vision_service,
        "get_genai_client",
        lambda _key: _FakeGenAIClient(
            lambda **_kw: _FakeResponse(
                parsed={
                    "title": "Desk Lamp",
                    "what_is_in_image": "LED desk lamp",
                    "detailed_explanation": "Warm LED task light.",
                    "important_observations": ["Aluminum arm"],
                    "possible_uses": ["Workspace lighting"],
                    "safety_or_care": "Use dry cloth to clean.",
                    "suggested_follow_ups": ["What color temperature is it?"],
                }
            )
        ),
    )

    with TestClient(app) as client:
        for _ in range(2):
            ok = client.post(
                "/vision/analyze",
                files={"image": ("lamp.jpg", b"\xff\xd8\xff\xe0lamp", "image/jpeg")},
                data={"mode": "Object", "language": "en"},
            )
            assert ok.status_code == 200

        blocked = client.post(
            "/vision/analyze",
            files={"image": ("lamp.jpg", b"\xff\xd8\xff\xe0lamp", "image/jpeg")},
            data={"mode": "Object", "language": "en"},
        )
        assert blocked.status_code == 429
        assert blocked.json()["detail"]["error"] == "rate_limit_exceeded"
