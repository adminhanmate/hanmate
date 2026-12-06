
from datetime import datetime
import logging

import mysql.connector
from fastapi import FastAPI, HTTPException

from .database import DatabaseConfigurationError, check_mysql_connection

logger = logging.getLogger(__name__)

app = FastAPI(
    title="HanMate AI Service",
    description="AI service for Chinese learning platform",
    version="1.0.0"
)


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
        "python": "3.11.9"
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

    return {
        "pytorch": torch.__version__,
        "cuda_available": torch.cuda.is_available(),
        "gpu": (
            torch.cuda.get_device_name(0)
            if torch.cuda.is_available()
            else None
        )
    }

