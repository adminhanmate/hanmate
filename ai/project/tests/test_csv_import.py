import tempfile
import unittest
from pathlib import Path

from app.dataset.csv_import import merge_with_base, normalize_header, read_csv_records


class CsvImportTests(unittest.TestCase):
    def test_vietnamese_headers_are_mapped(self):
        self.assertEqual(normalize_header("Câu hỏi"), "cau_hoi")
        self.assertEqual(normalize_header("Tiếng Việt"), "tieng_viet")
        self.assertEqual(normalize_header("License"), "license")

    def test_reads_csv_and_merges_with_dedupe(self):
        csv_text = (
            "id,category,topic,Câu hỏi,Tiếng Trung,Pinyin,Tiếng Việt,Nguồn,License,split\n"
            "x-1,qa,hotel,Phòng còn không?,酒店还有空房间吗？,Jiǔdiàn hái yǒu kōng fángjiān ma?,Khách sạn còn phòng trống không?,Nguồn A,CC-BY-4.0,Huấn luyện\n"
            "x-2,qa,hotel,Phòng còn không?,酒店还有空房间吗？,Jiǔdiàn hái yǒu kōng fángjiān ma?,Khách sạn còn phòng trống không?,Nguồn A,CC-BY-4.0,train\n"
        )
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "data.csv"
            path.write_text(csv_text, encoding="utf-8-sig")
            imported = read_csv_records(path)
        self.assertEqual(len(imported), 2)
        self.assertEqual(imported[0]["user_text"], "Phòng còn không?")
        self.assertEqual(imported[0]["assistant_zh"], "酒店还有空房间吗？")
        self.assertEqual(imported[0]["split"], "train")

        cleaned, manifest, errors = merge_with_base([], imported)
        self.assertEqual(len(cleaned), 1)  # dòng trùng bị loại
        self.assertEqual(manifest["by_split"]["train"], 1)
        self.assertTrue(any("duplicate" in error for error in errors))

    def test_missing_license_is_rejected_by_pipeline(self):
        rows = [{
            "id": "y-1", "category": "qa", "topic": "hotel",
            "user_text": "Còn phòng không?", "assistant_zh": "还有空房间吗？",
            "assistant_pinyin": "Hái yǒu kōng fángjiān ma?",
            "assistant_vi": "Còn phòng trống không?",
            "split_group": "y-1", "split": "train",
            "source_name": "Nguồn B", "source_uri": "", "license": "",
            "usage": "trainable",
        }]
        cleaned, _, errors = merge_with_base([], rows)
        self.assertEqual(cleaned, [])
        self.assertTrue(any("license" in error for error in errors))


if __name__ == "__main__":
    unittest.main()
