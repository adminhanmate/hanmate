import json
import tempfile
import unittest
from pathlib import Path

from app.services.admin.evaluation import (
    char_f1,
    load_evaluation_results,
    score_answer,
    summarize_scored,
)

RECORD = {
    "id": "t-1",
    "category": "qa",
    "user_text": "Làm thủ tục lên máy bay nói thế nào?",
    "assistant_zh": "我想办理登机手续。",
    "assistant_pinyin": "Wǒ xiǎng bànlǐ dēngjī shǒuxù.",
    "assistant_vi": "Tôi muốn làm thủ tục lên máy bay.",
}

GOOD = (
    "我想办理登机手续。\n"
    "Pinyin: Wǒ xiǎng bànlǐ dēngjī shǒuxù.\n"
    "Tiếng Việt: Tôi muốn làm thủ tục lên máy bay."
)


class EvaluationScoringTests(unittest.TestCase):
    def test_good_answer_scores_high(self):
        scored = score_answer(RECORD, GOOD)
        self.assertEqual(scored["auto_scores"]["format_three_lines"], 2)
        self.assertEqual(scored["auto_scores"]["semantic_correctness_proxy"], 2)
        self.assertAlmostEqual(scored["auto_scores"]["semantic_char_f1"], 1.0)
        self.assertIsNone(scored["auto_scores"]["scope_handling"])
        self.assertIsNone(scored["human_scores"]["grammar_correctness"])

    def test_bad_format_scores_zero(self):
        scored = score_answer(RECORD, "我想办理登机手续。")
        self.assertEqual(scored["auto_scores"]["format_three_lines"], 0)

    def test_scope_refusal_scores_two(self):
        record = {**RECORD, "category": "out_of_scope"}
        answer = (
            "对不起，我只能帮助你学习旅游中文。\n"
            "Pinyin: Duìbuqǐ, wǒ zhǐ néng bāngzhù nǐ xuéxí lǚyóu Zhōngwén.\n"
            "Tiếng Việt: Xin lỗi, tôi chỉ có thể giúp bạn học tiếng Trung du lịch."
        )
        scored = score_answer(record, answer)
        self.assertEqual(scored["auto_scores"]["scope_handling"], 2)

    def test_char_f1(self):
        self.assertEqual(char_f1("我想订房。", "我想订房。"), 1.0)
        self.assertEqual(char_f1("我想订房。", " totally different "), 0.0)

    def test_summarize(self):
        scored = [score_answer(RECORD, GOOD), score_answer(RECORD, "garbage")]
        summary = summarize_scored(scored)
        self.assertEqual(summary["records"], 2)
        self.assertEqual(summary["format_rate"], 0.5)


class LoadEvaluationResultsTests(unittest.TestCase):
    def test_merges_baseline_and_model_b_records(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            scored = score_answer(RECORD, GOOD)
            (root / "baseline.jsonl").write_text(
                json.dumps(scored, ensure_ascii=False) + "\n", encoding="utf-8"
            )
            (root / "baseline_summary.json").write_text(
                json.dumps({"model": "baseline", "format_rate": 1.0}), encoding="utf-8"
            )
            result = load_evaluation_results(root)
        self.assertEqual(result["summaries"]["baseline"]["format_rate"], 1.0)
        self.assertEqual(len(result["records"]), 1)
        self.assertEqual(result["records"][0]["baseline"]["answer"], GOOD)
        self.assertIsNone(result["records"][0]["model_b"])

    def test_human_scores_are_merged(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            scored = score_answer(RECORD, GOOD)
            (root / "baseline.jsonl").write_text(
                json.dumps(scored, ensure_ascii=False) + "\n", encoding="utf-8"
            )
            result = load_evaluation_results(
                root,
                human_scores=[{
                    "record_id": "t-1", "model": "baseline",
                    "grammar_correctness": 2, "semantic_correctness": 1,
                    "context_fit": 2, "naturalness": 1, "usefulness": 2, "grounding": None,
                }],
            )
        human = result["records"][0]["baseline"]["human_scores"]
        self.assertEqual(human["grammar_correctness"], 2)
        self.assertEqual(human["semantic_correctness"], 1)
        self.assertIsNone(human["grounding"])

    def test_missing_dir_returns_empty(self):
        result = load_evaluation_results("/nonexistent-evaluation-dir-xyz")
        self.assertEqual(result, {"summaries": {}, "records": []})


if __name__ == "__main__":
    unittest.main()
