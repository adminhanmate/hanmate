"""Tải/lọc dữ liệu Tatoeba Trung–Việt và trộn với dataset tự biên soạn v1.

Ví dụ (từ thư mục ai/project):
    .\\.venv\\Scripts\\python.exe scripts\\import_tatoeba.py --max-per-topic 120

File thô tải về nằm trong data/external/raw/ (không commit):
cmn_sentences.tsv.bz2, vie_sentences.tsv.bz2, links.tar.bz2 từ
https://downloads.tatoeba.org/exports/ — script chỉ tải khi chưa có.
Đầu ra: data/datasets/travel_zh_v2.jsonl (v1 + mẫu Tatoeba, split=train).
"""

import argparse
import json
import sys
import urllib.request
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from app.dataset.pipeline import load_jsonl, write_jsonl  # noqa: E402
from app.dataset.tatoeba_import import build_tatoeba_records  # noqa: E402

DOWNLOADS = {
    "cmn_sentences.tsv.bz2": "https://downloads.tatoeba.org/exports/per_language/cmn/cmn_sentences.tsv.bz2",
    "vie_sentences.tsv.bz2": "https://downloads.tatoeba.org/exports/per_language/vie/vie_sentences.tsv.bz2",
    "eng_sentences.tsv.bz2": "https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences.tsv.bz2",
    "links.tar.bz2": "https://downloads.tatoeba.org/exports/links.tar.bz2",
}


def ensure_downloaded(raw_dir: Path) -> None:
    raw_dir.mkdir(parents=True, exist_ok=True)
    for filename, url in DOWNLOADS.items():
        target = raw_dir / filename
        if target.exists() and target.stat().st_size > 1024:
            continue
        print(f"Downloading {url} -> {target}")
        urllib.request.urlretrieve(url, target)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, default=PROJECT_ROOT / "data" / "external" / "raw")
    parser.add_argument("--base", type=Path, default=PROJECT_ROOT / "data" / "datasets" / "travel_zh_v1.jsonl")
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "data" / "datasets" / "travel_zh_v2.jsonl")
    parser.add_argument("--max-per-topic", type=int, default=120)
    parser.add_argument("--no-download", action="store_true")
    args = parser.parse_args()

    if not args.no_download:
        ensure_downloaded(args.raw_dir)

    records, stats = build_tatoeba_records(
        args.raw_dir / "cmn_sentences.tsv.bz2",
        args.raw_dir / "vie_sentences.tsv.bz2",
        args.raw_dir / "links.tar.bz2",
        max_per_topic=args.max_per_topic,
        eng_path=args.raw_dir / "eng_sentences.tsv.bz2",
    )
    base_records = load_jsonl(args.base)
    combined = base_records + records
    write_jsonl(args.output, combined)
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print(json.dumps({"import_stats": stats, "base_records": len(base_records), "output": str(args.output)}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
