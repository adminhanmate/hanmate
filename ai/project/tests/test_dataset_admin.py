import tempfile
import unittest
from pathlib import Path

from app.dataset_pipeline import build_from_file, write_jsonl
from app.services.dataset_admin import (
    build_topic_documents,
    dataset_quota,
    rebuild_version,
    create_dataset_record,
    delete_dataset_record,
    list_dataset_records,
    dataset_pairplot_features,
    search_dataset_records,
    update_dataset_record,
)


def sample_records():
    return [
        {
            "id": "a-1", "category": "qa", "topic": "hotel",
            "user_text": "Phòng còn không?",
            "assistant_zh": "酒店还有空房间吗？",
            "assistant_pinyin": "Jiǔdiàn hái yǒu kōng fángjiān ma?",
            "assistant_vi": "Khách sạn còn phòng trống không?",
            "split_group": "a-1", "split": "train",
            "source_name": "Test", "source_uri": "",
            "license": "project-original-for-thesis", "usage": "trainable",
        },
        {
            "id": "a-2", "category": "missing_evidence", "topic": "hotel",
            "user_text": "Khách sạn X giá bao nhiêu?",
            "assistant_zh": "对不起，我还没有这方面的信息。",
            "assistant_pinyin": "Duìbuqǐ, wǒ hái méiyǒu zhè fāngmiàn de xìnxī.",
            "assistant_vi": "Xin lỗi, tôi chưa có thông tin này.",
            "split_group": "a-2",
            "source_name": "Test", "source_uri": "",
            "license": "project-original-for-thesis", "usage": "evaluation_only",
        },
    ]


class DatasetAdminServiceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        write_jsonl(self.root / "travel_zh_v2.jsonl", sample_records())
        build_from_file(
            self.root / "travel_zh_v2.jsonl",
            self.root / "built" / "v2",
            version="hanmate-travel-zh-v2",
        )

    def tearDown(self):
        self.tmp.cleanup()

    def test_list_test_split(self):
        items = list_dataset_records(self.root, "v2", "test")
        self.assertEqual([r["id"] for r in items], ["a-2"])

    def test_update_record_rebuilds_splits(self):
        updated = update_dataset_record(
            self.root, "v2", "a-1",
            {
                "user_text": "Phòng còn trống không?",
                "assistant_zh": "酒店还有空房间吗？",
                "assistant_pinyin": "Jiǔdiàn hái yǒu kōng fángjiān ma?",
                "assistant_vi": "Khách sạn còn phòng trống không?",
                "category": "qa", "topic": "hotel",
            },
        )
        self.assertEqual(updated["user_text"], "Phòng còn trống không?")
        train = list_dataset_records(self.root, "v2", "train")
        self.assertEqual(train[0]["user_text"], "Phòng còn trống không?")

    def test_create_and_delete_record(self):
        created = create_dataset_record(
            self.root, "v2",
            {
                "user_text": "Tôi muốn lấy vé.",
                "assistant_zh": "请在取票处取票。",
                "assistant_pinyin": "Qǐng zài qǔpiàochù qǔ piào.",
                "assistant_vi": "Xin lấy vé tại quầy lấy vé.",
                "category": "qa", "topic": "transport", "split": "train",
            },
        )
        self.assertTrue(created["id"].startswith("web-"))
        self.assertEqual(created["split"], "train")

        delete_dataset_record(self.root, "v2", created["id"])
        train_ids = [r["id"] for r in list_dataset_records(self.root, "v2", "train")]
        self.assertNotIn(created["id"], train_ids)

    def test_search_and_pagination(self):
        for index in range(2, 5):
            create_dataset_record(
                self.root, "v2",
                {
                    "user_text": f"Câu hỏi số {index} về phòng khách sạn",
                    "assistant_zh": "酒店还有空房间吗？",
                    "assistant_pinyin": "Jiǔdiàn hái yǒu kōng fángjiān ma?",
                    "assistant_vi": "Khách sạn còn phòng trống không?",
                    "category": "qa", "topic": "hotel", "split": "train",
                },
            )
        page1, total = search_dataset_records(
            self.root, "v2", "train", query="phòng", page=1, page_size=2
        )
        page2, total2 = search_dataset_records(
            self.root, "v2", "train", query="phòng", page=2, page_size=2
        )
        self.assertEqual(total, 4)
        self.assertEqual(total2, 4)
        self.assertEqual(len(page1), 2)
        self.assertEqual(len(page2), 2)
        self.assertNotEqual(page1[0]["id"], page2[0]["id"])

    def test_build_topic_documents_groups_by_topic(self):
        documents = build_topic_documents(sample_records(), "v2")
        topics = [doc["topic"] for doc in documents]
        self.assertEqual(topics, ["hotel"])
        self.assertIn("酒店还有空房间吗？", documents[0]["content"])
        self.assertEqual(documents[0]["status"], "active")
        self.assertEqual(documents[0]["dataset_split"], "train")

    def test_pairplot_features_include_split_labels(self):
        rows = dataset_pairplot_features(self.root, "v2")
        self.assertEqual(len(rows), 2)
        self.assertEqual({row["split"] for row in rows}, {"train", "test"})
        self.assertTrue(all(row["zh_len"] > 0 for row in rows))

    def test_update_missing_record_raises_key_error(self):
        with self.assertRaises(KeyError):
            update_dataset_record(self.root, "v2", "missing", {"user_text": "x"})



