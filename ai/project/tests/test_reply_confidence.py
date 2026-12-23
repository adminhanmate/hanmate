"""Độ tin cậy của câu trả lời AI: tính từ xác suất token và lưu vào metadata."""

import math
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from uuid import UUID

import torch

from app.repositories.conversations import _decode_json_fields, assistant_metadata
from app.api.conversations import create_conversation_turn_endpoint
from app.schemas.learner import UserMessageCreate
from app.services.llm.conversation_model import (
    ModelReply,
    generate_reply,
    mean_token_confidence,
    reply_confidence,
    reply_source,
)

VALID_REPLY = (
    "我想订一间房。\n"
    "Pinyin: Wǒ xiǎng dìng yì jiān fáng.\n"
    "Tiếng Việt: Tôi muốn đặt một phòng."
)
USER_CLAIMS = {"sub": "student-42", "role": "USER"}
TEST_USER_PREFERENCES = {
    "display_name": "Hải",
    "assistant_pronoun": "mình",
    "user_pronoun": "bạn",
}


def _one_hot_logits(token_id: int, probability: float, vocab: int = 8):
    """Logits sao cho softmax gán đúng `probability` cho token_id (phần còn lại chia đều)."""
    rest = (1 - probability) / (vocab - 1)
    probs = torch.full((vocab,), rest)
    probs[token_id] = probability
    return torch.log(probs).unsqueeze(0)  # (batch=1, vocab)


class FakeTokenizer:
    eos_token_id = 0
    all_special_ids = [0]

    def apply_chat_template(self, *_args, **_kwargs):
        return "prompt"

    def __call__(self, *_args, **_kwargs):
        return {"input_ids": torch.tensor([[1, 2, 3]])}

    def decode(self, *_args, **_kwargs):
        return VALID_REPLY


class FakeModelWithLogits:
    """Sinh 2 token nội dung (xác suất 0.9 và 0.4) rồi EOS (bị bỏ qua khi tính)."""

    def generate(self, input_ids=None, **kwargs):
        assert kwargs.get("return_dict_in_generate") is True
        assert kwargs.get("output_logits") is True
        generated = torch.tensor([[5, 6, 0]])
        return SimpleNamespace(
            sequences=torch.cat([input_ids, generated], dim=-1),
            logits=(
                _one_hot_logits(5, 0.9),
                _one_hot_logits(6, 0.4),
                _one_hot_logits(0, 0.01),
            ),
        )


class MeanTokenConfidenceTest(unittest.TestCase):
    def test_geometric_mean_of_token_probabilities(self):
        logprobs = [math.log(0.9), math.log(0.4)]
        self.assertAlmostEqual(mean_token_confidence(logprobs), 0.6, places=6)

    def test_empty_sequence_has_no_confidence(self):
        self.assertIsNone(mean_token_confidence([]))


class ReplyConfidenceTest(unittest.TestCase):
    def test_model_reply_keeps_text_and_confidence(self):
        reply = ModelReply(VALID_REPLY, 0.83)
        self.assertEqual(reply, VALID_REPLY)
        self.assertAlmostEqual(reply_confidence(reply), 0.83)

    def test_plain_strings_have_no_confidence(self):
        self.assertIsNone(reply_confidence(VALID_REPLY))
        self.assertIsNone(reply_confidence(ModelReply(VALID_REPLY, None)))
        self.assertIsNone(reply_confidence(ModelReply(VALID_REPLY, float("nan"))))

    def test_confidence_is_clamped_to_unit_interval(self):
        self.assertEqual(reply_confidence(ModelReply("x", 1.2)), 1.0)
        self.assertEqual(reply_confidence(ModelReply("x", -0.1)), 0.0)


class AssistantMetadataTest(unittest.TestCase):
    def test_confidence_is_stored_rounded(self):
        self.assertEqual(
            assistant_metadata("qwen", 0.612345),
            {"model": "qwen", "confidence": 0.6123},
        )

    def test_without_confidence_only_model_is_stored(self):
        self.assertEqual(assistant_metadata("qwen"), {"model": "qwen"})


