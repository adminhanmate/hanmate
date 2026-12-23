"""Lưu điểm chấm tay theo rubric cho kết quả đánh giá (bảng 008)."""

from __future__ import annotations

from typing import Any

from app.core.database import get_mysql_connection

SCORE_FIELDS = (
    "grammar_correctness",
    "semantic_correctness",
    "context_fit",
    "naturalness",
    "usefulness",
    "grounding",
)

_COLUMNS = (
    "id, record_id, model, grammar_correctness, semantic_correctness, "
    "context_fit, naturalness, usefulness, grounding, scored_by, "
    "created_at, updated_at"
)


def list_evaluation_human_scores() -> list[dict[str, Any]]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                f"SELECT {_COLUMNS} FROM ai_evaluation_human_scores ORDER BY record_id, model"
            )
            return cursor.fetchall()
        finally:
            cursor.close()
    finally:
        connection.close()


def upsert_evaluation_human_score(
    record_id: str,
    model: str,
    scores: dict[str, Any],
    scored_by: str | None,
) -> dict[str, Any]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                INSERT INTO ai_evaluation_human_scores
                    (record_id, model, grammar_correctness, semantic_correctness,
                     context_fit, naturalness, usefulness, grounding, scored_by)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    grammar_correctness = VALUES(grammar_correctness),
                    semantic_correctness = VALUES(semantic_correctness),
                    context_fit = VALUES(context_fit),
                    naturalness = VALUES(naturalness),
                    usefulness = VALUES(usefulness),
                    grounding = VALUES(grounding),
                    scored_by = VALUES(scored_by)
                """,
                (
                    record_id,
                    model,
                    *[scores.get(field) for field in SCORE_FIELDS],
                    scored_by,
                ),
            )
            score_id = cursor.lastrowid
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()

    # Đọc lại bản ghi đầy đủ để trả về (kể cả khi là UPDATE của dòng cũ).
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                f"SELECT {_COLUMNS} FROM ai_evaluation_human_scores WHERE id = %s"
                if score_id
                else f"SELECT {_COLUMNS} FROM ai_evaluation_human_scores WHERE record_id = %s AND model = %s",
                (score_id,) if score_id else (record_id, model),
            )
            result = cursor.fetchone()
        finally:
            cursor.close()
    finally:
        connection.close()
    if result is None:
        raise RuntimeError("Evaluation human score could not be loaded")
    return result
