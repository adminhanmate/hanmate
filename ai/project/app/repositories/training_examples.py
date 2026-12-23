"""Lưu trữ câu trả lời huấn luyện do admin quản lý (bảng ai_training_examples)."""

from __future__ import annotations

from typing import Any

from app.core.database import get_mysql_connection

_COLUMNS = (
    "id, question, answer_zh, answer_pinyin, answer_vi, enabled, "
    "sort_order, created_at, updated_at"
)


def list_ai_training_examples(enabled_only: bool = False) -> list[dict[str, Any]]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            query = f"SELECT {_COLUMNS} FROM ai_training_examples"
            if enabled_only:
                query += " WHERE enabled = 1"
            query += " ORDER BY sort_order ASC, id ASC"
            cursor.execute(query)
            return cursor.fetchall()
        finally:
            cursor.close()
    finally:
        connection.close()


def get_enabled_training_examples() -> list[dict[str, Any]]:
    return list_ai_training_examples(enabled_only=True)


def get_ai_training_example(example_id: int) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                f"SELECT {_COLUMNS} FROM ai_training_examples WHERE id = %s",
                (example_id,),
            )
            return cursor.fetchone()
        finally:
            cursor.close()
    finally:
        connection.close()


def create_ai_training_example(data: dict[str, Any]) -> dict[str, Any]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                INSERT INTO ai_training_examples
                    (question, answer_zh, answer_pinyin, answer_vi, enabled, sort_order)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    data["question"],
                    data["answer_zh"],
                    data["answer_pinyin"],
                    data["answer_vi"],
                    1 if data.get("enabled", True) else 0,
                    data.get("sort_order", 0),
                ),
            )
            example_id = cursor.lastrowid
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()
    result = get_ai_training_example(example_id)
    if result is None:
        raise RuntimeError("AI training example could not be loaded")
    return result


def update_ai_training_example(
    example_id: int, data: dict[str, Any]
) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                UPDATE ai_training_examples
                SET question = %s, answer_zh = %s, answer_pinyin = %s,
                    answer_vi = %s, enabled = %s, sort_order = %s
                WHERE id = %s
                """,
                (
                    data["question"],
                    data["answer_zh"],
                    data["answer_pinyin"],
                    data["answer_vi"],
                    1 if data.get("enabled", True) else 0,
                    data.get("sort_order", 0),
                    example_id,
                ),
            )
            changed = cursor.rowcount
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()
    if changed == 0 and get_ai_training_example(example_id) is None:
        return None
    return get_ai_training_example(example_id)


def delete_ai_training_example(example_id: int) -> bool:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                "DELETE FROM ai_training_examples WHERE id = %s", (example_id,)
            )
            deleted = cursor.rowcount > 0
            connection.commit()
            return deleted
        finally:
            cursor.close()
    finally:
        connection.close()
