"""Gemini personal AI chat service with bounded context and cost control."""

from typing import Any

from google import genai
from google.genai import types

from app.config import settings

ALLOWED_CHAT_LANGUAGES = {"auto", "en", "hi"}


class ChatError(Exception):
    """Base error for chat processing."""


class ChatValidationError(ChatError):
    """Raised when chat input parameters fail validation."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


class ChatConfigError(ChatError):
    """Raised when Gemini API credentials are missing."""


class ChatUpstreamError(ChatError):
    """Raised when Gemini API returns an error or empty response."""


def get_genai_client(api_key: str) -> genai.Client:
    """Create a google-genai client instance."""
    return genai.Client(api_key=api_key)


def validate_chat_inputs(content: str, language: str) -> tuple[str, str]:
    """Validate chat message length and language setting."""
    clean_content = content.strip()
    if not clean_content:
        raise ChatValidationError("Message cannot be empty.", status_code=400)

    if len(clean_content) > settings.max_chat_input_chars:
        raise ChatValidationError(
            f"Message exceeds the {settings.max_chat_input_chars}-character limit.",
            status_code=400,
        )

    clean_lang = (language or "auto").strip().lower()
    if clean_lang not in ALLOWED_CHAT_LANGUAGES:
        raise ChatValidationError(
            "Unsupported language. Use 'auto', 'en', or 'hi'.",
            status_code=400,
        )

    return clean_content, clean_lang


def _build_system_instruction(
    language: str,
    relevant_memories: list[dict[str, Any]] | None = None,
) -> str:
    base = (
        "You are MIRROR AI, a helpful, intelligent, friendly yet professional personal assistant. "
        "Give clear, accurate, concise answers formatted with clean Markdown (short headings, bullet points, "
        "bold highlights, or short code blocks only when useful). Avoid unnecessarily long explanations. "
        "You naturally understand English, Hindi, and Hinglish."
    )
    if language == "hi":
        lang_rule = "Always respond in clear, natural Hindi (Devanagari script)."
    elif language == "en":
        lang_rule = "Always respond in clear, concise English."
    else:
        lang_rule = (
            "Match the user's language naturally: reply in English for English queries, "
            "Hindi (Devanagari) for Hindi queries, and clear Hinglish or English when the user writes Hinglish."
        )

    instruction = f"{base} {lang_rule}"
    if relevant_memories:
        mem_lines = "\n".join(
            f"- {m['title']}: {m['content'][:260]}" for m in relevant_memories
        )
        instruction += (
            "\n\nRelevant Saved User Memory (use only if helpful for this question):\n"
            f"{mem_lines}"
        )
    return instruction


def _build_bounded_contents(
    recent_messages: list[dict[str, Any]],
    user_prompt: str,
) -> list[types.Content]:
    """Limit context to the most recent N messages to control token cost."""
    limit = max(0, settings.max_chat_context_messages)
    bounded = recent_messages[-limit:] if limit > 0 else []

    contents: list[types.Content] = []
    for msg in bounded:
        role = "model" if msg.get("role") == "assistant" else "user"
        text = str(msg.get("content", "")).strip()
        if text:
            contents.append(
                types.Content(
                    role=role,
                    parts=[types.Part.from_text(text=text[:1500])],
                )
            )

    contents.append(
        types.Content(
            role="user",
            parts=[types.Part.from_text(text=user_prompt)],
        )
    )
    return contents


def generate_chat_reply(
    *,
    user_message: str,
    recent_messages: list[dict[str, Any]],
    language: str = "auto",
    relevant_memories: list[dict[str, Any]] | None = None,
) -> str:
    """Generate a single cost-bounded reply via Gemini."""
    clean_message, clean_lang = validate_chat_inputs(user_message, language)

    if not settings.gemini_configured:
        raise ChatConfigError(
            "GEMINI_API_KEY is not configured on the backend. Add it to backend/.env."
        )

    contents = _build_bounded_contents(recent_messages, clean_message)
    system_instruction = _build_system_instruction(clean_lang, relevant_memories)

    try:
        client = get_genai_client(settings.gemini_api_key)
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                max_output_tokens=settings.max_chat_output_tokens,
                temperature=0.5,
            ),
        )
    except ChatError:
        raise
    except Exception as exc:
        raise ChatUpstreamError(
            f"Gemini chat request failed: {exc}"
        ) from exc

    reply = (getattr(response, "text", None) or "").strip()
    if not reply:
        raise ChatUpstreamError("Gemini returned an empty chat response.")
    return reply
