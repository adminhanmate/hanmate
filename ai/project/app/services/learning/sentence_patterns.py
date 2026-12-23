"""Cấu trúc câu: phân tích mẫu, tách câu thành các thành phần, tạo ngữ cảnh cho AI.

Mẫu viết bằng các phần nối với nhau bởi dấu "+", ví dụ:

    S + 想 + V + O        → chủ ngữ, từ cố định 想, động từ + tân ngữ
    S + 在 + P + V        → chủ ngữ, 在, địa điểm, động từ
    多少钱 + 一 + M       → từ cố định, số từ cố định, lượng từ

- Phần là chữ cái Latin (S, V, O, Adj…) là *chỗ trống* (thành phần), nhãn tiếng Việt lấy
  từ SLOT_LABELS; nhãn lạ vẫn dùng được và hiển thị nguyên văn.
- Phần còn lại (có chữ Hán) là *từ cố định* phải xuất hiện đúng trong câu.
- Hai chỗ trống liền nhau (V + O) không tách được bằng khớp chuỗi nên được gộp thành
  một thành phần "Động từ + Tân ngữ".

Đây là đối chiếu theo mẫu do người dạy nhập, không phải phân tích ngữ pháp tự động:
câu không khớp mẫu nào thì không có phần tách câu.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Iterable

SLOT_LABELS = {
    "S": "Chủ ngữ",
    "V": "Động từ",
    "VP": "Cụm động từ",
    "O": "Tân ngữ",
    "N": "Danh từ",
    "NP": "Cụm danh từ",
    "ADJ": "Tính từ",
    "ADV": "Trạng từ",
    "NUM": "Số từ",
    "M": "Lượng từ",
    "T": "Thời gian",
    "TIME": "Thời gian",
    "P": "Địa điểm",
    "PLACE": "Địa điểm",
    "Q": "Từ để hỏi",
    "PRON": "Đại từ",
}

MAX_PROMPT_PATTERNS = 5
_SLOT_RE = re.compile(r"^[A-Za-z]{1,10}$")
_HAN_RE = re.compile(r"[\u3400-\u9fff]")
_CLAUSE_SPLIT_RE = re.compile(r"[，,；;：:]")
_EDGE_PUNCTUATION = " \t\r\n。．.！!？?，,、；;：:“”\"'‘’「」『』（）()…~～"


@dataclass(frozen=True)
class PatternPart:
    kind: str  # "slot" | "fixed"
    text: str  # nhãn chỗ trống (S, V+O…) hoặc từ cố định
    label: str  # nhãn tiếng Việt hiển thị


class PatternError(ValueError):
    """Mẫu cấu trúc câu không hợp lệ (thông báo tiếng Việt để hiển thị cho người nhập)."""


def slot_label(code: str) -> str:
    return SLOT_LABELS.get(code.upper(), code)


def parse_pattern(pattern: str) -> list[PatternPart]:
    raw_parts = [part.strip() for part in re.split(r"[+＋]", pattern or "")]
    if not pattern or not pattern.strip() or any(not part for part in raw_parts):
        raise PatternError("Mẫu phải gồm các phần nối bằng dấu +, ví dụ: S + 想 + V + O")

    parts: list[PatternPart] = []
    for raw in raw_parts:
        if _SLOT_RE.match(raw):
            if parts and parts[-1].kind == "slot":
                # Hai chỗ trống liền nhau: gộp lại vì không có từ cố định để tách.
                previous = parts.pop()
                parts.append(
                    PatternPart(
                        "slot",
                        f"{previous.text} + {raw}",
                        f"{previous.label} + {slot_label(raw)}",
                    )
                )
            else:
                parts.append(PatternPart("slot", raw, slot_label(raw)))
        elif _HAN_RE.search(raw):
            parts.append(PatternPart("fixed", raw, raw))
        else:
            raise PatternError(
                f"Phần \"{raw}\" không hợp lệ: dùng chữ Hán cho từ cố định "
                "hoặc chữ cái (S, V, O, Adj…) cho thành phần."
            )

    if not any(part.kind == "fixed" for part in parts):
        raise PatternError("Mẫu cần ít nhất một từ cố định bằng chữ Hán, ví dụ 想 trong S + 想 + V.")
    if not any(part.kind == "slot" for part in parts):
        raise PatternError("Mẫu cần ít nhất một thành phần (S, V, O…), ví dụ S + 想 + V.")
    return parts


def _compile(parts: list[PatternPart]) -> re.Pattern[str]:
    body = "".join(
        f"(?P<p{index}>.*?)" if part.kind == "slot" else re.escape(part.text)
        for index, part in enumerate(parts)
    )
    return re.compile(rf"^{body}$", re.DOTALL)


def normalize_sentence(text: str) -> str:
    return (text or "").strip(_EDGE_PUNCTUATION).replace(" ", "")


def chinese_line(content: str) -> str:
    """Dòng chữ Hán của câu trả lời AI (định dạng 3 dòng Hán / Pinyin / Tiếng Việt)."""
    for line in (content or "").splitlines():
        if _HAN_RE.search(line) and not line.lower().startswith(("pinyin", "tiếng việt")):
            return line.strip()
    return ""


def _pinyin(text: str) -> str:
    try:
        from pypinyin import Style, pinyin
    except ImportError:  # pragma: no cover - pypinyin có trong requirements
        return ""
    return " ".join(item[0] for item in pinyin(text, style=Style.TONE) if item and item[0].strip())


def _match(parts: list[PatternPart], sentence: str) -> list[dict[str, Any]] | None:
    match = _compile(parts).match(sentence)
    if match is None:
        return None
    segments = []
    for index, part in enumerate(parts):
        text = match.group(f"p{index}") if part.kind == "slot" else part.text
        if not text:
            continue  # thành phần bị lược (vd. câu không có chủ ngữ)
        segments.append(
            {
                "text": text,
                "kind": part.kind,
                "label": part.label if part.kind == "slot" else "Từ cố định",
                "pinyin": _pinyin(text),
            }
        )
    if not any(segment["kind"] == "slot" for segment in segments):
        return None  # câu chỉ có đúng từ cố định, không có gì để tách
    return segments


def _candidates(sentence: str) -> list[str]:
    """Cả câu và từng vế câu (ngăn bởi dấu phẩy/chấm phẩy…), để câu như
    "好的，我想订房" vẫn tách được vế "我想订房" mà không dính phần mở đầu."""
    clauses = [normalize_sentence(part) for part in _CLAUSE_SPLIT_RE.split(sentence)]
    return [sentence, *(clause for clause in clauses if clause and clause != sentence)]


def analyze_sentence(text: str, patterns: Iterable[dict[str, Any]]) -> dict[str, Any] | None:
    """Tách câu theo cấu trúc khớp nhất; None nếu không cấu trúc nào khớp.

    Khớp nhất = nhiều chữ cố định nhất (mẫu cụ thể hơn), rồi ít dấu câu lọt vào
    thành phần nhất (khớp gọn trong một vế), rồi nhiều thành phần hơn.
    """
    sentence = normalize_sentence(text)
    if not sentence or not _HAN_RE.search(sentence):
        return None
    candidates = _candidates(sentence)

    best: tuple[tuple[int, int, int], dict[str, Any], list[dict[str, Any]]] | None = None
    for pattern in patterns:
        try:
            parts = parse_pattern(pattern.get("pattern", ""))
        except PatternError:
            continue
        fixed_length = sum(len(part.text) for part in parts if part.kind == "fixed")
        for candidate in candidates:
            segments = _match(parts, candidate)
            if segments is None:
                continue
            slot_texts = [segment["text"] for segment in segments if segment["kind"] == "slot"]
            score = (
                fixed_length,
                -sum(len(_CLAUSE_SPLIT_RE.findall(text)) for text in slot_texts),
                len(slot_texts),
            )
            if best is None or score > best[0]:
                best = (score, pattern, segments)

    if best is None:
        return None
    _, pattern, segments = best
    return {
        "pattern_id": pattern.get("id"),
        "pattern": pattern.get("pattern"),
        "title": pattern.get("title"),
        "explanation": pattern.get("explanation") or "",
        "segments": segments,
    }


def prompt_guidance(user_text: str | None, patterns: list[dict[str, Any]]) -> str:
    """Đoạn hướng dẫn thêm vào system prompt: các cấu trúc câu đang dạy, mẫu khớp câu người học trước."""
    if not patterns:
        return ""
    matched = analyze_sentence(user_text or "", patterns)
    matched_id = matched["pattern_id"] if matched else None
    ordered = sorted(patterns, key=lambda item: item.get("id") != matched_id)
    lines = []
    for item in ordered[:MAX_PROMPT_PATTERNS]:
        example = f" Ví dụ: {item['example_zh']}" if item.get("example_zh") else ""
        lines.append(f"- {item['pattern']} ({item['title']}).{example}")
    return (
        "Cấu trúc câu người học đang học (ưu tiên dùng khi phù hợp, vẫn giữ đúng định dạng 3 dòng):\n"
        + "\n".join(lines)
    )


def training_record_payload(pattern: dict[str, Any]) -> dict[str, Any]:
    """Bản ghi dataset (định dạng travel_zh_v*.jsonl) từ câu ví dụ của cấu trúc."""
    missing = [
        label
        for field, label in (
            ("example_zh", "câu ví dụ chữ Hán"),
            ("example_pinyin", "pinyin"),
            ("example_vi", "nghĩa tiếng Việt"),
        )
        if not str(pattern.get(field) or "").strip()
    ]
    if missing:
        raise PatternError("Cần nhập đủ " + ", ".join(missing) + " trước khi đưa vào dữ liệu huấn luyện.")
    return {
        "id": f"pattern-{pattern['id']}",
        "user_text": (
            f"Đặt câu tiếng Trung theo cấu trúc {pattern['pattern']} "
            f"({pattern['title']}): {pattern['example_vi']}"
        ),
        "assistant_zh": pattern["example_zh"],
        "assistant_pinyin": pattern["example_pinyin"],
        "assistant_vi": pattern["example_vi"],
        "category": "grammar",
        "topic": "general_travel",
        "split_group": f"pattern-{pattern['id']}",
        "source_name": f"HanMate sentence pattern #{pattern['id']}",
        "license": "project-original-for-thesis",
        "usage": "trainable",
    }
