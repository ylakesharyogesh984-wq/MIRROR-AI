"""FastAPI routes for Personal Memory, Saved Items, Preferences, and Local History Search."""

from typing import Any

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.database import (
    clear_history_scope,
    create_memory_note,
    delete_memory_note,
    get_all_preferences,
    list_memory_notes,
    search_local_history,
    set_preferences,
    update_memory_note,
)

router = APIRouter(prefix="/memory", tags=["memory"])


class CreateMemoryItemRequest(BaseModel):
    """Payload to save an explicit item or user-defined memory note."""

    title: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=1, max_length=2500)
    category: str = Field(default="Note", max_length=40)
    source: str = Field(default="User Note", max_length=120)
    is_memory_active: bool = Field(default=True)
    source_key: str | None = Field(default=None, max_length=120)


class UpdateMemoryItemRequest(BaseModel):
    """Payload to rename or edit a saved item / memory note."""

    title: str | None = Field(default=None, max_length=120)
    content: str | None = Field(default=None, max_length=2500)
    is_memory_active: bool | None = None


class PreferencesUpdateRequest(BaseModel):
    """Partial update for SQLite-backed user preferences."""

    display_name: str | None = Field(default=None, min_length=1, max_length=60)
    memory_enabled: bool | None = None
    auto_save_scans: bool | None = None
    voice_auto_listen: bool | None = None
    compact_cards: bool | None = None
    preferred_language: str | None = None


@router.get("/items")
def list_memory_items_route(
    search: str = Query(default=""),
    category: str | None = Query(default=None),
    active_only: bool = Query(default=False),
) -> dict[str, Any]:
    """List saved items and memory notes locally from SQLite."""
    items = list_memory_notes(
        search=search,
        category=category,
        active_only=active_only,
    )
    return {"items": items}


@router.post("/items")
def create_memory_item_route(payload: CreateMemoryItemRequest) -> dict[str, Any]:
    """Save an item or create a user-defined memory note in SQLite."""
    if not payload.title.strip() or not payload.content.strip():
        raise HTTPException(
            status_code=400,
            detail={
                "error": "validation_error",
                "message": "Title and content cannot be empty.",
            },
        )
    item = create_memory_note(
        title=payload.title,
        content=payload.content,
        category=payload.category,
        source=payload.source,
        is_memory_active=payload.is_memory_active,
        source_key=payload.source_key,
    )
    return {"item": item}


@router.patch("/items/{item_id}")
def update_memory_item_route(
    item_id: int,
    payload: UpdateMemoryItemRequest,
) -> dict[str, Any]:
    """Rename or edit an existing saved item or memory note."""
    if payload.title is not None and not payload.title.strip():
        raise HTTPException(
            status_code=400,
            detail={"error": "validation_error", "message": "Title cannot be empty."},
        )
    if payload.content is not None and not payload.content.strip():
        raise HTTPException(
            status_code=400,
            detail={"error": "validation_error", "message": "Content cannot be empty."},
        )

    updated = update_memory_note(
        item_id,
        title=payload.title,
        content=payload.content,
        is_memory_active=payload.is_memory_active,
    )
    if not updated:
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Saved item not found."},
        )
    return {"item": updated}


@router.delete("/items/{item_id}")
def delete_memory_item_route(item_id: int) -> dict[str, Any]:
    """Delete a saved item or memory note from SQLite."""
    if not delete_memory_note(item_id):
        raise HTTPException(
            status_code=404,
            detail={"error": "not_found", "message": "Saved item not found."},
        )
    return {"deleted": True, "item_id": item_id}


@router.get("/preferences")
def get_preferences_route() -> dict[str, Any]:
    """Get persisted user preferences from SQLite."""
    return {"preferences": get_all_preferences()}


@router.patch("/preferences")
def update_preferences_route(payload: PreferencesUpdateRequest) -> dict[str, Any]:
    """Update persisted user preferences in SQLite."""
    updates = payload.model_dump(exclude_none=True)
    if "display_name" in updates:
        updates["display_name"] = updates["display_name"].strip()
        if not updates["display_name"]:
            raise HTTPException(
                status_code=400,
                detail={"error": "validation_error", "message": "Display name cannot be empty."},
            )
    prefs = set_preferences(updates)
    return {"preferences": prefs}


@router.get("/history")
def search_history_route(
    q: str = Query(default=""),
    kind: str = Query(default="all"),
) -> dict[str, Any]:
    """Search scans, chats, documents, and saved memory locally without calling AI."""
    if kind not in {"all", "scans", "chats", "documents", "saved"}:
        raise HTTPException(
            status_code=400,
            detail={"error": "validation_error", "message": "Invalid history kind filter."},
        )
    return search_local_history(query=q, kind=kind)


@router.delete("/history")
def clear_history_route(
    scope: str = Query(default="all"),
) -> dict[str, Any]:
    """Clear selected SQLite history records safely."""
    try:
        return clear_history_scope(scope)
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail={"error": "validation_error", "message": str(exc)},
        ) from exc
