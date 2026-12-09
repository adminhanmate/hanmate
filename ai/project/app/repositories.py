import json
from typing import Any
from uuid import uuid4

from .database import get_mysql_connection
from .schemas import (
    AIUserPreferencesPayload,
    ConversationCreate,
    UserMessageCreate,
)

DEFAULT_AI_USER_PREFERENCES = {
    "display_name": None,
    "assistant_pronoun": "mình",
    "user_pronoun": "bạn",
}


def get_ai_user_preferences(external_user_id: str) -> dict[str, Any]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT display_name, assistant_pronoun, user_pronoun
                FROM ai_user_preferences
                WHERE external_user_id = %s
                """,
                (external_user_id,),
            )
            preferences = cursor.fetchone()
            return {
                **DEFAULT_AI_USER_PREFERENCES,
                **(preferences or {}),
            }
        finally:
            cursor.close()
    finally:
        connection.close()


def update_ai_user_preferences(
    external_user_id: str,
    data: AIUserPreferencesPayload,
) -> dict[str, Any]:
    connection = get_mysql_connection()
    committed = False
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                INSERT INTO ai_user_preferences
                    (external_user_id, display_name, assistant_pronoun,
                     user_pronoun)
                VALUES (%s, %s, COALESCE(%s, 'mình'), COALESCE(%s, 'bạn'))
                ON DUPLICATE KEY UPDATE
                    display_name = COALESCE(%s, display_name),
                    assistant_pronoun = COALESCE(%s, assistant_pronoun),
                    user_pronoun = COALESCE(%s, user_pronoun)
                """,
                (
                    external_user_id,
                    data.display_name,
                    data.assistant_pronoun,
                    data.user_pronoun,
                    data.display_name,
                    data.assistant_pronoun,
                    data.user_pronoun,
                ),
            )
            cursor.execute(
                """
                SELECT display_name, assistant_pronoun, user_pronoun
                FROM ai_user_preferences
                WHERE external_user_id = %s
                """,
                (external_user_id,),
            )
            preferences = cursor.fetchone()
            if preferences is None:
                raise RuntimeError("AI user preferences could not be loaded")
            connection.commit()
            committed = True
            return preferences
        finally:
            if not committed:
                connection.rollback()
            cursor.close()
    finally:
        connection.close()


def create_conversation(
    data: ConversationCreate,
    external_user_id: str,
) -> dict[str, Any]:
    conversation_id = str(uuid4())
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                INSERT INTO ai_conversations
                    (id, external_user_id, title, mode, scenario)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (
                    conversation_id,
                    external_user_id,
                    data.title,
                    data.mode,
                    data.scenario,
                ),
            )
            cursor.execute(
                """
                SELECT id, title, mode, scenario, status, created_at, updated_at
                FROM ai_conversations
                WHERE id = %s AND deleted_at IS NULL
                """,
                (conversation_id,),
            )
            conversation = cursor.fetchone()
            if conversation is None:
                raise RuntimeError("Created conversation could not be loaded")
            connection.commit()
            return conversation
        finally:
            cursor.close()
    finally:
        connection.close()


def list_conversations(
    external_user_id: str,
    limit: int,
    offset: int,
) -> list[dict[str, Any]]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id, title, mode, scenario, status, created_at, updated_at,
                       (
                           SELECT COUNT(*)
                           FROM ai_messages
                           WHERE conversation_id = ai_conversations.id
                       ) AS message_count
                FROM ai_conversations
                WHERE external_user_id = %s AND deleted_at IS NULL
                ORDER BY updated_at DESC, id DESC
                LIMIT %s OFFSET %s
                """,
                (external_user_id, limit, offset),
            )
            return cursor.fetchall()
        finally:
            cursor.close()
    finally:
        connection.close()


def get_conversation(
    conversation_id: str,
    external_user_id: str,
) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id, title, mode, scenario, status, created_at, updated_at
                FROM ai_conversations
                WHERE id = %s
                  AND external_user_id = %s
                  AND deleted_at IS NULL
                """,
                (conversation_id, external_user_id),
            )
            conversation = cursor.fetchone()
            if conversation is None:
                return None

            cursor.execute(
                """
                SELECT id, conversation_id, sequence_no, role, task_type,
                       content, citations, metadata, created_at
                FROM ai_messages
                WHERE conversation_id = %s
                ORDER BY sequence_no ASC
                """,
                (conversation_id,),
            )
            messages = cursor.fetchall()
            for message in messages:
                for field in ("citations", "metadata"):
                    value = message[field]
                    if isinstance(value, str):
                        message[field] = json.loads(value)
            conversation["messages"] = messages
            return conversation
        finally:
            cursor.close()
    finally:
        connection.close()


