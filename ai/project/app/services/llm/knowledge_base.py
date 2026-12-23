import re
from typing import Any

import mysql.connector

from app.core.database import get_mysql_connection

MAX_CHUNK_CHARS = 1000
MAX_SEARCH_CHUNKS = 1000
MAX_CONTEXT_CHUNKS = 3
_CJK_PATTERN = re.compile(r"[\u3400-\u9fff]+")
_WORD_PATTERN = re.compile(r"[a-z0-9]+", re.IGNORECASE)
_STOP_WORDS = {
    "a", "an", "and", "are", "cua", "cho", "co", "gi", "hay", "la",
    "mot", "nao", "nhu", "o", "the", "toi", "va", "voi", "xin", "you",
}


def split_document_content(content: str) -> list[str]:
    paragraphs = [
        re.sub(r"\s+", " ", paragraph).strip()
        for paragraph in content.replace("\r\n", "\n").replace("\r", "\n").split("\n")
        if paragraph.strip()
    ]
    chunks: list[str] = []
    current = ""
    for paragraph in paragraphs:
        remaining = paragraph
        while len(remaining) > MAX_CHUNK_CHARS:
            split_at = remaining.rfind(" ", 0, MAX_CHUNK_CHARS + 1)
            if split_at < MAX_CHUNK_CHARS // 2:
                split_at = MAX_CHUNK_CHARS
            part = remaining[:split_at].strip()
            if current:
                chunks.append(current)
                current = ""
            chunks.append(part)
            remaining = remaining[split_at:].strip()

        if not remaining:
            continue
        if current and len(current) + len(remaining) + 1 > MAX_CHUNK_CHARS:
            chunks.append(current)
            current = remaining
        else:
            current = f"{current}\n{remaining}".strip()

    if current:
        chunks.append(current)
    return chunks


def _query_terms(query: str) -> set[str]:
    normalized = query.casefold()
    terms = {
        word for word in _WORD_PATTERN.findall(normalized)
        if word not in _STOP_WORDS and len(word) > 1
    }
    for run in _CJK_PATTERN.findall(normalized):
        if len(run) == 1:
            terms.add(run)
        else:
            terms.update(run[index:index + 2] for index in range(len(run) - 1))
    return terms


def retrieve_relevant_knowledge(
    query: str,
    limit: int = MAX_CONTEXT_CHUNKS,
) -> list[dict[str, Any]]:
    terms = _query_terms(query)
    if not terms:
        return []

    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT d.id AS document_id, d.source_name, d.source_uri,
                       d.topic, d.license, c.chunk_no, c.content
                FROM ai_knowledge_documents d
                JOIN ai_knowledge_chunks c ON c.document_id = d.id
                WHERE d.status = 'active'
                  AND COALESCE(
                      JSON_UNQUOTE(
                          JSON_EXTRACT(d.metadata, '$.dataset_split')
                      ),
                      'train'
                  ) = 'train'
                ORDER BY d.id DESC, c.chunk_no ASC
                LIMIT %s
                """,
                (MAX_SEARCH_CHUNKS,),
            )
            rows = cursor.fetchall()
        finally:
            cursor.close()
    finally:
        connection.close()

    ranked: list[tuple[float, dict[str, Any]]] = []
    for row in rows:
        content = row["content"].casefold()
        matched_terms = sum(term in content for term in terms)
        if not matched_terms:
            continue
        score = matched_terms / len(terms)
        if query.casefold() in content:
            score += 1
        ranked.append((score, row))

    ranked.sort(
        key=lambda item: (
            item[0],
            item[1]["document_id"],
            -item[1]["chunk_no"],
        ),
        reverse=True,
    )

    results = []
    seen_documents = set()
    for score, row in ranked:
        document_id = row["document_id"]
        if document_id in seen_documents:
            continue
        seen_documents.add(document_id)
        results.append(
            {
                "content": row["content"],
                "citation": {
                    "document_id": document_id,
                    "source_name": row["source_name"],
                    "source_uri": row["source_uri"],
                    "topic": row["topic"],
                    "license": row["license"],
                    "chunk_no": row["chunk_no"],
                    "score": round(score, 4),
                },
            }
        )
        if len(results) >= limit:
            break
    return results