V4_QA = {
    "id": "airport-qa-001", "category": "qa", "topic": "airport",
    "user_text": "Quầy làm thủ tục ở đâu?",
    "assistant_zh": "请问，值机柜台在哪里？",
    "assistant_pinyin": "Qǐngwèn, zhíjī guìtái zài nǎlǐ?",
    "assistant_vi": "Xin hỏi, quầy làm thủ tục ở đâu?",
    "split_group": "airport-qa-001",
    "source_name": "Test", "source_uri": "",
    "license": "project-original-for-thesis", "usage": "trainable",
}


class DatasetAdminV4Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        write_jsonl(self.root / "travel_zh_v4.jsonl", [V4_QA])
        rebuild_version(self.root, "v4")

    def tearDown(self):
        self.tmp.cleanup()

    def test_quota_counts_cells(self):
        quota = dataset_quota(self.root, "v4")["quota"]
        self.assertEqual(quota["cells"]["airport"]["qa"]["count"], 1)
        self.assertEqual(quota["cells"]["airport"]["qa"]["missing"], 19)
        self.assertEqual(quota["required"], 720)
        self.assertFalse(quota["complete"])

    def test_quota_exposes_quality_warnings(self):
        bad = dict(V4_QA, id="v4-bad", assistant_zh="我想吃魚。", assistant_pinyin="Wǒ xiǎng chī yú.",
                   assistant_vi="Tôi muốn ăn cá.", split_group="v4-bad")
        write_jsonl(self.root / "travel_zh_v4.jsonl", [V4_QA, bad])
        rebuild_version(self.root, "v4")
        warnings = dataset_quota(self.root, "v4")["quality_warnings"]
        self.assertEqual(warnings, [{"id": "v4-bad", "field": "assistant", "code": "non_simplified", "detail": "魚"}])

    def test_legacy_version_has_no_quota(self):
        write_jsonl(self.root / "travel_zh_v2.jsonl", sample_records())
        rebuild_version(self.root, "v2")
        with self.assertRaises(ValueError):
            dataset_quota(self.root, "v2")

    def test_create_correction_record_with_v4_fields(self):
        created = create_dataset_record(
            self.root, "v4",
            {
                "user_text": "Sửa câu: 我想买一票。",
                "assistant_zh": "我想买一张票。",
                "assistant_pinyin": "Wǒ xiǎng mǎi yì zhāng piào.",
                "assistant_vi": "Tôi muốn mua một vé.",
                "category": "correction", "topic": "transport",
                "wrong_zh": "我想买一票。", "is_correct": False,
                "error_type": "measure_word",
                "explanation_vi": "Thiếu lượng từ 张.",
            },
        )
        self.assertEqual(created["wrong_zh"], "我想买一票。")
        self.assertEqual(created["schema"], "v4")
        source = (self.root / "travel_zh_v4.jsonl").read_text(encoding="utf-8")
        self.assertNotIn('"split"', source)

    def test_empty_prompt_gets_default_for_vocabulary(self):
        created = create_dataset_record(
            self.root, "v4",
            {
                "user_text": "", "assistant_zh": "请出示您的登机牌。",
                "assistant_pinyin": "Qǐng chūshì nín de dēngjīpái.",
                "assistant_vi": "Xin xuất trình thẻ lên máy bay.",
                "category": "vocabulary", "topic": "airport",
                "term_zh": "登机牌", "term_vi": "thẻ lên máy bay",
            },
        )
        self.assertIn("登机牌", created["user_text"])

    def test_create_correction_without_required_fields_is_rejected(self):
        with self.assertRaises(ValueError):
            create_dataset_record(
                self.root, "v4",
                {
                    "user_text": "Sửa câu", "assistant_zh": "我想买一张票。",
                    "assistant_pinyin": "Wǒ xiǎng mǎi yì zhāng piào.",
                    "assistant_vi": "Tôi muốn mua một vé.",
                    "category": "correction", "topic": "transport",
                },
            )

    def test_filter_by_topic_and_category(self):
        items, total = search_dataset_records(
            self.root, "v4", "test", topic="airport", category="qa"
        )
        train, train_total = search_dataset_records(
            self.root, "v4", "train", topic="airport", category="qa"
        )
        self.assertEqual(total + train_total, 1)
        empty, none_total = search_dataset_records(
            self.root, "v4", "train", topic="hotel"
        )
        self.assertEqual(none_total, 0)


if __name__ == "__main__":
    unittest.main()
