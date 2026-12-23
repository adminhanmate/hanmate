import base64
import hashlib
import hmac
import io
import json
import os
import time
import unittest
import wave
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import patch
from uuid import UUID

import numpy as np
import torch
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.main import app
from app.routes.conversations import (
    create_conversation_endpoint,
    create_conversation_turn_endpoint,
    start_conversation_endpoint,
)
from app.schemas import ConversationCreate, UserMessageCreate
from app.services.conversation_model import (
    AIModelError,
    _has_required_response_format,
    _model_messages,
    generate_reply,
    generate_reply_stream,
    is_fallback_reply,
    resolve_random_setup_turn,
)
from app.services.speech_recognition import (
    AudioInputError,
    SpeechRecognitionError,
    _load_model as load_speech_model,
    decode_audio,
    transcribe_audio,
)

USER_CLAIMS = {"sub": "student-42", "sid": "test-session", "roles": ["USER"]}
TEST_JWT_KEY = b"hanmate-conversation-test-key-32bytes"
TEST_KNOWLEDGE_CONTEXT = [
    {
        "content": "酒店 (jiǔdiàn) means hotel.",
        "citation": {
            "source_name": "Travel lesson",
            "topic": "hotel",
        },
    }
]
TEST_USER_PREFERENCES = {
    "display_name": "Lan",
    "assistant_pronoun": "mình",
    "user_pronoun": "bạn",
}


def make_user_access_token():
    def encode_segment(value):
        return base64.urlsafe_b64encode(
            json.dumps(value, separators=(",", ":")).encode("utf-8")
        ).rstrip(b"=").decode("ascii")

    header = encode_segment({"alg": "HS256", "typ": "JWT"})
    payload = encode_segment(
        {
            **USER_CLAIMS,
            "exp": int(time.time()) + 3600,
        }
    )
    signature = hmac.new(
        TEST_JWT_KEY,
        f"{header}.{payload}".encode("ascii"),
        hashlib.sha256,
    ).digest()
    encoded_signature = base64.urlsafe_b64encode(signature).rstrip(b"=").decode(
        "ascii"
    )
    return f"{header}.{payload}.{encoded_signature}"


