"""SQLite database initialization and persistence helpers for MIRROR AI."""

import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from app.config import settings


def init_db(db_path: Path | None = None) -> None:
    """Create the SQLite database file and schema tables if absent."""
    target_path = db_path or settings.database_path
    target_path.parent.mkdir(parents=True, exist_ok=True)

    with sqlite3.connect(target_path, timeout=15.0) as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA busy_timeout=5000;")
        conn.execute("PRAGMA foreign_keys=ON;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS saved_responses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                prompt TEXT NOT NULL,
                response_text TEXT NOT NULL,
                source_type TEXT NOT NULL DEFAULT 'text',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS scan_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                mode TEXT NOT NULL DEFAULT 'Object',
                language TEXT NOT NULL DEFAULT 'en',
                user_prompt TEXT NOT NULL DEFAULT '',
                what_is_in_image TEXT NOT NULL,
                detailed_explanation TEXT NOT NULL,
                important_observations TEXT NOT NULL DEFAULT '[]',
                possible_uses TEXT NOT NULL DEFAULT '[]',
                safety_or_care TEXT NOT NULL DEFAULT '',
                suggested_follow_ups TEXT NOT NULL DEFAULT '[]',
                image_mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
                image_size_bytes INTEGER NOT NULL DEFAULT 0,
                is_saved INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS scan_followups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scan_id INTEGER NOT NULL,
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                language TEXT NOT NULL DEFAULT 'en',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                FOREIGN KEY (scan_id) REFERENCES scan_history(id) ON DELETE CASCADE
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS chat_conversations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                language TEXT NOT NULL DEFAULT 'auto',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS chat_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id INTEGER NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                language TEXT NOT NULL DEFAULT 'auto',
                is_saved INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                file_name TEXT NOT NULL,
                file_type TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                file_size_bytes INTEGER NOT NULL DEFAULT 0,
                content_hash TEXT NOT NULL,
                language TEXT NOT NULL DEFAULT 'en',
                extracted_text_preview TEXT NOT NULL DEFAULT '',
                chunk_count INTEGER NOT NULL DEFAULT 0,
                short_summary TEXT NOT NULL,
                detailed_summary TEXT NOT NULL,
                key_points TEXT NOT NULL DEFAULT '[]',
                important_names_and_dates TEXT NOT NULL DEFAULT '[]',
                suggested_questions TEXT NOT NULL DEFAULT '[]',
                is_saved INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS document_chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                document_id INTEGER NOT NULL,
                chunk_index INTEGER NOT NULL,
                content TEXT NOT NULL,
                FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS document_qa (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                document_id INTEGER NOT NULL,
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                language TEXT NOT NULL DEFAULT 'en',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS memory_notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'Note',
                source TEXT NOT NULL DEFAULT 'User Note',
                is_memory_active INTEGER NOT NULL DEFAULT 1,
                source_key TEXT UNIQUE,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_preferences (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )
        conn.commit()


@contextmanager
def get_connection(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    """Yield a SQLite connection configured with row factory and foreign keys."""
    target_path = db_path or settings.database_path
    conn = sqlite3.connect(target_path, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=5000;")
    conn.execute("PRAGMA foreign_keys=ON;")
    try:
        yield conn
    finally:
        conn.close()


def check_db_health(db_path: Path | None = None) -> dict[str, str]:
    """Verify SQLite connectivity and return status metadata."""
    target_path = db_path or settings.database_path
    with get_connection(target_path) as conn:
        cursor = conn.execute("SELECT sqlite_version() AS version;")
        row = cursor.fetchone()
        version = row["version"] if row else "unknown"
    return {
        "status": "connected",
        "engine": "sqlite",
        "sqlite_version": version,
        "path": str(target_path),
    }


def _decode_json_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return [str(item) for item in parsed] if isinstance(parsed, list) else []
    except json.JSONDecodeError:
        return []


def _row_to_scan_dict(
    row: sqlite3.Row,
    followups: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "mode": row["mode"],
        "language": row["language"],
        "user_prompt": row["user_prompt"],
        "what_is_in_image": row["what_is_in_image"],
        "detailed_explanation": row["detailed_explanation"],
        "important_observations": _decode_json_list(row["important_observations"]),
        "possible_uses": _decode_json_list(row["possible_uses"]),
        "safety_or_care": row["safety_or_care"],
        "suggested_follow_ups": _decode_json_list(row["suggested_follow_ups"]),
        "image_mime_type": row["image_mime_type"],
        "image_size_bytes": row["image_size_bytes"],
        "is_saved": bool(row["is_saved"]),
        "created_at": row["created_at"],
        "follow_ups": followups if followups is not None else [],
    }


def create_scan_record(
    *,
    title: str,
    mode: str,
    language: str,
    user_prompt: str,
    what_is_in_image: str,
    detailed_explanation: str,
    important_observations: list[str],
    possible_uses: list[str],
    safety_or_care: str,
    suggested_follow_ups: list[str],
    image_mime_type: str,
    image_size_bytes: int,
    is_saved: bool = False,
    db_path: Path | None = None,
) -> dict[str, Any]:
    """Insert a structured vision scan record into SQLite and return it."""
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO scan_history (
                title, mode, language, user_prompt,
                what_is_in_image, detailed_explanation,
                important_observations, possible_uses,
                safety_or_care, suggested_follow_ups,
                image_mime_type, image_size_bytes, is_saved
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                title,
                mode,
                language,
                user_prompt,
                what_is_in_image,
                detailed_explanation,
                json.dumps(important_observations, ensure_ascii=False),
                json.dumps(possible_uses, ensure_ascii=False),
                safety_or_care,
                json.dumps(suggested_follow_ups, ensure_ascii=False),
                image_mime_type,
                image_size_bytes,
                1 if is_saved else 0,
            ),
        )
        scan_id = cursor.lastrowid
        conn.commit()
    record = get_scan_record(scan_id, db_path=db_path)
    assert record is not None
    return record


def list_scan_records(
    *,
    mode: str | None = None,
    saved_only: bool = False,
    limit: int = 50,
    db_path: Path | None = None,
) -> list[dict[str, Any]]:
    """Return scan history records ordered newest-first with their follow-ups."""
    clauses = []
    params: list[Any] = []
    if mode and mode != "All":
        clauses.append("mode = ?")
        params.append(mode)
    if saved_only:
        clauses.append("is_saved = 1")

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(max(1, min(limit, 100)))

    with get_connection(db_path) as conn:
        rows = conn.execute(
            f"SELECT * FROM scan_history {where_sql} ORDER BY id DESC LIMIT ?;",
            params,
        ).fetchall()
        results: list[dict[str, Any]] = []
        for row in rows:
            f_rows = conn.execute(
                "SELECT id, scan_id, question, answer, language, created_at FROM scan_followups WHERE scan_id = ? ORDER BY id ASC;",
                (row["id"],),
            ).fetchall()
            followups = [dict(fr) for fr in f_rows]
            results.append(_row_to_scan_dict(row, followups=followups))
    return results


def get_scan_record(
    scan_id: int,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Return a single scan record by ID along with its follow-ups."""
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM scan_history WHERE id = ?;", (scan_id,)
        ).fetchone()
        if not row:
            return None
        f_rows = conn.execute(
            "SELECT id, scan_id, question, answer, language, created_at FROM scan_followups WHERE scan_id = ? ORDER BY id ASC;",
            (scan_id,),
        ).fetchall()
        return _row_to_scan_dict(row, followups=[dict(fr) for fr in f_rows])


def set_scan_saved_state(
    scan_id: int,
    is_saved: bool | None = None,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Toggle or set the saved flag for a scan record."""
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT is_saved FROM scan_history WHERE id = ?;", (scan_id,)
        ).fetchone()
        if not row:
            return None
        next_val = (0 if row["is_saved"] else 1) if is_saved is None else (1 if is_saved else 0)
        conn.execute(
            "UPDATE scan_history SET is_saved = ? WHERE id = ?;",
            (next_val, scan_id),
        )
        conn.commit()
    return get_scan_record(scan_id, db_path=db_path)


def delete_scan_record(scan_id: int, db_path: Path | None = None) -> bool:
    """Delete a scan record and its cascaded follow-ups. Return True if deleted."""
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            "DELETE FROM scan_history WHERE id = ?;", (scan_id,)
        )
        conn.commit()
        return cursor.rowcount > 0


def add_scan_followup(
    *,
    scan_id: int,
    question: str,
    answer: str,
    language: str,
    db_path: Path | None = None,
) -> dict[str, Any]:
    """Persist a follow-up Q&A entry for a scan."""
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO scan_followups (scan_id, question, answer, language)
            VALUES (?, ?, ?, ?);
            """,
            (scan_id, question, answer, language),
        )
        followup_id = cursor.lastrowid
        conn.commit()
        row = conn.execute(
            "SELECT id, scan_id, question, answer, language, created_at FROM scan_followups WHERE id = ?;",
            (followup_id,),
        ).fetchone()
    return dict(row)


def _row_to_message_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "conversation_id": row["conversation_id"],
        "role": row["role"],
        "content": row["content"],
        "language": row["language"],
        "is_saved": bool(row["is_saved"]),
        "created_at": row["created_at"],
    }


def _row_to_conversation_dict(
    row: sqlite3.Row,
    messages: list[dict[str, Any]],
) -> dict[str, Any]:
    preview = messages[-1]["content"][:90] if messages else "Ask anything to start this thread."
    return {
        "id": row["id"],
        "title": row["title"],
        "language": row["language"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "preview": preview,
        "messages": messages,
    }


def create_chat_conversation(
    *,
    title: str = "New Conversation",
    language: str = "auto",
    db_path: Path | None = None,
) -> dict[str, Any]:
    """Insert a new chat conversation into SQLite and return it."""
    clean_title = title.strip() or "New Conversation"
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO chat_conversations (title, language)
            VALUES (?, ?);
            """,
            (clean_title[:120], language),
        )
        conv_id = cursor.lastrowid
        conn.commit()
    conv = get_chat_conversation(conv_id, db_path=db_path)
    assert conv is not None
    return conv


def get_chat_conversation(
    conversation_id: int,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Fetch a single conversation with all its messages ordered chronologically."""
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM chat_conversations WHERE id = ?;",
            (conversation_id,),
        ).fetchone()
        if not row:
            return None
        msg_rows = conn.execute(
            "SELECT * FROM chat_messages WHERE conversation_id = ? ORDER BY id ASC;",
            (conversation_id,),
        ).fetchall()
        messages = [_row_to_message_dict(m) for m in msg_rows]
        return _row_to_conversation_dict(row, messages)


def list_chat_conversations(
    *,
    limit: int = 50,
    db_path: Path | None = None,
) -> list[dict[str, Any]]:
    """Return chat conversations ordered most-recently-updated first."""
    safe_limit = max(1, min(limit, 100))
    with get_connection(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM chat_conversations ORDER BY updated_at DESC, id DESC LIMIT ?;",
            (safe_limit,),
        ).fetchall()
        results: list[dict[str, Any]] = []
        for row in rows:
            msg_rows = conn.execute(
                "SELECT * FROM chat_messages WHERE conversation_id = ? ORDER BY id ASC;",
                (row["id"],),
            ).fetchall()
            messages = [_row_to_message_dict(m) for m in msg_rows]
            results.append(_row_to_conversation_dict(row, messages))
    return results


def rename_chat_conversation(
    conversation_id: int,
    title: str,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Rename an existing chat conversation."""
    clean_title = title.strip()[:120]
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            """
            UPDATE chat_conversations
            SET title = ?, updated_at = datetime('now')
            WHERE id = ?;
            """,
            (clean_title, conversation_id),
        )
        conn.commit()
        if cursor.rowcount == 0:
            return None
    return get_chat_conversation(conversation_id, db_path=db_path)


def delete_chat_conversation(
    conversation_id: int,
    db_path: Path | None = None,
) -> bool:
    """Delete a chat conversation and its cascaded messages."""
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            "DELETE FROM chat_conversations WHERE id = ?;",
            (conversation_id,),
        )
        conn.commit()
        return cursor.rowcount > 0


