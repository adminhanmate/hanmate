
from contextlib import asynccontextmanager
from datetime import datetime
import logging
import os
import platform
import threading

import mysql.connector
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.core.database import DatabaseConfigurationError, check_mysql_connection
from app.api.admin_ai import router as admin_ai_router
from app.api.conversations import router as conversations_router
from app.api.practice import router as practice_router
from app.api.sentence_patterns import router as sentence_patterns_router
from app.api.tts import admin_router as admin_tts_router
from app.api.tts import router as tts_router
from app.services.llm.conversation_model import AIModelError, model_status, warmup_model
from app.core.auth import require_user
from app.services.speech.speech_recognition import (
    SpeechRecognitionError,
    speech_model_status,
    warmup_speech_model,
)

logger = logging.getLogger(__name__)
allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "AI_CORS_ORIGINS",
        (
            "http://localhost:5174,http://127.0.0.1:5174,"
            "http://localhost:5173,http://127.0.0.1:5173,"
            "https://hanmate.pages.dev"
        ),
    ).split(",")
    if origin.strip()
]

@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        from app.core.migrations import run_pending_migrations

        run_pending_migrations()
    except Exception:
        logger.warning("AI startup migrations failed; continuing", exc_info=True)
    if os.getenv("AI_PRELOAD_MODELS", "").strip().lower() in {"1", "true", "yes"}:
        from app.services.preload import warmup_all_models

        threading.Thread(
            target=warmup_all_models, daemon=True, name="model-preload"
        ).start()
    yield


_is_production = os.getenv("AI_ENV", "").strip().lower() == "production"

app = FastAPI(
    title="HanMate AI Service",
    description="AI service for Chinese learning platform",
    version="1.0.0",
    lifespan=lifespan,
    # Interactive API docs disclose the full route/schema surface; only
    # serve them outside production.
    docs_url=None if _is_production else "/docs",
    redoc_url=None if _is_production else "/redoc",
    openapi_url=None if _is_production else "/openapi.json",
)


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(admin_ai_router)
app.include_router(admin_tts_router)
app.include_router(conversations_router)
app.include_router(practice_router)
app.include_router(sentence_patterns_router)
app.include_router(tts_router)


@app.get("/")
def home():
    return {
        "application": "HanMate AI Service",
        "status": "running",
        "message": "Welcome to HanMate AI",
        "timestamp": datetime.now().isoformat()
    }


@app.get("/api/health")
def health():
    return {
        "status": "healthy",
        "service": "hanmate-ai",
        "python": platform.python_version(),
    }


@app.get("/api/health/database")
def database_health():
    try:
        check_mysql_connection()
    except DatabaseConfigurationError as exc:
        raise HTTPException(
            status_code=503,
            detail="AI MySQL database is not configured",
        ) from exc
    except mysql.connector.Error as exc:
        logger.exception("AI MySQL health check failed")
        raise HTTPException(
            status_code=503,
            detail="AI MySQL database is unavailable",
        ) from exc

    return {
        "status": "healthy",
        "service": "hanmate-ai",
        "database": "mysql",
    }


@app.get("/api/gpu")
def gpu_status():
    import torch
    import onnxruntime as ort

    providers = ort.get_available_providers()
    cuda_available = torch.cuda.is_available()
    return {
        "pytorch": torch.__version__,
        "onnxruntime": ort.__version__,
        "onnxruntime_providers": providers,
        "cuda_execution_provider_available": (
            "CUDAExecutionProvider" in providers
        ),
        "cuda_available": cuda_available,
        "gpu": (
            torch.cuda.get_device_name(0)
            if cuda_available
            else None
        ),
    }


@app.get("/api/health/models")
def model_health():
    return {
        **model_status(),
        **speech_model_status(),
    }


@app.post("/api/health/warmup")
def warmup_text_model(
    _current_user: dict = Depends(require_user),
):
    try:
        return warmup_model()
    except AIModelError as exc:
        logger.exception("AI text model warm-up failed")
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc


@app.post("/api/health/warmup/speech")
def warmup_speech_recognition(
    _current_user: dict = Depends(require_user),
):
    try:
        return warmup_speech_model()
    except SpeechRecognitionError as exc:
        logger.exception("Local speech model warm-up failed")
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc

