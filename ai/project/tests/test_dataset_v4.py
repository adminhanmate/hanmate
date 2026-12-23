import tempfile
import unittest
from collections import Counter
from pathlib import Path

from app.dataset.csv_import import merge_with_base, read_csv_records
from app.dataset.pipeline import build_dataset
from app.dataset.schema_v4 import pinyin_mismatch, quota_report, text_quality_issues

TEMPLATES_DIR = Path(__file__).resolve().parents[1] / "data" / "csv" / "templates" / "v4"
V4 = {"profile": "v4", "version": "hanmate-travel-zh-v4", "seed": "test-seed"}


def qa(record_id, topic="airport", **overrides):
    base = {
        "id": record_id,
        "category": "qa",
        "topic": topic,
        "user_text": f"Câu hỏi {record_id}?",
        "assistant_zh": f"请问，{record_id}在哪里？",
        "assistant_pinyin": "Qǐngwèn, zài nǎlǐ?",
        "assistant_vi": "Xin hỏi, ở đâu?",
        "split_group": record_id,
        "source_name": "Test",
        "license": "project-original-for-thesis",
    }
    base.update(overrides)
    return base


def correction(record_id, **overrides):
    fields = {
        "category": "correction",
        "topic": "transport",
        "wrong_zh": "我想买一票。",
        "assistant_zh": "我想买一张票。",
        "assistant_pinyin": "Wǒ xiǎng mǎi yì zhāng piào.",
        "is_correct": "Không",
        "error_type": "measure_word",
        "explanation_vi": "Thiếu lượng từ 张.",
    }
    fields.update(overrides)
    return qa(record_id, **fields)


def dialogue(record_id, turns=None, **overrides):
    turns = turns or [
        {"speaker": "user", "zh": "你好，我要办理登机手续。", "pinyin": "Nǐ hǎo, wǒ yào bànlǐ dēngjī shǒuxù.", "vi": "Xin chào, tôi muốn làm thủ tục."},
        {"speaker": "assistant", "zh": "好的，请出示您的护照。", "pinyin": "Hǎo de, qǐng chūshì nín de hùzhào.", "vi": "Vâng, xin xuất trình hộ chiếu."},
        {"speaker": "user", "zh": "给你。", "pinyin": "Gěi nǐ.", "vi": "Của anh đây."},
        {"speaker": "assistant", "zh": "谢谢，这是您的登机牌。", "pinyin": "Xièxie, zhè shì nín de dēngjīpái.", "vi": "Cảm ơn, đây là thẻ lên máy bay."},
    ]
    record = {
        "id": record_id,
        "category": "dialogue",
        "topic": "airport",
        "scenario_vi": "Làm thủ tục",
        "role_user": "Hành khách",
        "role_assistant": "Nhân viên",
        "turns": turns,
        "split_group": record_id,
        "source_name": "Test",
        "license": "project-original-for-thesis",
    }
    record.update(overrides)
    return record


