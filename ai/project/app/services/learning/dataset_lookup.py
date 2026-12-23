"""Tra cứu dữ liệu đã soát tay trong dataset v4 (dùng lúc chạy, không huấn luyện).

Dùng cho gợi ý cách nói khi đóng vai và màn "Luyện đặt câu": câu chuẩn
tiếng Việt <-> tiếng Trung, mẫu sửa câu, từ vựng có từ loại, mẫu ngữ pháp.
Đọc lại tự động khi file dataset thay đổi (admin nhập thêm dữ liệu).
"""

from __future__ import annotations

import json
import re
import threading
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from app.core.paths import DATASETS_DIR
from typing import Any

DATASET_PATH = DATASETS_DIR / "travel_zh_v4.jsonl"

# Từ đệm cuối câu khẩu ngữ: bỏ khi so khớp gần đúng ("Cổng 5 ở đâu vậy" ~ "Cổng 5 ở đâu?").
_VI_FILLERS = {"à", "ạ", "vậy", "cơ", "nhé", "nha", "ơi", "thế", "hả", "ấy", "nhỉ", "đó"}
FUZZY_MATCH_MIN = 0.8


def normalize_vi(text: str) -> str:
    text = unicodedata.normalize("NFC", text or "").casefold()
    return re.sub(r"[\W_]+", "", text)


def normalize_zh(text: str) -> str:
    """Câu chữ Hán bỏ dấu câu/khoảng trắng để so khớp."""
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", text or ""))


def vi_words(text: str) -> frozenset[str]:
    words = re.findall(r"\w+", unicodedata.normalize("NFC", text or "").casefold())
    return frozenset(word for word in words if word not in _VI_FILLERS)


@dataclass
class DatasetIndex:
    sentences: list[dict[str, Any]] = field(default_factory=list)  # {key, words, zh, pinyin, vi}
    by_zh: dict[str, dict[str, Any]] = field(default_factory=dict)
    corrections: dict[str, dict[str, Any]] = field(default_factory=dict)  # wrong_zh chuẩn hoá -> bản ghi
    vocabulary: dict[str, dict[str, str]] = field(default_factory=dict)  # term_zh -> {vi, pos, pinyin}
    grammar: list[dict[str, str]] = field(default_factory=list)  # {pattern, explanation_vi, example}


_lock = threading.Lock()
_cache: dict[Path, tuple[float, DatasetIndex]] = {}


def _build(path: Path) -> DatasetIndex:
    index = DatasetIndex()
    seen_vi: set[str] = set()
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if not line.strip():
                continue
            record = json.loads(line)
            category = record.get("category")
            if category in {"out_of_scope", "missing_evidence"}:
                continue
            pairs = [(record.get("assistant_zh"), record.get("assistant_pinyin"), record.get("assistant_vi"))]
            pairs += [
                (turn.get("zh"), turn.get("pinyin"), turn.get("vi"))
                for turn in record.get("turns") or []
            ]
            for zh, pinyin, vi in pairs:
                if not (zh and pinyin and vi):
                    continue
                entry = {
                    "key": normalize_vi(vi), "words": vi_words(vi),
                    "zh": zh.strip(), "pinyin": pinyin.strip(), "vi": vi.strip(),
                }
                if entry["key"] not in seen_vi:
                    seen_vi.add(entry["key"])
                    index.sentences.append(entry)
                index.by_zh.setdefault(normalize_zh(zh), entry)
            if category == "correction" and record.get("wrong_zh") and not record.get("is_correct"):
                index.corrections[normalize_zh(record["wrong_zh"])] = {
                    "wrong_zh": record["wrong_zh"].strip(),
                    "zh": (record.get("assistant_zh") or "").strip(),
                    "pinyin": (record.get("assistant_pinyin") or "").strip(),
                    "vi": (record.get("assistant_vi") or "").strip(),
                    "error_type": record.get("error_type") or "",
                    "explanation_vi": (record.get("explanation_vi") or "").strip(),
                }
            if category == "vocabulary" and record.get("term_zh"):
                index.vocabulary[record["term_zh"].strip()] = {
                    "vi": (record.get("term_vi") or "").strip(),
                    "pos": record.get("part_of_speech") or "",
                    "pinyin": (record.get("term_pinyin") or "").strip(),
                }
            if category == "grammar" and record.get("pattern"):
                index.grammar.append({
                    "pattern": record["pattern"].strip(),
                    "explanation_vi": (record.get("explanation_vi") or "").strip(),
                    "example": (record.get("assistant_zh") or "").strip(),
                })
    return index


def load_index(path: Path = DATASET_PATH) -> DatasetIndex:
    try:
        mtime = path.stat().st_mtime
    except OSError:
        return DatasetIndex()
    with _lock:
        cached = _cache.get(path)
        if cached and cached[0] == mtime:
            return cached[1]
        index = _build(path)
        _cache[path] = (mtime, index)
        return index


def find_by_vietnamese(text: str, path: Path = DATASET_PATH) -> dict[str, str] | None:
    """Câu đã soát tay khớp câu tiếng Việt: khớp nguyên câu, hoặc gần đúng theo từ.

    Khớp gần đúng cần độ trùng từ (Jaccard) >= FUZZY_MATCH_MIN sau khi bỏ từ đệm,
    để không đưa ra một câu khác nghĩa. Trả kèm nghĩa tiếng Việt của câu mẫu.
    """
    key, words = normalize_vi(text), vi_words(text)
    best, best_score = None, 0.0
    for entry in load_index(path).sentences:
        if entry["key"] == key:
            best, best_score = entry, 1.0
            break
        if len(words) >= 2 and entry["words"]:
            score = len(words & entry["words"]) / len(words | entry["words"])
            if score > best_score:
                best, best_score = entry, score
    if best is None or best_score < FUZZY_MATCH_MIN:
        return None
    return {"zh": best["zh"], "pinyin": best["pinyin"], "vi": best["vi"], "source": "dataset"}
