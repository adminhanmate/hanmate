import unittest

from app.dataset.pipeline import build_dataset
from app.dataset.tatoeba_import import match_travel_topic
from training.model_b import has_three_line_format


class TatoebaImportTests(unittest.TestCase):
    def test_matches_travel_topics(self):
        self.assertEqual(match_travel_topic("我想买一张火车票。"), "transport")
        self.assertEqual(match_travel_topic("请问，酒店在哪里？"), "hotel")
        self.assertEqual(match_travel_topic("这个多少钱？"), "shopping")

    def test_rejects_traditional_too_long_and_irrelevant(self):
        self.assertIsNone(match_travel_topic("這裡是酒店。"))  # phồn thể
        self.assertIsNone(match_travel_topic("今天天气很好，我们一起去公园玩吧。"))
        self.assertIsNone(match_travel_topic("好。"))

    def test_split_override_is_honored_for_external_records(self):
        record = {
            "id": "tatoeba-1",
            "category": "generation",
            "topic": "hotel",
            "user_text": "Tôi muốn nói câu này bằng tiếng Trung du lịch: Phòng này đẹp.",
            "assistant_zh": "这个房间很漂亮。",
            "assistant_pinyin": "Zhège fángjiān hěn piàoliang.",
            "assistant_vi": "Phòng này đẹp.",
            "split_group": "tatoeba-1",
            "split": "train",
            "source_name": "Tatoeba (tatoeba.org)",
            "source_uri": "https://tatoeba.org/en/sentences/show/1",
            "license": "CC BY 2.0 FR (Tatoeba)",
            "usage": "trainable",
        }
        splits, _, errors = build_dataset([record])
        self.assertEqual(errors, [])
        self.assertEqual([r["id"] for r in splits["train"]], ["tatoeba-1"])


class ModelBFormatTests(unittest.TestCase):
    def test_three_line_format_check(self):
        good = "我想订一间房。\nPinyin: Wǒ xiǎng dìng yì jiān fáng.\nTiếng Việt: Tôi muốn đặt một phòng."
        bad = "我想订一间房。"
        self.assertTrue(has_three_line_format(good))
        self.assertFalse(has_three_line_format(bad))


if __name__ == "__main__":
    unittest.main()
