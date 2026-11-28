"""Simple sliding-window in-memory rate limiter for cost control."""

import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from app.config import settings


class SlidingWindowRateLimiter:
    """Thread-safe per-key sliding-window request rate limiter."""

    def __init__(self, window_seconds: int = 60) -> None:
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, max_requests: int) -> None:
        """Raise HTTP 429 if key exceeds max_requests within the window."""
        now = time.monotonic()
        cutoff = now - self.window_seconds

        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_requests:
                retry_after = max(1, int(self.window_seconds - (now - bucket[0])))
                raise HTTPException(
                    status_code=429,
                    detail={
                        "error": "rate_limit_exceeded",
                        "message": f"Too many AI vision requests. Please wait {retry_after}s before trying again.",
                        "retry_after_seconds": retry_after,
                    },
                )

            bucket.append(now)

    def reset(self) -> None:
        """Clear all recorded request timestamps (useful in unit tests)."""
        with self._lock:
            self._hits.clear()


vision_rate_limiter = SlidingWindowRateLimiter(window_seconds=60)
chat_rate_limiter = SlidingWindowRateLimiter(window_seconds=60)
document_rate_limiter = SlidingWindowRateLimiter(window_seconds=60)


def enforce_vision_rate_limit(request: Request) -> None:
    """FastAPI dependency enforcing per-client Vision API rate limits."""
    client_ip = request.client.host if request.client else "unknown"
    vision_rate_limiter.check(
        key=f"vision:{client_ip}",
        max_requests=settings.vision_rate_limit_per_minute,
    )


def enforce_chat_rate_limit(request: Request) -> None:
    """FastAPI dependency enforcing per-client Chat API rate limits."""
    client_ip = request.client.host if request.client else "unknown"
    chat_rate_limiter.check(
        key=f"chat:{client_ip}",
        max_requests=settings.chat_rate_limit_per_minute,
    )


def enforce_document_rate_limit(request: Request) -> None:
    """FastAPI dependency enforcing per-client Document Intelligence rate limits."""
    client_ip = request.client.host if request.client else "unknown"
    document_rate_limiter.check(
        key=f"document:{client_ip}",
        max_requests=settings.document_rate_limit_per_minute,
    )
