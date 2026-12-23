import asyncio
import contextlib
import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import torch

from app.dataset.schema_v4 import to_pinyin
from app.services.llm import conversation_model
from app.services.llm.conversation_model import generate_reply, learner_suggestion
from app.services.llm.roleplay import (
    UNTRANSLATED_VI,
    dataset_suggestion,
    is_roleplay_conversation,
    is_vietnamese_learner_line,
    parse_roleplay_line,
    parse_suggestion,
    parse_translation,
    roleplay_messages,
)

AIRPORT = {"id": "c-1", "mode": "topic", "scenario": "airport", "messages": []}


class SequenceTokenizer:
    """Tokenizer giả: mỗi lần decode trả câu tiếp theo trong danh sách."""

    eos_token_id = 0

    def __init__(self, outputs):
        self.outputs = iter(outputs)
        self.prompts = []

    def apply_chat_template(self, messages, **_kwargs):
        self.prompts.append(messages)
        return "prompt"

    def __call__(self, *_args, **_kwargs):
        return {"input_ids": torch.tensor([[1, 2, 3]])}

    def decode(self, *_args, **_kwargs):
        return next(self.outputs)


class AdapterModel:
    """Mô hình giả có LoRA: ghi lại lần sinh nào chạy khi adapter bị tắt."""

    def __init__(self):
        self.adapter_enabled = True
        self.calls = []

    @contextlib.contextmanager
    def disable_adapter(self):
        self.adapter_enabled = False
        try:
            yield
        finally:
            self.adapter_enabled = True

    def generate(self, input_ids=None, **kwargs):
        self.calls.append((self.adapter_enabled, kwargs["max_new_tokens"]))
        return torch.tensor([[1, 2, 3, 4]])


class RoleplayHelperTests(unittest.TestCase):
    def test_detects_vietnamese_learner_lines(self):
        self.assertTrue(is_vietnamese_learner_line("Máy bay bị trễ rồi à"))
        self.assertTrue(is_vietnamese_learner_line("toi muon gui hanh ly"))
        self.assertFalse(is_vietnamese_learner_line("飞机晚点了吗？"))
        self.assertFalse(is_vietnamese_learner_line("Cổng 登机口 ở đâu"))
        self.assertFalse(is_vietnamese_learner_line("123 ?"))
        self.assertFalse(is_vietnamese_learner_line(""))

    def test_only_topic_mode_with_known_scenario_is_roleplay(self):
        self.assertTrue(is_roleplay_conversation(AIRPORT))
        self.assertFalse(is_roleplay_conversation({"mode": "chat", "scenario": None}))
        self.assertFalse(is_roleplay_conversation({"mode": "random", "scenario": "airport"}))
        self.assertFalse(is_roleplay_conversation({"mode": "topic", "scenario": "moon"}))

    def test_dataset_suggestion_matches_reviewed_vietnamese_line(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "travel_zh_v4.jsonl"
            records = [
                {"category": "generation", "assistant_zh": "飞机晚点了吗？",
                 "assistant_pinyin": "Fēijī wǎndiǎn le ma?", "assistant_vi": "Máy bay bị trễ rồi à?"},
                {"category": "out_of_scope", "assistant_zh": "对不起。",
                 "assistant_pinyin": "Duìbuqǐ.", "assistant_vi": "Xin lỗi."},
                {"category": "dialogue", "assistant_zh": "好的。", "assistant_pinyin": "Hǎo de.",
                 "assistant_vi": "Được.", "turns": [
                     {"speaker": "user", "zh": "我要托运行李。", "pinyin": "Wǒ yào tuōyùn xíngli.",
                      "vi": "Tôi muốn ký gửi hành lý."},
                 ]},
            ]
            path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in records), encoding="utf-8")
            found = dataset_suggestion("máy bay bị trễ rồi à", path)
            self.assertEqual(found["zh"], "飞机晚点了吗？")
            self.assertEqual(found["pinyin"], "Fēijī wǎndiǎn le ma?")
            self.assertEqual(found["source"], "dataset")
            self.assertEqual(dataset_suggestion("Tôi muốn ký gửi hành lý", path)["zh"], "我要托运行李。")
            # Gần đúng: bỏ từ đệm "vậy" vẫn khớp; câu khác nghĩa thì không.
            self.assertEqual(dataset_suggestion("Máy bay bị trễ rồi vậy", path)["vi"], "Máy bay bị trễ rồi à?")
            self.assertIsNone(dataset_suggestion("Tôi muốn ký gửi xe máy", path))
            self.assertIsNone(dataset_suggestion("hành lý", path))
            # Câu từ chối ngoài phạm vi không được dùng làm gợi ý.
            self.assertIsNone(dataset_suggestion("Xin lỗi", path))

    def test_model_suggestion_is_validated_and_gets_computed_pinyin(self):
        parsed = parse_suggestion("请问，第5号门在哪里？\nPinyin: sai", "Cổng số 5 ở đâu")
        self.assertEqual(parsed["zh"], "请问，第5号门在哪里？")
        self.assertEqual(parsed["pinyin"], to_pinyin("请问，第5号门在哪里？"))
        self.assertEqual(parsed["source"], "model")
        self.assertIsNone(parse_suggestion("我被 lost 身份证了。", "tôi bị mất hộ chiếu"))
        self.assertIsNone(parse_suggestion("Xin lỗi", "x"))

    def test_roleplay_line_rejects_echo_and_strips_speaker(self):
        self.assertEqual(parse_roleplay_line("工作人员：好的，请稍等。", "飞机晚点了吗？"), "好的，请稍等。")
        self.assertIsNone(parse_roleplay_line("飞机晚点了吗？", "飞机晚点了吗"))
        self.assertIsNone(parse_roleplay_line("Mình không biết.", "飞机晚点了吗？"))

    def test_translation_must_be_vietnamese_only(self):
        self.assertEqual(parse_translation("Tiếng Việt: Xin chờ một chút."), "Xin chờ một chút.")
        self.assertIsNone(parse_translation("Vui lòng cho biết loại行李."))

    def test_history_uses_chinese_lines_and_suggestions(self):
        conversation = dict(AIRPORT, messages=[
            {"role": "assistant", "content": "您好，欢迎来到机场。\nPinyin: x\nTiếng Việt: y"},
            {"role": "user", "content": "Máy bay bị trễ rồi à",
             "metadata": {"suggestion": {"zh": "飞机晚点了吗？"}}},
            {"role": "assistant", "content": "是的，晚点一个小时。\nPinyin: x\nTiếng Việt: y"},
            {"role": "user", "content": "ok"},
        ])
        messages = roleplay_messages(conversation, "我可以去哪里等？")
        self.assertEqual(messages[0]["role"], "system")
        self.assertIn("机场的工作人员", messages[0]["content"])
        history = [m["content"] for m in messages[5:]]
        # Câu AI đứng đầu bị bỏ, câu tiếng Việt không có gợi ý không đưa vào mô hình.
        self.assertEqual(history, ["飞机晚点了吗？", "是的，晚点一个小时。", "我可以去哪里等？"])


