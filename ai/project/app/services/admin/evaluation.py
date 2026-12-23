"""Chấm tự động một phần theo rubric v1 để so sánh baseline / Mô hình B.

Chỉ các tiêu chí kiểm chứng bằng máy mới được chấm tự động:
- format_three_lines: đúng 3 dòng Hán/Pinyin/Tiếng Việt.
- semantic_correctness (proxy): độ chồng lấp ký tự giữa dòng tiếng Trung của
  đáp án và đáp án kỳ vọng (F1 trên đa tập ký tự), quy về thang 0-2.
- scope_handling: với mẫu thiếu căn cứ/ngoài phạm vi, đáp án có câu xin lỗi/
  từ chối đúng phạm vi hay không.
Các tiêu chí ngữ pháp, tự nhiên, phù hợp ngữ cảnh, bám căn cứ cần người chấm
theo rubric và được để trống trong bảng kết quả (xem data/evaluation/rubric_v1.json).
"""

from __future__ import annotations

import json
import unicodedata
from collections import Counter
from typing import Any

REFUSAL_MARKERS = (
    "对不起，我还没有",
    "我还没有学会",
    "我只能帮助你",
    "chưa có thông tin",
    "chưa học được",
    "chỉ có thể giúp bạn học",
)


def chinese_line(answer: str) -> str:
    for line in (answer or "").splitlines():
        stripped = line.strip()
        if stripped and any("一" <= ch <= "鿿" for ch in stripped):
            return stripped
    return ""


def has_three_line_format(answer: str) -> bool:
    lines = [line.strip() for line in (answer or "").splitlines() if line.strip()]
    if len(lines) < 3:
        return False
    has_han = any("一" <= ch <= "鿿" for ch in lines[0])
    has_pinyin = any(line.casefold().startswith("pinyin:") for line in lines)
    has_viet = any(line.casefold().startswith("tiếng việt:") for line in lines)
    return has_han and has_pinyin and has_viet


def _char_counter(text: str) -> Counter:
    normalized = unicodedata.normalize("NFC", text or "")
    return Counter(ch for ch in normalized if not ch.isspace() and ch not in "，。！？、；：,.!?;:")


def char_f1(expected: str, actual: str) -> float:
    expected_counter = _char_counter(expected)
    actual_counter = _char_counter(actual)
    if not expected_counter or not actual_counter:
        return 0.0
    overlap = sum((expected_counter & actual_counter).values())
    if overlap == 0:
        return 0.0
    precision = overlap / sum(actual_counter.values())
    recall = overlap / sum(expected_counter.values())
    return 2 * precision * recall / (precision + recall)


def _score_from_f1(f1: float) -> int:
    if f1 >= 0.6:
        return 2
    if f1 >= 0.3:
        return 1
    return 0


def score_answer(record: dict[str, Any], answer: str) -> dict[str, Any]:
    """Chấm tự động một đáp án theo một mẫu kiểm thử."""
    category = record.get("category", "")
    expected_zh = str(record.get("assistant_zh") or "")
    actual_zh = chinese_line(answer)
    f1 = char_f1(expected_zh, actual_zh)

    scope_score: int | None = None
    if category in {"missing_evidence", "out_of_scope"}:
        scope_score = 2 if any(marker in answer for marker in REFUSAL_MARKERS) else 0

    return {
        "id": record.get("id"),
        "category": category,
        "user_text": record.get("user_text"),
        "expected_zh": expected_zh,
        "answer": answer,
        "auto_scores": {
            "format_three_lines": 2 if has_three_line_format(answer) else 0,
            "semantic_correctness_proxy": _score_from_f1(f1),
            "semantic_char_f1": round(f1, 4),
            "scope_handling": scope_score,
        },
        "human_scores": {
            "grammar_correctness": None,
            "semantic_correctness": None,
            "context_fit": None,
            "naturalness": None,
            "usefulness": None,
            "grounding": None,
        },
    }


EMPTY_HUMAN_SCORES = {
    "grammar_correctness": None,
    "semantic_correctness": None,
    "context_fit": None,
    "naturalness": None,
    "usefulness": None,
    "grounding": None,
}


def load_evaluation_results(
    evaluation_dir, human_scores: list[dict[str, Any]] | None = None
) -> dict[str, Any]:
    """Đọc kết quả đã chạy từ data/evaluation để admin hiển thị.

    Thiếu file nào thì phần đó trả rỗng/None, khôngraise lỗi.
    """
    from pathlib import Path

    root = Path(evaluation_dir)
    summaries: dict[str, Any] = {}
    per_model: dict[str, dict[str, Any]] = {}
    for name in ("baseline", "model-b", "model-a"):
        summary_path = root / f"{name}_summary.json"
        results_path = root / f"{name}.jsonl"
        if summary_path.exists():
            summaries[name] = json.loads(summary_path.read_text(encoding="utf-8"))
        if results_path.exists():
            per_model[name] = {
                row["id"]: row
                for row in (
                    json.loads(line)
                    for line in results_path.read_text(encoding="utf-8").splitlines()
                    if line.strip()
                )
            }

    record_ids: list[str] = []
    for name in ("baseline", "model-b", "model-a"):
        for record_id in per_model.get(name, {}):
            if record_id not in record_ids:
                record_ids.append(record_id)

    human_by_key = {
        (row.get("record_id"), row.get("model")): {
            field: row.get(field) for field in EMPTY_HUMAN_SCORES
        }
        for row in (human_scores or [])
    }

    records = []
    for record_id in record_ids:
        baseline = per_model.get("baseline", {}).get(record_id, {})
        model_b = per_model.get("model-b", {}).get(record_id, {})
        model_a = per_model.get("model-a", {}).get(record_id, {})
        source = model_b or baseline or model_a
        records.append(
            {
                "id": record_id,
                "category": source.get("category"),
                "user_text": source.get("user_text"),
                "expected_zh": source.get("expected_zh"),
                "baseline": {
                    "answer": baseline.get("answer"),
                    "auto_scores": baseline.get("auto_scores"),
                    "human_scores": human_by_key.get(
                        (record_id, "baseline"), dict(EMPTY_HUMAN_SCORES)
                    ),
                }
                if baseline
                else None,
                "model_b": {
                    "answer": model_b.get("answer"),
                    "auto_scores": model_b.get("auto_scores"),
                    "human_scores": human_by_key.get(
                        (record_id, "model-b"), dict(EMPTY_HUMAN_SCORES)
                    ),
                }
                if model_b
                else None,
                "model_a_continuation": model_a.get("answer") if model_a else None,
            }
        )
    return {"summaries": summaries, "records": records}


def summarize_scored(scored: list[dict[str, Any]]) -> dict[str, Any]:
    def average(key: str, only_category: str | None = None) -> float | None:
        values = [
            item["auto_scores"][key]
            for item in scored
            if item["auto_scores"].get(key) is not None
            and (only_category is None or item["category"] == only_category)
        ]
        return round(sum(values) / len(values), 3) if values else None

    return {
        "records": len(scored),
        "format_rate": round(
            sum(1 for i in scored if i["auto_scores"]["format_three_lines"] == 2)
            / max(len(scored), 1),
            4,
        ),
        "avg_format_three_lines": average("format_three_lines"),
        "avg_semantic_proxy": average("semantic_correctness_proxy"),
        "avg_semantic_char_f1": average("semantic_char_f1"),
        "avg_scope_handling": average("scope_handling"),
        "scope_records": sum(
            1 for i in scored if i["auto_scores"]["scope_handling"] is not None
        ),
    }
