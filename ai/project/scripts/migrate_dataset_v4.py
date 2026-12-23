"""Tạo travel_zh_v4.jsonl từ v2 và build data/datasets/built/v4.

v4 thêm trường riêng theo nhóm (từ vựng, ngữ pháp, sửa câu, hội thoại) nên các
mẫu từ vựng/ngữ pháp/sửa câu sẵn có của v2 được điền trường mới ở bảng
``V4_FIELDS`` dưới đây. Ba mẫu có lỗi nội dung được sửa luôn (ghi lý do trong
``FIXES``). Mẫu hỏi đáp/sinh câu/kiểm tra phạm vi giữ nguyên nội dung.

Chạy một lần (từ thư mục ai/project):
    .\\.venv\\Scripts\\python.exe scripts\\migrate_dataset_v4.py
Không ghi đè v4 đã có, trừ khi thêm --force.
"""

import argparse
import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from app.dataset.pipeline import load_jsonl, write_jsonl  # noqa: E402
from app.dataset.admin import rebuild_version  # noqa: E402

V4_FIELDS = {
    # --- Từ vựng: từ, nghĩa, từ loại; assistant_zh là câu ví dụ có dùng từ ---
    "travel-0006": {"term_zh": "改签", "term_vi": "đổi vé (đổi chuyến hoặc ngày bay)", "part_of_speech": "verb", "assistant_vi": "Tôi cần đổi vé máy bay."},
    "travel-0015": {"term_zh": "退房", "term_vi": "trả phòng", "part_of_speech": "verb", "assistant_vi": "Tôi muốn trả phòng."},
    "travel-0023": {"term_zh": "辣", "term_vi": "cay", "part_of_speech": "adjective", "assistant_vi": "Món này hơi cay."},
    "travel-0030": {"term_zh": "结账", "term_vi": "thanh toán, tính tiền", "part_of_speech": "verb", "assistant_vi": "Xin giúp tôi thanh toán."},
    "travel-0035": {"term_zh": "便宜", "term_vi": "rẻ", "part_of_speech": "adjective", "assistant_vi": "Cái này rất rẻ."},
    "travel-0044": {"term_zh": "右转", "term_vi": "rẽ phải", "part_of_speech": "verb", "assistant_vi": "Phía trước rẽ phải."},
    "travel-0050": {"term_zh": "左转", "term_vi": "rẽ trái", "part_of_speech": "verb", "assistant_vi": "Phía trước rẽ trái."},
    "travel-0057": {"term_zh": "火车站", "term_vi": "ga tàu hỏa", "part_of_speech": "noun", "assistant_vi": "Ga tàu ở phía trước."},
    # --- Ngữ pháp: cấu trúc + giải thích; câu ví dụ phải chứa phần cố định ---
    "travel-0003": {"pattern": "请问，……在哪里？", "explanation_vi": "Hỏi lịch sự vị trí một nơi: 请问 (xin hỏi) + địa điểm + 在哪里 (ở đâu)?"},
    "travel-0007": {"pattern": "请把 + đồ vật + 给我", "explanation_vi": "把 đưa tân ngữ lên trước động từ, nhấn mạnh việc xử lý đồ vật: 请把 + vật + 给我 = xin hãy đưa … cho tôi."},
    "travel-0019": {"pattern": "有没有 + danh từ？", "explanation_vi": "Hỏi có hay không bằng dạng khẳng định – phủ định 有没有; không thêm 吗 ở cuối câu."},
    "travel-0028": {"pattern": "有点儿 + tính từ", "explanation_vi": "有点儿 đứng trước tính từ, diễn tả mức độ nhẹ, thường hàm ý không hài lòng: hơi …", "assistant_vi": "Món này hơi cay."},
    "travel-0038": {"pattern": "太 + tính từ + 了", "explanation_vi": "太 + tính từ + 了 diễn tả mức độ quá cao (… quá), thường dùng khi phàn nàn.", "assistant_vi": "Bộ quần áo này đắt quá."},
    "travel-0047": {"pattern": "去 + địa điểm + 怎么走？", "explanation_vi": "去 + địa điểm + 怎么走？ dùng để hỏi đường đi đến một nơi."},
    "travel-0058": {"pattern": "一张 + vé/giấy", "explanation_vi": "张 là lượng từ cho vật mỏng, phẳng như vé, giấy, bản đồ: 一张票 = một tấm vé.", "assistant_vi": "Xin cho tôi một vé."},
    # --- Sửa câu: câu của người học, câu đã sửa (assistant_zh), loại lỗi ---
    "travel-0008": {"wrong_zh": "我想办登机。", "is_correct": False, "error_type": "missing_word", "explanation_vi": "办理 cần tân ngữ đầy đủ 登机手续 (thủ tục lên máy bay); 办登机 thiếu thành phần.", "assistant_vi": "Tôi muốn làm thủ tục lên máy bay."},
    "travel-0018": {"wrong_zh": "我想订一个房。", "is_correct": False, "error_type": "measure_word", "explanation_vi": "Với 房 (phòng) dùng lượng từ 间: 一间房.", "assistant_vi": "Tôi muốn đặt một phòng."},
    "travel-0029": {"wrong_zh": "请给我菜単。", "is_correct": False, "error_type": "wrong_character", "explanation_vi": "単 là chữ Nhật; tiếng Trung giản thể viết 单 trong 菜单 (thực đơn).", "assistant_vi": "Xin đưa cho tôi thực đơn."},
    "travel-0039": {"wrong_zh": "这个多少钱的？", "is_correct": False, "error_type": "extra_word", "explanation_vi": "Câu hỏi giá không cần 的 ở cuối: 这个多少钱？", "assistant_vi": "Cái này bao nhiêu tiền?"},
    "travel-0048": {"wrong_zh": "火车站在哪里在？", "is_correct": False, "error_type": "extra_word", "explanation_vi": "在 chỉ đứng một lần trước 哪里; 在 ở cuối câu là thừa.", "assistant_vi": "Ga tàu ở đâu?"},
    "travel-0059": {"wrong_zh": "我想买一票。", "is_correct": False, "error_type": "measure_word", "explanation_vi": "Giữa số từ và danh từ phải có lượng từ: 一张票.", "assistant_vi": "Tôi muốn mua một vé."},
}

