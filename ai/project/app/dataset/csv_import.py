"""Nhập dữ liệu huấn luyện từ CSV/Excel (xuất CSV) vào dataset JSONL của đồ án.

Người dùng thường có dữ liệu dạng bảng tính. Module này chấp nhận nhiều tên
cột tiếng Việt/Anh khác nhau, chuẩn hóa về schema của app.dataset.pipeline rồi
gộp với dữ liệu gốc, kiểm tra và loại trùng bằng chính pipeline đó.
"""

from __future__ import annotations

import csv
import hashlib
import unicodedata
from pathlib import Path
from typing import Any

from app.dataset.pipeline import build_dataset, check_record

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
    # --- v4: tên cột tiếng Việt trong mẫu CSV ---
    "cau_hoi_cua_nguoi_hoc": "user_text",
    "nguoi_hoc_hoi": "user_text",
    "cau_tra_loi_tieng_trung": "assistant_zh",
    "cau_vi_du_tieng_trung": "assistant_zh",
    "cau_da_sua_tieng_trung": "assistant_zh",
    "cau_da_sua": "assistant_zh",
    "pinyin_cau_tra_loi": "assistant_pinyin",
    "pinyin_cau_vi_du": "assistant_pinyin",
    "pinyin_cau_da_sua": "assistant_pinyin",
    "nghia_cau_tra_loi": "assistant_vi",
    "nghia_cau_vi_du": "assistant_vi",
    "nghia_cau_da_sua": "assistant_vi",
    "link_nguon": "source_uri",
    "cach_dung": "usage",
    "term_zh": "term_zh",
    "tu_tieng_trung": "term_zh",
    "tu_vung": "term_zh",
    "term_pinyin": "term_pinyin",
    "pinyin_cua_tu": "term_pinyin",
    "term_vi": "term_vi",
    "nghia_cua_tu": "term_vi",
    "part_of_speech": "part_of_speech",
    "tu_loai": "part_of_speech",
    "pattern": "pattern",
    "cau_truc": "pattern",
    "cau_truc_ngu_phap": "pattern",
    "explanation_vi": "explanation_vi",
    "giai_thich": "explanation_vi",
    "giai_thich_tieng_viet": "explanation_vi",
    "wrong_zh": "wrong_zh",
    "cau_cua_nguoi_hoc": "wrong_zh",
    "cau_can_kiem_tra": "wrong_zh",
    "is_correct": "is_correct",
    "cau_da_dung": "is_correct",
    "error_type": "error_type",
    "loai_loi": "error_type",
    "scenario_vi": "scenario_vi",
    "tinh_huong": "scenario_vi",
    "role_user": "role_user",
    "vai_nguoi_hoc": "role_user",
    "role_assistant": "role_assistant",
    "vai_ai": "role_assistant",
    "dialogue_id": "dialogue_id",
    "ma_hoi_thoai": "dialogue_id",
    "turn": "turn",
    "luot": "turn",
    "speaker": "speaker",
    "nguoi_noi": "speaker",
}

SPEAKER_LABELS = {
    "user": "user",
    "learner": "user",
    "nguoi_hoc": "user",
    "khach": "user",
    "assistant": "assistant",
    "ai": "assistant",
    "nhan_vien": "assistant",
}

USAGE_LABELS = {
    "trainable": "trainable",
    "huan_luyen": "trainable",
    "evaluation_only": "evaluation_only",
    "chi_kiem_thu": "evaluation_only",
    "kiem_thu": "evaluation_only",
}

# Nhãn tiếng Việt trong bảng tính -> mã dùng trong dataset.
CATEGORY_LABELS = {
    "hoi_dap": "qa",
    "tu_vung": "vocabulary",
    "ngu_phap": "grammar",
    "sua_cau": "correction",
    "hoi_thoai": "dialogue",
    "sinh_cau": "generation",
    "thieu_can_cu": "missing_evidence",
    "ngoai_pham_vi": "out_of_scope",
}
TOPIC_LABELS = {
    "san_bay": "airport",
    "khach_san": "hotel",
    "nha_hang": "restaurant",
    "mua_sam": "shopping",
    "hoi_duong": "directions",
    "phuong_tien": "transport",
    "giao_thong": "transport",
    "chung": "general_travel",
    "du_lich_chung": "general_travel",
}
ERROR_TYPE_LABELS = {
    "khong_loi": "none",
    "cau_da_dung": "none",
    "luong_tu": "measure_word",
    "trat_tu_tu": "word_order",
    "dung_sai_tu": "wrong_word",
    "thieu_thanh_phan": "missing_word",
    "thua_thanh_phan": "extra_word",
    "tro_tu": "particle",
    "sai_chu_han": "wrong_character",
    "sai_cau_truc": "grammar_pattern",
    "khac": "other",
}
PART_OF_SPEECH_LABELS = {
    "danh_tu": "noun",
    "dong_tu": "verb",
    "tinh_tu": "adjective",
    "pho_tu": "adverb",
    "luong_tu": "measure_word",
    "dai_tu": "pronoun",
    "gioi_tu": "preposition",
    "lien_tu": "conjunction",
    "tro_tu": "particle",
    "so_tu": "number",
    "cum_tu": "phrase",
    "khac": "other",
}
_LABEL_FIELDS = {
    "category": CATEGORY_LABELS,
    "topic": TOPIC_LABELS,
    "error_type": ERROR_TYPE_LABELS,
    "part_of_speech": PART_OF_SPEECH_LABELS,
    "usage": USAGE_LABELS,
}


