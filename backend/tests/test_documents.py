"""Automated tests for Document Intelligence: PDF/TXT/Image handling, chunking, caching, and Q&A."""

from dataclasses import replace
from pathlib import Path

from fastapi.testclient import TestClient

from app import config as app_config
from app import database as app_database
from app import rate_limit as app_rate_limit
from app.main import app
from app.services import document_service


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


def _build_minimal_pdf(text: str) -> bytes:
    """Create a valid single-page PDF with selectable text for pypdf extraction tests."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1")
    objs = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream)} >> stream\n".encode("latin-1")
        + stream
        + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)
    xref_start = len(out)
    out.extend(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.extend(
        f"trailer << /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_start}\n%%EOF\n".encode(
            "latin-1"
        )
    )
    return bytes(out)


def _configure_doc_env(
    monkeypatch,
    tmp_path: Path,
    *,
    api_key: str = "test-key",
    max_doc_bytes: int = 1024 * 1024,
    max_img_bytes: int = 512 * 1024,
    rate_limit: int = 10,
):
    db_file = tmp_path / "doc_test.db"
    patched = replace(
        app_config.settings,
        database_path=db_file,
        gemini_api_key=api_key,
        max_document_bytes=max_doc_bytes,
        max_vision_image_bytes=max_img_bytes,
        document_rate_limit_per_minute=rate_limit,
        max_document_summary_chars=10000,
        max_document_output_tokens=750,
    )
    monkeypatch.setattr(app_config, "settings", patched)
    monkeypatch.setattr(app_database, "settings", patched)
    monkeypatch.setattr(app_rate_limit, "settings", patched)
    monkeypatch.setattr(document_service, "settings", patched)
    app_rate_limit.document_rate_limiter.reset()
    app_database.init_db(db_file)


def test_document_validation_size_and_types(monkeypatch, tmp_path: Path) -> None:
    """Verify unsupported formats, empty files, and oversized document validation."""
    _configure_doc_env(monkeypatch, tmp_path, max_doc_bytes=2048, max_img_bytes=1024)

    with TestClient(app) as client:
        bad_type = client.post(
            "/documents/analyze",
            files={"file": ("archive.zip", b"PK\x03\x04", "application/zip")},
            data={"language": "en"},
        )
        assert bad_type.status_code == 400

        empty_txt = client.post(
            "/documents/analyze",
            files={"file": ("empty.txt", b"", "text/plain")},
            data={"language": "en"},
        )
        assert empty_txt.status_code == 400

        large_txt = client.post(
            "/documents/analyze",
            files={"file": ("huge.txt", b"a" * 3000, "text/plain")},
            data={"language": "en"},
        )
        assert large_txt.status_code == 413

        large_img = client.post(
            "/documents/analyze",
            files={"file": ("scan.jpg", b"x" * 1500, "image/jpeg")},
            data={"language": "en"},
        )
        assert large_img.status_code == 413


def test_pdf_txt_caching_chunked_qa_save_and_delete(monkeypatch, tmp_path: Path) -> None:
    """Test real pypdf extraction, deduplication cache, chunked Q&A, save, and delete."""
    _configure_doc_env(monkeypatch, tmp_path, api_key="test-key")
    call_counter = {"count": 0}
    seen_qa_prompts: list[str] = []

    def _mock_generate(**kwargs):
        call_counter["count"] += 1
        contents = kwargs["contents"]
        if isinstance(contents, str) and "Relevant Excerpts:" in contents:
            seen_qa_prompts.append(contents)
            return _FakeResponse(text="The renewal notice deadline is December 15, 2026.")
        return _FakeResponse(
            parsed={
                "short_summary": "Studio lease notice due December 15, 2026.",
                "detailed_summary": "Contract outlines renewal deadline by December 15, 2026 with $2450 rent.",
                "key_points": [
                    "Renewal notice required before December 15, 2026",
                    "Monthly rent is $2,450",
                ],
                "important_names_and_dates": [
                    "December 15, 2026 — Renewal deadline",
                    "MIRROR Studio LLC — Tenant",
                ],
                "suggested_questions": ["When is the renewal notice due?"],
            }
        )

    monkeypatch.setattr(
        document_service,
        "get_genai_client",
        lambda _key: _FakeGenAIClient(_mock_generate),
    )

    pdf_bytes = _build_minimal_pdf("MIRROR Studio LLC Lease Renewal Notice due December 15 2026 Rent 2450")

    with TestClient(app) as client:
        # 1. Analyze real PDF (pypdf extracts text locally)
        res_pdf = client.post(
            "/documents/analyze",
            files={"file": ("lease.pdf", pdf_bytes, "application/pdf")},
            data={"language": "en"},
        )
        assert res_pdf.status_code == 200
        body = res_pdf.json()
        assert body["cached"] is False
        doc = body["document"]
        doc_id = doc["id"]
        assert doc["file_type"] == "pdf"
        assert "December 15" in doc["extracted_text_preview"]
        assert len(doc["important_names_and_dates"]) == 2
        assert call_counter["count"] == 1

        # 2. Submit identical PDF again -> must hit SQLite cache with ZERO Gemini calls
        res_cached = client.post(
            "/documents/analyze",
            files={"file": ("lease.pdf", pdf_bytes, "application/pdf")},
            data={"language": "en"},
        )
        assert res_cached.status_code == 200
        assert res_cached.json()["cached"] is True
        assert call_counter["count"] == 1

        # 3. Client-extracted TXT (no raw file upload needed)
        long_txt = (
            "Section 1: Overview of hardware milestones.\n" * 80
            + "\nSection 2: Budget cap is $4,200 approved by Priya Sharma on 2026-11-30.\n"
            + "\nSection 3: Packaging checklist and warehouse shipping notes.\n" * 80
        )
        res_txt = client.post(
            "/documents/analyze",
            data={
                "extracted_text": long_txt,
                "file_name": "milestones.txt",
                "mime_type": "text/plain",
                "file_size_bytes": str(len(long_txt.encode("utf-8"))),
                "language": "en",
            },
        )
        assert res_txt.status_code == 200
        txt_doc = res_txt.json()["document"]
        assert txt_doc["file_type"] == "txt"
        assert txt_doc["chunk_count"] >= 2

        # 4. Ask targeted Q&A -> verifies only relevant chunks (not full doc) go to Gemini
        res_qa = client.post(
            f"/documents/{txt_doc['id']}/ask",
            json={"question": "What is the budget cap and Priya Sharma date?", "language": "en"},
        )
        assert res_qa.status_code == 200
        assert len(seen_qa_prompts) == 1
        assert "Priya Sharma" in seen_qa_prompts[0]
        assert len(seen_qa_prompts[0]) < len(long_txt)

        # 5. Toggle save and list documents
        res_save = client.patch(f"/documents/{doc_id}/save")
        assert res_save.status_code == 200
        assert res_save.json()["document"]["is_saved"] is True

        saved_list = client.get("/documents?saved_only=true")
        assert saved_list.status_code == 200
        assert len(saved_list.json()["documents"]) == 1

        # 6. Delete document
        res_del = client.delete(f"/documents/{doc_id}")
        assert res_del.status_code == 200
        assert client.get(f"/documents/{doc_id}").status_code == 404


def test_document_image_ocr_and_error_handling(monkeypatch, tmp_path: Path) -> None:
    """Verify document image OCR path and clean 503/502/429 error behavior."""
    _configure_doc_env(monkeypatch, tmp_path, api_key="")

    with TestClient(app) as client:
        no_key = client.post(
            "/documents/analyze",
            files={"file": ("receipt.jpg", b"\xff\xd8\xff\xe0receipt", "image/jpeg")},
            data={"language": "en"},
        )
        assert no_key.status_code == 503

    _configure_doc_env(monkeypatch, tmp_path, api_key="test-key", rate_limit=1)
    monkeypatch.setattr(
        document_service,
        "get_genai_client",
        lambda _key: _FakeGenAIClient(
            lambda **_kw: _FakeResponse(
                parsed={
                    "extracted_text": "Invoice #901 Total INR 1,450 Date 2026-11-28",
                    "short_summary": "Hardware receipt #901 for INR 1,450.",
                    "detailed_summary": "Purchase invoice dated 2026-11-28 totaling INR 1,450.",
                    "key_points": ["Invoice #901", "Total INR 1,450"],
                    "important_names_and_dates": ["2026-11-28 — Invoice date"],
                    "suggested_questions": ["What is the invoice number?"],
                }
            )
        ),
    )

    with TestClient(app) as client:
        ok = client.post(
            "/documents/analyze",
            files={"file": ("receipt.jpg", b"\xff\xd8\xff\xe0receipt", "image/jpeg")},
            data={"language": "en"},
        )
        assert ok.status_code == 200
        doc = ok.json()["document"]
        assert doc["file_type"] == "image"
        assert "Invoice #901" in doc["extracted_text_preview"]

        # Second call hits rate limiter (limit=1)
        limited = client.post(
            "/documents/analyze",
            files={"file": ("receipt2.jpg", b"\xff\xd8\xff\xe0receipt2", "image/jpeg")},
            data={"language": "en"},
        )
        assert limited.status_code == 429
