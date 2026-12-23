import hashlib
import json
from typing import Any

import mysql.connector

from app.schemas.admin import (
    AIProhibitedTermsPayload,
    EvaluationCasePayload,
    KnowledgeDocumentPayload,
)
from app.core.database import get_mysql_connection
from app.services.llm.moderation import normalize_moderation_text
from app.services.llm.knowledge_base import split_document_content


def get_ai_prohibited_terms() -> list[str]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT term
                FROM ai_prohibited_terms
                ORDER BY sort_order ASC
                """
            )
            return [row["term"] for row in cursor.fetchall()]
        finally:
            cursor.close()
    finally:
        connection.close()


def replace_ai_prohibited_terms(
    data: AIProhibitedTermsPayload,
) -> dict[str, Any]:
    connection = get_mysql_connection()
    committed = False
    try:
        cursor = connection.cursor()
        try:
            cursor.execute("DELETE FROM ai_prohibited_terms")
            for sort_order, term in enumerate(data.terms):
                cursor.execute(
                    """
                    INSERT INTO ai_prohibited_terms
                        (term, normalized_term, sort_order)
                    VALUES (%s, %s, %s)
                    """,
                    (term, normalize_moderation_text(term), sort_order),
                )
            connection.commit()
            committed = True
        finally:
            if not committed:
                connection.rollback()
            cursor.close()
    finally:
        connection.close()

    return {"terms": get_ai_prohibited_terms()}


def get_ai_runtime_instructions() -> str:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT instruction_text
                FROM ai_runtime_instructions
                WHERE id = 1
                """
            )
            result = cursor.fetchone()
            return result["instruction_text"] if result else ""
        finally:
            cursor.close()
    finally:
        connection.close()


def update_ai_runtime_instructions(content: str) -> dict[str, Any]:
    connection = get_mysql_connection()
    committed = False
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                INSERT INTO ai_runtime_instructions (id, instruction_text)
                VALUES (1, %s)
                ON DUPLICATE KEY UPDATE instruction_text = %s
                """,
                (content, content),
            )
            cursor.execute(
                """
                SELECT instruction_text AS content, updated_at
                FROM ai_runtime_instructions
                WHERE id = 1
                """
            )
            result = cursor.fetchone()
            if result is None:
                raise RuntimeError("AI runtime instructions could not be loaded")
            connection.commit()
            committed = True
            return result
        finally:
            if not committed:
                connection.rollback()
            cursor.close()
    finally:
        connection.close()


def _dataset_split(metadata: Any) -> str:
    if isinstance(metadata, str):
        metadata = json.loads(metadata)
    if isinstance(metadata, dict):
        split = metadata.get("dataset_split")
        if split in {"train", "validation", "test"}:
            return split
    return "train"


def list_knowledge_documents(
    limit: int,
    offset: int,
) -> list[dict[str, Any]]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT d.id, d.source_name, d.source_uri, d.license, d.topic,
                       d.language, d.content_hash, d.version, d.status,
                       d.metadata, d.created_at, COUNT(c.id) AS chunk_count
                FROM ai_knowledge_documents d
                LEFT JOIN ai_knowledge_chunks c ON c.document_id = d.id
                GROUP BY d.id
                ORDER BY d.created_at DESC, d.id DESC
                LIMIT %s OFFSET %s
                """,
                (limit, offset),
            )
            documents = cursor.fetchall()
            for document in documents:
                document["dataset_split"] = _dataset_split(
                    document.pop("metadata", None)
                )
            return documents
        finally:
            cursor.close()
    finally:
        connection.close()


def get_knowledge_document(document_id: int) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id, source_name, source_uri, license, topic, language,
                       content_hash, version, status, metadata, created_at
                FROM ai_knowledge_documents
                WHERE id = %s
                """,
                (document_id,),
            )
            document = cursor.fetchone()
            if document is None:
                return None

            cursor.execute(
                """
                SELECT chunk_no, content
                FROM ai_knowledge_chunks
                WHERE document_id = %s
                ORDER BY chunk_no
                """,
                (document_id,),
            )
            chunks = cursor.fetchall()
            document["content"] = "\n\n".join(
                chunk["content"] for chunk in chunks
            )
            document["chunk_count"] = len(chunks)
            document["dataset_split"] = _dataset_split(
                document.pop("metadata", None)
            )
            return document
        finally:
            cursor.close()
    finally:
        connection.close()


def _insert_chunks(
    cursor: mysql.connector.cursor.MySQLCursor,
    document_id: int,
    content: str,
) -> int:
    chunks = split_document_content(content)
    if chunks:
        cursor.executemany(
            """
            INSERT INTO ai_knowledge_chunks
                (document_id, chunk_no, content)
            VALUES (%s, %s, %s)
            """,
            [
                (document_id, chunk_number, chunk)
                for chunk_number, chunk in enumerate(chunks, start=1)
            ],
        )
    return len(chunks)


def _knowledge_document_detail(
    document_id: int,
    data: KnowledgeDocumentPayload,
    content_hash: str,
    version: int,
    created_at: Any,
    chunk_count: int,
) -> dict[str, Any]:
    return {
        "id": document_id,
        "source_name": data.source_name,
        "source_uri": data.source_uri,
        "license": data.license,
        "topic": data.topic,
        "language": data.language,
        "dataset_split": data.dataset_split,
        "content_hash": content_hash,
        "version": version,
        "status": data.status,
        "chunk_count": chunk_count,
        "created_at": created_at,
        "content": data.content,
    }


def create_knowledge_document(
    data: KnowledgeDocumentPayload,
) -> dict[str, Any]:
    content_hash = hashlib.sha256(data.content.encode("utf-8")).hexdigest()
    metadata = json.dumps({"dataset_split": data.dataset_split})
    connection = get_mysql_connection()
    committed = False
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                INSERT INTO ai_knowledge_documents
                    (source_name, source_uri, license, topic, language,
                     content_hash, version, status, metadata)
                VALUES (%s, %s, %s, %s, %s, %s, 1, %s, %s)
                """,
                (
                    data.source_name,
                    data.source_uri,
                    data.license,
                    data.topic,
                    data.language,
                    content_hash,
                    data.status,
                    metadata,
                ),
            )
            document_id = cursor.lastrowid
            chunk_count = _insert_chunks(cursor, document_id, data.content)
            cursor.execute(
                "SELECT created_at FROM ai_knowledge_documents WHERE id = %s",
                (document_id,),
            )
            created_at = cursor.fetchone()[0]
            connection.commit()
            committed = True
        finally:
            if not committed:
                connection.rollback()
            cursor.close()
    finally:
        connection.close()

    return _knowledge_document_detail(
        document_id,
        data,
        content_hash,
        1,
        created_at,
        chunk_count,
    )


