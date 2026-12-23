import base64
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.services.learning.sentence_practice import (
    analyze_grammar,
    explain_diff,
    fix_time_order,
    practice_sentence,
    sentence_pinyin,
)
from app.services.learning.dataset_lookup import load_index

RECORDS = [
    {"category": "generation", "assistant_zh": "飞机晚点了吗？", "assistant_pinyin": "Fēijī wǎndiǎn le ma?",
     "assistant_vi": "Máy bay bị trễ rồi à?"},
    {"category": "qa", "assistant_zh": "洗手间在哪里？", "assistant_pinyin": "Xǐshǒujiān zài nǎlǐ?",
     "assistant_vi": "Nhà vệ sinh ở đâu?"},
    {"category": "correction", "wrong_zh": "我要一个票。", "is_correct": False, "error_type": "measure_word",
     "explanation_vi": "Vé dùng lượng từ 张.", "assistant_zh": "我要一张票。",
     "assistant_pinyin": "Wǒ yào yì zhāng piào.", "assistant_vi": "Tôi muốn một vé."},
    {"category": "grammar", "pattern": "太 + tính từ + 了", "explanation_vi": "Diễn tả mức độ quá.",
     "assistant_zh": "太贵了。", "assistant_pinyin": "Tài guì le.", "assistant_vi": "Đắt quá."},
    {"category": "vocabulary", "term_zh": "护照", "term_pinyin": "hùzhào", "term_vi": "hộ chiếu",
     "part_of_speech": "noun", "assistant_zh": "这是我的护照。", "assistant_pinyin": "Zhè shì wǒ de hùzhào.",
     "assistant_vi": "Đây là hộ chiếu của tôi."},
]


class FakeModel:
    """Mô hình giả: trả câu soạn sẵn và ghi lại các lần gọi."""

    def __init__(self, suggest="", correct=None, translate="Nghĩa tiếng Việt."):
        self.suggest_output = suggest
        self.correct_output = correct
        self.translate_output = translate
        self.calls = []

    def suggest(self, text):
        self.calls.append(("suggest", text))
        return self.suggest_output

    def correct(self, zh):
        self.calls.append(("correct", zh))
        return zh if self.correct_output is None else self.correct_output

    def translate(self, zh):
        self.calls.append(("translate", zh))
        return self.translate_output


class BrokenModel(FakeModel):
    def correct(self, zh):
        raise RuntimeError("GPU unavailable")

    def suggest(self, text):
        raise RuntimeError("GPU unavailable")


class SentencePracticeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / "travel_zh_v4.jsonl"
        self.path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in RECORDS), encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def run_practice(self, text, model):
        return practice_sentence(text, model, [], self.path)

    def test_vietnamese_found_in_dataset_needs_no_model(self):
        model = FakeModel()
        result = self.run_practice("Máy bay bị trễ rồi à", model)
        self.assertEqual(result["status"], "translated")
        self.assertEqual(result["sentence"]["zh"], "飞机晚点了吗？")
        self.assertEqual(result["sentence"]["pinyin"], "Fēijī wǎndiǎn le ma?")
        self.assertEqual(result["sentence"]["source"], "dataset")
        self.assertEqual(result["notices"], [])
        self.assertEqual(model.calls, [])
        labels = [segment["label"] for segment in result["grammar"]["segments"]]
        self.assertIn("Trợ từ nghi vấn 吗", labels)

    def test_vietnamese_translated_by_model_is_flagged(self):
        model = FakeModel(suggest="请问，5号登机口在哪里？\nPinyin: sai")
        result = self.run_practice("Cổng số 5 ở đâu vậy", model)
        self.assertEqual(result["sentence"]["zh"], "请问，5号登机口在哪里？")
        self.assertEqual(result["sentence"]["source"], "model")
        self.assertIn("wǔ", result["sentence"]["pinyin"])
        self.assertTrue(result["notices"])

    def test_untranslatable_vietnamese_is_unsure(self):
        result = self.run_practice("blah blah", FakeModel(suggest="I don't know"))
        self.assertEqual(result["status"], "unsure")
        self.assertIsNone(result["sentence"])
        self.assertEqual(self.run_practice("blah blah", BrokenModel())["status"], "unsure")

    def test_known_correct_chinese_sentence(self):
        model = FakeModel()
        result = self.run_practice("洗手间在哪里", model)
        self.assertEqual(result["status"], "correct")
        self.assertEqual(result["corrections"], [])
        self.assertEqual(result["sentence"]["vi"], "Nhà vệ sinh ở đâu?")
        self.assertEqual(model.calls, [])

    def test_dataset_correction_uses_reviewed_explanation(self):
        result = self.run_practice("我要一个票。", FakeModel())
        self.assertEqual(result["status"], "corrected")
        self.assertEqual(result["sentence"]["zh"], "我要一张票。")
        self.assertEqual(result["sentence"]["pinyin"], "Wǒ yào yì zhāng piào.")
        self.assertIn("Vé dùng lượng từ 张.", result["explanation"])
        self.assertIn("张", result["corrections"][0]["message"])

    def test_model_correction_is_explained(self):
        model = FakeModel(correct="洗手间在哪里？")
        result = self.run_practice("洗手间在哪里吗？", model)
        self.assertEqual(result["status"], "corrected")
        self.assertEqual(result["corrections"][0]["type"], "extra_word")
        self.assertIn("哪里", result["corrections"][0]["message"])
        # Nghĩa lấy từ dataset vì câu đúng có trong dữ liệu đã soát tay.
        self.assertEqual(result["sentence"]["vi_source"], "dataset")

    def test_correct_sentence_reported_correct_by_model(self):
        model = FakeModel(translate="Tôi mua ba cuốn sách.")
        result = self.run_practice("我买了三本书。", model)
        self.assertEqual(result["status"], "correct")
        self.assertEqual(result["sentence"]["vi"], "Tôi mua ba cuốn sách.")
        self.assertEqual(result["sentence"]["vi_source"], "model")

    def test_time_word_order_rule_runs_before_model(self):
        model = FakeModel()
        result = self.run_practice("我想去机场明天。", model)
        self.assertEqual(result["sentence"]["zh"], "我明天想去机场。")
        self.assertEqual(result["sentence"]["source"], "rule")
        self.assertEqual(result["corrections"][0]["type"], "word_order")
        self.assertEqual(model.calls[0], ("correct", "我明天想去机场。"))

    def test_model_rewrite_that_changes_meaning_is_ignored(self):
        model = FakeModel(correct="今天天气非常好，我们去公园散步吧。")
        result = self.run_practice("我买了三本书。", model)
        self.assertEqual(result["status"], "correct")
        self.assertEqual(result["sentence"]["zh"], "我买了三本书。")

    def test_model_unavailable_does_not_claim_correct(self):
        result = self.run_practice("我买了三本书。", BrokenModel())
        self.assertEqual(result["status"], "unsure")
        self.assertIsNone(result["sentence"])


