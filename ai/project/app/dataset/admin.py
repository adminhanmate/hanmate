"""Quản lý bộ dữ liệu đồ án từ trang admin: xem, sửa, thêm, xóa bản ghi.

Nguồn dữ liệu là các file `data/datasets/travel_zh_v*.jsonl`. Mọi thay đổi đều đi
qua pipeline kiểm tra/chia tập (`build_dataset`) trước khi ghi: file nguồn
được viết lại và các file tập đã chia trong `data/datasets/built/<version>/`
cùng manifest được tái tạo để luôn đồng bộ.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from app.dataset.pipeline import (
    SPLITS,
    build_dataset,
    build_from_file,
    load_jsonl,
    write_jsonl,
)

# phiên bản -> (file nguồn, tên phiên bản, hồ sơ build, seed chia tập)
VERSIONS = {
    "v1": ("travel_zh_v1.jsonl", "hanmate-travel-zh-v1", "legacy", "hanmate-travel-zh-v1"),
    "v2": ("travel_zh_v2.jsonl", "hanmate-travel-zh-v2", "legacy", "hanmate-travel-zh-v1"),
    "v4": ("travel_zh_v4.jsonl", "hanmate-travel-zh-v4", "v4", "hanmate-travel-zh-v4"),
}
CURRENT_VERSION = "v4"

EDITABLE_FIELDS = (
    "user_text",
    "assistant_zh",
    "assistant_pinyin",
    "assistant_vi",
    "category",
    "topic",
    "usage",
)
# Trường riêng theo nhóm của v4 (đề cương 1.2: từ vựng, cấu trúc, câu đúng/sai và câu sửa).
V4_FIELDS = (
    "term_zh",
    "term_pinyin",
    "term_vi",
    "part_of_speech",
    "pattern",
    "explanation_vi",
    "wrong_zh",
    "is_correct",
    "error_type",
    "scenario_vi",
    "role_user",
    "role_assistant",
    "turns",
)


def _version_info(version: str) -> tuple[str, str]:
    try:
        filename, name, _, _ = VERSIONS[version]
    except KeyError:
        raise ValueError(f"Unknown dataset version: {version}") from None
    return filename, name


def version_profile(version: str) -> tuple[str, str]:
    """(hồ sơ build, seed) của một phiên bản."""
    _version_info(version)
    _, _, profile, seed = VERSIONS[version]
    return profile, seed


def rebuild_version(datasets_dir: Path, version: str) -> dict[str, Any]:
    """Build lại train/validation/test + manifest của một phiên bản từ file nguồn."""
    _, dataset_version = _version_info(version)
    profile, seed = version_profile(version)
    return build_from_file(
        source_path(datasets_dir, version),
        built_dir(datasets_dir, version),
        version=dataset_version,
        profile=profile,
        seed=seed,
    )


def dataset_quota(datasets_dir: Path, version: str = CURRENT_VERSION) -> dict[str, Any]:
    """Bảng hạn mức trong manifest của bản đã build (chỉ hồ sơ v4 có)."""
    import json

    path = built_dir(datasets_dir, version) / "manifest.json"
    if not path.exists():
        raise FileNotFoundError(f"Dataset manifest not found: {path}")
    manifest = json.loads(path.read_text(encoding="utf-8"))
    if "quota" not in manifest:
        raise ValueError(f"Dataset {version} has no quota report (only v4 does)")
    return {
        "version": version,
        "dataset_version": manifest.get("dataset_version"),
        "total_records": manifest.get("total_records"),
        "by_split": manifest.get("by_split"),
        "quota": manifest["quota"],
        "pinyin_auto_records": len(manifest.get("pinyin_auto_records") or []),
        "pinyin_warnings": manifest.get("pinyin_warnings") or [],
        "quality_warnings": manifest.get("quality_warnings") or [],
    }


def source_path(datasets_dir: Path, version: str) -> Path:
    filename, _ = _version_info(version)
    return datasets_dir / filename


def built_dir(datasets_dir: Path, version: str) -> Path:
    _version_info(version)
    return datasets_dir / "built" / version


def list_dataset_versions(datasets_dir: Path) -> list[str]:
    return [
        version
        for version in VERSIONS
        if source_path(datasets_dir, version).exists()
    ]


def list_dataset_records(
    datasets_dir: Path, version: str, split: str
) -> list[dict[str, Any]]:
    if split not in SPLITS:
        raise ValueError(f"Unknown split: {split}")
    path = built_dir(datasets_dir, version) / f"{split}.jsonl"
    if not path.exists():
        raise FileNotFoundError(f"Dataset split file not found: {path}")
    return load_jsonl(path)


def search_dataset_records(
    datasets_dir: Path,
    version: str,
    split: str,
    query: str = "",
    page: int = 1,
    page_size: int = 20,
    topic: str = "",
    category: str = "",
) -> tuple[list[dict[str, Any]], int]:
    """Lọc theo chủ đề/nhóm/từ khóa rồi phân trang; trả (items của trang, tổng số mẫu khớp)."""
    records = list_dataset_records(datasets_dir, version, split)
    if topic:
        records = [record for record in records if record.get("topic") == topic]
    if category:
        records = [record for record in records if record.get("category") == category]
    keyword = (query or "").strip().casefold()
    if keyword:
        fields = (
            "id", "user_text", "assistant_zh", "assistant_pinyin", "assistant_vi", "category", "topic",
            "term_zh", "pattern", "wrong_zh", "scenario_vi",
        )
        records = [
            record for record in records
            if keyword in " ".join(str(record.get(field) or "") for field in fields).casefold()
        ]
    total = len(records)
    safe_page = max(page, 1)
    safe_size = max(min(page_size, 100), 1)
    start = (safe_page - 1) * safe_size
    return records[start : start + safe_size], total


def _load_source(datasets_dir: Path, version: str) -> list[dict[str, Any]]:
    path = source_path(datasets_dir, version)
    if not path.exists():
        raise FileNotFoundError(f"Dataset source not found: {path}")
    return load_jsonl(path)


def _rebuild(datasets_dir: Path, version: str, records: list[dict[str, Any]]) -> None:
    _, dataset_version = _version_info(version)
    profile, seed = version_profile(version)
    _, _, errors = build_dataset(records, version=dataset_version, profile=profile, seed=seed)
    if errors:
        raise ValueError("; ".join(errors))
    path = source_path(datasets_dir, version)
    write_jsonl(path, records)
    rebuild_version(datasets_dir, version)


def _find_in_built(
    datasets_dir: Path, version: str, record_id: str
) -> dict[str, Any] | None:
    for split in SPLITS:
        for record in list_dataset_records(datasets_dir, version, split):
            if record["id"] == record_id:
                return record
    return None


def _apply_v4_fields(target: dict[str, Any], payload: dict[str, Any]) -> None:
    for field in V4_FIELDS:
        value = payload.get(field)
        if value is None:
            continue
        if field == "turns" or isinstance(value, bool):
            target[field] = value
        else:
            target[field] = str(value).strip()
    # Người duyệt vừa lưu pinyin -> không còn là pinyin tự sinh.
    if payload.get("assistant_pinyin"):
        target.pop("pinyin_auto", None)


def update_dataset_record(
    datasets_dir: Path,
    version: str,
    record_id: str,
    payload: dict[str, Any],
) -> dict[str, Any]:
    records = _load_source(datasets_dir, version)
    target = next((r for r in records if r["id"] == record_id), None)
    if target is None:
        raise KeyError(record_id)
    for field in EDITABLE_FIELDS:
        if field in payload and payload[field] is not None:
            target[field] = str(payload[field]).strip()
    if version_profile(version)[0] == "v4":
        _apply_v4_fields(target, payload)
    _rebuild(datasets_dir, version, records)
    updated = _find_in_built(datasets_dir, version, record_id)
    if updated is None:
        raise RuntimeError("Updated record disappeared after rebuild")
    return updated


def create_dataset_record(
    datasets_dir: Path,
    version: str,
    payload: dict[str, Any],
) -> dict[str, Any]:
    records = _load_source(datasets_dir, version)
    existing_ids = {r["id"] for r in records}
    record_id = str(payload.get("id") or "").strip()
    if not record_id:
        counter = 1
        while f"web-{counter:04d}" in existing_ids:
            counter += 1
        record_id = f"web-{counter:04d}"
    record = {
        "id": record_id,
        "category": payload.get("category") or "qa",
        "topic": payload.get("topic") or "general_travel",
        "user_text": str(payload.get("user_text") or "").strip(),
        "assistant_zh": str(payload.get("assistant_zh") or "").strip(),
        "assistant_pinyin": str(payload.get("assistant_pinyin") or "").strip(),
        "assistant_vi": str(payload.get("assistant_vi") or "").strip(),
        "split_group": str(payload.get("split_group") or f"web-{record_id}").strip(),
        "split": payload.get("split") or "train",
        "source_name": str(payload.get("source_name") or "HanMate project (admin web)").strip(),
        "source_uri": str(payload.get("source_uri") or "").strip(),
        "license": str(payload.get("license") or "project-original-for-thesis").strip(),
        "usage": payload.get("usage") or "trainable",
    }
    if version_profile(version)[0] == "v4":
        record.pop("split", None)
        _apply_v4_fields(record, payload)
    _rebuild(datasets_dir, version, [*records, record])
    created = _find_in_built(datasets_dir, version, record_id)
    if created is None:
        raise RuntimeError("Created record disappeared after rebuild")
    return created


TOPIC_ORDER = (
    "airport",
    "hotel",
    "restaurant",
    "shopping",
    "directions",
    "transport",
    "general_travel",
)


def build_topic_documents(
    records: list[dict[str, Any]], version: str
) -> list[dict[str, Any]]:
    """Gom các mẫu train theo chủ đề thành payload tài liệu kho tri thức."""
    grouped: dict[str, list[dict[str, Any]]] = {topic: [] for topic in TOPIC_ORDER}
    for record in records:
        topic = str(record.get("topic") or "general_travel")
        grouped.setdefault(topic, []).append(record)

    documents = []
    for topic in TOPIC_ORDER:
        topic_records = grouped.get(topic) or []
        if not topic_records:
            continue
        content = "\n\n".join(
            f"{record.get('user_text', '')}\n"
            f"{record.get('assistant_zh', '')} ({record.get('assistant_pinyin', '')})"
            f" — {record.get('assistant_vi', '')}"
            for record in topic_records
        )
        documents.append(
            {
                "source_name": f"HanMate travel dataset {version} (train split)",
                "source_uri": "",
                "license": "Mixed: project-original-for-thesis; CC BY 2.0 FR (Tatoeba)",
                "topic": topic,
                "language": "zh",
                "dataset_split": "train",
                "status": "active",
                "content": content + "\n",
            }
        )
    return documents


PAIRPLOT_VARIABLES = ("user_len", "zh_len", "pinyin_units", "vi_words")


def dataset_pairplot_features(
    datasets_dir: Path, version: str
) -> list[dict[str, Any]]:
    """Đặc trưng số của mọi mẫu trong một phiên bản dataset, kèm nhãn tập."""
    rows: list[dict[str, Any]] = []
    for split in SPLITS:
        for record in list_dataset_records(datasets_dir, version, split):
            rows.append(
                {
                    "user_len": len(record.get("user_text") or ""),
                    "zh_len": len(record.get("assistant_zh") or ""),
                    "pinyin_units": len((record.get("assistant_pinyin") or "").split()),
                    "vi_words": len((record.get("assistant_vi") or "").split()),
                    "split": split,
                }
            )
    return rows


def delete_dataset_record(
    datasets_dir: Path, version: str, record_id: str
) -> None:
    records = _load_source(datasets_dir, version)
    remaining = [r for r in records if r["id"] != record_id]
    if len(remaining) == len(records):
        raise KeyError(record_id)
    _rebuild(datasets_dir, version, remaining)