class RoleplayGenerationTests(unittest.TestCase):
    def run_turn(self, outputs, message, suggestion=None):
        model = AdapterModel()
        tokenizer = SequenceTokenizer(outputs)
        with (
            patch.object(conversation_model, "_load_model", return_value=(model, tokenizer, "cpu")),
            patch.object(conversation_model, "_served_model_b_adapter", "adapter-dir"),
        ):
            reply = generate_reply(AIRPORT, message, learner_suggestion=suggestion)
        return reply, model, tokenizer

    def test_vietnamese_line_is_answered_in_character_with_lora_disabled(self):
        suggestion = {"zh": "飞机晚点了吗？", "pinyin": "Fēijī wǎndiǎn le ma?", "vi": "Máy bay bị trễ rồi à"}
        reply, model, tokenizer = self.run_turn(
            ["请稍等，我帮您查一下。", "Xin chờ một chút, tôi kiểm tra giúp bạn."],
            "Máy bay bị trễ rồi à",
            suggestion,
        )
        self.assertEqual(reply.splitlines(), [
            "请稍等，我帮您查一下。",
            f"Pinyin: {to_pinyin('请稍等，我帮您查一下。')}",
            "Tiếng Việt: Xin chờ một chút, tôi kiểm tra giúp bạn.",
        ])
        self.assertEqual(model.calls, [
            (False, conversation_model.MAX_ROLEPLAY_LINE_TOKENS),
            (False, conversation_model.MAX_TRANSLATION_TOKENS),
        ])
        # Mô hình đóng vai nhận câu tiếng Trung đã gợi ý, không phải câu tiếng Việt.
        self.assertEqual(tokenizer.prompts[0][-1]["content"], "飞机晚点了吗？")

    def test_echoed_reply_is_retried_then_clarifies(self):
        reply, model, _ = self.run_turn(["飞机晚点了吗？", "飞机晚点了吗"], "飞机晚点了吗？")
        self.assertTrue(reply.startswith("对不起，我没听懂。"))
        self.assertEqual(len(model.calls), 2)

    def test_untranslatable_reply_keeps_chinese_with_notice(self):
        reply, _, _ = self.run_turn(["好的，请稍等。", "好的。", "好的。"], "我要登机。")
        self.assertEqual(reply.splitlines()[2], f"Tiếng Việt: {UNTRANSLATED_VI}")

    def test_suggestion_matching_travel_intent_uses_reviewed_reply(self):
        reply, model, _ = self.run_turn([], "tôi muốn gửi hành lý", {"zh": "我要托运行李。"})
        self.assertIn("托运", reply.splitlines()[0])
        self.assertEqual(model.calls, [])

    def test_learner_suggestion_prefers_dataset_then_model_with_lora(self):
        with patch.object(conversation_model, "_load_model") as load:
            self.assertIsNone(learner_suggestion(AIRPORT, "飞机晚点了吗？"))
            self.assertIsNone(learner_suggestion({"mode": "chat", "scenario": None}, "xin chào"))
            with patch.object(conversation_model, "dataset_suggestion", return_value={"zh": "飞机晚点了吗？"}):
                self.assertEqual(learner_suggestion(AIRPORT, "Máy bay bị trễ rồi à")["zh"], "飞机晚点了吗？")
            load.assert_not_called()

        model = AdapterModel()
        with (
            patch.object(conversation_model, "dataset_suggestion", return_value=None),
            patch.object(conversation_model, "_load_model",
                         return_value=(model, SequenceTokenizer(["5号登机口在哪里？"]), "cpu")),
        ):
            found = learner_suggestion(AIRPORT, "Cổng số 5 ở đâu")
        self.assertEqual(found["zh"], "5号登机口在哪里？")
        self.assertEqual(model.calls, [(True, conversation_model.MAX_SUGGESTION_TOKENS)])