class GrammarAndDiffTests(unittest.TestCase):
    def test_pos_grammar_breakdown(self):
        grammar = analyze_grammar("我明天想去机场。")
        self.assertEqual(grammar["source"], "auto")
        self.assertEqual(
            [(s["text"], s["label"]) for s in grammar["segments"]],
            [("我", "Chủ ngữ"), ("明天", "Thời gian"), ("想", "Động từ năng nguyện"),
             ("去", "Động từ"), ("机场", "Tân ngữ")],
        )
        self.assertEqual(grammar["pattern"], "Chủ ngữ + Thời gian + Động từ năng nguyện + Động từ + Tân ngữ")

    def test_measure_word_is_split_and_particles_are_fixed(self):
        segments = analyze_grammar("我们昨天在北京买了三本书。")["segments"]
        pairs = [(s["text"], s["label"], s["kind"]) for s in segments]
        self.assertIn(("三", "Số từ", "slot"), pairs)
        self.assertIn(("本", "Lượng từ", "slot"), pairs)
        self.assertIn(("北京", "Địa điểm", "slot"), pairs)
        self.assertIn("fixed", [kind for text, _label, kind in pairs if text == "了"])

    def test_admin_pattern_and_dataset_grammar_take_priority(self):
        patterns = [{"id": 1, "pattern": "S + 想 + V + O", "title": "Muốn làm gì", "explanation": "Diễn tả mong muốn."}]
        self.assertEqual(analyze_grammar("我想去机场。", patterns)["source"], "pattern")
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "d.jsonl"
            path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in RECORDS), encoding="utf-8")
            grammar = analyze_grammar("这件衣服太贵了。", [], load_index(path))
        self.assertEqual(grammar["source"], "dataset")
        self.assertEqual(grammar["pattern"], "太 + tính từ + 了")

    def test_vocabulary_meaning_is_attached(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "d.jsonl"
            path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in RECORDS), encoding="utf-8")
            segments = analyze_grammar("请给我看您的护照。", [], load_index(path))["segments"]
        self.assertIn({"text": "护照", "meaning": "hộ chiếu"}, [
            {"text": s["text"], "meaning": s.get("meaning")} for s in segments if s.get("meaning")
        ])

    def test_time_order_rule(self):
        self.assertEqual(fix_time_order("我们在饭店吃饭了昨天。"), "我们昨天在饭店吃饭了。")
        self.assertIsNone(fix_time_order("我明天去机场。"))

    def test_diff_explanations(self):
        def messages(a, b):
            return [item["message"] for item in explain_diff(a, b)]

        self.assertIn("Thừa lượng từ “个”", messages("我要两个张票。", "我要两张票。")[0])
        self.assertIn("“地” đứng trước động từ", messages("他很高兴的说。", "他很高兴地说。")[0])
        self.assertIn("“两”", messages("我有二张票。", "我有两张票。")[0])
        self.assertIn("Thiếu lượng từ “张”", messages("我要两票。", "我要两张票。")[0])
        self.assertEqual(explain_diff("我要两张票", "我要两张票。"), [])

    def test_sentence_pinyin_is_word_based_with_neutral_particles(self):
        self.assertEqual(sentence_pinyin("他很高兴地说。"), "Tā hěn gāoxìng de shuō.")
        self.assertEqual(sentence_pinyin("请问，第5号门在哪里？"), "Qǐngwèn, dì wǔ hào mén zài nǎlǐ?")


class SentencePracticeRouteTests(unittest.TestCase):
    def test_requires_login_and_returns_result(self):
        from tests.test_conversation_flows import TEST_JWT_KEY, make_user_access_token

        client = TestClient(app)
        with patch.dict(os.environ, {"JWT_SECRET": base64.b64encode(TEST_JWT_KEY).decode("ascii")}):
            self.assertEqual(client.post("/api/v1/sentence-practice", json={"text": "xin chào"}).status_code, 401)
            with (
                patch("app.api.practice.get_enabled_sentence_patterns", return_value=[]),
                patch("app.api.practice.LocalPracticeModel", return_value=FakeModel(suggest="你好。")),
            ):
                response = client.post(
                    "/api/v1/sentence-practice",
                    json={"text": "xin chào bạn nhé"},
                    headers={"authorization": f"Bearer {make_user_access_token()}"},
                )
                blank = client.post(
                    "/api/v1/sentence-practice",
                    json={"text": "   "},
                    headers={"authorization": f"Bearer {make_user_access_token()}"},
                )
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["input_language"], "vi")
        self.assertEqual(body["sentence"]["zh"], "你好。")
        self.assertEqual(blank.status_code, 422)


if __name__ == "__main__":
    unittest.main()
