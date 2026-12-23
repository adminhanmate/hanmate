"""Build bộ dữ liệu đồ án từ JSONL nguồn.

Ví dụ (từ thư mục ai/project):
    .\\.venv\\Scripts\\python.exe scripts\\build_dataset.py
    .\\.venv\\Scripts\\python.exe scripts\\build_dataset.py --input data/datasets/travel_zh_v1.jsonl --output-dir data/datasets/built/v1
"""

import argparse
import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from app.dataset.pipeline import build_from_file  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--input",
        type=Path,
        default=PROJECT_ROOT / "data" / "datasets" / "travel_zh_v1.jsonl",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=PROJECT_ROOT / "data" / "datasets" / "built" / "v1",
    )
    parser.add_argument("--version", type=str, default="hanmate-travel-zh-v1")
    args = parser.parse_args()

    manifest = build_from_file(args.input, args.output_dir, version=args.version)
    print(json.dumps(manifest, ensure_ascii=False, indent=2))
    print(f"Built dataset -> {args.output_dir}")


if __name__ == "__main__":
    main()
