"""Nhập dữ liệu huấn luyện từ CSV/Excel (xuất CSV) vào dataset JSONL của đồ án.

Người dùng thường có dữ liệu dạng bảng tính. Module này chấp nhận nhiều tên
cột tiếng Việt/Anh khác nhau, chuẩn hóa về schema của dataset_pipeline rồi
gộp với dữ liệu gốc, kiểm tra và loại trùng bằng chính pipeline đó.
"""

from __future__ import annotations

import csv
import unicodedata
from pathlib import Path
from typing import Any

from .dataset_pipeline import build_dataset

HEADER_ALIASES = {
    "id": "id",
    "record_id": "id",
    "ma": "id",
    "ma_mau": "id",
    "category": "category",
    "type": "category",
    "nhom": "category",
    "loai": "category",
    "topic": "topic",
    "chude": "topic",
    "chu_de": "topic",
    "user_text": "user_text",
    "question": "user_text",
    "input": "user_text",
    "cau_hoi": "user_text",
    "noi_dung_hoi": "user_text",
    "assistant_zh": "assistant_zh",
    "text_zh": "assistant_zh",
    "chinese": "assistant_zh",
    "zh": "assistant_zh",
    "tieng_trung": "assistant_zh",
    "cau_tieng_trung": "assistant_zh",
    "noi_dung_tieng_trung": "assistant_zh",
    "assistant_pinyin": "assistant_pinyin",
    "pinyin": "assistant_pinyin",
    "assistant_vi": "assistant_vi",
    "text_vi": "assistant_vi",
    "vietnamese": "assistant_vi",
    "vi": "assistant_vi",
    "tieng_viet": "assistant_vi",
    "nghia_tieng_viet": "assistant_vi",
    "ban_dich": "assistant_vi",
    "split_group": "split_group",
    "nhom_chia_tap": "split_group",
    "split": "split",
    "tap": "split",
    "tap_du_lieu": "split",
    "usage": "usage",
    "source_name": "source_name",
    "source": "source_name",
    "nguon": "source_name",
    "ten_nguon": "source_name",
    "source_uri": "source_uri",
    "url": "source_uri",
    "link": "source_uri",
    "license": "license",
    "ban_quyen": "license",
    "quyen_su_dung": "license",
    "giay_phep": "license",
}

SPLIT_LABELS = {
    "train": "train",
    "huan_luyen": "train",
    "training": "train",
    "validation": "validation",
    "valid": "validation",
    "xac_thuc": "validation",
    "test": "test",
    "kiem_thu": "test",
}


def normalize_header(value: str) -> str:
    text = unicodedata.normalize("NFD", value.lstrip("﻿").strip().casefold())
    text = "".join(char for char in text if unicodedata.category(char) != "Mn")
    text = text.replace("đ", "d")
    return "".join(char if char.isalnum() else "_" for char in text).strip("_")


def normalize_split(value: Any, default: str = "train") -> str:
    key = normalize_header(str(value or ""))
    return SPLIT_LABELS.get(key, default)


def read_csv_records(
    path: Path,
    *,
    default_source: str = "",
    default_license: str = "",
    default_split: str = "train",
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    last_error: Exception | None = None
    for encoding in ("utf-8-sig", "cp1258"):
        try:
            with path.open(newline="", encoding=encoding) as handle:
                reader = csv.DictReader(handle)
                if reader.fieldnames is None:
                    return []
                column_map = {
                    original: HEADER_ALIASES.get(normalize_header(original), original)
                    for original in reader.fieldnames
                }
                for row_number, raw_row in enumerate(reader, start=2):
                    if not any((value or "").strip() for value in raw_row.values()):
                        continue
                    record: dict[str, Any] = {}
                    for original, value in raw_row.items():
                        canonical = column_map.get(original, original)
                        if canonical in HEADER_ALIASES.values():
                            record[canonical] = (value or "").strip()
                    record.setdefault("id", f"csv-{row_number:04d}")
                    record.setdefault("category", "qa")
                    record.setdefault("topic", "general_travel")
                    record.setdefault("source_name", default_source)
                    record.setdefault("source_uri", "")
                    record.setdefault("license", default_license)
                    record.setdefault("usage", "trainable")
                    record["split"] = normalize_split(
                        record.get("split", ""), default_split
                    )
                    record.setdefault(
                        "split_group", f"csv-import-{record['id']}"
                    )
                    rows.append(record)
            return rows
        except (UnicodeDecodeError, UnicodeError) as exc:
            last_error = exc
            continue
    raise ValueError(f"Không đọc được CSV (thử utf-8/cp1258): {last_error}")


def merge_with_base(
    base_records: list[dict[str, Any]],
    imported_records: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, Any], list[str]]:
    """Gộp + kiểm tra/loại trùng bằng pipeline; trả bản ghi sạch đã gộp."""
    splits, manifest, errors = build_dataset([*base_records, *imported_records])
    cleaned = [record for split in ("train", "validation", "test") for record in splits[split]]
    return cleaned, manifest, errors