class RoleplayRouteTests(unittest.TestCase):
    def test_stream_emits_suggestion_and_saves_it_with_user_message(self):
        from app.api import conversations

        suggestion = {"zh": "飞机晚点了吗？", "pinyin": "Fēijī wǎndiǎn le ma?",
                      "vi": "Máy bay bị trễ rồi à", "source": "dataset"}
        reply = "请稍等。\nPinyin: Qǐng shāo děng.\nTiếng Việt: Xin chờ một chút."
        now = datetime(2026, 12, 23)
        saved = [
            {"id": 1, "conversation_id": "11111111-1111-1111-1111-111111111111", "sequence_no": 2,
             "role": "user", "task_type": "conversation", "content": "Máy bay bị trễ rồi à",
             "citations": None, "metadata": {"suggestion": suggestion}, "created_at": now},
            {"id": 2, "conversation_id": "11111111-1111-1111-1111-111111111111", "sequence_no": 3,
             "role": "assistant", "task_type": "conversation", "content": reply,
             "citations": [], "metadata": None, "created_at": now},
        ]

        def fake_stream(*_args, **kwargs):
            self.assertEqual(kwargs["learner_suggestion"], suggestion)
            yield ("delta", "请稍等。\n")
            yield ("final", reply)

        async def collect():
            return [event async for event in conversations._stream_turn_events(
                "11111111-1111-1111-1111-111111111111", "Máy bay bị trễ rồi à", "conversation", "student-1",
            )]

        with (
            patch.object(conversations, "_load_stream_context", return_value=(dict(AIRPORT), [])),
            patch.object(conversations, "_load_sentence_patterns", return_value=[]),
            patch.object(conversations, "_training_example_reply", return_value=None),
            patch.object(conversations, "retrieve_relevant_knowledge") as retrieve,
            patch.object(conversations, "get_ai_runtime_instructions", return_value=""),
            patch.object(conversations, "learner_suggestion", return_value=suggestion),
            patch.object(conversations, "generate_reply_stream", side_effect=fake_stream),
            patch.object(conversations, "add_conversation_turn", return_value=saved) as save_turn,
        ):
            events = asyncio.run(collect())

        payloads = [json.loads(event[len("data: "):]) for event in events]
        self.assertEqual([p["type"] for p in payloads], ["suggestion", "delta", "done"])
        self.assertEqual(payloads[0]["suggestion"], suggestion)
        self.assertEqual(payloads[2]["user_message"]["metadata"]["suggestion"], suggestion)
        self.assertEqual(save_turn.call_args.kwargs["user_suggestion"], suggestion)
        # Đóng vai không gắn trích dẫn tài liệu.
        retrieve.assert_not_called()
        self.assertEqual(save_turn.call_args.args[5], [])


if __name__ == "__main__":
    unittest.main()
