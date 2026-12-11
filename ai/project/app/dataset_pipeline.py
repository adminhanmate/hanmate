"""Dataset pipeline cho đồ án AI HanMate (tuần 5-6).

Chuẩn hóa Unicode, kiểm tra bản quyền/nguồn, loại trùng và chia tập
train/validation/test theo ``split_group`` để tránh rò rỉ dữ liệu giữa các tập:
các mẫu cùng một nhóm (cùng mẫu câu/cùng kịch bản con) luôn nằm trong một tập.

Module này chỉ dùng thư viện chuẩn, không phụ thuộc database hay mô hình,
để có thể kiểm thử độc lập và dùng lại từ script build dữ liệu.
"""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path
from typing import Any

DATASET_VERSION = "hanmate-travel-zh-v1"

CATEGORIES = {
    "qa",
    "vocabulary",
    "grammar",
    "correction",
    "generation",
    "missing_evidence",
    "out_of_scope",
}

TOPICS = {
    "airport",
    "hotel",
    "restaurant",
    "shopping",
    "directions",
    "transport",
    "general_travel",
}

REQUIRED_FIELDS = (
    "id",
    "category",
    "topic",
    "user_text",
    "assistant_zh",
    "assistant_pinyin",
    "assistant_vi",
    "split_group",
    "source_name",
    "license",
)

SPLITS = ("train", "validation", "test")
DEFAULT_SEED = "hanmate-travel-zh-v1"


def normalize_text(value: str) -> str:
    """Chuẩn hóa Unicode NFC, bỏ khoảng trắng thừa và ký tự điều khiển."""
    text = unicodedata.normalize("NFC", str(value))
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _contains_han(text: str) -> bool:
    return any("一" <= char <= "鿿" for char in text)


def validate_record(record: Any, index: int) -> list[str]:
    """Trả về danh sách lỗi của một bản ghi (rỗng nếu hợp lệ)."""
    label = f"record[{index}]"
    if not isinstance(record, dict):
        return [f"{label}: must be a JSON object"]

    errors: list[str] = []
    for field in REQUIRED_FIELDS:
        if field not in record or not str(record[field]).strip():
            errors.append(f"{label}: missing or empty field '{field}'")

    if errors:
        return errors

    if record["category"] not in CATEGORIES:
        errors.append(f"{label}: unknown category '{record['category']}'")
    if record["topic"] not in TOPICS:
        errors.append(f"{label}: unknown topic '{record['topic']}'")
    if not _contains_han(normalize_text(record["assistant_zh"])):
        errors.append(f"{label}: assistant_zh must contain Simplified Chinese")
    if record.get("usage", "trainable") not in {"trainable", "evaluation_only"}:
        errors.append(f"{label}: usage must be 'trainable' or 'evaluation_only'")
    return errors


def assign_split(split_group: str, seed: str = DEFAULT_SEED) -> str:
    """Chia tập xác định theo nhóm: 70% train / 15% validation / 15% test."""
    digest = hashlib.sha256(f"{seed}:{split_group}".encode("utf-8")).hexdigest()
    bucket = int(digest[:8], 16) % 100
    if bucket < 70:
        return "train"
    if bucket < 85:
        return "validation"
    return "test"