FIXES = {
    # Câu ví dụ cũ (酒店还有空房间吗？) không dùng cấu trúc 有没有 mà mẫu giải thích.
    "travel-0019": {"assistant_zh": "酒店有没有空房间？", "assistant_pinyin": "Jiǔdiàn yǒu méiyǒu kōng fángjiān?", "assistant_vi": "Khách sạn có phòng trống không?"},
    # Dòng tiếng Việt cũ: "Đi sân bay đi thế nào?" không tự nhiên.
    "travel-0047": {"assistant_vi": "Đi đến sân bay thế nào?"},
}


def migrate(records: list[dict]) -> list[dict]:
    migrated = []
    for record in records:
        item = {key: value for key, value in record.items() if key != "split"}
        item.update(V4_FIELDS.get(item["id"], {}))
        item.update(FIXES.get(item["id"], {}))
        migrated.append(item)
    return migrated


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", type=Path, default=PROJECT_ROOT / "data" / "datasets" / "travel_zh_v2.jsonl")
    parser.add_argument("--datasets-dir", type=Path, default=PROJECT_ROOT / "data" / "datasets")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    output = args.datasets_dir / "travel_zh_v4.jsonl"
    if output.exists() and not args.force:
        raise SystemExit(f"{output} đã tồn tại; thêm --force để tạo lại từ v2.")
    write_jsonl(output, migrate(load_jsonl(args.base)))
    manifest = rebuild_version(args.datasets_dir, "v4")

    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    quota = manifest["quota"]
    print(json.dumps({
        "output": str(output),
        "total_records": manifest["total_records"],
        "by_split": manifest["by_split"],
        "quota_present": f"{quota['present']}/{quota['required']}",
        "pinyin_warnings": len(manifest["pinyin_warnings"]),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
