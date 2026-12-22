"""Tự áp dụng các migration SQL còn thiếu khi dịch vụ khởi động.

Các file `sql/00*.sql` đều dùng CREATE TABLE IF NOT EXISTS / INSERT IGNORE
nên chạy lại an toàn. Tài khoản ứng dụng ở máy local chỉ có quyền CRUD
(theo scripts/setup_mysql.py) sẽ không tạo được bảng mới — trường hợp đó
được ghi log và bỏ qua; ở Docker, tài khoản của database có đủ quyền DDL
nên các bảng mới (ví dụ ai_training_examples) được tạo tự động.
"""

from __future__ import annotations

import logging
from pathlib import Path

from .database import get_mysql_connection

logger = logging.getLogger(__name__)

SQL_DIR = Path(__file__).resolve().parents[1] / "sql"


def _statements(sql_text: str) -> list[str]:
    statements: list[str] = []
    for chunk in sql_text.split(";"):
        lines = [
            line for line in chunk.splitlines()
            if not line.strip().startswith("--")
        ]
        statement = "\n".join(lines).strip()
        if not statement or statement.upper().startswith("USE "):
            continue
        statements.append(statement)
    return statements


def run_pending_migrations(sql_dir: Path | None = None) -> list[str]:
    directory = sql_dir or SQL_DIR
    files = sorted(
        path for path in directory.glob("[0-9]*.sql") if not path.name.startswith("000")
    )
    if not files:
        return []

    applied: list[str] = []
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            for path in files:
                try:
                    for statement in _statements(path.read_text(encoding="utf-8")):
                        cursor.execute(statement)
                    connection.commit()
                    applied.append(path.name)
                except Exception:
                    connection.rollback()
                    logger.warning(
                        "Migration skipped (thiếu quyền DDL?): %s", path.name, exc_info=True
                    )
        finally:
            cursor.close()
    finally:
        connection.close()
    if applied:
        logger.info("AI migrations applied/skipped-ok: %s", ", ".join(applied))
    return applied