class DatasetV4ValidationTests(unittest.TestCase):
    def test_correction_requires_learner_sentence_and_error_type(self):
        _, _, errors = build_dataset([qa("c-1", category="correction", topic="transport")], **V4)
        joined = " ".join(errors)
        self.assertIn("wrong_zh", joined)
        self.assertIn("explanation_vi", joined)

    def test_correct_sentence_keeps_original_text(self):
        record = correction(
            "c-2", wrong_zh="我想买一张票。", assistant_zh="", is_correct="Có", error_type=""
        )
        splits, _, errors = build_dataset([record], **V4)
        self.assertEqual(errors, [])
        saved = splits["train"][0]
        self.assertTrue(saved["is_correct"])
        self.assertEqual(saved["error_type"], "none")
        self.assertEqual(saved["assistant_zh"], "我想买一张票。")

    def test_incorrect_sentence_must_change(self):
        _, _, errors = build_dataset([correction("c-3", assistant_zh="我想买一票。")], **V4)
        self.assertTrue(any("must differ" in error for error in errors))

    def test_vocabulary_example_must_use_the_word(self):
        record = qa(
            "v-1", category="vocabulary", term_zh="登机牌", term_vi="thẻ lên máy bay",
            assistant_zh="请出示您的护照。", user_text="",
        )
        _, _, errors = build_dataset([record], **V4)
        self.assertTrue(any("must use the word" in error for error in errors))

    def test_vocabulary_fills_default_prompt_and_term_pinyin(self):
        record = qa(
            "v-2", category="vocabulary", term_zh="登机牌", term_vi="thẻ lên máy bay",
            assistant_zh="请出示您的登机牌。", user_text="",
        )
        splits, _, errors = build_dataset([record], **V4)
        self.assertEqual(errors, [])
        saved = splits["train"][0]
        self.assertIn("登机牌", saved["user_text"])
        self.assertTrue(saved["term_pinyin"])

    def test_grammar_example_must_contain_fixed_parts(self):
        bad = qa("g-1", category="grammar", pattern="能不能 + động từ？", explanation_vi="Hỏi xin phép.",
                 assistant_zh="我可以换座位吗？")
        good = qa("g-2", category="grammar", pattern="能不能 + động từ？", explanation_vi="Hỏi xin phép.",
                  assistant_zh="我能不能换座位？", assistant_pinyin="Wǒ néng bu néng huàn zuòwèi?")
        _, _, errors = build_dataset([bad, good], **V4)
        self.assertEqual(len([e for e in errors if "g-1" in e]), 1)
        self.assertFalse(any("g-2" in e for e in errors))

    def test_dialogue_fills_flat_fields_from_turns(self):
        splits, _, errors = build_dataset([dialogue("d-1")], **V4)
        self.assertEqual(errors, [])
        saved = splits["train"][0]
        self.assertEqual(saved["user_text"], "你好，我要办理登机手续。")
        self.assertEqual(saved["assistant_zh"], "好的，请出示您的护照。")
        self.assertEqual(len(saved["turns"]), 4)

    def test_dialogue_must_alternate_and_have_enough_turns(self):
        short = dialogue("d-2", turns=dialogue("x")["turns"][:2])
        swapped_turns = [dict(turn) for turn in dialogue("x")["turns"]]
        swapped_turns[0]["speaker"] = "assistant"
        swapped = dialogue("d-3", turns=swapped_turns)
        _, _, errors = build_dataset([short, swapped], **V4)
        self.assertTrue(any("d-2" in e and "turns" in e for e in errors))
        self.assertTrue(any("d-3" in e and "learner starts" in e for e in errors))

    def test_dialogue_dedupe_uses_all_turns(self):
        _, _, errors = build_dataset([dialogue("d-4"), dialogue("d-5")], **V4)
        self.assertTrue(any("duplicate" in error for error in errors))

    def test_topic_rules(self):
        records = [
            qa("t-1", topic="general_travel"),
            qa("t-2", category="out_of_scope", topic="airport", usage="evaluation_only"),
            qa("t-3", category="qa", usage="evaluation_only"),
        ]
        _, _, errors = build_dataset(records, **V4)
        self.assertTrue(any("t-1" in e for e in errors))
        self.assertTrue(any("t-2" in e and "general_travel" in e for e in errors))
        self.assertTrue(any("t-3" in e and "trainable" in e for e in errors))

    def test_missing_pinyin_is_generated_and_flagged(self):
        splits, manifest, errors = build_dataset([qa("p-1", assistant_pinyin="")], **V4)
        self.assertEqual(errors, [])
        self.assertTrue(splits["train"][0]["assistant_pinyin"])
        self.assertEqual(manifest["pinyin_auto_records"], ["p-1"])

    def test_pinyin_check_ignores_tones_but_catches_wrong_syllables(self):
        self.assertIsNone(pinyin_mismatch("我想订一间房。", "Wǒ xiǎng dìng yì jiān fáng."))
        self.assertIsNone(pinyin_mismatch("这个菜有点儿辣。", "Zhège cài yǒudiǎnr là."))
        self.assertIsNotNone(pinyin_mismatch("我想订一间房。", "Nǐ xiǎng dìng yì jiān fáng."))

    def test_pinyin_check_accepts_polyphones_and_numbers(self):
        # pypinyin đọc sai các chữ đa âm này; pinyin viết tay đúng không bị báo.
        self.assertIsNone(pinyin_mismatch("一点也不便宜，贵得不得了。", "Yìdiǎn yě bù piányi, guì de bùdéliǎo."))
        self.assertIsNone(pinyin_mismatch("我想要个有空调的房间。", "Wǒ xiǎng yào ge yǒu kōngtiáo de fángjiān."))
        self.assertIsNone(pinyin_mismatch("我们匆忙地去火车站了。", "Wǒmen cōngmáng de qù huǒchēzhàn le."))
        self.assertIsNone(pinyin_mismatch("这人很好。", "Zhè rén hěn hǎo."))
        self.assertIsNone(pinyin_mismatch("我在火车上待了12小时。", "Wǒ zài huǒchē shang dāile shí'èr xiǎoshí."))
        self.assertIsNone(pinyin_mismatch("我要2张票。", "Wǒ yào liǎng zhāng piào."))
        self.assertIsNone(pinyin_mismatch("在3号门。", "Zài 3 hào mén."))
        self.assertIsNotNone(pinyin_mismatch("我在火车上待了12小时。", "Wǒ zài huǒchē shang dāile xiǎoshí."))
        self.assertIsNotNone(pinyin_mismatch("我要两张票。", "Wǒ yào liǎng zhāng biào."))

    def test_text_quality_flags_traditional_punctuation_and_han_in_vietnamese(self):
        def codes(zh, py, vi):
            return [issue["code"] for issue in text_quality_issues(zh, py, vi)]

        self.assertEqual(codes("我要寄这封信。", "Wǒ yào jì zhè fēng xìn.", "Tôi muốn gửi lá thư này."), [])
        self.assertEqual(text_quality_issues("我想吃魚。", "Wǒ xiǎng chī yú.", "Tôi muốn ăn cá."),
                         [{"code": "non_simplified", "detail": "魚"}])
        self.assertEqual(codes("你好吗？", "Nǐ hǎo ma", "Bạn khỏe không?"), ["pinyin_end_punct"])
        self.assertEqual(codes("你好，请进。", "Nǐ hǎo qǐng jìn.", "Chào bạn, mời vào."), ["pinyin_comma"])
        self.assertEqual(codes("你好。", "Nǐ hǎo.", "Xin chào 你好"), ["han_in_vietnamese"])

    def test_manifest_lists_quality_warnings_without_rejecting(self):
        splits, manifest, errors = build_dataset(
            [qa("q-1", assistant_zh="请问，邮局在哪裡？", assistant_pinyin="Qǐngwèn, yóujú zài nǎlǐ?")], **V4
        )
        self.assertEqual(errors, [])
        self.assertEqual(sum(len(rows) for rows in splits.values()), 1)
        self.assertEqual([w["id"] for w in manifest["quality_warnings"]], ["q-1"])
        self.assertEqual(
            manifest["quality_warnings"][0],
            {"id": "q-1", "field": "assistant", "code": "non_simplified", "detail": "裡"},
        )


