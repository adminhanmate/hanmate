"""API cấu trúc câu: admin/giáo viên thêm theo khóa học (lớp) và bài học.

- Giáo viên và admin đều xem/thêm được; giáo viên chỉ sửa/xóa cấu trúc do mình tạo.
- Chỉ admin đưa câu ví dụ vào bộ dữ liệu fine-tune (giống quyền sửa dataset hiện có).
"""

from __future__ import annotations

from pathlib import Path
from typing import NoReturn

import mysql.connector
from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..admin_auth import require_admin, require_teacher_or_admin
from ..database import DatabaseConfigurationError
from ..sentence_pattern_repositories import (
    create_sentence_pattern,
    delete_sentence_pattern,
    get_enabled_sentence_patterns,
    get_sentence_pattern,
    list_sentence_patterns,
    set_sentence_pattern_training_record,
    update_sentence_pattern,
)
from ..sentence_pattern_schemas import (
    SentenceAnalyzePayload,
    SentenceAnalyzeResponse,
    SentencePatternListResponse,
    SentencePatternPayload,
    SentencePatternResponse,
)
from ..services.dataset_admin import (
    create_dataset_record,
    list_dataset_versions,
    update_dataset_record,
)
from ..services.sentence_patterns import (
    PatternError,
    analyze_sentence,
    parse_pattern,
    training_record_payload,
)

DATASETS_DIR = Path(__file__).resolve().parents[2] / "datasets"

router = APIRouter(prefix="/api/v1/sentence-patterns", tags=["sentence-patterns"])


def _database_error(exc: Exception) -> NoReturn:
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="AI MySQL database is unavailable",
    ) from exc


def _role(claims: dict) -> str:
    return "ADMIN" if "ADMIN" in claims["roles"] else "TEACHER"


def _load_owned(pattern_id: int, claims: dict) -> dict:
    try:
        pattern = get_sentence_pattern(pattern_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _database_error(exc)
    if pattern is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sentence pattern not found")
    if _role(claims) != "ADMIN" and pattern["created_by"] != claims["sub"]:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Giáo viên chỉ sửa hoặc xóa được cấu trúc câu do mình tạo.",
        )
    return pattern


@router.get("", response_model=SentencePatternListResponse)
def list_sentence_patterns_endpoint(
    course_id: str | None = Query(None, max_length=64),
    lesson_id: str | None = Query(None, max_length=64),
    _claims: dict = Depends(require_teacher_or_admin),
) -> SentencePatternListResponse:
    try:
        items = list_sentence_patterns(course_id=course_id, lesson_id=lesson_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _database_error(exc)
    return SentencePatternListResponse(items=items)


@router.post("", response_model=SentencePatternResponse, status_code=status.HTTP_201_CREATED)
def create_sentence_pattern_endpoint(
    payload: SentencePatternPayload,
    claims: dict = Depends(require_teacher_or_admin),
) -> SentencePatternResponse:
    try:
        created = create_sentence_pattern(
            payload.model_dump(),
            created_by=claims["sub"],
            created_by_role=_role(claims),
        )
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _database_error(exc)
    return SentencePatternResponse(**created)


@router.put("/{pattern_id}", response_model=SentencePatternResponse)
def update_sentence_pattern_endpoint(
    pattern_id: int,
    payload: SentencePatternPayload,
    claims: dict = Depends(require_teacher_or_admin),
) -> SentencePatternResponse:
    _load_owned(pattern_id, claims)
    try:
        updated = update_sentence_pattern(pattern_id, payload.model_dump())
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _database_error(exc)
    if updated is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sentence pattern not found")
    return SentencePatternResponse(**updated)


@router.delete("/{pattern_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_sentence_pattern_endpoint(
    pattern_id: int,
    claims: dict = Depends(require_teacher_or_admin),
) -> None:
    _load_owned(pattern_id, claims)
    try:
        delete_sentence_pattern(pattern_id)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _database_error(exc)


@router.post("/analyze", response_model=SentenceAnalyzeResponse)
def analyze_sentence_endpoint(
    payload: SentenceAnalyzePayload,
    _claims: dict = Depends(require_teacher_or_admin),
) -> SentenceAnalyzeResponse:
    """Thử tách câu: theo một mẫu đang nhập (chưa lưu) hoặc theo các mẫu đang bật."""
    if payload.pattern:
        # Mẫu đang nhập sai cú pháp → báo lỗi rõ ràng thay vì "không khớp".
        try:
            parse_pattern(payload.pattern)
        except PatternError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc),
            ) from exc
        patterns = [{"id": None, "pattern": payload.pattern, "title": "", "explanation": ""}]
    else:
        try:
            patterns = get_enabled_sentence_patterns()
        except (DatabaseConfigurationError, mysql.connector.Error) as exc:
            _database_error(exc)
    return SentenceAnalyzeResponse(structure=analyze_sentence(payload.text, patterns))


@router.post("/{pattern_id}/training-record", response_model=SentencePatternResponse)
def export_training_record_endpoint(
    pattern_id: int,
    _claims: dict = Depends(require_admin),
) -> SentencePatternResponse:
    """Đưa câu ví dụ vào bộ dữ liệu fine-tune mới nhất (thêm mới hoặc cập nhật bản đã đưa)."""
    pattern = _load_owned(pattern_id, _claims)
    try:
        record = training_record_payload(pattern)
    except PatternError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc

    versions = list_dataset_versions(DATASETS_DIR)
    if not versions:
        raise HTTPException(status.HTTP_409_CONFLICT, "Chưa có bộ dữ liệu huấn luyện nào.")
    try:
        if pattern.get("training_record_id") and pattern.get("training_version") in versions:
            version = pattern["training_version"]
            try:
                saved = update_dataset_record(
                    DATASETS_DIR, version, pattern["training_record_id"], record,
                )
            except KeyError:
                # Bản ghi cũ đã bị xóa khỏi dataset: thêm lại.
                saved = create_dataset_record(DATASETS_DIR, version, record)
        else:
            version = versions[-1]
            saved = create_dataset_record(DATASETS_DIR, version, record)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc

    try:
        updated = set_sentence_pattern_training_record(pattern_id, saved["id"], version)
    except (DatabaseConfigurationError, mysql.connector.Error) as exc:
        _database_error(exc)
    return SentencePatternResponse(**updated)