def build_dataset(
    records: list[dict[str, Any]],
    *,
    version: str = DATASET_VERSION,
    seed: str = DEFAULT_SEED,
) -> tuple[dict[str, list[dict[str, Any]]], dict[str, Any], list[str]]:
    """Kiểm tra, loại trùng, chia tập và tạo manifest.

    Trả về ``(splits, manifest, errors)``. Bản ghi có lỗi hoặc trùng bị loại
    khỏi kết quả và được nêu trong ``errors`` thay vì âm thầm đưa vào tập.
    """
    errors: list[str] = []
    seen_ids: set[str] = set()
    seen_keys: set[str] = set()
    cleaned: list[dict[str, Any]] = []

    for index, raw in enumerate(records):
        record_errors = validate_record(raw, index)
        if record_errors:
            errors.extend(record_errors)
            continue

        record = {
            key: (normalize_text(value) if isinstance(value, str) else value)
            for key, value in raw.items()
        }
        record.setdefault("usage", "trainable")
        record.setdefault("source_uri", "")

        if record["id"] in seen_ids:
            errors.append(f"record[{index}]: duplicate id '{record['id']}'")
            continue
        seen_ids.add(record["id"])

        dedupe_key = hashlib.sha256(
            f"{record['user_text'].casefold()}\n{record['assistant_zh']}".encode("utf-8")
        ).hexdigest()
        if dedupe_key in seen_keys:
            errors.append(f"record[{index}]: duplicate user/assistant pair")
            continue
        seen_keys.add(dedupe_key)

        # Mẫu evaluation_only (thiếu căn cứ/ngoài phạm vi) luôn khóa ở tập test:
        # chúng không dùng để huấn luyện và phải xuất hiện trong đánh giá cuối.
        # Bản ghi có trường "split" hợp lệ (ví dụ dữ liệu ngoài chỉ dùng để mở
        # rộng tập train) được tôn trọng, nhưng vẫn kiểm tra rò rỉ theo nhóm.
        override = record.get("split")
        if override in SPLITS:
            record["split"] = override
        elif record["usage"] == "evaluation_only":
            record["split"] = "test"
        else:
            record["split"] = assign_split(record["split_group"], seed)
        cleaned.append(record)

    cleaned.sort(key=lambda item: item["id"])
    splits: dict[str, list[dict[str, Any]]] = {split: [] for split in SPLITS}
    for record in cleaned:
        splits[record["split"]].append(record)

    # Chống rò rỉ: một split_group không được xuất hiện ở hai tập.
    group_splits: dict[str, set[str]] = {}
    for record in cleaned:
        group_splits.setdefault(record["split_group"], set()).add(record["split"])
    leaked = sorted(group for group, owners in group_splits.items() if len(owners) > 1)
    if leaked:
        errors.append(f"split group leakage detected: {leaked}")

    canonical = json.dumps(cleaned, ensure_ascii=False, sort_keys=True).encode("utf-8")
    manifest: dict[str, Any] = {
        "dataset_version": version,
        "seed": seed,
        "total_records": len(cleaned),
        "rejected_records": len(records) - len(cleaned),
        "content_sha256": hashlib.sha256(canonical).hexdigest(),
        "split_policy": (
            "Deterministic SHA-256 bucket by split_group for trainable records: "
            "70% train, 15% validation, 15% test. evaluation_only records are "
            "locked to test. Same split_group never spans two splits."
        ),
        "by_split": {split: len(splits[split]) for split in SPLITS},
        "by_split_and_category": {
            split: dict(Counter(r["category"] for r in splits[split]).most_common())
            for split in SPLITS
        },
        "by_topic": dict(Counter(r["topic"] for r in cleaned).most_common()),
        "by_category": dict(Counter(r["category"] for r in cleaned).most_common()),
        "licenses": dict(Counter(r["license"] for r in cleaned).most_common()),
        "sources": dict(Counter(r["source_name"] for r in cleaned).most_common()),
        "trainable_records": sum(1 for r in cleaned if r["usage"] == "trainable"),
        "evaluation_only_records": sum(
            1 for r in cleaned if r["usage"] == "evaluation_only"
        ),
        "characters_zh": sum(len(r["assistant_zh"]) for r in cleaned),
        "leaked_split_groups": leaked,
    }
    return splits, manifest, errors


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = line.strip()
        if not line:
            continue
        try:
            records.append(json.loads(line))
        except json.JSONDecodeError as exc:
            raise ValueError(f"{path}:{line_number}: invalid JSON: {exc}") from exc
    return records


def write_jsonl(path: Path, records: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        json.dumps(record, ensure_ascii=False, sort_keys=True)
        for record in sorted(records, key=lambda item: item["id"])
    ]
    path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")


def build_from_file(
    input_path: Path, output_dir: Path, *, version: str = DATASET_VERSION
) -> dict[str, Any]:
    """Đọc JSONL nguồn, ghi train/validation/test.jsonl + manifest.json."""
    records = load_jsonl(input_path)
    splits, manifest, errors = build_dataset(records, version=version)
    if errors:
        raise ValueError("Dataset build failed:\n" + "\n".join(errors))
    for split, split_records in splits.items():
        write_jsonl(output_dir / f"{split}.jsonl", split_records)
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return manifest
