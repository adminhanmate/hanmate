"""Màn "Luyện đặt câu": dịch câu tiếng Việt / kiểm tra, sửa câu tiếng Trung."""

import logging

import mysql.connector
from fastapi import APIRouter, Depends
from starlette.concurrency import run_in_threadpool

from app.core.auth import require_user
from app.core.database import DatabaseConfigurationError
from app.schemas.learner import SentencePracticeRequest, SentencePracticeResponse
from app.repositories.sentence_patterns import get_enabled_sentence_patterns
from app.services.llm.conversation_model import LocalPracticeModel
from app.services.learning.sentence_practice import practice_sentence

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/sentence-practice", tags=["sentence-practice"])


def _patterns() -> list[dict]:
    """Cấu trúc câu admin đang bật; lỗi DB thì phân tích tự động theo từ loại."""
    try:
        return get_enabled_sentence_patterns()
    except (DatabaseConfigurationError, mysql.connector.Error):
        logger.warning("Could not load sentence patterns for practice", exc_info=True)
        return []


def _run(text: str) -> dict:
    return practice_sentence(text, LocalPracticeModel(), _patterns())


@router.post("", response_model=SentencePracticeResponse)
async def practice_sentence_endpoint(
    payload: SentencePracticeRequest,
    _current_user: dict = Depends(require_user),
):
    return await run_in_threadpool(_run, payload.text)