def set_random_conversation_scenario(
    conversation_id: str,
    external_user_id: str,
    scenario: str,
) -> str | None:
    connection = get_mysql_connection()
    committed = False
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                UPDATE ai_conversations
                SET scenario = %s
                WHERE id = %s
                  AND external_user_id = %s
                  AND mode = 'random'
                  AND (scenario IS NULL OR scenario = %s)
                  AND deleted_at IS NULL
                """,
                (scenario, conversation_id, external_user_id, scenario),
            )
            cursor.execute(
                """
                SELECT scenario
                FROM ai_conversations
                WHERE id = %s
                  AND external_user_id = %s
                  AND mode = 'random'
                  AND deleted_at IS NULL
                """,
                (conversation_id, external_user_id),
            )
            conversation = cursor.fetchone()
            connection.commit()
            committed = True
            return conversation["scenario"] if conversation else None
        finally:
            if not committed:
                connection.rollback()
            cursor.close()
    finally:
        connection.close()


def add_user_message(
    conversation_id: str,
    data: UserMessageCreate,
) -> dict[str, Any] | None:
    messages = append_messages(
        conversation_id,
        [
            {
                "role": "user",
                "task_type": data.task_type,
                "content": data.content,
            }
        ],
    )
    return messages[0] if messages else None


def add_assistant_message(
    conversation_id: str,
    content: str,
    task_type: str,
    metadata: dict[str, Any] | None = None,
    citations: list[dict[str, Any]] | None = None,
) -> dict[str, Any] | None:
    messages = append_messages(
        conversation_id,
        [
            {
                "role": "assistant",
                "task_type": task_type,
                "content": content,
                "metadata": metadata,
                "citations": citations,
            }
        ],
    )
    return messages[0] if messages else None


def add_conversation_turn(
    conversation_id: str,
    user_content: str,
    assistant_content: str,
    task_type: str,
    model_name: str,
    citations: list[dict[str, Any]] | None = None,
    assistant_task_type: str | None = None,
) -> list[dict[str, Any]] | None:
    return append_messages(
        conversation_id,
        [
            {
                "role": "user",
                "task_type": task_type,
                "content": user_content,
            },
            {
                "role": "assistant",
                "task_type": assistant_task_type or task_type,
                "content": assistant_content,
                "metadata": {"model": model_name},
                "citations": citations,
            },
        ],
    )


def append_messages(
    conversation_id: str,
    messages: list[dict[str, Any]],
) -> list[dict[str, Any]] | None:
    if not messages:
        return []

    connection = get_mysql_connection()
    committed = False
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id
                FROM ai_conversations
                WHERE id = %s AND deleted_at IS NULL
                FOR UPDATE
                """,
                (conversation_id,),
            )
            if cursor.fetchone() is None:
                return None

            cursor.execute(
                """
                SELECT COALESCE(MAX(sequence_no), 0) + 1 AS next_sequence
                FROM ai_messages
                WHERE conversation_id = %s
                """,
                (conversation_id,),
            )
            sequence_no = cursor.fetchone()["next_sequence"]
            inserted_ids = []
            for message in messages:
                cursor.execute(
                    """
                    INSERT INTO ai_messages
                        (conversation_id, sequence_no, role, task_type, content,
                         citations, metadata)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        conversation_id,
                        sequence_no,
                        message["role"],
                        message.get("task_type"),
                        message["content"],
                        (
                            json.dumps(message["citations"])
                            if message.get("citations") is not None
                            else None
                        ),
                        (
                            json.dumps(message["metadata"])
                            if message.get("metadata") is not None
                            else None
                        ),
                    ),
                )
                inserted_ids.append(cursor.lastrowid)
                sequence_no += 1

            cursor.execute(
                """
                UPDATE ai_conversations
                SET updated_at = CURRENT_TIMESTAMP(6)
                WHERE id = %s
                """,
                (conversation_id,),
            )

            inserted_messages = []
            for message_id in inserted_ids:
                cursor.execute(
                    """
                    SELECT id, conversation_id, sequence_no, role, task_type,
                           content, citations, metadata, created_at
                    FROM ai_messages
                    WHERE id = %s
                    """,
                    (message_id,),
                )
                message = cursor.fetchone()
                if message is None:
                    raise RuntimeError("Inserted message could not be loaded")
                inserted_messages.append(message)

            connection.commit()
            committed = True
            return inserted_messages
        finally:
            if not committed:
                connection.rollback()
            cursor.close()
    finally:
        connection.close()
