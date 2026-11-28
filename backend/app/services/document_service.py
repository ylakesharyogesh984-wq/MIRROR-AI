"""Document Intelligence service: local extraction, chunking, OCR fallback, and cost-bounded Gemini analysis."""

import hashlib
import io
import json
import re
from typing import Any

from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from pypdf import PdfReader

from app.config import settings
from app.services.vision_service import ALLOWED_IMAGE_MIME_TYPES, normalize_mime_type

ALLOWED_LANGUAGES = {"en", "hi"}
TEXT_MIME_TYPES = {"text/plain", "text/markdown", "text/csv", "application/txt"}
MAX_PDF_PAGES = 60
CHUNK_SIZE_CHARS = 2500
CHUNK_OVERLAP_CHARS = 150
MAX_CHUNKS = 40


class DocumentError(Exception):
    """Base error for document processing."""


class DocumentValidationError(DocumentError):
    """Raised when document file type, size, or extracted content fails validation."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


class DocumentConfigError(DocumentError):
    """Raised when Gemini API credentials are missing."""


class DocumentUpstreamError(DocumentError):
    """Raised when Gemini API fails or returns invalid output."""


class DocumentAnalysisSchema(BaseModel):
    """Structured schema for Document Intelligence analysis."""

    short_summary: str = Field(
        description="Concise 1-2 sentence overview of the document."
    )
    detailed_summary: str = Field(
        description="Clear structured summary covering purpose, context, and conclusions."
    )
    key_points: list[str] = Field(
        description="3 to 6 concrete key points or takeaways."
    )
    important_names_and_dates: list[str] = Field(
        description="Important people, organizations, deadlines, dates, or monetary/numeric facts."
    )
    suggested_questions: list[str] = Field(
        description="3 useful follow-up questions the user can ask about this document."
    )


class DocumentImageOcrSchema(DocumentAnalysisSchema):
    """Structured schema when OCR is required for an image of a document."""

    extracted_text: str = Field(
        description="Clean OCR transcription of the readable text in the document image."
    )


def get_genai_client(api_key: str) -> genai.Client:
    """Create a google-genai client instance."""
    return genai.Client(api_key=api_key)


def compute_content_hash(raw_bytes: bytes) -> str:
    """Return SHA-256 hex digest for deduplicating repeated analyses."""
    return hashlib.sha256(raw_bytes).hexdigest()


def detect_document_kind(file_name: str, mime_type: str | None) -> tuple[str, str]:
    """Classify document as 'pdf', 'txt', or 'image' and validate MIME/extension."""
    clean_mime = (mime_type or "").split(";")[0].strip().lower()
    lower_name = (file_name or "").strip().lower()

    if clean_mime == "application/pdf" or lower_name.endswith(".pdf"):
        return "pdf", "application/pdf"

    if clean_mime in TEXT_MIME_TYPES or lower_name.endswith((".txt", ".md", ".csv")):
        return "txt", clean_mime or "text/plain"

    if clean_mime in ALLOWED_IMAGE_MIME_TYPES or lower_name.endswith(
        (".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif")
    ):
        norm_mime = normalize_mime_type(
            clean_mime
            if clean_mime in ALLOWED_IMAGE_MIME_TYPES
            else ("image/png" if lower_name.endswith(".png") else "image/jpeg")
        )
        return "image", norm_mime

    raise DocumentValidationError(
        "Unsupported document format. Allowed: PDF, TXT/MD/CSV, or JPEG/PNG/WebP document images.",
        status_code=400,
    )


def validate_document_size(file_type: str, size_bytes: int) -> None:
    """Enforce size limits before processing or calling Gemini."""
    if size_bytes <= 0:
        raise DocumentValidationError("Selected document is empty.", status_code=400)

    limit = (
        settings.max_vision_image_bytes
        if file_type == "image"
        else settings.max_document_bytes
    )
    if size_bytes > limit:
        limit_mb = limit / (1024 * 1024)
        raise DocumentValidationError(
            f"Document exceeds maximum allowed size of {limit_mb:.1f} MB.",
            status_code=413,
        )


def extract_text_from_pdf(pdf_bytes: bytes) -> str:
    """Extract text locally from PDF bytes using pypdf."""
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
    except Exception as exc:
        raise DocumentValidationError(
            "Unable to read PDF file. Ensure it is a valid, unencrypted PDF.",
            status_code=400,
        ) from exc

    if getattr(reader, "is_encrypted", False):
        raise DocumentValidationError(
            "Password-protected PDFs are not supported yet.",
            status_code=400,
        )

    parts: list[str] = []
    for page in reader.pages[:MAX_PDF_PAGES]:
        text = (page.extract_text() or "").strip()
        if text:
            parts.append(text)

    combined = "\n\n".join(parts).strip()
    if not combined:
        raise DocumentValidationError(
            "No selectable text found in this PDF. For scanned pages, please upload a clear photo/image for OCR.",
            status_code=400,
        )
    return combined


def extract_text_from_txt(raw_bytes: bytes) -> str:
    """Decode plain text bytes locally."""
    for encoding in ("utf-8", "utf-8-sig", "latin-1"):
        try:
            decoded = raw_bytes.decode(encoding).strip()
            if decoded:
                return decoded
            raise DocumentValidationError("Text file is empty.", status_code=400)
        except UnicodeDecodeError:
            continue
    raise DocumentValidationError("Unable to decode text file.", status_code=400)


def chunk_document_text(
    text: str,
    *,
    chunk_size: int = CHUNK_SIZE_CHARS,
    overlap: int = CHUNK_OVERLAP_CHARS,
    max_chunks: int = MAX_CHUNKS,
) -> list[str]:
    """Split large extracted text into bounded overlapping chunks."""
    normalized = re.sub(r"\r\n?", "\n", text).strip()
    if not normalized:
        return []
    if len(normalized) <= chunk_size:
        return [normalized]

    chunks: list[str] = []
    start = 0
    total = len(normalized)
    step = max(200, chunk_size - overlap)

    while start < total and len(chunks) < max_chunks:
        end = min(total, start + chunk_size)
        if end < total:
            split_at = normalized.rfind("\n", start + chunk_size // 2, end)
            if split_at == -1:
                split_at = normalized.rfind(" ", start + chunk_size // 2, end)
            if split_at > start:
                end = split_at
        piece = normalized[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= total:
            break
        start = max(end - overlap, start + step)

    return chunks


def select_summary_excerpt(chunks: list[str], max_chars: int | None = None) -> str:
    """Select bounded representative chunks so large documents stay within token limits."""
    budget = max_chars or settings.max_document_summary_chars
    if not chunks:
        return ""
    if sum(len(c) for c in chunks) <= budget:
        return "\n\n".join(chunks)

    if len(chunks) == 1:
        return chunks[0][:budget]

    # Sample opening, middle, and closing sections evenly within budget
    indices = [0]
    if len(chunks) > 2:
        indices.append(len(chunks) // 2)
    indices.append(len(chunks) - 1)

    selected: list[str] = []
    remaining = budget
    for idx in indices:
        if remaining <= 200:
            break
        snippet = chunks[idx][:remaining]
        selected.append(f"[Section {idx + 1}/{len(chunks)}]\n{snippet}")
        remaining -= len(snippet) + 24

    return "\n\n".join(selected)


def select_relevant_chunks(
    chunks: list[str],
    question: str,
    *,
    top_k: int = 2,
    max_chars: int = 4500,
) -> list[str]:
    """Score local chunks against question keywords so only relevant excerpts go to Gemini."""
    if not chunks:
        return []

    tokens = {
        tok
        for tok in re.findall(r"[a-zA-Z0-9\u0900-\u097F]{2,}", question.lower())
        if tok not in {"what", "when", "where", "which", "about", "this", "that", "from", "with", "does", "have", "the", "and", "for"}
    }

    if not tokens:
        return chunks[:top_k]

    scored: list[tuple[int, int, str]] = []
    for idx, chunk in enumerate(chunks):
        lower = chunk.lower()
        score = sum(lower.count(tok) for tok in tokens)
        scored.append((score, -idx, chunk))

    scored.sort(reverse=True)
    picked: list[str] = []
    total_chars = 0
    for _score, _neg_idx, chunk in scored[:top_k]:
        if total_chars >= max_chars:
            break
        allowed = chunk[: max_chars - total_chars]
        picked.append(allowed)
        total_chars += len(allowed)
    return picked


def _language_rule(language: str) -> str:
    if language == "hi":
        return "Write ALL JSON values in clear, natural Hindi (Devanagari script)."
    return "Write ALL JSON values in clear, concise English."


def _parse_schema(response: Any, schema_cls: type[BaseModel]) -> dict[str, Any]:
    parsed = getattr(response, "parsed", None)
    if parsed is not None:
        if isinstance(parsed, BaseModel):
            return parsed.model_dump()
        if isinstance(parsed, dict):
            return schema_cls.model_validate(parsed).model_dump()

    raw_text = (getattr(response, "text", None) or "").strip()
    if not raw_text:
        raise DocumentUpstreamError("Gemini returned an empty document analysis.")
    try:
        return schema_cls.model_validate(json.loads(raw_text)).model_dump()
    except Exception as exc:
        raise DocumentUpstreamError(
            "Gemini returned an invalid structured document payload."
        ) from exc


def analyze_extracted_text_with_gemini(
    *,
    file_name: str,
    chunks: list[str],
    language: str,
) -> dict[str, Any]:
    """Summarize locally extracted PDF/TXT chunks using Gemini."""
    if not settings.gemini_configured:
        raise DocumentConfigError(
            "GEMINI_API_KEY is not configured on the backend. Add it to backend/.env."
        )

    excerpt = select_summary_excerpt(chunks)
    instruction = (
        "You are MIRROR AI Document Intelligence. Analyze the provided document excerpt accurately. "
        f"{_language_rule(language)} Do not invent names, dates, or numbers not present in the text.\n\n"
        f"File name: {file_name}\n\nDocument text:\n{excerpt}"
    )

    try:
        client = get_genai_client(settings.gemini_api_key)
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=instruction,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=DocumentAnalysisSchema,
                max_output_tokens=settings.max_document_output_tokens,
                temperature=0.2,
            ),
        )
    except DocumentError:
        raise
    except Exception as exc:
        raise DocumentUpstreamError(
            f"Gemini document analysis failed: {exc}"
        ) from exc

    return _parse_schema(response, DocumentAnalysisSchema)


def analyze_document_image_with_ocr(
    *,
    file_name: str,
    image_bytes: bytes,
    mime_type: str,
    language: str,
) -> dict[str, Any]:
    """Use Gemini Vision OCR + structured summary when a document image is submitted."""
    if not settings.gemini_configured:
        raise DocumentConfigError(
            "GEMINI_API_KEY is not configured on the backend. Add it to backend/.env."
        )

    instruction = (
        "You are MIRROR AI Document OCR & Intelligence. Read the text from this document image, "
        "return a clean transcription in `extracted_text`, and provide the structured summary fields. "
        f"{_language_rule(language)} File name: {file_name}."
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
                response_schema=DocumentImageOcrSchema,
                max_output_tokens=900,
                temperature=0.2,
            ),
        )
    except DocumentError:
        raise
    except Exception as exc:
        raise DocumentUpstreamError(
            f"Gemini document OCR failed: {exc}"
        ) from exc

    return _parse_schema(response, DocumentImageOcrSchema)


def answer_document_question(
    *,
    document_record: dict[str, Any],
    chunks: list[str],
    question: str,
    language: str,
) -> str:
    """Answer a question using ONLY the most relevant local document chunks."""
    clean_q = question.strip()
    if not clean_q:
        raise DocumentValidationError("Question cannot be empty.", status_code=400)
    if len(clean_q) > 600:
        raise DocumentValidationError(
            "Question exceeds 600 characters.", status_code=400
        )

    clean_lang = (language or "en").strip().lower()
    if clean_lang not in ALLOWED_LANGUAGES:
        raise DocumentValidationError(
            "Unsupported language. Use 'en' or 'hi'.", status_code=400
        )

    if not settings.gemini_configured:
        raise DocumentConfigError(
            "GEMINI_API_KEY is not configured on the backend. Add it to backend/.env."
        )

    relevant = select_relevant_chunks(chunks, clean_q, top_k=2, max_chars=4500)
    context_text = "\n\n---\n\n".join(relevant) or document_record["detailed_summary"]
    lang_rule = (
        "Answer in clear, natural Hindi (Devanagari script)."
        if clean_lang == "hi"
        else "Answer in clear, concise English."
    )

    prompt = (
        "You are MIRROR AI answering a question strictly from the provided document excerpts. "
        f"{lang_rule} If the answer is not in the excerpts, say so clearly. Keep under 160 words.\n\n"
        f"Document: {document_record['file_name']}\n"
        f"Relevant Excerpts:\n{context_text}\n\n"
        f"Question: {clean_q}"
    )

    try:
        client = get_genai_client(settings.gemini_api_key)
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                max_output_tokens=400,
                temperature=0.2,
            ),
        )
    except Exception as exc:
        raise DocumentUpstreamError(
            f"Gemini document Q&A failed: {exc}"
        ) from exc

    answer = (getattr(response, "text", None) or "").strip()
    if not answer:
        raise DocumentUpstreamError("Gemini returned an empty answer.")
    return answer