class GenerateReplyConfidenceTest(unittest.TestCase):
    def test_generated_reply_carries_confidence_from_raw_logits(self):
        with patch(
            "app.services.llm.conversation_model._load_model",
            return_value=(FakeModelWithLogits(), FakeTokenizer(), "cpu"),
        ):
            reply = generate_reply(
                {
                    # Luồng sinh chung (random); lượt đóng vai topic có test riêng.
                    "mode": "random",
                    "scenario": "hotel",
                    "messages": [],
                    "user_preferences": TEST_USER_PREFERENCES,
                },
                "我想订房。",
                knowledge_context=[],
            )

        self.assertEqual(reply, VALID_REPLY)
        # EOS bị bỏ qua → trung bình nhân của 0.9 và 0.4 = 0.6
        self.assertAlmostEqual(reply_confidence(reply), 0.6, places=4)


class TurnSavesConfidenceTest(unittest.TestCase):
    conversation_id = UUID("11111111-1111-1111-1111-111111111111")

    def _run_turn(self, generated_reply, prohibited_terms=()):
        conversation = {
            "id": str(self.conversation_id),
            "mode": "topic",
            "scenario": "hotel",
            "messages": [],
        }
        with (
            patch("app.api.conversations.get_conversation", return_value=conversation),
            patch("app.api.conversations.get_ai_prohibited_terms", return_value=list(prohibited_terms)),
            patch("app.api.conversations.get_ai_user_preferences", return_value=TEST_USER_PREFERENCES),
            patch("app.api.conversations.retrieve_relevant_knowledge", return_value=[]),
            patch("app.api.conversations.get_ai_runtime_instructions", return_value=""),
            patch("app.api.conversations._training_example_reply", return_value=None),
            patch("app.api.conversations.generate_reply", return_value=generated_reply),
            patch("app.api.conversations.add_conversation_turn", return_value=None) as save_turn,
        ):
            with self.assertRaises(Exception):
                # add_conversation_turn trả None → 404; chỉ cần kiểm tra tham số đã lưu.
                create_conversation_turn_endpoint(
                    self.conversation_id,
                    UserMessageCreate(content="我想订房。"),
                    current_user=USER_CLAIMS,
                )
        return save_turn

    def test_model_reply_confidence_is_saved(self):
        save_turn = self._run_turn(ModelReply(VALID_REPLY, 0.72))
        self.assertAlmostEqual(save_turn.call_args.kwargs["assistant_confidence"], 0.72)

    def test_moderated_reply_has_no_confidence(self):
        save_turn = self._run_turn(ModelReply(VALID_REPLY, 0.72), prohibited_terms=["一间"])
        self.assertIsNone(save_turn.call_args.kwargs["assistant_confidence"])
        self.assertEqual(save_turn.call_args.kwargs["assistant_source"], "moderation")

    def test_reply_source_is_saved(self):
        model_turn = self._run_turn(ModelReply(VALID_REPLY, 0.72))
        self.assertEqual(model_turn.call_args.kwargs["assistant_source"], "model")
        template_turn = self._run_turn(VALID_REPLY)
        self.assertEqual(template_turn.call_args.kwargs["assistant_source"], "template")

    def test_saved_message_json_columns_are_decoded(self):
        # MySQL trả cột JSON dạng chuỗi: tin vừa lưu phải được giải mã như khi đọc lại,
        # để giao diện thấy độ tin cậy/nguồn ngay trong sự kiện "done" của stream.
        row = {
            "metadata": '{"model": "qwen", "confidence": 0.65, "source": "model"}',
            "citations": b'[{"title": "Hotel"}]',
        }
        decoded = _decode_json_fields(row)
        self.assertEqual(decoded["metadata"]["confidence"], 0.65)
        self.assertEqual(decoded["citations"], [{"title": "Hotel"}])
        self.assertEqual(_decode_json_fields({"metadata": None, "citations": None})["metadata"], None)

    def test_reply_source_and_metadata(self):
        self.assertEqual(reply_source(ModelReply("x", 0.5)), "model")
        self.assertEqual(reply_source("x"), "template")
        self.assertEqual(
            assistant_metadata("qwen", None, None, "template"),
            {"model": "qwen", "source": "template"},
        )


if __name__ == "__main__":
    unittest.main()
