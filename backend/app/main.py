"""FastAPI application entrypoint for MIRROR AI."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import init_db
from app.routes.health import router as health_router
from app.routes.vision import router as vision_router
from app.routes.chat import router as chat_router
from app.routes.documents import router as documents_router
from app.routes.memory import router as memory_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize required resources on startup."""
    init_db()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    docs_url="/docs" if settings.app_env != "production" else None,
    redoc_url=None,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials="*" not in settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(vision_router)
app.include_router(chat_router)
app.include_router(documents_router)
app.include_router(memory_router)


@app.get("/")
def root() -> dict[str, str]:
    """Return basic service metadata."""
    return {
        "service": settings.app_name,
        "version": settings.app_version,
        "health": "/health",
    }