def _apply_labels(record: dict[str, Any]) -> None:
    """Đổi nhãn tiếng Việt (có/không dấu) sang mã; giữ nguyên nếu đã là mã."""
    for field, labels in _LABEL_FIELDS.items():
        if record.get(field):
            key = normalize_header(record[field])
            record[field] = labels.get(key, key if key in labels.values() else record[field])


_DIALOGUE_META = (
    "topic", "scenario_vi", "role_user", "role_assistant", "user_text",
    "source_name", "source_uri", "license", "usage",
)
_TURN_FIELDS = ("assistant_zh", "assistant_pinyin", "assistant_vi")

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
        rows = []  # đọc lại từ đầu nếu phải thử bảng mã khác
        try:
            with path.open(newline="", encoding=encoding) as handle:
                reader = csv.DictReader(handle)
                if reader.fieldnames is None:
                    return []
                column_map = {
                    original: HEADER_ALIASES.get(normalize_header(original), original)
                    for original in reader.fieldnames
                }
                dialogues: dict[str, dict[str, Any]] = {}
                for row_number, raw_row in enumerate(reader, start=2):
                    if not any((value or "").strip() for value in raw_row.values()):
                        continue
                    record: dict[str, Any] = {}
                    for original, value in raw_row.items():
                        canonical = column_map.get(original, original)
                        if canonical in HEADER_ALIASES.values() and (value or "").strip():
                            record[canonical] = (value or "").strip()
                    if not any(record.values()):
                        continue
                    _apply_labels(record)
                    if record.get("dialogue_id") and record.get("speaker"):
                        _add_dialogue_turn(dialogues, record, row_number, rows)
                        continue
                    record.setdefault("id", _content_id(record))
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
                for dialogue in dialogues.values():
                    dialogue["turns"].sort(key=lambda turn: turn.pop("_order"))
                    dialogue.setdefault("source_name", default_source)
                    dialogue.setdefault("source_uri", "")
                    dialogue.setdefault("license", default_license)
                    dialogue.setdefault("usage", "trainable")
                    dialogue.setdefault("topic", "general_travel")
                    dialogue["split"] = normalize_split("", default_split)
                    dialogue.setdefault("split_group", f"csv-import-{dialogue['id']}")
            return rows
        except (UnicodeDecodeError, UnicodeError) as exc:
            last_error = exc
            continue
    raise ValueError(f"Không đọc được CSV (thử utf-8/cp1258): {last_error}")


def _content_id(record: dict[str, Any]) -> str:
    """Mã ổn định theo nội dung, để nhiều file CSV không đụng mã csv-0002."""
    material = "\n".join(
        str(record.get(field, ""))
        for field in ("category", "topic", "user_text", "wrong_zh", "assistant_zh")
    )
    return "csv-" + hashlib.sha256(material.encode("utf-8")).hexdigest()[:10]


def _add_dialogue_turn(
    dialogues: dict[str, dict[str, Any]],
    row: dict[str, Any],
    row_number: int,
    rows: list[dict[str, Any]],
) -> None:
    """Gom các dòng CSV cùng mã hội thoại thành một bản ghi ``dialogue``."""
    dialogue_id = row["dialogue_id"]
    dialogue = dialogues.get(dialogue_id)
    if dialogue is None:
        dialogue = {"id": dialogue_id, "category": "dialogue", "turns": []}
        dialogues[dialogue_id] = dialogue
        rows.append(dialogue)
    for field in _DIALOGUE_META:
        if row.get(field) and not dialogue.get(field):
            dialogue[field] = row[field]
    try:
        order = float(row.get("turn") or len(dialogue["turns"]) + 1)
    except ValueError:
        order = float(len(dialogue["turns"]) + 1)
    turn = {
        "_order": (order, row_number),
        "speaker": SPEAKER_LABELS.get(normalize_header(row.get("speaker", "")), row.get("speaker", "")),
        "zh": row.get("assistant_zh", ""),
        "pinyin": row.get("assistant_pinyin", ""),
        "vi": row.get("assistant_vi", ""),
    }
    dialogue["turns"].append(turn)


def merge_with_base(
    base_records: list[dict[str, Any]],
    imported_records: list[dict[str, Any]],
    *,
    profile: str = "legacy",
    version: str | None = None,
    seed: str | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any], list[str]]:
    """Gộp + kiểm tra/loại trùng bằng pipeline; trả bản ghi sạch đã gộp.

    Với hồ sơ v4, dòng nhập có cùng mã với bản ghi sẵn có sẽ **thay** bản ghi
    đó (sửa file CSV rồi nhập lại), nhưng chỉ khi dòng mới hợp lệ: dòng lỗi
    được báo và bản ghi cũ được giữ nguyên.
    """
    options: dict[str, Any] = {"profile": profile}
    if version:
        options["version"] = version
    if seed:
        options["seed"] = seed
    if profile != "v4":
        splits, manifest, errors = build_dataset([*base_records, *imported_records], **options)
        cleaned = [record for split in ("train", "validation", "test") for record in splits[split]]
        return cleaned, manifest, errors

    row_errors: list[str] = []
    accepted: dict[str, dict[str, Any]] = {}
    for index, record in enumerate(imported_records):
        _, errors = check_record(record, index, "v4")
        label_id = record.get("id", "?")
        if errors:
            row_errors.extend(error.replace(f"record[{index}]", f"CSV {label_id}", 1) for error in errors)
            continue
        accepted[str(record["id"])] = record
    merged = [record for record in base_records if str(record.get("id")) not in accepted]
    merged.extend(accepted.values())
    splits, manifest, errors = build_dataset(merged, **options)
    cleaned = [record for split in ("train", "validation", "test") for record in splits[split]]
    return cleaned, manifest, [*row_errors, *errors]
