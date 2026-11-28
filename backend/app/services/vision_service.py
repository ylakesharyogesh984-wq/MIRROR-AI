"""Gemini Vision intelligence service with cost control and structured output."""

from collections import OrderedDict
import json
import threading
from typing import Any

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.config import settings

ALLOWED_IMAGE_MIME_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
}
ALLOWED_MODES = {"Object", "Text", "Scene", "Code"}
ALLOWED_LANGUAGES = {"en", "hi"}
MAX_CACHED_IMAGES = 10


class VisionError(Exception):
    """Base error for vision processing."""


class VisionValidationError(VisionError):
    """Raised when upload parameters or image bytes fail validation."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


class VisionConfigError(VisionError):
    """Raised when Gemini API credentials are missing."""


class VisionUpstreamError(VisionError):
    """Raised when Gemini API returns an error or unparseable payload."""


class VisionAnalysisSchema(BaseModel):
    """Structured schema enforced for Gemini Vision responses."""

    title: str = Field(description="Concise 2-6 word title describing the image.")
    what_is_in_image: str = Field(
        description="Direct identification of the primary subject or content."
    )
    detailed_explanation: str = Field(
        description="Clear, practical explanation of context, details, or text."
    )
    important_observations: list[str] = Field(
        description="3 to 5 concise bullet observations visible in the image."
    )
    possible_uses: list[str] = Field(
        description="2 to 4 practical uses, actions, or next steps."
    )
    safety_or_care: str = Field(
        description="Relevant safety, handling, privacy, or care advice; say none needed if not applicable."
    )
    suggested_follow_ups: list[str] = Field(
        description="3 short follow-up questions the user might ask next."
    )


class _BoundedImageCache:
    """Thread-safe bounded LRU cache for recent compressed scan images."""

    def __init__(self, max_items: int = MAX_CACHED_IMAGES) -> None:
        self.max_items = max_items
        self._store: OrderedDict[int, tuple[bytes, str]] = OrderedDict()
        self._lock = threading.Lock()

    def put(self, scan_id: int, image_bytes: bytes, mime_type: str) -> None:
        with self._lock:
            if scan_id in self._store:
                self._store.move_to_end(scan_id)
            self._store[scan_id] = (image_bytes, mime_type)
            while len(self._store) > self.max_items:
                self._store.popitem(last=False)

    def get(self, scan_id: int) -> tuple[bytes, str] | None:
        with self._lock:
            item = self._store.get(scan_id)
            if item is not None:
                self._store.move_to_end(scan_id)
            return item

    def delete(self, scan_id: int) -> None:
        with self._lock:
            self._store.pop(scan_id, None)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


recent_image_cache = _BoundedImageCache()


def get_genai_client(api_key: str) -> genai.Client:
    """Create a google-genai client instance."""
    return genai.Client(api_key=api_key)


def normalize_mime_type(content_type: str | None) -> str:
    """Validate and normalize image MIME type."""
    mime = (content_type or "").split(";")[0].strip().lower()
    if mime == "image/jpg":
        mime = "image/jpeg"
    if mime not in ALLOWED_IMAGE_MIME_TYPES:
        raise VisionValidationError(
            "Unsupported image type. Allowed formats: JPEG, PNG, WebP, HEIC.",
            status_code=400,
        )
    return mime


def validate_upload_inputs(
    *,
    image_bytes: bytes,
    content_type: str | None,
    mode: str,
    language: str,
) -> tuple[str, str, str]:
    """Validate uploaded image bytes, MIME type, mode, and language."""
    clean_mode = mode.strip() or "Object"
    if clean_mode not in ALLOWED_MODES:
        raise VisionValidationError(
            f"Unsupported scan mode '{clean_mode}'. Allowed: {', '.join(sorted(ALLOWED_MODES))}.",
            status_code=400,
        )

    clean_lang = language.strip().lower() or "en"
    if clean_lang not in ALLOWED_LANGUAGES:
        raise VisionValidationError(
            "Unsupported language. Use 'en' (English) or 'hi' (Hindi).",
            status_code=400,
        )

    mime = normalize_mime_type(content_type)

    if not image_bytes:
        raise VisionValidationError("Uploaded image file is empty.", status_code=400)

    if len(image_bytes) > settings.max_vision_image_bytes:
        limit_mb = settings.max_vision_image_bytes / (1024 * 1024)
        raise VisionValidationError(
            f"Image exceeds maximum allowed size of {limit_mb:.1f} MB.",
            status_code=413,
        )

    return mime, clean_mode, clean_lang


def _language_instruction(language: str) -> str:
    if language == "hi":
        return "Write ALL JSON field values in clear, natural Hindi (Devanagari script)."
    return "Write ALL JSON field values in clear, concise English."


def _parse_structured_response(response: Any) -> dict[str, Any]:
    parsed = getattr(response, "parsed", None)
    if parsed is not None:
        if isinstance(parsed, BaseModel):
            return parsed.model_dump()
        if isinstance(parsed, dict):
            return VisionAnalysisSchema.model_validate(parsed).model_dump()

    raw_text = (getattr(response, "text", None) or "").strip()
    if not raw_text:
        raise VisionUpstreamError("Gemini Vision returned an empty response.")

    try:
        data = json.loads(raw_text)
        return VisionAnalysisSchema.model_validate(data).model_dump()
    except Exception as exc:
        raise VisionUpstreamError(
            "Gemini Vision returned an invalid structured payload."
        ) from exc


def analyze_image_with_gemini(
    *,
    image_bytes: bytes,
    mime_type: str,
    mode: str,
    language: str,
    user_prompt: str = "",
) -> dict[str, Any]:
    """Call Gemini Vision once using google-genai and return structured analysis."""
    if not settings.gemini_configured:
        raise VisionConfigError(
            "GEMINI_API_KEY is not configured on the backend. Add it to backend/.env."
        )

    lang_rule = _language_instruction(language)
    extra_note = f"\nUser focus request: {user_prompt.strip()}" if user_prompt.strip() else ""
    instruction = (
        "You are MIRROR AI, a concise, accurate visual intelligence assistant. "
        f"Analyze the image in '{mode}' mode. {lang_rule} "
        "Keep every field concise and practical so output remains compact."
        f"{extra_note}"
    )

    try:
        client = get_genai_client(settings.gemini_api_key)
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                instruction,
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=VisionAnalysisSchema,
                max_output_tokens=700,
                temperature=0.3,
            ),
        )
    except VisionError:
        raise
    except Exception as exc:
        raise VisionUpstreamError(
            f"Gemini Vision request failed: {exc}"
        ) from exc

    return _parse_structured_response(response)


def answer_scan_followup(
    *,
    scan_record: dict[str, Any],
    question: str,
    language: str,
) -> str:
    """Answer a follow-up question about a scan using bounded context and token limits."""
    clean_question = question.strip()
    if not clean_question:
        raise VisionValidationError("Follow-up question cannot be empty.", status_code=400)

    clean_lang = language.strip().lower() or "en"
    if clean_lang not in ALLOWED_LANGUAGES:
        raise VisionValidationError(
            "Unsupported language. Use 'en' (English) or 'hi' (Hindi).",
            status_code=400,
        )

    if not settings.gemini_configured:
        raise VisionConfigError(
            "GEMINI_API_KEY is not configured on the backend. Add it to backend/.env."
        )

    recent_followups = scan_record.get("follow_ups", [])[-2:]
    followup_context = "\n".join(
        f"Q: {item['question']}\nA: {item['answer']}" for item in recent_followups
    )
    observations = "; ".join(scan_record.get("important_observations", [])[:5])

    lang_rule = (
        "Respond in clear, natural Hindi (Devanagari script)."
        if clean_lang == "hi"
        else "Respond in clear, concise English."
    )

    prompt = (
        "You are MIRROR AI answering a follow-up question about a previously scanned image.\n"
        f"{lang_rule} Keep your answer focused and under 160 words.\n\n"
        f"Scan Summary:\n"
        f"- Title: {scan_record['title']}\n"
        f"- Identified: {scan_record['what_is_in_image']}\n"
        f"- Explanation: {scan_record['detailed_explanation']}\n"
        f"- Observations: {observations}\n"
    )
    if followup_context:
        prompt += f"\nRecent Follow-ups:\n{followup_context}\n"
    prompt += f"\nUser Question: {clean_question}"

    contents: list[Any] = []
    cached = recent_image_cache.get(scan_record["id"])
    if cached is not None:
        img_bytes, img_mime = cached
        contents.append(types.Part.from_bytes(data=img_bytes, mime_type=img_mime))
    contents.append(prompt)

    try:
        client = get_genai_client(settings.gemini_api_key)
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=contents,
            config=types.GenerateContentConfig(
                max_output_tokens=400,
                temperature=0.3,
            ),
        )
    except Exception as exc:
        raise VisionUpstreamError(
            f"Gemini follow-up request failed: {exc}"
        ) from exc

    answer = (getattr(response, "text", None) or "").strip()
    if not answer:
        raise VisionUpstreamError("Gemini returned an empty follow-up response.")
    return answer