class DatasetV4SplitTests(unittest.TestCase):
    def test_full_cell_splits_14_3_3(self):
        records = [qa(f"airport-qa-{index:03d}") for index in range(20)]
        splits, manifest, errors = build_dataset(records, **V4)
        self.assertEqual(errors, [])
        self.assertEqual({name: len(rows) for name, rows in splits.items()},
                         {"train": 14, "validation": 3, "test": 3})
        self.assertEqual(manifest["quota"]["cells"]["airport"]["qa"]["missing"], 0)

    def test_every_cell_gets_test_records(self):
        records = [
            qa(f"{topic}-qa-{index:03d}", topic=topic)
            for topic in ("airport", "hotel") for index in range(20)
        ]
        splits, _, _ = build_dataset(records, **V4)
        self.assertEqual(Counter(r["topic"] for r in splits["test"]), {"airport": 3, "hotel": 3})

    def test_split_is_deterministic_and_ignores_source_split(self):
        records = [qa(f"airport-qa-{index:03d}", split="train") for index in range(20)]
        first, _, _ = build_dataset(records, **V4)
        second, _, _ = build_dataset(list(reversed(records)), **V4)
        self.assertEqual([r["id"] for r in first["test"]], [r["id"] for r in second["test"]])
        self.assertEqual(len(first["test"]), 3)

    def test_shared_group_stays_in_one_split(self):
        records = [qa(f"airport-qa-{index:03d}", split_group="same") for index in range(6)]
        splits, manifest, _ = build_dataset(records, **V4)
        self.assertEqual(manifest["leaked_split_groups"], [])
        self.assertEqual(len([name for name, rows in splits.items() if rows]), 1)

    def test_quota_report_scope_rows(self):
        records = [
            qa("me-1", category="missing_evidence", usage="evaluation_only"),
            qa("oos-1", category="out_of_scope", topic="general_travel", usage="evaluation_only"),
        ]
        report = quota_report(records)
        self.assertEqual(report["scope"]["missing_evidence_eval"]["airport"]["count"], 1)
        self.assertEqual(report["scope"]["out_of_scope_eval"]["count"], 1)
        self.assertEqual(report["required"], 720)


