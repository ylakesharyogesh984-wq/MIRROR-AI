"""FastAPI routes for AI Vision analysis, follow-up Q&A, and SQLite scan history."""

from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field

from app.database import (
    add_scan_followup,
    create_scan_record,
    delete_scan_record,
    get_scan_record,
    list_scan_records,
    set_scan_saved_state,
)
from app.rate_limit import enforce_vision_rate_limit
from app.services.vision_service import (
    VisionConfigError,
    VisionUpstreamError,
    VisionValidationError,
    analyze_image_with_gemini,
    answer_scan_followup,
    recent_image_cache,
    validate_upload_inputs,
)

router = APIRouter(prefix="/vision", tags=["vision"])


class FollowUpRequest(BaseModel):
    """Payload for asking a follow-up question on an existing scan."""

    question: str = Field(min_length=1, max_length=500)
    language: str = Field(default="en")


class SaveToggleRequest(BaseModel):
    """Optional explicit saved state for a scan."""

    is_saved: bool | None = None


def _raise_vision_http_error(exc: Exception) -> None:
    if isinstance(exc, VisionValidationError):
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error": "validation_error", "message": str(exc)},
        ) from exc
    if isinstance(exc, VisionConfigError):
        raise HTTPException(
            status_code=503,
            detail={"error": "gemini_not_configured", "message": str(exc)},
        ) from exc
    if isinstance(exc, VisionUpstreamError):
        raise HTTPException(
            status_code=502,
            detail={"error": "gemini_upstream_error", "message": str(exc)},
        ) from exc
    raise HTTPException(
        status_code=500,
        detail={"error": "internal_error", "message": str(exc)},
    ) from exc


@router.post("/analyze")
async def analyze_vision_image(
    _rate_limit: None = Depends(enforce_vision_rate_limit),
    image: UploadFile = File(...),
    mode: str = Form("Object"),
    language: str = Form("en"),
    prompt: str = Form(""),
) -> dict[str, Any]:
    """Analyze an explicitly uploaded image via Gemini Vision and store it in SQLite."""
    image_bytes = await image.read()
    try:
        mime_type, clean_mode, clean_lang = validate_upload_inputs(
            image_bytes=image_bytes,
            content_type=image.content_type,
            mode=mode,
            language=language,
        )
        analysis = analyze_image_with_gemini(
            image_bytes=image_bytes,
            mime_type=mime_type,
            mode=clean_mode,
            language=clean_lang,
            user_prompt=prompt,
        )
    except Exception as exc:
        _raise_vision_http_error(exc)

    record = create_scan_record(
        title=analysis["title"],
        mode=clean_mode,
        language=clean_lang,
        user_prompt=prompt.strip(),
        what_is_in_image=analysis["what_is_in_image"],
        detailed_explanation=analysis["detailed_explanation"],
        important_observations=analysis["important_observations"],
        possible_uses=analysis["possible_uses"],
        safety_or_care=analysis["safety_or_care"],
        suggested_follow_ups=analysis["suggested_follow_ups"],
        image_mime_type=mime_type,
        image_size_bytes=len(image_bytes),
    )
    recent_image_cache.put(record["id"], image_bytes, mime_type)
    return {"scan": record}


@router.post("/scans/{scan_id}/follow-up")
def ask_scan_followup_route(
    scan_id: int,
    payload: FollowUpRequest,
    _rate_limit: None = Depends(enforce_vision_rate_limit),
) -> dict[str, Any]:
    """Answer a follow-up question about an existing scan and persist it."""
    scan = get_scan_record(scan_id)
    if not scan:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Scan record not found."},
        )

    try:
        answer = answer_scan_followup(
            scan_record=scan,
            question=payload.question,
            language=payload.language,
        )
    except Exception as exc:
        _raise_vision_http_error(exc)

    followup = add_scan_followup(
        scan_id=scan_id,
        question=payload.question.strip(),
        answer=answer,
        language=payload.language.strip().lower() or "en",
    )
    return {"followup": followup}


@router.get("/scans")
def list_scans_route(
    mode: str | None = Query(default=None),
    saved_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=100),
) -> dict[str, Any]:
    """List scan history stored in SQLite."""
    scans = list_scan_records(mode=mode, saved_only=saved_only, limit=limit)
    return {"scans": scans}


@router.patch("/scans/{scan_id}/save")
def toggle_save_scan_route(
    scan_id: int,
    payload: SaveToggleRequest | None = None,
) -> dict[str, Any]:
    """Toggle or set the saved flag for a stored scan."""
    desired = payload.is_saved if payload is not None else None
    updated = set_scan_saved_state(scan_id, is_saved=desired)
    if not updated:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Scan record not found."},
        )
    return {"scan": updated}


@router.delete("/scans/{scan_id}")
def delete_scan_route(scan_id: int) -> dict[str, Any]:
    """Delete a stored scan from SQLite."""
    deleted = delete_scan_record(scan_id)
    if not deleted:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Scan record not found."},
        )
    recent_image_cache.delete(scan_id)
    return {"deleted": True, "scan_id": scan_id}
