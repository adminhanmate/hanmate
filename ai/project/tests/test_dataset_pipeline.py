import unittest

from app.dataset_pipeline import assign_split, build_dataset


def record(record_id: str, group: str, **overrides):
    base = {
        "id": record_id,
        "category": "qa",
        "topic": "hotel",
        "user_text": f"Câu hỏi {record_id}?",
        "assistant_zh": "我想订一间酒店房间。",
        "assistant_pinyin": "Wǒ xiǎng dìng yì jiān jiǔdiàn fángjiān.",
        "assistant_vi": "Tôi muốn đặt một phòng khách sạn.",
        "split_group": group,
        "source_name": "HanMate project original (team-authored)",
        "source_uri": "",
        "license": "project-original-for-thesis",
        "usage": "trainable",
    }
    base.update(overrides)
    return base


class DatasetPipelineTests(unittest.TestCase):
    def test_split_is_deterministic_by_group(self):
        self.assertEqual(assign_split("hotel-booking"), assign_split("hotel-booking"))
        self.assertIn(assign_split("hotel-booking"), {"train", "validation", "test"})

    def test_same_group_never_spans_two_splits(self):
        records = [
            record("a-1", "hotel-booking", assistant_zh="我想订一间房。"),
            record("a-2", "hotel-booking", assistant_zh="我预订了一个房间。"),
            record("a-3", "hotel-booking", assistant_zh="酒店还有空房间吗？"),
        ]
        splits, manifest, errors = build_dataset(records)
        self.assertEqual(errors, [])
        owners = {name for name, rows in splits.items() if rows}
        self.assertEqual(len(owners), 1, owners)
        self.assertEqual(manifest["leaked_split_groups"], [])

    def test_evaluation_only_records_are_locked_to_test(self):
        records = [
            record("e-1", "eval-missing-1", usage="evaluation_only",
                   category="missing_evidence",
                   assistant_zh="对不起，我还没有这方面的信息。"),
        ]
        splits, _, errors = build_dataset(records)
        self.assertEqual(errors, [])
        self.assertEqual([r["id"] for r in splits["test"]], ["e-1"])
        self.assertEqual(splits["train"], [])

    def test_missing_license_is_rejected(self):
        splits, manifest, errors = build_dataset([record("b-1", "g1", license="")])
        self.assertEqual(splits["train"], [])
        self.assertTrue(any("license" in error for error in errors))
        self.assertEqual(manifest["total_records"], 0)

    def test_duplicate_pair_and_id_are_rejected(self):
        first = record("c-1", "g1")
        duplicate_pair = record("c-2", "g2", user_text="Câu hỏi c-1?")
        duplicate_id = record("c-1", "g3", assistant_zh="这个房间在几楼？")
        _, _, errors = build_dataset([first, duplicate_pair, duplicate_id])
        self.assertTrue(any("duplicate user/assistant" in e for e in errors))
        self.assertTrue(any("duplicate id" in e for e in errors))

    def test_unknown_category_is_rejected(self):
        _, _, errors = build_dataset([record("d-1", "g1", category="cooking")])
        self.assertTrue(any("unknown category" in e for e in errors))


if __name__ == "__main__":
    unittest.main()
