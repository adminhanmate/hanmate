"""Nhập dữ liệu CSV/Excel vào dataset JSONL của đồ án.

Ví dụ (từ thư mục ai/project):
    .\\.venv\\Scripts\\python.exe scripts\\import_csv_dataset.py --input data_cua_toi.csv --source "Nguồn của tôi" --license "CC-BY-4.0"
    .\\.venv\\Scripts\\python.exe scripts\\build_dataset.py --input datasets/travel_zh_v3.jsonl --output-dir datasets/built/v3 --version hanmate-travel-zh-v3

Cột CSV được nhận diện linh hoạt (có/không dấu tiếng Việt), ví dụ:
    id,category,topic,Câu hỏi,Tiếng Trung,Pinyin,Tiếng Việt,Nguồn,License,split
Xem mẫu tại datasets/data_mau.csv.
"""

import argparse
import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from app.csv_import import merge_with_base, read_csv_records  # noqa: E402
from app.dataset_pipeline import load_jsonl, write_jsonl  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="File CSV đầu vào")
    parser.add_argument("--base", type=Path, default=PROJECT_ROOT / "datasets" / "travel_zh_v2.jsonl")
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "datasets" / "travel_zh_v3.jsonl")
    parser.add_argument("--source", default="", help="Tên nguồn mặc định khi cột nguồn trống")
    parser.add_argument("--license", default="", help="License mặc định khi cột license trống")
    parser.add_argument("--split", default="train", help="Tập mặc định cho dòng không ghi split")
    args = parser.parse_args()

    imported = read_csv_records(
        args.input,
        default_source=args.source,
        default_license=args.license,
        default_split=args.split,
    )
    base_records = load_jsonl(args.base) if args.base.exists() else []
    cleaned, manifest, errors = merge_with_base(base_records, imported)
    write_jsonl(args.output, cleaned)

    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print(json.dumps({
        "imported_rows": len(imported),
        "base_records": len(base_records),
        "output_records": len(cleaned),
        "by_split": manifest["by_split"],
        "rejected_or_errors": errors,
        "output": str(args.output),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