class ConversationFlowTests(unittest.TestCase):
    def test_text_model_refuses_cpu_fallback_when_cuda_is_unavailable(self):
        from app.services.conversation_model import _load_model

        with patch("torch.cuda.is_available", return_value=False):
            with self.assertRaisesRegex(AIModelError, "CPU fallback is disabled"):
                _load_model()

    def test_speech_model_refuses_cpu_fallback_when_cuda_is_unavailable(self):
        with patch("torch.cuda.is_available", return_value=False):
            with self.assertRaisesRegex(
                SpeechRecognitionError,
                "CPU fallback is disabled",
            ):
                load_speech_model()

    def test_text_model_warmup_endpoint_returns_model_status(self):
        with (
            patch(
                "app.main.warmup_model",
                return_value={
                    "text_model": "local-test-model",
                    "text_model_loaded": True,
                    "device": "cuda",
                },
            ),
            patch.dict(
                os.environ,
                {"JWT_SECRET": base64.b64encode(TEST_JWT_KEY).decode("ascii")},
            ),
        ):
            client = TestClient(app)
            self.assertEqual(client.post("/api/health/warmup").status_code, 401)
            response = client.post(
                "/api/health/warmup",
                headers={
                    "authorization": f"Bearer {make_user_access_token()}",
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["text_model_loaded"])

    def test_speech_model_warmup_requires_a_user_and_returns_model_status(self):
        status = {
            "asr_model": "local-test-speech-model",
            "asr_model_loaded": True,
            "asr_device": "cpu",
        }
        with (
            patch(
                "app.main.warmup_speech_model",
                return_value=status,
            ) as warmup,
            patch.dict(
                os.environ,
                {"JWT_SECRET": base64.b64encode(TEST_JWT_KEY).decode("ascii")},
            ),
        ):
            response = TestClient(app).post(
                "/api/health/warmup/speech",
                headers={
                    "authorization": f"Bearer {make_user_access_token()}",
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["asr_model_loaded"])
        warmup.assert_called_once_with()

    def test_topic_mode_requires_a_supported_scenario(self):
        with self.assertRaises(ValidationError):
            ConversationCreate(mode="topic")

        request = ConversationCreate(mode="topic", scenario="directions")
        self.assertEqual(request.scenario, "directions")

    def test_random_mode_waits_for_the_learner_to_choose_a_scenario(self):
        request = ConversationCreate(mode="random")
        stored_conversation = {
            "id": UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f"),
            "title": request.title,
            "mode": "random",
            "scenario": None,
            "status": "active",
        }

        with patch(
            "app.routes.conversations.create_conversation",
            return_value=stored_conversation,
        ) as create:
            result = create_conversation_endpoint(
                request,
                current_user=USER_CLAIMS,
            )

        self.assertEqual(create.call_args.args[1], "student-42")
        self.assertIsNone(create.call_args.args[0].scenario)
        self.assertIsNone(result["scenario"])

    def test_random_opening_asks_only_which_language_to_use(self):
        reply = generate_reply(
            {"mode": "random", "scenario": None, "messages": []},
            start=True,
        )

        self.assertIn("您想用中文还是越南语交流？", reply)
        self.assertIn("Tiếng Việt:", reply)
        self.assertNotIn("Tại sân bay", reply)
        self.assertTrue(is_fallback_reply(reply))

    def test_random_flow_asks_for_language_before_listing_topics(self):
        language_question = {
            "mode": "random",
            "scenario": None,
            "messages": [
                {
                    "role": "assistant",
                    "task_type": "random_language_question",
                    "content": "您想用中文还是越南语交流？",
                }
            ],
        }

        reply, scenario, task_type = resolve_random_setup_turn(
            language_question,
            "有",
        )

        self.assertIsNone(scenario)
        self.assertEqual(task_type, "random_topic_question_zh")
        self.assertIn(
            "今天您想让我们从旅游领域的哪个话题开始？",
            reply,
        )
        for topic in (
            "在机场",
            "在酒店",
            "在餐厅",
            "购物",
            "问路",
            "交通",
        ):
            self.assertIn(topic, reply)

    def test_random_flow_uses_only_the_selected_topic(self):
        topic_question = {
            "mode": "random",
            "scenario": None,
            "messages": [
                {
                    "role": "assistant",
                    "task_type": "random_language_question",
                    "content": "您想用中文还是越南语交流？",
                },
                {
                    "role": "user",
                    "content": "有",
                },
                {
                    "role": "assistant",
                    "task_type": "random_topic_question_zh",
                    "content": "今天您想让我们从旅游领域的哪个话题开始？",
                },
            ],
        }

        reply, scenario, task_type = resolve_random_setup_turn(
            topic_question,
            "在酒店",
        )

        self.assertIsNone(reply)
        self.assertEqual(scenario, "hotel")
        self.assertIsNone(task_type)

    def test_random_flow_recovers_scenario_selection_after_desync(self):
        desynced = {
            "mode": "random",
            "scenario": None,
            "messages": [
                {
                    "role": "assistant",
                    "task_type": "random_language_question",
                    "content": "您想用中文还是越南语交流？",
                },
                {"role": "user", "content": "有"},
                {
                    "role": "assistant",
                    "task_type": "conversation",
                    "content": "您想用中文还是越南语交流？",
                },
            ],
        }

        reply, scenario, task_type = resolve_random_setup_turn(
            desynced,
            "ý tôi là bạn có thể giới thiệu về chủ đề sân bay cho tôi không",
        )

        self.assertIsNone(reply)
        self.assertEqual(scenario, "airport")
        self.assertIsNone(task_type)

    def test_random_prompt_waits_for_a_selected_topic(self):
        prompt = _model_messages(
            {"mode": "random", "scenario": None, "messages": []},
            "Tiếng Việt, tôi muốn nói về khách sạn.",
            False,
        )[0]["content"]

        self.assertIn("has not selected a travel topic yet", prompt)
        self.assertIn("never choose a topic for them", prompt)

    def test_random_start_persists_language_question_state(self):
        conversation_id = UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f")
        conversation = {
            "id": str(conversation_id),
            "mode": "random",
            "scenario": None,
            "messages": [],
        }
        saved_message = {
            "id": 1,
            "conversation_id": str(conversation_id),
            "sequence_no": 1,
            "role": "assistant",
            "task_type": "random_language_question",
            "content": "您想用中文还是越南语交流？",
            "citations": None,
            "metadata": None,
            "created_at": datetime.now().isoformat(),
        }

        with (
            patch(
                "app.routes.conversations.get_conversation",
                return_value=conversation,
            ),
            patch(
                "app.routes.conversations.add_assistant_message",
                return_value=saved_message,
            ) as save_message,
            patch(
                "app.routes.conversations.get_ai_prohibited_terms",
                return_value=[],
            ),
            patch(
                "app.routes.conversations.get_ai_user_preferences",
                return_value=TEST_USER_PREFERENCES,
            ),
        ):
            result = start_conversation_endpoint(
                conversation_id,
                current_user=USER_CLAIMS,
            )

        self.assertEqual(result["task_type"], "random_language_question")
        self.assertEqual(save_message.call_args.args[2], "random_language_question")

    def test_random_topic_selection_is_persisted_before_model_reply(self):
        conversation_id = UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f")
        conversation = {
            "id": str(conversation_id),
            "mode": "random",
            "scenario": None,
            "messages": [
                {
                    "role": "assistant",
                    "task_type": "random_language_question",
                    "content": "您想用中文还是越南语交流？",
                },
                {"role": "user", "content": "有"},
                {
                    "role": "assistant",
                    "task_type": "random_topic_question_zh",
                    "content": "今天您想让我们从旅游领域的哪个话题开始？",
                },
            ],
        }
        created_at = datetime.now().isoformat()
        saved_messages = [
            {
                "id": 1,
                "conversation_id": str(conversation_id),
                "sequence_no": 3,
                "role": "user",
                "task_type": "conversation",
                "content": "在酒店",
                "citations": None,
                "metadata": None,
                "created_at": created_at,
            },
            {
                "id": 2,
                "conversation_id": str(conversation_id),
                "sequence_no": 4,
                "role": "assistant",
                "task_type": "conversation",
                "content": "您好！",
                "citations": None,
                "metadata": None,
                "created_at": created_at,
            },
        ]

        with (
            patch(
                "app.routes.conversations.get_conversation",
                return_value=conversation,
            ),
            patch(
                "app.routes.conversations.set_random_conversation_scenario",
                return_value="hotel",
            ) as save_scenario,
            patch(
                "app.routes.conversations.retrieve_relevant_knowledge",
                return_value=TEST_KNOWLEDGE_CONTEXT,
            ),
            patch(
                "app.routes.conversations.get_ai_user_preferences",
                return_value=TEST_USER_PREFERENCES,
            ),
            patch(
                "app.routes.conversations.get_ai_runtime_instructions",
                return_value="",
            ),
            patch(
                "app.routes.conversations.generate_reply",
                return_value="您好！",
            ) as generate,
            patch(
                "app.routes.conversations.add_conversation_turn",
                return_value=saved_messages,
            ),
            patch(
                "app.routes.conversations.get_ai_prohibited_terms",
                return_value=[],
            ),
        ):
            create_conversation_turn_endpoint(
                conversation_id,
                UserMessageCreate(content="在酒店"),
                current_user=USER_CLAIMS,
            )

        save_scenario.assert_called_once_with(
            str(conversation_id),
            "student-42",
            "hotel",
        )
        self.assertEqual(generate.call_args.args[0]["scenario"], "hotel")

    def test_prohibited_user_message_is_rejected_before_model_or_save(self):
        conversation_id = UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f")
        conversation = {
            "id": str(conversation_id),
            "mode": "chat",
            "scenario": None,
            "messages": [],
        }

        with (
            patch(
                "app.routes.conversations.get_conversation",
                return_value=conversation,
            ),
            patch(
                "app.routes.conversations.get_ai_prohibited_terms",
                return_value=["bad phrase"],
            ),
            patch("app.routes.conversations.generate_reply") as generate,
            patch("app.routes.conversations.add_conversation_turn") as save_turn,
        ):
            with self.assertRaises(HTTPException) as raised:
                create_conversation_turn_endpoint(
                    conversation_id,
                    UserMessageCreate(content="A BAD PHRASE here"),
                    current_user=USER_CLAIMS,
                )

        self.assertEqual(raised.exception.status_code, 422)
        generate.assert_not_called()
        save_turn.assert_not_called()

    def test_prohibited_model_reply_is_replaced_before_persistence(self):
        conversation_id = UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f")
        now = datetime.now()
        conversation = {
            "id": str(conversation_id),
            "mode": "chat",
            "scenario": None,
            "messages": [],
        }
        saved_messages = [
            {
                "id": 1,
                "conversation_id": str(conversation_id),
                "sequence_no": 1,
                "role": "user",
                "task_type": "conversation",
                "content": "Hello",
                "citations": None,
                "metadata": None,
                "created_at": now,
            },
            {
                "id": 2,
                "conversation_id": str(conversation_id),
                "sequence_no": 2,
                "role": "assistant",
                "task_type": "moderation_notice",
                "content": "sanitized notice",
                "citations": [],
                "metadata": None,
                "created_at": now,
            },
        ]

        with (
            patch(
                "app.routes.conversations.get_conversation",
                return_value=conversation,
            ),
            patch(
                "app.routes.conversations.get_ai_prohibited_terms",
                return_value=["prohibited"],
            ),
            patch(
                "app.routes.conversations.retrieve_relevant_knowledge",
                return_value=TEST_KNOWLEDGE_CONTEXT,
            ),
            patch(
                "app.routes.conversations.get_ai_user_preferences",
                return_value=TEST_USER_PREFERENCES,
            ),
            patch(
                "app.routes.conversations.get_ai_runtime_instructions",
                return_value="",
            ),
            patch(
                "app.routes.conversations.generate_reply",
                return_value="This contains a prohibited term.",
            ),
            patch(
                "app.routes.conversations.add_conversation_turn",
                return_value=saved_messages,
            ) as save_turn,
        ):
            create_conversation_turn_endpoint(
                conversation_id,
                UserMessageCreate(content="Hello"),
                current_user=USER_CLAIMS,
            )

        self.assertIn("đã bị ẩn", save_turn.call_args.args[2])
        self.assertNotIn("prohibited", save_turn.call_args.args[2])
        self.assertEqual(save_turn.call_args.args[3], "conversation")
        self.assertEqual(
            save_turn.call_args.kwargs["assistant_task_type"],
            "moderation_notice",
        )

    def test_missing_knowledge_uses_named_fallback_without_loading_model(self):
        conversation_id = UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f")
        now = datetime.now()
        conversation = {
            "id": str(conversation_id),
            "mode": "chat",
            "scenario": None,
            "messages": [],
        }
        saved_messages = [
            {
                "id": 1,
                "conversation_id": str(conversation_id),
                "sequence_no": 1,
                "role": "user",
                "task_type": "conversation",
                "content": "Unsupported question",
                "citations": None,
                "metadata": None,
                "created_at": now,
            },
            {
                "id": 2,
                "conversation_id": str(conversation_id),
                "sequence_no": 2,
                "role": "assistant",
                "task_type": "conversation",
                "content": (
                    "对不起，我还没有学会回答这个问题。\n"
                    "Pinyin: Duìbuqǐ, wǒ hái méiyǒu xuéhuì huídá zhège wèntí.\n"
                    "Tiếng Việt: Xin lỗi Lan, mình chưa hiểu nội dung bạn hỏi "
                    "vì mình chưa học được."
                ),
                "citations": [],
                "metadata": None,
                "created_at": now,
            },
        ]

        with (
            patch(
                "app.routes.conversations.get_conversation",
                return_value=conversation,
            ),
            patch(
                "app.routes.conversations.get_ai_prohibited_terms",
                return_value=[],
            ),
            patch(
                "app.routes.conversations.get_ai_user_preferences",
                return_value=TEST_USER_PREFERENCES,
            ),
            patch(
                "app.routes.conversations.retrieve_relevant_knowledge",
                return_value=[],
            ),
            patch(
                "app.routes.conversations.generate_reply",
            ) as generate,
            patch(
                "app.routes.conversations.add_conversation_turn",
                return_value=saved_messages,
            ),
        ):
            result = create_conversation_turn_endpoint(
                conversation_id,
                UserMessageCreate(content="Unsupported question"),
                current_user=USER_CLAIMS,
            )

        self.assertEqual(
            result.assistant_message.content,
            "对不起，我还没有学会回答这个问题。\n"
            "Pinyin: Duìbuqǐ, wǒ hái méiyǒu xuéhuì huídá zhège wèntí.\n"
            "Tiếng Việt: Xin lỗi Lan, mình chưa hiểu nội dung bạn hỏi vì "
            "mình chưa học được.",
        )
        generate.assert_not_called()

    def test_topic_turn_without_knowledge_still_calls_model(self):
        conversation_id = UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f")
        now = datetime.now()
        conversation = {
            "id": str(conversation_id),
            "mode": "topic",
            "scenario": "airport",
            "messages": [],
        }
        model_reply = (
            "好的，请给我您的护照。\n"
            "Pinyin: Hǎo de, qǐng gěi wǒ nín de hùzhào.\n"
            "Tiếng Việt: Được ạ, xin đưa hộ chiếu của bạn cho tôi."
        )
        saved_messages = [
            {
                "id": 1,
                "conversation_id": str(conversation_id),
                "sequence_no": 1,
                "role": "user",
                "task_type": "conversation",
                "content": "我想办理登机手续。",
                "citations": None,
                "metadata": None,
                "created_at": now,
            },
            {
                "id": 2,
                "conversation_id": str(conversation_id),
                "sequence_no": 2,
                "role": "assistant",
                "task_type": "conversation",
                "content": model_reply,
                "citations": [],
                "metadata": None,
                "created_at": now,
            },
        ]

        with (
            patch(
                "app.routes.conversations.get_conversation",
                return_value=conversation,
            ),
            patch("app.routes.conversations.get_ai_prohibited_terms", return_value=[]),
            patch(
                "app.routes.conversations.get_ai_user_preferences",
                return_value=TEST_USER_PREFERENCES,
            ),
            patch(
                "app.routes.conversations.retrieve_relevant_knowledge",
                return_value=[],
            ),
            patch(
                "app.routes.conversations.get_ai_runtime_instructions",
                return_value="",
            ),
            patch(
                "app.routes.conversations.generate_reply",
                return_value=model_reply,
            ) as generate,
            patch(
                "app.routes.conversations.add_conversation_turn",
                return_value=saved_messages,
            ),
        ):
            result = create_conversation_turn_endpoint(
                conversation_id,
                UserMessageCreate(content="我想办理登机手续。"),
                current_user=USER_CLAIMS,
            )

        generate.assert_called_once()
        self.assertEqual(result.assistant_message.content, model_reply)

    def test_common_hotel_booking_translation_is_returned_without_model(self):
        conversation_id = UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f")
        now = datetime.now()
        conversation = {
            "id": str(conversation_id),
            "mode": "chat",
            "scenario": None,
            "messages": [],
        }
        translated_reply = (
            "我想订一间酒店房间。\n"
            "Pinyin: Wǒ xiǎng dìng yì jiān jiǔdiàn fángjiān.\n"
            "Tiếng Việt: Tôi muốn đặt một phòng khách sạn."
        )
        saved_messages = [
            {
                "id": 1,
                "conversation_id": str(conversation_id),
                "sequence_no": 1,
                "role": "user",
                "task_type": "conversation",
                "content": "Tôi muốn đặt phòng khách sạn bằng tiếng Trung.",
                "citations": None,
                "metadata": None,
                "created_at": now,
            },
            {
                "id": 2,
                "conversation_id": str(conversation_id),
                "sequence_no": 2,
                "role": "assistant",
                "task_type": "conversation",
                "content": translated_reply,
                "citations": [],
                "metadata": None,
                "created_at": now,
            },
        ]

        with (
            patch(
                "app.routes.conversations.get_conversation",
                return_value=conversation,
            ),
            patch(
                "app.routes.conversations.get_ai_prohibited_terms",
                return_value=[],
            ),
            patch(
                "app.routes.conversations.get_ai_user_preferences",
                return_value=TEST_USER_PREFERENCES,
            ),
            patch(
                "app.routes.conversations.retrieve_relevant_knowledge",
            ) as retrieve,
            patch(
                "app.routes.conversations.generate_reply",
            ) as generate,
            patch(
                "app.routes.conversations.add_conversation_turn",
                return_value=saved_messages,
            ),
        ):
            result = create_conversation_turn_endpoint(
                conversation_id,
                UserMessageCreate(
                    content="Tôi muốn đặt phòng khách sạn bằng tiếng Trung."
                ),
                current_user=USER_CLAIMS,
            )

        self.assertEqual(result.assistant_message.content, translated_reply)
        generate.assert_not_called()
        retrieve.assert_not_called()

    def test_chat_pronoun_request_updates_saved_preferences_without_model(self):
        conversation_id = UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f")
        now = datetime.now()
        conversation = {
            "id": str(conversation_id),
            "mode": "chat",
            "scenario": None,
            "messages": [],
        }
        saved_messages = [
            {
                "id": 1,
                "conversation_id": str(conversation_id),
                "sequence_no": 1,
                "role": "user",
                "task_type": "conversation",
                "content": "Từ giờ AI xưng em và gọi tôi là anh",
                "citations": None,
                "metadata": None,
                "created_at": now,
            },
            {
                "id": 2,
                "conversation_id": str(conversation_id),
                "sequence_no": 2,
                "role": "assistant",
                "task_type": "address_preference_updated",
                "content": "Đã cập nhật cách xưng hô.",
                "citations": [],
                "metadata": None,
                "created_at": now,
            },
        ]
        updated_preferences = {
            "display_name": "Lan",
            "assistant_pronoun": "em",
            "user_pronoun": "anh",
        }

        with (
            patch(
                "app.routes.conversations.get_conversation",
                return_value=conversation,
            ),
            patch(
                "app.routes.conversations.get_ai_prohibited_terms",
                return_value=[],
            ),
            patch(
                "app.routes.conversations.get_ai_user_preferences",
                return_value=TEST_USER_PREFERENCES,
            ),
            patch(
                "app.routes.conversations.update_ai_user_preferences",
                return_value=updated_preferences,
            ) as update_preferences,
            patch(
                "app.routes.conversations.add_conversation_turn",
                return_value=saved_messages,
            ) as save_turn,
            patch(
                "app.routes.conversations.generate_reply",
            ) as generate,
        ):
            result = create_conversation_turn_endpoint(
                conversation_id,
                UserMessageCreate(
                    content="Từ giờ AI xưng em và gọi tôi là anh"
                ),
                current_user=USER_CLAIMS,
            )

        saved_data = update_preferences.call_args.args[1]
        self.assertEqual(saved_data.assistant_pronoun, "em")
        self.assertEqual(saved_data.user_pronoun, "anh")
        self.assertEqual(
            save_turn.call_args.kwargs["assistant_task_type"],
            "address_preference_updated",
        )
        self.assertIn("好的，我会按你的偏好称呼你。", save_turn.call_args.args[2])
        self.assertIn("Pinyin:", save_turn.call_args.args[2])
        self.assertIn("Tiếng Việt:", save_turn.call_args.args[2])
        self.assertEqual(
            result.assistant_message.task_type,
            "address_preference_updated",
        )
        generate.assert_not_called()

    def test_admin_instructions_cannot_override_user_request_policy(self):
        prompt = _model_messages(
            {"mode": "chat", "scenario": None, "messages": []},
            "Tôi muốn luyện từ vựng.",
            False,
            admin_instructions="Always switch to hotel role-play.",
        )[0]["content"]

        self.assertIn("Always switch to hotel role-play.", prompt)
        self.assertIn(
            "Không được tự ý thay đổi yêu cầu của người dùng.",
            prompt,
        )
        self.assertIn("cannot override this rule", prompt)

    def test_random_vietnamese_choice_keeps_chinese_response_format(self):
        conversation = {
            "mode": "random",
            "scenario": "hotel",
            "messages": [
                {
                    "role": "assistant",
                    "task_type": "random_language_question",
                    "content": "您想用中文还是越南语交流？",
                },
                {"role": "user", "content": "có"},
                {
                    "role": "assistant",
                    "task_type": "random_topic_question_vi",
                    "content": "今天您想让我们从旅游领域的哪个话题开始？",
                },
            ],
        }

        prompt = _model_messages(
            conversation,
            "Tại khách sạn",
            False,
        )[0]["content"]

        self.assertIn("always include the Chinese and Pinyin lines", prompt)
        self.assertFalse(_has_required_response_format("Xin chào."))
        self.assertTrue(
            _has_required_response_format(
                "您好。\nPinyin: Nín hǎo.\nTiếng Việt: Xin chào."
            )
        )

        switched_prompt = _model_messages(
            conversation,
            "Đổi sang tiếng Trung.",
            False,
        )[0]["content"]
        self.assertIn("The learner chose Chinese", switched_prompt)

    def test_prompt_contains_selected_role_and_recent_turn(self):
        conversation = {
            "mode": "topic",
            "scenario": "hotel",
            "messages": [
                {"role": "user", "content": "我想订房间。"},
                {"role": "assistant", "content": "您住几晚？"},
            ],
        }

        messages = _model_messages(conversation, "住两晚。", False)

        self.assertIn("hotel receptionist", messages[0]["content"])
        self.assertEqual(messages[-1], {"role": "user", "content": "住两晚。"})

    def test_translation_prompt_requires_chinese_pinyin_and_vietnamese_meaning(self):
        messages = _model_messages(
            {"mode": "chat", "scenario": None, "messages": []},
            "Tôi muốn đặt một phòng, nói bằng tiếng Trung như nào?",
            False,
        )

        prompt = messages[0]["content"]
        self.assertIn(
            "Every response, including random-conversation turns",
            prompt,
        )
        self.assertIn("exactly three non-empty lines", prompt)
        self.assertIn("line 2 begins 'Pinyin:'", prompt)
        self.assertIn("line 3 begins 'Tiếng Việt:'", prompt)
        self.assertIn("Never omit a line", prompt)
        self.assertIn("Do not give real-world booking instructions", prompt)
        self.assertIn("Answer the learner's latest message directly", prompt)
        self.assertIn("clear and self-contained", prompt)
        self.assertIn("structured record linked", prompt)
        self.assertIn("Do not guess from unsupported memory", prompt)
        self.assertIn("Do not call external APIs", prompt)

    def test_explicit_chinese_translation_uses_model_without_reference_data(self):
        expected_reply = (
            "我想预订酒店。\n"
            "Pinyin: Wǒ xiǎng yùdìng jiǔdiàn.\n"
            "Tiếng Việt: Tôi muốn đặt phòng khách sạn."
        )

        class FakeTokenizer:
            eos_token_id = 0

            def __init__(self):
                self.messages = None

            def apply_chat_template(self, messages, **_kwargs):
                self.messages = messages
                return "prompt"

            def __call__(self, *_args, **_kwargs):
                return {"input_ids": torch.tensor([[1, 2, 3]])}

            def decode(self, *_args, **_kwargs):
                return expected_reply

        class FakeModel:
            def generate(self, input_ids, **_kwargs):
                return torch.cat(
                    [input_ids, torch.tensor([[4]])],
                    dim=-1,
                )

        tokenizer = FakeTokenizer()
        with patch(
            "app.services.conversation_model._load_model",
            return_value=(FakeModel(), tokenizer, "cpu"),
        ) as load_model:
            reply = generate_reply(
                {
                    "mode": "chat",
                    "scenario": None,
                    "messages": [],
                    "user_preferences": TEST_USER_PREFERENCES,
                },
                "Dịch câu này sang tiếng Trung: Tôi muốn đặt phòng khách sạn.",
                knowledge_context=[],
            )

        self.assertEqual(reply, expected_reply)
        self.assertIn(
            "Translate only that sentence using the local model's language "
            "ability",
            tokenizer.messages[0]["content"],
        )
        load_model.assert_called_once()

    def test_booking_advice_requires_the_local_model(self):
        with patch(
            "app.services.conversation_model._load_model",
            side_effect=AIModelError("model not needed for this assertion"),
        ) as load_model:
            reply = generate_reply(
                {
                    "mode": "chat",
                    "scenario": None,
                    "messages": [],
                    "user_preferences": TEST_USER_PREFERENCES,
                },
                "Tôi muốn đặt phòng khách sạn, cần chuẩn bị gì?",
                knowledge_context=[],
            )
        self.assertIn("chưa học được.", reply)
        load_model.assert_not_called()

    def test_short_turns_use_a_smaller_generation_limit(self):
        class FakeTokenizer:
            eos_token_id = 0

            def apply_chat_template(self, *_args, **_kwargs):
                return "prompt"

            def __call__(self, *_args, **_kwargs):
                return {"input_ids": torch.tensor([[1, 2, 3]])}

            def decode(self, *_args, **_kwargs):
                return (
                    "你好。\n"
                    "Pinyin: Nǐ hǎo.\n"
                    "Tiếng Việt: Xin chào."
                )

        class FakeModel:
            def __init__(self):
                self.generation_limits = []
                self.generation_count = 0

            def generate(self, input_ids, **kwargs):
                self.generation_count += 1
                self.generation_limits.append(kwargs["max_new_tokens"])
                return torch.tensor([[1, 2, 3, 4]])

        model = FakeModel()
        tokenizer = FakeTokenizer()
        with patch(
            "app.services.conversation_model._load_model",
            return_value=(model, tokenizer, "cpu"),
        ):
            generate_reply(
                {"mode": "random", "scenario": "hotel", "messages": []},
                "我想订房。",
                knowledge_context=TEST_KNOWLEDGE_CONTEXT,
            )
            generate_reply(
                {"mode": "chat", "scenario": None, "messages": []},
                "酒店怎么说？",
                knowledge_context=TEST_KNOWLEDGE_CONTEXT,
            )

        self.assertEqual(model.generation_limits, [112, 128])
        self.assertEqual(model.generation_count, 2)

    def test_malformed_model_reply_is_retried_for_all_three_languages(self):
        responses = iter(
            [
                "您好！",
                "您好！\nPinyin: Nín hǎo!\nTiếng Việt: Xin chào!",
            ]
        )

        class FakeTokenizer:
            eos_token_id = 0

            def apply_chat_template(self, *_args, **_kwargs):
                return "prompt"

            def __call__(self, *_args, **_kwargs):
                return {"input_ids": torch.tensor([[1, 2, 3]])}

            def decode(self, *_args, **_kwargs):
                return next(responses)

        class FakeModel:
            def __init__(self):
                self.generation_count = 0

            def generate(self, input_ids, **_kwargs):
                self.generation_count += 1
                return torch.tensor([[1, 2, 3, 4]])

        model = FakeModel()
        with patch(
            "app.services.conversation_model._load_model",
            return_value=(model, FakeTokenizer(), "cpu"),
        ):
            reply = generate_reply(
                {"mode": "chat", "scenario": None, "messages": []},
                "你好",
                knowledge_context=TEST_KNOWLEDGE_CONTEXT,
            )

        self.assertIn("Pinyin:", reply)
        self.assertIn("Tiếng Việt:", reply)
        self.assertEqual(model.generation_count, 2)

    def test_reply_missing_required_languages_uses_explicit_fallback_after_retry(self):
        class FakeTokenizer:
            eos_token_id = 0

            def apply_chat_template(self, *_args, **_kwargs):
                return "prompt"

            def __call__(self, *_args, **_kwargs):
                return {"input_ids": torch.tensor([[1, 2, 3]])}

            def decode(self, *_args, **_kwargs):
                return "您好！"

        class FakeModel:
            def __init__(self):
                self.generation_count = 0

            def generate(self, input_ids, **_kwargs):
                self.generation_count += 1
                return torch.tensor([[1, 2, 3, 4]])

        model = FakeModel()
        with patch(
            "app.services.conversation_model._load_model",
            return_value=(model, FakeTokenizer(), "cpu"),
        ):
            reply = generate_reply(
                {"mode": "chat", "scenario": None, "messages": []},
                "你好",
                knowledge_context=TEST_KNOWLEDGE_CONTEXT,
            )

        self.assertEqual(
            reply,
            "对不起，我还没有学会回答这个问题。\n"
            "Pinyin: Duìbuqǐ, wǒ hái méiyǒu xuéhuì huídá zhège wèntí.\n"
            "Tiếng Việt: Xin lỗi, mình chưa hiểu nội dung bạn hỏi vì mình "
            "chưa học được.",
        )
        self.assertEqual(model.generation_count, 2)

    def test_roleplay_greeting_uses_scenario_opening_without_model(self):
        with patch("app.services.conversation_model._load_model") as load:
            reply = generate_reply(
                {"mode": "topic", "scenario": "airport", "messages": []},
                "你好",
                knowledge_context=[],
            )
        load.assert_not_called()
        self.assertTrue(reply.startswith("您好，欢迎来到机场。"))
        self.assertTrue(_has_required_response_format(reply))
        self.assertFalse(is_fallback_reply(reply))

    def test_roleplay_start_uses_scenario_opening_without_model(self):
        with patch("app.services.conversation_model._load_model") as load:
            reply = generate_reply(
                {"mode": "topic", "scenario": "hotel", "messages": []},
                None,
                start=True,
                knowledge_context=TEST_KNOWLEDGE_CONTEXT,
            )
        load.assert_not_called()
        self.assertTrue(reply.startswith("您好，欢迎来到酒店。"))
        self.assertTrue(_has_required_response_format(reply))

    def test_roleplay_turn_without_knowledge_still_calls_model(self):
        # Lượt đóng vai: 1 lần sinh câu trong vai + 1 lần dịch sang tiếng Việt;
        # pinyin tính bằng pypinyin thay vì để mô hình tự viết.
        outputs = iter(["好的，请出示您的护照。", "Vâng, xin xuất trình hộ chiếu."])

        class FakeTokenizer:
            eos_token_id = 0

            def apply_chat_template(self, *_args, **_kwargs):
                return "prompt"

            def __call__(self, *_args, **_kwargs):
                return {"input_ids": torch.tensor([[1, 2, 3]])}

            def decode(self, *_args, **_kwargs):
                return next(outputs)

        class FakeModel:
            def __init__(self):
                self.generation_count = 0

            def generate(self, input_ids, **_kwargs):
                self.generation_count += 1
                return torch.tensor([[1, 2, 3, 4]])

        model = FakeModel()
        with patch(
            "app.services.conversation_model._load_model",
            return_value=(model, FakeTokenizer(), "cpu"),
        ):
            reply = generate_reply(
                {"mode": "topic", "scenario": "airport", "messages": []},
                "我想办理登机手续。",
                knowledge_context=[],
            )
        self.assertEqual(
            reply,
            "好的，请出示您的护照。\n"
            "Pinyin: Hǎo de, qǐng chū shì nín de hù zhào.\n"
            "Tiếng Việt: Vâng, xin xuất trình hộ chiếu.",
        )
        self.assertTrue(_has_required_response_format(reply))
        self.assertEqual(model.generation_count, 2)

    def test_stream_greeting_yields_direct_reply_without_model(self):
        with patch("app.services.conversation_model._load_model") as load:
            events = list(
                generate_reply_stream(
                    {"mode": "topic", "scenario": "airport", "messages": []},
                    "你好",
                    knowledge_context=[],
                )
            )
        load.assert_not_called()
        self.assertEqual(events[0][0], "delta")
        self.assertEqual(events[-1][0], "final")
        self.assertTrue(events[-1][1].startswith("您好，欢迎来到机场。"))

    def test_ticket_question_uses_travel_intent_reply_without_model(self):
        with patch("app.services.conversation_model._load_model") as load:
            reply = generate_reply(
                {"mode": "topic", "scenario": "airport", "messages": []},
                "请问，哪里可以取票？",
                knowledge_context=[],
            )
        load.assert_not_called()
        self.assertIn("取票处", reply)
        self.assertTrue(_has_required_response_format(reply))
        self.assertFalse(is_fallback_reply(reply))

    def test_stream_yields_deltas_then_final(self):
        outputs = iter(["好的，请出示您的护照。", "Vâng, xin xuất trình hộ chiếu."])

        class FakeTokenizer:
            eos_token_id = 0

            def apply_chat_template(self, *_args, **_kwargs):
                return "prompt"

            def __call__(self, *_args, **_kwargs):
                return {"input_ids": torch.tensor([[1, 2, 3]])}

            def decode(self, *_args, **_kwargs):
                return next(outputs)

        class FakeModel:
            def generate(self, input_ids=None, **kwargs):
                return torch.tensor([[1, 2, 3, 4]])

        with patch(
            "app.services.conversation_model._load_model",
            return_value=(FakeModel(), FakeTokenizer(), "cpu"),
        ):
            events = list(
                generate_reply_stream(
                    {"mode": "topic", "scenario": "airport", "messages": []},
                    "我想办理登机手续。",
                    knowledge_context=[],
                )
            )
        deltas = [payload for kind, payload in events if kind == "delta"]
        # Dòng chữ Hán được gửi trước để giao diện hiện và đọc sớm.
        self.assertEqual("".join(deltas), "好的，请出示您的护照。\n")
        self.assertEqual(events[-1][0], "final")
        self.assertTrue(events[-1][1].startswith("好的，请出示您的护照。\nPinyin: "))

    def test_generic_stream_yields_deltas_then_final(self):
        valid_reply = (
            "我想办理登机手续。\n"
            "Pinyin: Wǒ xiǎng bànlǐ dēngjī shǒuxù.\n"
            "Tiếng Việt: Tôi muốn làm thủ tục lên máy bay."
        )

        class FakeTokenizer:
            eos_token_id = 0

            def apply_chat_template(self, *_args, **_kwargs):
                return "prompt"

            def __call__(self, *_args, **_kwargs):
                return {"input_ids": torch.tensor([[1, 2, 3]])}

            def decode(self, *_args, **_kwargs):
                return valid_reply

        class FakeModel:
            def generate(self, input_ids=None, **kwargs):
                streamer = kwargs.get("streamer")
                if streamer is not None:
                    streamer.on_finalized_text("我想")
                    streamer.on_finalized_text("办理登机手续。\n")
                return torch.tensor([[1, 2, 3, 4]])

        with patch(
            "app.services.conversation_model._load_model",
            return_value=(FakeModel(), FakeTokenizer(), "cpu"),
        ):
            events = list(
                generate_reply_stream(
                    {"mode": "random", "scenario": "airport", "messages": []},
                    "我想办理登机手续。",
                    knowledge_context=[],
                )
            )
        deltas = [payload for kind, payload in events if kind == "delta"]
        self.assertEqual("".join(deltas), "我想办理登机手续。\n")
        self.assertEqual(events[-1], ("final", valid_reply))

    def test_model_unavailable_returns_service_unavailable_without_saving(self):
        conversation_id = UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f")
        conversation = {
            "id": str(conversation_id),
            "mode": "chat",
            "scenario": None,
            "messages": [],
        }

        with (
            patch(
                "app.routes.conversations.get_conversation",
                return_value=conversation,
            ),
            patch(
                "app.routes.conversations.retrieve_relevant_knowledge",
                return_value=TEST_KNOWLEDGE_CONTEXT,
            ),
            patch(
                "app.routes.conversations.get_ai_runtime_instructions",
                return_value="",
            ),
            patch(
                "app.routes.conversations.get_ai_prohibited_terms",
                return_value=[],
            ),
            patch(
                "app.routes.conversations.get_ai_user_preferences",
                return_value=TEST_USER_PREFERENCES,
            ),
            patch(
                "app.routes.conversations.generate_reply",
                side_effect=AIModelError("model unavailable"),
            ),
            patch("app.routes.conversations.add_conversation_turn") as save_turn,
        ):
            with self.assertRaises(HTTPException) as raised:
                create_conversation_turn_endpoint(
                    conversation_id,
                    UserMessageCreate(content="你好"),
                    current_user=USER_CLAIMS,
                )

        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(raised.exception.detail, "model unavailable")
        save_turn.assert_not_called()


class VoiceTurnEndpointTests(unittest.TestCase):
    def test_conversation_history_requires_a_user_access_token(self):
        response = TestClient(app).get("/api/v1/conversations")

        self.assertEqual(response.status_code, 401)

    def test_voice_turn_transcribes_generates_and_persists_one_turn(self):
        conversation_id = UUID("a329f543-c0a6-4713-8872-8d55ae2e9a1f")
        now = datetime.now().isoformat()
        conversation = {
            "id": str(conversation_id),
            "mode": "topic",
            "scenario": "hotel",
            "messages": [],
        }
        saved_messages = [
            {
                "id": 1,
                "conversation_id": str(conversation_id),
                "sequence_no": 1,
                "role": "user",
                "task_type": "speaking",
                "content": "你好，我想订房。",
                "citations": None,
                "metadata": None,
                "created_at": now,
            },
            {
                "id": 2,
                "conversation_id": str(conversation_id),
                "sequence_no": 2,
                "role": "assistant",
                "task_type": "speaking",
                "content": "好的，您想住几晚？",
                "citations": None,
                "metadata": None,
                "created_at": now,
            },
        ]

        with (
            patch(
                "app.routes.conversations.transcribe_audio",
                return_value="你好，我想订房。",
            ),
            patch(
                "app.routes.conversations.get_conversation",
                return_value=conversation,
            ),
            patch(
                "app.routes.conversations.retrieve_relevant_knowledge",
                return_value=TEST_KNOWLEDGE_CONTEXT,
            ),
            patch(
                "app.routes.conversations.get_ai_runtime_instructions",
                return_value="",
            ),
            patch(
                "app.routes.conversations.get_ai_prohibited_terms",
                return_value=[],
            ),
            patch(
                "app.routes.conversations.get_ai_user_preferences",
                return_value=TEST_USER_PREFERENCES,
            ),
            patch(
                "app.routes.conversations.generate_reply",
                return_value="好的，您想住几晚？",
            ),
            patch(
                "app.routes.conversations.add_conversation_turn",
                return_value=saved_messages,
            ) as save_turn,
        ):
            with patch.dict(
                os.environ,
                {"JWT_SECRET": base64.b64encode(TEST_JWT_KEY).decode("ascii")},
            ):
                response = TestClient(app).post(
                    f"/api/v1/conversations/{conversation_id}/voice-turn",
                    content=b"audio bytes",
                    headers={
                        "content-type": "audio/webm",
                        "authorization": f"Bearer {make_user_access_token()}",
                    },
                )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["transcript"], "你好，我想订房。")
        self.assertEqual(
            response.json()["assistant_message"]["content"],
            "好的，您想住几晚？",
        )
        self.assertEqual(save_turn.call_args.args[1], "你好，我想订房。")
        self.assertEqual(save_turn.call_args.args[3], "speaking")


class AudioDecodeTests(unittest.TestCase):
    def test_decodes_wave_audio_as_mono_16khz_float_samples(self):
        source = io.BytesIO()
        with wave.open(source, "wb") as recording:
            recording.setnchannels(1)
            recording.setsampwidth(2)
            recording.setframerate(16000)
            recording.writeframes(b"\x00\x00" * 1600)

        samples = decode_audio(source.getvalue())

        self.assertEqual(samples.dtype, np.float32)
        self.assertEqual(samples.shape, (1600,))

    def test_rejects_an_invalid_audio_recording(self):
        with self.assertRaises(AudioInputError):
            decode_audio(b"not audio")

    def test_transcription_uses_the_model_input_dtype(self):
        class FakeModel:
            dtype = torch.float16

            def generate(self, input_features, **_kwargs):
                if input_features.dtype != self.dtype:
                    raise AssertionError("features must match model dtype")
                return torch.tensor([[1, 2]])

        class FakeProcessor:
            def __call__(self, _waveform, **_kwargs):
                return SimpleNamespace(
                    input_features=torch.ones((1, 80, 16), dtype=torch.float32)
                )

            def batch_decode(self, _predictions, **_kwargs):
                return ["你好"]

        with (
            patch(
                "app.services.speech_recognition.decode_audio",
                return_value=np.zeros(1600, dtype=np.float32),
            ),
            patch(
                "app.services.speech_recognition._load_model",
                return_value=(FakeModel(), FakeProcessor(), "cpu"),
            ),
        ):
            transcript = transcribe_audio(b"audio")

        self.assertEqual(transcript, "你好")


if __name__ == "__main__":
    unittest.main()
