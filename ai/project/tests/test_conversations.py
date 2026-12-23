import json
import unittest
from unittest.mock import Mock, call, patch
from uuid import UUID

from app.repositories.conversations import (
    add_conversation_turn,
    add_user_message,
    create_conversation,
    get_conversation,
    list_conversations,
)
from app.schemas.learner import ConversationCreate, UserMessageCreate


class ConversationRepositoryTests(unittest.TestCase):
    def test_create_conversation_persists_and_returns_record(self):
        conversation_id = UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f")
        cursor = Mock()
        cursor.fetchone.return_value = {
            "id": str(conversation_id),
            "title": "Hotel",
            "mode": "chat",
            "scenario": "hotel",
            "status": "active",
        }
        connection = Mock()
        connection.cursor.return_value = cursor

        with (
            patch("app.repositories.conversations.get_mysql_connection", return_value=connection),
            patch("app.repositories.conversations.uuid4", return_value=conversation_id),
        ):
            result = create_conversation(
                ConversationCreate(title="Hotel", scenario="hotel"),
                "student-42",
            )

        insert_query, insert_params = cursor.execute.call_args_list[0].args
        self.assertIn("INSERT INTO ai_conversations", insert_query)
        self.assertEqual(
            insert_params,
            (str(conversation_id), "student-42", "Hotel", "chat", "hotel"),
        )
        self.assertEqual(result["id"], str(conversation_id))
        connection.commit.assert_called_once()
        cursor.close.assert_called_once()
        connection.close.assert_called_once()

    def test_list_conversations_is_scoped_to_the_owner(self):
        cursor = Mock()
        cursor.fetchall.return_value = []
        connection = Mock()
        connection.cursor.return_value = cursor

        with patch(
            "app.repositories.conversations.get_mysql_connection",
            return_value=connection,
        ):
            result = list_conversations("student-42", 25, 0)

        query, parameters = cursor.execute.call_args.args
        self.assertIn("external_user_id = %s", query)
        self.assertEqual(parameters, ("student-42", 25, 0))
        self.assertEqual(result, [])
        cursor.close.assert_called_once()
        connection.close.assert_called_once()

    def test_get_conversation_is_scoped_to_the_owner(self):
        cursor = Mock()
        cursor.fetchone.return_value = {"id": "conversation-id"}
        cursor.fetchall.return_value = []
        connection = Mock()
        connection.cursor.return_value = cursor

        with patch(
            "app.repositories.conversations.get_mysql_connection",
            return_value=connection,
        ):
            result = get_conversation("conversation-id", "student-42")

        query, parameters = cursor.execute.call_args_list[0].args
        self.assertIn("external_user_id = %s", query)
        self.assertEqual(parameters, ("conversation-id", "student-42"))
        self.assertEqual(result["messages"], [])
        cursor.close.assert_called_once()
        connection.close.assert_called_once()

    def test_append_user_message_assigns_next_sequence_in_transaction(self):
        conversation_id = "a329f543-c0a6-4713-8872-8d55ae2e9a1f"
        cursor = Mock()
        cursor.fetchone.side_effect = [
            {"id": conversation_id},
            {"next_sequence": 3},
            {
                "id": 12,
                "conversation_id": conversation_id,
                "sequence_no": 3,
                "role": "user",
                "task_type": "QA",
                "content": "Hello",
                "citations": None,
                "metadata": None,
            },
        ]
        cursor.lastrowid = 12
        connection = Mock()
        connection.cursor.return_value = cursor

        with patch(
            "app.repositories.conversations.get_mysql_connection",
            return_value=connection,
        ):
            result = add_user_message(
                conversation_id,
                UserMessageCreate(content="Hello", task_type="QA"),
            )

        lock_query = cursor.execute.call_args_list[0].args[0]
        self.assertIn("FOR UPDATE", lock_query)
        insert_query, insert_params = cursor.execute.call_args_list[2].args
        self.assertIn("role, task_type, content", insert_query)
        self.assertEqual(
            insert_params,
            (conversation_id, 3, "user", "QA", "Hello", None, None),
        )
        self.assertEqual(result["sequence_no"], 3)
        connection.commit.assert_called_once()
        connection.rollback.assert_not_called()
        cursor.close.assert_called_once()
        connection.close.assert_called_once()

    def test_append_message_for_missing_conversation_rolls_back(self):
        cursor = Mock()
        cursor.fetchone.return_value = None
        connection = Mock()
        connection.cursor.return_value = cursor

        with patch(
            "app.repositories.conversations.get_mysql_connection",
            return_value=connection,
        ):
            result = add_user_message(
                "a329f543-c0a6-4713-8872-8d55ae2e9a1f",
                UserMessageCreate(content="Hello"),
            )

        self.assertIsNone(result)
        connection.rollback.assert_called_once()
        connection.commit.assert_not_called()
        cursor.close.assert_called_once()
        connection.close.assert_called_once()

    def test_append_turn_persists_user_and_assistant_atomically(self):
        conversation_id = "a329f543-c0a6-4713-8872-8d55ae2e9a1f"
        user_message = {
            "id": 13,
            "conversation_id": conversation_id,
            "sequence_no": 4,
            "role": "user",
            "content": "你好",
        }
        assistant_message = {
            "id": 14,
            "conversation_id": conversation_id,
            "sequence_no": 5,
            "role": "assistant",
            "content": "你好！",
        }
        cursor = Mock()
        cursor.fetchone.side_effect = [
            {"id": conversation_id},
            {"next_sequence": 4},
            user_message,
            assistant_message,
        ]
        cursor.lastrowid = 14
        connection = Mock()
        connection.cursor.return_value = cursor

        with patch(
            "app.repositories.conversations.get_mysql_connection",
            return_value=connection,
        ):
            result = add_conversation_turn(
                conversation_id,
                "你好",
                "你好！",
                "conversation",
                "test-model",
            )

        inserts = [
            call.args
            for call in cursor.execute.call_args_list
            if "INSERT INTO ai_messages" in call.args[0]
        ]
        self.assertEqual([insert[1][1] for insert in inserts], [4, 5])
        self.assertEqual(
            [insert[1][2] for insert in inserts],
            ["user", "assistant"],
        )
        self.assertEqual(result, [user_message, assistant_message])
        connection.commit.assert_called_once()
        connection.rollback.assert_not_called()
        cursor.close.assert_called_once()
        connection.close.assert_called_once()

    def test_append_turn_persists_citations_with_assistant_message(self):
        cursor = Mock()
        cursor.fetchone.side_effect = [
            {"id": "conversation-id"},
            {"next_sequence": 1},
            {
                "id": 1,
                "conversation_id": "conversation-id",
                "sequence_no": 1,
                "role": "user",
                "content": "酒店是什么意思？",
            },
            {
                "id": 2,
                "conversation_id": "conversation-id",
                "sequence_no": 2,
                "role": "assistant",
                "content": "酒店 means hotel.",
            },
        ]
        cursor.lastrowid = 2
        connection = Mock()
        connection.cursor.return_value = cursor
        citations = [{"document_id": 4, "source_name": "Travel glossary"}]

        with patch(
            "app.repositories.conversations.get_mysql_connection",
            return_value=connection,
        ):
            add_conversation_turn(
                "conversation-id",
                "酒店是什么意思？",
                "酒店 means hotel.",
                "QA",
                "test-model",
                citations,
                assistant_task_type="random_topic_question",
            )

        inserts = [
            call.args
            for call in cursor.execute.call_args_list
            if "INSERT INTO ai_messages" in call.args[0]
        ]
        self.assertEqual(inserts[1][1][5], json.dumps(citations))
        self.assertEqual(inserts[1][1][3], "random_topic_question")


if __name__ == "__main__":
    unittest.main()