class CsvTemplateTests(unittest.TestCase):
    def test_all_templates_import_without_errors(self):
        imported = []
        for path in sorted(TEMPLATES_DIR.glob("*.csv")):
            imported.extend(read_csv_records(path))
        self.assertEqual(Counter(r["category"] for r in imported), {
            "qa": 2, "vocabulary": 2, "grammar": 2, "correction": 2, "dialogue": 2,
            "generation": 2, "missing_evidence": 2, "out_of_scope": 1,
        })
        cleaned, manifest, errors = merge_with_base([], imported, **V4)
        self.assertEqual(errors, [])
        self.assertEqual(len(cleaned), 15)
        self.assertEqual(manifest["pinyin_warnings"], [])

    def test_vietnamese_labels_become_codes(self):
        rows = read_csv_records(TEMPLATES_DIR / "04_sua_cau.csv")
        self.assertEqual({r["topic"] for r in rows}, {"airport"})
        self.assertEqual({r["category"] for r in rows}, {"correction"})
        self.assertEqual({r["error_type"] for r in rows}, {"particle", "none"})

    def test_dialogue_rows_are_grouped_in_turn_order(self):
        csv_text = (
            "Mã hội thoại,Chủ đề,Tình huống,Vai người học,Vai AI,Lượt,Người nói,Tiếng Trung,Pinyin,Tiếng Việt,Nguồn,Giấy phép\n"
            "dlg-1,,,,,2,AI,好的，请出示您的护照。,,Vâng.,,\n"
            "dlg-1,Sân bay,Làm thủ tục,Khách,Nhân viên,1,Người học,你好，我要办理登机手续。,,Xin chào.,Test,project-original-for-thesis\n"
            "dlg-1,,,,,3,Người học,给你。,,Của anh đây.,,\n"
            "dlg-1,,,,,4,AI,谢谢，这是您的登机牌。,,Cảm ơn.,,\n"
        )
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "dlg.csv"
            path.write_text(csv_text, encoding="utf-8-sig")
            rows = read_csv_records(path)
        self.assertEqual(len(rows), 1)
        self.assertEqual([t["speaker"] for t in rows[0]["turns"]], ["user", "assistant", "user", "assistant"])
        self.assertEqual(rows[0]["topic"], "airport")
        cleaned, manifest, errors = merge_with_base([], rows, **V4)
        self.assertEqual(errors, [])
        self.assertEqual(manifest["pinyin_auto_records"], ["dlg-1"])

    def test_reimport_updates_record_and_bad_row_keeps_old_one(self):
        base = [qa("airport-qa-001")]
        updated = qa("airport-qa-001", assistant_vi="Bản đã sửa.")
        cleaned, _, errors = merge_with_base(base, [updated], **V4)
        self.assertEqual(errors, [])
        self.assertEqual(len(cleaned), 1)
        self.assertEqual(cleaned[0]["assistant_vi"], "Bản đã sửa.")

        broken = qa("airport-qa-001", license="")
        cleaned, _, errors = merge_with_base(cleaned, [broken], **V4)
        self.assertEqual(len(cleaned), 1)
        self.assertEqual(cleaned[0]["assistant_vi"], "Bản đã sửa.")
        self.assertTrue(any("CSV airport-qa-001" in error for error in errors))

    def test_csv_without_ids_gets_stable_content_ids(self):
        csv_text = (
            "Nhóm,Chủ đề,Câu hỏi của người học,Câu trả lời tiếng Trung,Pinyin câu trả lời,Nghĩa câu trả lời,Nguồn,Giấy phép\n"
            "Hỏi đáp,Sân bay,Hỏi A?,请问，登机口在哪里？,Qǐngwèn dēngjīkǒu zài nǎlǐ?,Cổng ở đâu?,Test,x\n"
        )
        with tempfile.TemporaryDirectory() as tmp:
            first = Path(tmp) / "a.csv"
            second = Path(tmp) / "b.csv"
            first.write_text(csv_text, encoding="utf-8")
            second.write_text(csv_text, encoding="utf-8")
            id_a = read_csv_records(first)[0]["id"]
            id_b = read_csv_records(second)[0]["id"]
        self.assertTrue(id_a.startswith("csv-"))
        self.assertEqual(id_a, id_b)


if __name__ == "__main__":
    unittest.main()
