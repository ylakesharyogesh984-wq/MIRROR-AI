"""FastAPI routes for Personal AI Chat conversations and SQLite persistence."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.database import (
    add_chat_exchange,
    create_chat_conversation,
    delete_chat_conversation,
    get_chat_conversation,
    get_relevant_memory_notes,
    list_chat_conversations,
    rename_chat_conversation,
    set_chat_message_saved,
    update_chat_message_content,
)
from app.rate_limit import enforce_chat_rate_limit
from app.services.chat_service import (
    ALLOWED_CHAT_LANGUAGES,
    ChatConfigError,
    ChatUpstreamError,
    ChatValidationError,
    generate_chat_reply,
    validate_chat_inputs,
)

router = APIRouter(prefix="/chat", tags=["chat"])


class CreateConversationRequest(BaseModel):
    """Payload to start a new SQLite-backed conversation."""

    title: str = Field(default="New Conversation", max_length=120)
    language: str = Field(default="auto")


class RenameConversationRequest(BaseModel):
    """Payload to rename an existing conversation."""

    title: str = Field(min_length=1, max_length=120)


class SendMessageRequest(BaseModel):
    """Payload to send a user message and request a Gemini reply."""

    content: str = Field(min_length=1, max_length=2500)
    language: str = Field(default="auto")


class RegenerateRequest(BaseModel):
    """Optional language override for explicit regeneration."""

    language: str | None = None


class SaveMessageRequest(BaseModel):
    """Optional explicit saved state for a chat message."""

    is_saved: bool | None = None


def _raise_chat_http_error(exc: Exception) -> None:
    if isinstance(exc, ChatValidationError):
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error": "validation_error", "message": str(exc)},
        ) from exc
    if isinstance(exc, ChatConfigError):
        raise HTTPException(
            status_code=503,
            detail={"error": "gemini_not_configured", "message": str(exc)},
        ) from exc
    if isinstance(exc, ChatUpstreamError):
        raise HTTPException(
            status_code=502,
            detail={"error": "gemini_upstream_error", "message": str(exc)},
        ) from exc
    raise HTTPException(
        status_code=500,
        detail={"error": "internal_error", "message": str(exc)},
    ) from exc


@router.get("/conversations")
def list_conversations_route(
    limit: int = Query(default=50, ge=1, le=100),
) -> dict[str, Any]:
    """List persisted conversations from SQLite without invoking Gemini."""
    return {"conversations": list_chat_conversations(limit=limit)}


@router.post("/conversations")
def create_conversation_route(
    payload: CreateConversationRequest | None = None,
) -> dict[str, Any]:
    """Create an empty conversation in SQLite without invoking Gemini."""
    req = payload or CreateConversationRequest()
    clean_lang = (req.language or "auto").strip().lower()
    if clean_lang not in ALLOWED_CHAT_LANGUAGES:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "validation_error",
                "message": "Unsupported language. Use 'auto', 'en', or 'hi'.",
            },
        )
    conv = create_chat_conversation(title=req.title, language=clean_lang)
    return {"conversation": conv}


@router.get("/conversations/{conversation_id}")
def get_conversation_route(conversation_id: int) -> dict[str, Any]:
    """Fetch a single conversation and its messages from SQLite."""
    conv = get_chat_conversation(conversation_id)
    if not conv:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Conversation not found."},
        )
    return {"conversation": conv}


@router.patch("/conversations/{conversation_id}")
def rename_conversation_route(
    conversation_id: int,
    payload: RenameConversationRequest,
) -> dict[str, Any]:
    """Rename a conversation in SQLite."""
    clean_title = payload.title.strip()
    if not clean_title:
        raise HTTPException(
            status_code=400,
            detail={"error": "validation_error", "message": "Title cannot be empty."},
        )
    updated = rename_chat_conversation(conversation_id, clean_title)
    if not updated:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Conversation not found."},
        )
    return {"conversation": updated}


@router.delete("/conversations/{conversation_id}")
def delete_conversation_route(conversation_id: int) -> dict[str, Any]:
    """Delete a conversation and all its messages from SQLite."""
    deleted = delete_chat_conversation(conversation_id)
    if not deleted:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Conversation not found."},
        )
    return {"deleted": True, "conversation_id": conversation_id}


@router.post("/conversations/{conversation_id}/messages")
def send_message_route(
    conversation_id: int,
    payload: SendMessageRequest,
    _rate_limit: None = Depends(enforce_chat_rate_limit),
) -> dict[str, Any]:
    """Send a user message, get Gemini's reply with bounded context, and persist both."""
    conv = get_chat_conversation(conversation_id)
    if not conv:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Conversation not found."},
        )

    try:
        clean_text, clean_lang = validate_chat_inputs(
            payload.content, payload.language
        )
        memories = get_relevant_memory_notes(clean_text, limit=3, max_chars=900)
        reply = generate_chat_reply(
            user_message=clean_text,
            recent_messages=conv["messages"],
            language=clean_lang,
            relevant_memories=memories,
        )
    except Exception as exc:
        _raise_chat_http_error(exc)

    updated_conv, user_msg, ai_msg = add_chat_exchange(
        conversation_id=conversation_id,
        user_content=clean_text,
        assistant_content=reply,
        language=clean_lang,
    )
    return {
        "conversation": updated_conv,
        "user_message": user_msg,
        "assistant_message": ai_msg,
    }


@router.post("/conversations/{conversation_id}/messages/{message_id}/regenerate")
def regenerate_message_route(
    conversation_id: int,
    message_id: int,
    payload: RegenerateRequest | None = None,
    _rate_limit: None = Depends(enforce_chat_rate_limit),
) -> dict[str, Any]:
    """Explicitly regenerate an assistant message using its preceding user prompt."""
    conv = get_chat_conversation(conversation_id)
    if not conv:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Conversation not found."},
        )

    messages = conv["messages"]
    target_idx = next(
        (idx for idx, m in enumerate(messages) if m["id"] == message_id and m["role"] == "assistant"),
        None,
    )
    if target_idx is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Assistant message not found."},
        )

    preceding_user = None
    prior_context = []
    for idx in range(target_idx - 1, -1, -1):
        if messages[idx]["role"] == "user":
            preceding_user = messages[idx]
            prior_context = messages[:idx]
            break

    if not preceding_user:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "validation_error",
                "message": "No user prompt found to regenerate from.",
            },
        )

    lang = (payload.language if payload and payload.language else conv["language"]) or "auto"

    try:
        memories = get_relevant_memory_notes(
            preceding_user["content"], limit=3, max_chars=900
        )
        reply = generate_chat_reply(
            user_message=preceding_user["content"],
            recent_messages=prior_context,
            language=lang,
            relevant_memories=memories,
        )
    except Exception as exc:
        _raise_chat_http_error(exc)

    updated_msg = update_chat_message_content(
        conversation_id=conversation_id,
        message_id=message_id,
        content=reply,
        language=lang.strip().lower() or "auto",
    )
    updated_conv = get_chat_conversation(conversation_id)
    return {
        "conversation": updated_conv,
        "assistant_message": updated_msg,
    }


@router.patch("/messages/{message_id}/save")
def save_message_route(
    message_id: int,
    payload: SaveMessageRequest | None = None,
) -> dict[str, Any]:
    """Toggle or set the saved flag for a chat message in SQLite."""
    desired = payload.is_saved if payload is not None else None
    updated = set_chat_message_saved(message_id, is_saved=desired)
    if not updated:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Message not found."},
        )
    return {"message": updated}
