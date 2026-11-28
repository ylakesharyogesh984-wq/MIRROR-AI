"""FastAPI routes for Document Intelligence: local extraction, OCR, chunked Q&A, and SQLite storage."""

from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field

from app.database import (
    add_document_qa,
    create_document_record,
    delete_document_record,
    find_cached_document,
    get_document_chunks,
    get_document_record,
    list_document_records,
    set_document_saved_state,
)
from app.rate_limit import enforce_document_rate_limit
from app.services.document_service import (
    ALLOWED_LANGUAGES,
    DocumentConfigError,
    DocumentUpstreamError,
    DocumentValidationError,
    analyze_document_image_with_ocr,
    analyze_extracted_text_with_gemini,
    answer_document_question,
    chunk_document_text,
    compute_content_hash,
    detect_document_kind,
    extract_text_from_pdf,
    extract_text_from_txt,
    validate_document_size,
)

router = APIRouter(prefix="/documents", tags=["documents"])


class DocumentAskRequest(BaseModel):
    """Payload for asking a question about a processed document."""

    question: str = Field(min_length=1, max_length=600)
    language: str = Field(default="en")


class DocumentSaveRequest(BaseModel):
    """Optional explicit saved state for a document."""

    is_saved: bool | None = None


def _raise_doc_http_error(exc: Exception) -> None:
    if isinstance(exc, DocumentValidationError):
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error": "validation_error", "message": str(exc)},
        ) from exc
    if isinstance(exc, DocumentConfigError):
        raise HTTPException(
            status_code=503,
            detail={"error": "gemini_not_configured", "message": str(exc)},
        ) from exc
    if isinstance(exc, DocumentUpstreamError):
        raise HTTPException(
            status_code=502,
            detail={"error": "gemini_upstream_error", "message": str(exc)},
        ) from exc
    raise HTTPException(
        status_code=500,
        detail={"error": "internal_error", "message": str(exc)},
    ) from exc


@router.get("")
def list_documents_route(
    saved_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=100),
) -> dict[str, Any]:
    """List analyzed documents from SQLite without invoking Gemini."""
    return {"documents": list_document_records(saved_only=saved_only, limit=limit)}


@router.get("/{document_id}")
def get_document_route(document_id: int) -> dict[str, Any]:
    """Fetch a single document analysis and Q&A history."""
    doc = get_document_record(document_id)
    if not doc:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Document not found."},
        )
    return {"document": doc}


@router.post("/analyze")
async def analyze_document_route(
    _rate_limit: None = Depends(enforce_document_rate_limit),
    file: UploadFile | None = File(default=None),
    extracted_text: str = Form(""),
    file_name: str = Form("document.txt"),
    mime_type: str = Form(""),
    file_size_bytes: int = Form(0),
    language: str = Form("en"),
    force_refresh: bool = Form(False),
) -> dict[str, Any]:
    """Analyze a PDF, TXT (optionally client-extracted), or document image with hash caching."""
    clean_lang = (language or "en").strip().lower()
    if clean_lang not in ALLOWED_LANGUAGES:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "validation_error",
                "message": "Unsupported language. Use 'en' or 'hi'.",
            },
        )

    try:
        effective_name = (file.filename if file and file.filename else file_name).strip() or "document.txt"
        effective_mime = (file.content_type if file and file.content_type else mime_type).strip()

        doc_kind, norm_mime = detect_document_kind(effective_name, effective_mime)

        if doc_kind == "txt" and extracted_text.strip() and file is None:
            raw_bytes = extracted_text.encode("utf-8")
            reported_size = max(file_size_bytes, len(raw_bytes))
            validate_document_size("txt", reported_size)
            text_body = extracted_text.strip()
            content_hash = compute_content_hash(raw_bytes)
        else:
            if file is None:
                raise DocumentValidationError(
                    "Please select a PDF, TXT, or document image to analyze.",
                    status_code=400,
                )
            raw_bytes = await file.read()
            reported_size = len(raw_bytes)
            validate_document_size(doc_kind, reported_size)
            content_hash = compute_content_hash(raw_bytes)

            if not force_refresh:
                cached_doc = find_cached_document(
                    content_hash=content_hash,
                    language=clean_lang,
                )
                if cached_doc is not None:
                    return {"document": cached_doc, "cached": True}

            if doc_kind == "pdf":
                text_body = extract_text_from_pdf(raw_bytes)
            elif doc_kind == "txt":
                text_body = extract_text_from_txt(raw_bytes)
            else:
                text_body = ""

        # Check deduplication cache for client-extracted TXT path as well
        if not force_refresh:
            cached_doc = find_cached_document(
                content_hash=content_hash,
                language=clean_lang,
            )
            if cached_doc is not None:
                return {"document": cached_doc, "cached": True}

        if doc_kind == "image":
            ocr_result = analyze_document_image_with_ocr(
                file_name=effective_name,
                image_bytes=raw_bytes,
                mime_type=norm_mime,
                language=clean_lang,
            )
            extracted = (ocr_result.get("extracted_text") or "").strip()
            chunks = chunk_document_text(extracted)
            analysis = ocr_result
        else:
            extracted = text_body
            chunks = chunk_document_text(extracted)
            analysis = analyze_extracted_text_with_gemini(
                file_name=effective_name,
                chunks=chunks,
                language=clean_lang,
            )
    except Exception as exc:
        _raise_doc_http_error(exc)

    preview = extracted[:1200]
    record = create_document_record(
        file_name=effective_name,
        file_type=doc_kind,
        mime_type=norm_mime,
        file_size_bytes=reported_size,
        content_hash=content_hash,
        language=clean_lang,
        extracted_text_preview=preview,
        chunks=chunks,
        short_summary=analysis["short_summary"],
        detailed_summary=analysis["detailed_summary"],
        key_points=analysis["key_points"],
        important_names_and_dates=analysis["important_names_and_dates"],
        suggested_questions=analysis["suggested_questions"],
    )
    return {"document": record, "cached": False}


@router.post("/{document_id}/ask")
def ask_document_route(
    document_id: int,
    payload: DocumentAskRequest,
    _rate_limit: None = Depends(enforce_document_rate_limit),
) -> dict[str, Any]:
    """Answer a question about a document using relevant chunks stored in SQLite."""
    doc = get_document_record(document_id)
    if not doc:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Document not found."},
        )

    chunks = get_document_chunks(document_id)
    try:
        answer = answer_document_question(
            document_record=doc,
            chunks=chunks,
            question=payload.question,
            language=payload.language,
        )
    except Exception as exc:
        _raise_doc_http_error(exc)

    qa = add_document_qa(
        document_id=document_id,
        question=payload.question.strip(),
        answer=answer,
        language=payload.language.strip().lower() or "en",
    )
    return {"qa": qa}


@router.patch("/{document_id}/save")
def toggle_save_document_route(
    document_id: int,
    payload: DocumentSaveRequest | None = None,
) -> dict[str, Any]:
    """Toggle or set the saved flag for a document in SQLite."""
    desired = payload.is_saved if payload is not None else None
    updated = set_document_saved_state(document_id, is_saved=desired)
    if not updated:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Document not found."},
        )
    return {"document": updated}


@router.delete("/{document_id}")
def delete_document_route(document_id: int) -> dict[str, Any]:
    """Delete a document and its chunks/Q&A from SQLite."""
    deleted = delete_document_record(document_id)
    if not deleted:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Document not found."},
        )
    return {"deleted": True, "document_id": document_id}