def add_chat_exchange(
    *,
    conversation_id: int,
    user_content: str,
    assistant_content: str,
    language: str = "auto",
    db_path: Path | None = None,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """Atomically store a user message and its assistant response in SQLite."""
    with get_connection(db_path) as conn:
        conv_row = conn.execute(
            "SELECT * FROM chat_conversations WHERE id = ?;",
            (conversation_id,),
        ).fetchone()
        if not conv_row:
            raise ValueError("Conversation not found")

        user_cur = conn.execute(
            """
            INSERT INTO chat_messages (conversation_id, role, content, language)
            VALUES (?, 'user', ?, ?);
            """,
            (conversation_id, user_content, language),
        )
        user_id = user_cur.lastrowid

        ai_cur = conn.execute(
            """
            INSERT INTO chat_messages (conversation_id, role, content, language)
            VALUES (?, 'assistant', ?, ?);
            """,
            (conversation_id, assistant_content, language),
        )
        ai_id = ai_cur.lastrowid

        next_title = conv_row["title"]
        if next_title in ("New Conversation", "New Assistant Thread"):
            next_title = user_content.strip().splitlines()[0][:48] or next_title

        conn.execute(
            """
            UPDATE chat_conversations
            SET title = ?, language = ?, updated_at = datetime('now')
            WHERE id = ?;
            """,
            (next_title, language, conversation_id),
        )
        conn.commit()

        user_row = conn.execute(
            "SELECT * FROM chat_messages WHERE id = ?;", (user_id,)
        ).fetchone()
        ai_row = conn.execute(
            "SELECT * FROM chat_messages WHERE id = ?;", (ai_id,)
        ).fetchone()

    conv = get_chat_conversation(conversation_id, db_path=db_path)
    assert conv is not None and user_row is not None and ai_row is not None
    return conv, _row_to_message_dict(user_row), _row_to_message_dict(ai_row)


def update_chat_message_content(
    *,
    conversation_id: int,
    message_id: int,
    content: str,
    language: str,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Update an assistant message's regenerated content in SQLite."""
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            """
            UPDATE chat_messages
            SET content = ?, language = ?, created_at = datetime('now')
            WHERE id = ? AND conversation_id = ? AND role = 'assistant';
            """,
            (content, language, message_id, conversation_id),
        )
        if cursor.rowcount == 0:
            return None
        conn.execute(
            "UPDATE chat_conversations SET updated_at = datetime('now') WHERE id = ?;",
            (conversation_id,),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM chat_messages WHERE id = ?;", (message_id,)
        ).fetchone()
    return _row_to_message_dict(row) if row else None


def set_chat_message_saved(
    message_id: int,
    is_saved: bool | None = None,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Toggle or set the saved flag for a chat message."""
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM chat_messages WHERE id = ?;", (message_id,)
        ).fetchone()
        if not row:
            return None
        next_val = (0 if row["is_saved"] else 1) if is_saved is None else (1 if is_saved else 0)
        conn.execute(
            "UPDATE chat_messages SET is_saved = ? WHERE id = ?;",
            (next_val, message_id),
        )
        conn.commit()
        updated = conn.execute(
            "SELECT * FROM chat_messages WHERE id = ?;", (message_id,)
        ).fetchone()
    return _row_to_message_dict(updated) if updated else None


def _row_to_document_dict(
    row: sqlite3.Row,
    qa_list: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    return {
        "id": row["id"],
        "file_name": row["file_name"],
        "file_type": row["file_type"],
        "mime_type": row["mime_type"],
        "file_size_bytes": row["file_size_bytes"],
        "content_hash": row["content_hash"],
        "language": row["language"],
        "extracted_text_preview": row["extracted_text_preview"],
        "chunk_count": row["chunk_count"],
        "short_summary": row["short_summary"],
        "detailed_summary": row["detailed_summary"],
        "key_points": _decode_json_list(row["key_points"]),
        "important_names_and_dates": _decode_json_list(row["important_names_and_dates"]),
        "suggested_questions": _decode_json_list(row["suggested_questions"]),
        "is_saved": bool(row["is_saved"]),
        "created_at": row["created_at"],
        "qa_history": qa_list if qa_list is not None else [],
    }


def find_cached_document(
    *,
    content_hash: str,
    language: str,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Return an existing document analysis for the same hash & language to avoid duplicate AI calls."""
    with get_connection(db_path) as conn:
        row = conn.execute(
            """
            SELECT * FROM documents
            WHERE content_hash = ? AND language = ?
            ORDER BY id DESC LIMIT 1;
            """,
            (content_hash, language),
        ).fetchone()
        if not row:
            return None
        qa_rows = conn.execute(
            "SELECT id, document_id, question, answer, language, created_at FROM document_qa WHERE document_id = ? ORDER BY id ASC;",
            (row["id"],),
        ).fetchall()
        return _row_to_document_dict(row, [dict(q) for q in qa_rows])


def create_document_record(
    *,
    file_name: str,
    file_type: str,
    mime_type: str,
    file_size_bytes: int,
    content_hash: str,
    language: str,
    extracted_text_preview: str,
    chunks: list[str],
    short_summary: str,
    detailed_summary: str,
    key_points: list[str],
    important_names_and_dates: list[str],
    suggested_questions: list[str],
    is_saved: bool = False,
    db_path: Path | None = None,
) -> dict[str, Any]:
    """Persist a document analysis and its text chunks into SQLite."""
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO documents (
                file_name, file_type, mime_type, file_size_bytes,
                content_hash, language, extracted_text_preview, chunk_count,
                short_summary, detailed_summary, key_points,
                important_names_and_dates, suggested_questions, is_saved
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                file_name,
                file_type,
                mime_type,
                file_size_bytes,
                content_hash,
                language,
                extracted_text_preview,
                len(chunks),
                short_summary,
                detailed_summary,
                json.dumps(key_points, ensure_ascii=False),
                json.dumps(important_names_and_dates, ensure_ascii=False),
                json.dumps(suggested_questions, ensure_ascii=False),
                1 if is_saved else 0,
            ),
        )
        doc_id = cursor.lastrowid
        for idx, chunk in enumerate(chunks):
            conn.execute(
                "INSERT INTO document_chunks (document_id, chunk_index, content) VALUES (?, ?, ?);",
                (doc_id, idx, chunk),
            )
        conn.commit()
    doc = get_document_record(doc_id, db_path=db_path)
    assert doc is not None
    return doc


def get_document_record(
    document_id: int,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Fetch a single document record and its Q&A history."""
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM documents WHERE id = ?;", (document_id,)
        ).fetchone()
        if not row:
            return None
        qa_rows = conn.execute(
            "SELECT id, document_id, question, answer, language, created_at FROM document_qa WHERE document_id = ? ORDER BY id ASC;",
            (document_id,),
        ).fetchall()
        return _row_to_document_dict(row, [dict(q) for q in qa_rows])


def list_document_records(
    *,
    saved_only: bool = False,
    limit: int = 50,
    db_path: Path | None = None,
) -> list[dict[str, Any]]:
    """List analyzed documents ordered newest-first."""
    where_sql = "WHERE is_saved = 1" if saved_only else ""
    safe_limit = max(1, min(limit, 100))
    with get_connection(db_path) as conn:
        rows = conn.execute(
            f"SELECT * FROM documents {where_sql} ORDER BY id DESC LIMIT ?;",
            (safe_limit,),
        ).fetchall()
        results: list[dict[str, Any]] = []
        for row in rows:
            qa_rows = conn.execute(
                "SELECT id, document_id, question, answer, language, created_at FROM document_qa WHERE document_id = ? ORDER BY id ASC;",
                (row["id"],),
            ).fetchall()
            results.append(_row_to_document_dict(row, [dict(q) for q in qa_rows]))
    return results


def get_document_chunks(
    document_id: int,
    db_path: Path | None = None,
) -> list[str]:
    """Return ordered text chunks for a stored document."""
    with get_connection(db_path) as conn:
        rows = conn.execute(
            "SELECT content FROM document_chunks WHERE document_id = ? ORDER BY chunk_index ASC;",
            (document_id,),
        ).fetchall()
    return [row["content"] for row in rows]


def add_document_qa(
    *,
    document_id: int,
    question: str,
    answer: str,
    language: str,
    db_path: Path | None = None,
) -> dict[str, Any]:
    """Persist a document Q&A entry in SQLite."""
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO document_qa (document_id, question, answer, language)
            VALUES (?, ?, ?, ?);
            """,
            (document_id, question, answer, language),
        )
        qa_id = cursor.lastrowid
        conn.commit()
        row = conn.execute(
            "SELECT id, document_id, question, answer, language, created_at FROM document_qa WHERE id = ?;",
            (qa_id,),
        ).fetchone()
    return dict(row)


def set_document_saved_state(
    document_id: int,
    is_saved: bool | None = None,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Toggle or set the saved flag for a document record."""
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT is_saved FROM documents WHERE id = ?;", (document_id,)
        ).fetchone()
        if not row:
            return None
        next_val = (0 if row["is_saved"] else 1) if is_saved is None else (1 if is_saved else 0)
        conn.execute(
            "UPDATE documents SET is_saved = ? WHERE id = ?;",
            (next_val, document_id),
        )
        conn.commit()
    return get_document_record(document_id, db_path=db_path)


def delete_document_record(document_id: int, db_path: Path | None = None) -> bool:
    """Delete a document record and its cascaded chunks and Q&A."""
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            "DELETE FROM documents WHERE id = ?;", (document_id,)
        )
        conn.commit()
        return cursor.rowcount > 0


DEFAULT_PREFERENCES: dict[str, Any] = {
    "display_name": "Yogesh",
    "memory_enabled": True,
    "auto_save_scans": False,
    "voice_auto_listen": False,
    "compact_cards": False,
    "preferred_language": "auto",
}


def _row_to_memory_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "content": row["content"],
        "category": row["category"],
        "source": row["source"],
        "is_memory_active": bool(row["is_memory_active"]),
        "source_key": row["source_key"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def list_memory_notes(
    *,
    search: str = "",
    category: str | None = None,
    active_only: bool = False,
    limit: int = 100,
    db_path: Path | None = None,
) -> list[dict[str, Any]]:
    """List saved items and explicit memory notes with optional local search."""
    clauses = []
    params: list[Any] = []
    if category and category != "All":
        clauses.append("category = ?")
        params.append(category)
    if active_only:
        clauses.append("is_memory_active = 1")
    clean_search = search.strip()
    if clean_search:
        like_term = f"%{clean_search}%"
        clauses.append("(title LIKE ? OR content LIKE ? OR source LIKE ?)")
        params.extend([like_term, like_term, like_term])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(max(1, min(limit, 200)))

    with get_connection(db_path) as conn:
        rows = conn.execute(
            f"SELECT * FROM memory_notes {where_sql} ORDER BY updated_at DESC, id DESC LIMIT ?;",
            params,
        ).fetchall()
    return [_row_to_memory_dict(r) for r in rows]


def get_memory_note(
    note_id: int,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Fetch a single saved item / memory note by ID."""
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM memory_notes WHERE id = ?;", (note_id,)
        ).fetchone()
    return _row_to_memory_dict(row) if row else None


def create_memory_note(
    *,
    title: str,
    content: str,
    category: str = "Note",
    source: str = "User Note",
    is_memory_active: bool = True,
    source_key: str | None = None,
    db_path: Path | None = None,
) -> dict[str, Any]:
    """Insert a saved item or memory note while preventing duplicate source_key rows."""
    clean_title = title.strip()[:120]
    clean_content = content.strip()[:2500]
    clean_key = source_key.strip() if source_key else None

    with get_connection(db_path) as conn:
        if clean_key:
            existing = conn.execute(
                "SELECT * FROM memory_notes WHERE source_key = ?;",
                (clean_key,),
            ).fetchone()
            if existing:
                return _row_to_memory_dict(existing)

        cursor = conn.execute(
            """
            INSERT INTO memory_notes (title, content, category, source, is_memory_active, source_key)
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            (
                clean_title,
                clean_content,
                category.strip() or "Note",
                source.strip() or "User Note",
                1 if is_memory_active else 0,
                clean_key,
            ),
        )
        note_id = cursor.lastrowid
        conn.commit()
    note = get_memory_note(note_id, db_path=db_path)
    assert note is not None
    return note


def update_memory_note(
    note_id: int,
    *,
    title: str | None = None,
    content: str | None = None,
    is_memory_active: bool | None = None,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Rename or update a saved item / memory note."""
    existing = get_memory_note(note_id, db_path=db_path)
    if not existing:
        return None

    next_title = existing["title"] if title is None else title.strip()[:120]
    next_content = existing["content"] if content is None else content.strip()[:2500]
    next_active = (
        existing["is_memory_active"]
        if is_memory_active is None
        else bool(is_memory_active)
    )

    with get_connection(db_path) as conn:
        conn.execute(
            """
            UPDATE memory_notes
            SET title = ?, content = ?, is_memory_active = ?, updated_at = datetime('now')
            WHERE id = ?;
            """,
            (next_title, next_content, 1 if next_active else 0, note_id),
        )
        conn.commit()
    return get_memory_note(note_id, db_path=db_path)


def delete_memory_note(note_id: int, db_path: Path | None = None) -> bool:
    """Delete a saved item / memory note by ID."""
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            "DELETE FROM memory_notes WHERE id = ?;", (note_id,)
        )
        conn.commit()
        return cursor.rowcount > 0


def get_relevant_memory_notes(
    query: str,
    *,
    limit: int = 3,
    max_chars: int = 900,
    db_path: Path | None = None,
) -> list[dict[str, Any]]:
    """Select only relevant active memory notes using local keyword overlap (no AI call)."""
    import re

    prefs = get_all_preferences(db_path=db_path)
    if not prefs.get("memory_enabled", True):
        return []

    active_notes = list_memory_notes(active_only=True, limit=100, db_path=db_path)
    if not active_notes:
        return []

    tokens = {
        tok
        for tok in re.findall(r"[a-zA-Z0-9\u0900-\u097F]{3,}", query.lower())
        if tok not in {"what", "when", "where", "which", "about", "this", "that", "from", "with", "have", "please", "hello", "mirror"}
    }
    if not tokens:
        return []

    scored: list[tuple[int, int, dict[str, Any]]] = []
    for note in active_notes:
        haystack = f"{note['title']} {note['content']}".lower()
        score = sum(1 for tok in tokens if tok in haystack)
        if score > 0:
            scored.append((score, note["id"], note))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    selected: list[dict[str, Any]] = []
    used_chars = 0
    for _score, _id, note in scored[:limit]:
        entry_len = len(note["title"]) + len(note["content"]) + 8
        if used_chars + entry_len > max_chars and selected:
            break
        selected.append(note)
        used_chars += entry_len
    return selected


def get_all_preferences(db_path: Path | None = None) -> dict[str, Any]:
    """Return user preferences merged with defaults."""
    prefs = dict(DEFAULT_PREFERENCES)
    with get_connection(db_path) as conn:
        rows = conn.execute("SELECT key, value FROM user_preferences;").fetchall()
    for row in rows:
        key = row["key"]
        raw_val = row["value"]
        try:
            prefs[key] = json.loads(raw_val)
        except json.JSONDecodeError:
            prefs[key] = raw_val
    return prefs


def set_preferences(
    updates: dict[str, Any],
    db_path: Path | None = None,
) -> dict[str, Any]:
    """Persist allowed user preference keys into SQLite."""
    with get_connection(db_path) as conn:
        for key, val in updates.items():
            if key not in DEFAULT_PREFERENCES:
                continue
            conn.execute(
                """
                INSERT INTO user_preferences (key, value, updated_at)
                VALUES (?, ?, datetime('now'))
                ON CONFLICT(key) DO UPDATE SET
                    value = excluded.value,
                    updated_at = datetime('now');
                """,
                (key, json.dumps(val)),
            )
        conn.commit()
    return get_all_preferences(db_path=db_path)


def search_local_history(
    *,
    query: str = "",
    kind: str = "all",
    limit: int = 40,
    db_path: Path | None = None,
) -> dict[str, list[dict[str, Any]]]:
    """Search across scans, chats, documents, and saved memory locally without calling AI."""
    q = query.strip().lower()
    include_all = kind == "all"

    scans = []
    if include_all or kind == "scans":
        all_scans = list_scan_records(limit=limit, db_path=db_path)
        scans = [
            s
            for s in all_scans
            if not q
            or q in s["title"].lower()
            or q in s["what_is_in_image"].lower()
            or q in s["detailed_explanation"].lower()
        ]

    chats = []
    if include_all or kind == "chats":
        all_chats = list_chat_conversations(limit=limit, db_path=db_path)
        chats = [
            c
            for c in all_chats
            if not q
            or q in c["title"].lower()
            or any(q in m["content"].lower() for m in c["messages"])
        ]

    documents = []
    if include_all or kind == "documents":
        all_docs = list_document_records(limit=limit, db_path=db_path)
        documents = [
            d
            for d in all_docs
            if not q
            or q in d["file_name"].lower()
            or q in d["short_summary"].lower()
            or q in d["detailed_summary"].lower()
        ]

    saved = []
    if include_all or kind == "saved":
        saved = list_memory_notes(search=q, limit=limit, db_path=db_path)

    return {
        "scans": scans,
        "chats": chats,
        "documents": documents,
        "saved": saved,
    }


def clear_history_scope(scope: str, db_path: Path | None = None) -> dict[str, Any]:
    """Clear selected SQLite history tables safely."""
    valid = {"scans", "chats", "documents", "memory", "all"}
    if scope not in valid:
        raise ValueError(f"Invalid scope '{scope}'.")

    with get_connection(db_path) as conn:
        if scope in ("scans", "all"):
            conn.execute("DELETE FROM scan_history;")
        if scope in ("chats", "all"):
            conn.execute("DELETE FROM chat_conversations;")
        if scope in ("documents", "all"):
            conn.execute("DELETE FROM documents;")
        if scope in ("memory", "all"):
            conn.execute("DELETE FROM memory_notes;")
        conn.commit()
    return {"cleared": scope}
