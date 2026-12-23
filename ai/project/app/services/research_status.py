"""Trạng thái nghiên cứu đồ án: dataset v1 + kết quả Mô hình A trên đĩa.

Chỉ đọc manifest/result JSON do pipeline và script huấn luyện sinh ra,
không truy vấn MySQL và không suy đoán số liệu khi file chưa tồn tại.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _load_json(path: Path) -> dict[str, Any] | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return data if isinstance(data, dict) else None


def _first_available(paths: list[Path]) -> dict[str, Any] | None:
    for path in paths:
        data = _load_json(path)
        if data is not None:
            return data
    return None


def get_research_status() -> dict[str, Any]:
    dataset_override = os.getenv("AI_DATASET_MANIFEST_PATH")
    model_a_override = os.getenv("AI_MODEL_A_RESULT_PATH")
    model_b_override = os.getenv("AI_MODEL_B_RESULT_PATH")

    dataset_candidates = (
        [Path(dataset_override)]
        if dataset_override
        else [
            PROJECT_ROOT / "datasets" / "built" / "v4" / "manifest.json",
            PROJECT_ROOT / "datasets" / "built" / "v2" / "manifest.json",
            PROJECT_ROOT / "datasets" / "built" / "v1" / "manifest.json",
        ]
    )
    model_a_candidates = (
        [Path(model_a_override)]
        if model_a_override
        else [
            PROJECT_ROOT / "models" / "model_a" / "v2" / "result.json",
            PROJECT_ROOT / "models" / "model_a" / "v1" / "result.json",
        ]
    )
    model_b_candidates = (
        [Path(model_b_override)]
        if model_b_override
        else [PROJECT_ROOT / "models" / "model_b" / "v1" / "result.json"]
    )

    dataset = _first_available(dataset_candidates)
    model_a = _first_available(model_a_candidates)
    model_b = _first_available(model_b_candidates)
    return {
        "dataset_available": dataset is not None,
        "model_a_available": model_a is not None,
        "model_b_available": model_b is not None,
        "dataset": dataset,
        "model_a": model_a,
        "model_b": model_b,
    }
