"""Lưu trữ cấu trúc câu (bảng ai_sentence_patterns)."""

from __future__ import annotations

from typing import Any

from app.core.database import get_mysql_connection

_COLUMNS = (
    "id, pattern, title, explanation, example_zh, example_pinyin, example_vi, "
    "course_id, course_title, lesson_id, lesson_title, enabled, created_by, "
    "created_by_role, training_record_id, training_version, created_at, updated_at"
)
_EDITABLE = (
    "pattern",
    "title",
    "explanation",
    "example_zh",
    "example_pinyin",
    "example_vi",
    "course_id",
    "course_title",
    "lesson_id",
    "lesson_title",
    "enabled",
)


def _normalize(row: dict[str, Any] | None) -> dict[str, Any] | None:
    if row is not None:
        row["enabled"] = bool(row["enabled"])
    return row


def list_sentence_patterns(
    *,
    course_id: str | None = None,
    lesson_id: str | None = None,
    enabled_only: bool = False,
) -> list[dict[str, Any]]:
    conditions: list[str] = []
    params: list[Any] = []
    if course_id is not None:
        conditions.append("course_id = %s")
        params.append(course_id)
    if lesson_id is not None:
        conditions.append("lesson_id = %s")
        params.append(lesson_id)
    if enabled_only:
        conditions.append("enabled = 1")
    where = f" WHERE {' AND '.join(conditions)}" if conditions else ""

    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                f"SELECT {_COLUMNS} FROM ai_sentence_patterns{where} ORDER BY id DESC",
                tuple(params),
            )
            return [_normalize(row) for row in cursor.fetchall()]
        finally:
            cursor.close()
    finally:
        connection.close()


def get_enabled_sentence_patterns() -> list[dict[str, Any]]:
    return list_sentence_patterns(enabled_only=True)


def get_sentence_pattern(pattern_id: int) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                f"SELECT {_COLUMNS} FROM ai_sentence_patterns WHERE id = %s",
                (pattern_id,),
            )
            return _normalize(cursor.fetchone())
        finally:
            cursor.close()
    finally:
        connection.close()


def create_sentence_pattern(
    data: dict[str, Any],
    *,
    created_by: str,
    created_by_role: str,
) -> dict[str, Any]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            columns = [*_EDITABLE, "created_by", "created_by_role"]
            cursor.execute(
                f"INSERT INTO ai_sentence_patterns ({', '.join(columns)}) "
                f"VALUES ({', '.join(['%s'] * len(columns))})",
                (*(data.get(column) for column in _EDITABLE), created_by, created_by_role),
            )
            pattern_id = cursor.lastrowid
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()
    created = get_sentence_pattern(pattern_id)
    if created is None:
        raise RuntimeError("Created sentence pattern could not be read back")
    return created


def update_sentence_pattern(pattern_id: int, data: dict[str, Any]) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                f"UPDATE ai_sentence_patterns SET {', '.join(f'{c} = %s' for c in _EDITABLE)} "
                "WHERE id = %s",
                (*(data.get(column) for column in _EDITABLE), pattern_id),
            )
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()
    return get_sentence_pattern(pattern_id)


def set_sentence_pattern_training_record(
    pattern_id: int,
    record_id: str,
    version: str,
) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                "UPDATE ai_sentence_patterns SET training_record_id = %s, training_version = %s "
                "WHERE id = %s",
                (record_id, version, pattern_id),
            )
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()
    return get_sentence_pattern(pattern_id)


def delete_sentence_pattern(pattern_id: int) -> bool:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute("DELETE FROM ai_sentence_patterns WHERE id = %s", (pattern_id,))
            deleted = cursor.rowcount > 0
            connection.commit()
            return deleted
        finally:
            cursor.close()
    finally:
        connection.close()