def update_knowledge_document(
    document_id: int,
    data: KnowledgeDocumentPayload,
) -> dict[str, Any] | None:
    content_hash = hashlib.sha256(data.content.encode("utf-8")).hexdigest()
    metadata = json.dumps({"dataset_split": data.dataset_split})
    connection = get_mysql_connection()
    committed = False
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT version, created_at
                FROM ai_knowledge_documents
                WHERE id = %s
                FOR UPDATE
                """,
                (document_id,),
            )
            current = cursor.fetchone()
            if current is None:
                return None

            version = current["version"] + 1
            cursor.execute(
                """
                UPDATE ai_knowledge_documents
                SET source_name = %s, source_uri = %s, license = %s,
                    topic = %s, language = %s, content_hash = %s,
                    version = %s, status = %s, metadata = %s
                WHERE id = %s
                """,
                (
                    data.source_name,
                    data.source_uri,
                    data.license,
                    data.topic,
                    data.language,
                    content_hash,
                    version,
                    data.status,
                    metadata,
                    document_id,
                ),
            )
            cursor.execute(
                "DELETE FROM ai_knowledge_chunks WHERE document_id = %s",
                (document_id,),
            )
            chunk_count = _insert_chunks(cursor, document_id, data.content)
            connection.commit()
            committed = True
        finally:
            if not committed:
                connection.rollback()
            cursor.close()
    finally:
        connection.close()
    return _knowledge_document_detail(
        document_id,
        data,
        content_hash,
        version,
        current["created_at"],
        chunk_count,
    )


def delete_knowledge_document(document_id: int) -> bool:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                "DELETE FROM ai_knowledge_documents WHERE id = %s",
                (document_id,),
            )
            deleted = cursor.rowcount > 0
            connection.commit()
            return deleted
        finally:
            cursor.close()
    finally:
        connection.close()


def list_evaluation_cases(
    limit: int,
    offset: int,
) -> list[dict[str, Any]]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id, name, category, input_text, expected_answer, rubric,
                       dataset_split, source_name, source_uri, license,
                       enabled, created_at, updated_at
                FROM ai_evaluation_cases
                ORDER BY created_at DESC, id DESC
                LIMIT %s OFFSET %s
                """,
                (limit, offset),
            )
            return cursor.fetchall()
        finally:
            cursor.close()
    finally:
        connection.close()


def create_evaluation_case(
    data: EvaluationCasePayload,
) -> dict[str, Any]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                INSERT INTO ai_evaluation_cases
                    (name, category, input_text, expected_answer, rubric,
                     dataset_split, source_name, source_uri, license, enabled)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    data.name,
                    data.category,
                    data.input_text,
                    data.expected_answer,
                    data.rubric,
                    data.dataset_split,
                    data.source_name,
                    data.source_uri,
                    data.license,
                    data.enabled,
                ),
            )
            case_id = cursor.lastrowid
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()
    case = get_evaluation_case(case_id)
    if case is None:
        raise RuntimeError("Created AI evaluation case could not be loaded")
    return case


def get_evaluation_case(case_id: int) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id, name, category, input_text, expected_answer, rubric,
                       dataset_split, source_name, source_uri, license,
                       enabled, created_at, updated_at
                FROM ai_evaluation_cases
                WHERE id = %s
                """,
                (case_id,),
            )
            return cursor.fetchone()
        finally:
            cursor.close()
    finally:
        connection.close()


def update_evaluation_case(
    case_id: int,
    data: EvaluationCasePayload,
) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                UPDATE ai_evaluation_cases
                SET name = %s, category = %s, input_text = %s,
                    expected_answer = %s, rubric = %s, dataset_split = %s,
                    source_name = %s, source_uri = %s, license = %s,
                    enabled = %s
                WHERE id = %s
                """,
                (
                    data.name,
                    data.category,
                    data.input_text,
                    data.expected_answer,
                    data.rubric,
                    data.dataset_split,
                    data.source_name,
                    data.source_uri,
                    data.license,
                    data.enabled,
                    case_id,
                ),
            )
            exists = cursor.rowcount > 0
            if not exists:
                cursor.execute(
                    "SELECT id FROM ai_evaluation_cases WHERE id = %s",
                    (case_id,),
                )
                exists = cursor.fetchone() is not None
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()
    return get_evaluation_case(case_id) if exists else None


def delete_evaluation_case(case_id: int) -> bool:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                "DELETE FROM ai_evaluation_cases WHERE id = %s",
                (case_id,),
            )
            deleted = cursor.rowcount > 0
            connection.commit()
            return deleted
        finally:
            cursor.close()
    finally:
        connection.close()
