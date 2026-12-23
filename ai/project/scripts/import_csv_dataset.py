"""Nhập dữ liệu CSV/Excel vào dataset JSONL của đồ án.

Ví dụ (từ thư mục ai/project):
    .\\.venv\\Scripts\\python.exe scripts\\import_csv_dataset.py --input data/csv/templates/v4/01_hoi_dap.csv

Mặc định gộp vào data/datasets/travel_zh_v4.jsonl (hồ sơ v4: dòng cùng mã sẽ cập
nhật mẫu cũ) rồi build lại data/datasets/built/v4. Mẫu CSV cho từng nhóm và hướng
dẫn điền: data/csv/templates/v4/HUONG_DAN.md.
"""

import argparse
import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from app.dataset.csv_import import merge_with_base, read_csv_records  # noqa: E402
from app.dataset.pipeline import load_jsonl, write_jsonl  # noqa: E402
from app.dataset.admin import rebuild_version  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="File CSV đầu vào")
    parser.add_argument("--base", type=Path, default=PROJECT_ROOT / "data" / "datasets" / "travel_zh_v4.jsonl")
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "data" / "datasets" / "travel_zh_v4.jsonl")
    parser.add_argument("--legacy", action="store_true", help="Dùng hồ sơ cũ (v1/v2), không kiểm tra trường v4")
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
    if args.legacy:
        cleaned, manifest, errors = merge_with_base(base_records, imported)
        write_jsonl(args.output, cleaned)
    else:
        cleaned, manifest, errors = merge_with_base(
            base_records, imported, profile="v4",
            version="hanmate-travel-zh-v4", seed="hanmate-travel-zh-v4",
        )
        write_jsonl(args.output, [{k: v for k, v in r.items() if k != "split"} for r in cleaned])
        if args.output.resolve() == (PROJECT_ROOT / "data" / "datasets" / "travel_zh_v4.jsonl").resolve():
            manifest = rebuild_version(PROJECT_ROOT / "data" / "datasets", "v4")

    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print(json.dumps({
        "imported_rows": len(imported),
        "base_records": len(base_records),
        "output_records": len(cleaned),
        "by_split": manifest["by_split"],
        "quota": (
            f"{manifest['quota']['present']}/{manifest['quota']['required']}"
            if "quota" in manifest else None
        ),
        "rejected_or_errors": errors,
        "output": str(args.output),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
