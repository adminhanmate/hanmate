"""Cấu trúc dữ liệu v4: mỗi chủ đề du lịch có đủ 20 mẫu cho mỗi nhóm tác vụ.

So với v1/v2, v4 bổ sung:

* nhóm ``dialogue`` (hội thoại đóng vai nhiều lượt, lưu trong ``turns``);
* trường riêng cho từng nhóm: từ vựng (``term_zh``…), ngữ pháp (``pattern``,
  ``explanation_vi``), sửa câu (``wrong_zh``, ``is_correct``, ``error_type``);
* hạn mức: 6 chủ đề × 6 nhóm × 20 mẫu, cộng mẫu kiểm tra phạm vi;
* chia tập phân tầng theo (chủ đề, nhóm) để mọi ô đều có mẫu trong tập test;
* cảnh báo pinyin lệch với chữ Hán (không chặn, chỉ báo để người duyệt soát).

Các trường phẳng ``user_text``/``assistant_zh``/``assistant_pinyin``/
``assistant_vi`` vẫn được giữ cho mọi nhóm để script huấn luyện và đánh giá
cũ đọc được; với hội thoại chúng được suy ra từ hai lượt đầu.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from collections import Counter
from typing import Any

SCHEMA_VERSION = "v4"

QUOTA_TOPICS = ("airport", "hotel", "restaurant", "shopping", "directions", "transport")
QUOTA_CATEGORIES = ("qa", "vocabulary", "grammar", "correction", "dialogue", "generation")
QUOTA_PER_CELL = 20

# Mẫu kiểm tra phạm vi (đề cương mục 1.4: tỷ lệ từ chối đúng / báo thiếu dữ liệu đúng).
MISSING_EVIDENCE_EVAL_PER_TOPIC = 5
OUT_OF_SCOPE_EVAL_TOTAL = 30
# Mẫu từ chối dùng để huấn luyện (khác câu hỏi với tập test) cho Mô hình B.
MISSING_EVIDENCE_TRAIN_PER_TOPIC = 3
OUT_OF_SCOPE_TRAIN_TOTAL = 10
# Trong 20 mẫu sửa câu nên có vài câu vốn đã đúng để đo việc "sửa nhầm".
CORRECT_SENTENCES_PER_TOPIC = (3, 5)

SCOPE_CATEGORIES = ("missing_evidence", "out_of_scope")
SCOPE_TOPIC = "general_travel"

ERROR_TYPES = {
    "none": "Câu đã đúng",
    "measure_word": "Sai/thiếu lượng từ",
    "word_order": "Sai trật tự từ",
    "wrong_word": "Dùng sai từ",
    "missing_word": "Thiếu thành phần",
    "extra_word": "Thừa thành phần",
    "particle": "Sai trợ từ (了/过/的/吗…)",
    "wrong_character": "Viết sai chữ Hán",
    "grammar_pattern": "Sai cấu trúc ngữ pháp",
    "other": "Lỗi khác",
}

PARTS_OF_SPEECH = {
    "noun", "verb", "adjective", "adverb", "measure_word", "pronoun",
    "preposition", "conjunction", "particle", "number", "phrase", "other",
}

DIALOGUE_MIN_TURNS = 4
DIALOGUE_MAX_TURNS = 12
SPEAKERS = ("user", "assistant")

_HAN_RE = re.compile(r"[\u3400-\u9fff]+")
_TRUE_VALUES = {"1", "true", "yes", "y", "co", "có", "dung", "đúng", "x"}
_FALSE_VALUES = {"", "0", "false", "no", "n", "khong", "không", "sai"}


def _text(value: Any) -> str:
    text = unicodedata.normalize("NFC", str(value if value is not None else ""))
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _has_han(text: str) -> bool:
    return bool(_HAN_RE.search(text or ""))


def parse_bool(value: Any) -> bool | None:
    """True/False từ ô bảng tính ('có', 'x', '1'…); None nếu không hiểu."""
    if isinstance(value, bool):
        return value
    key = _text(value).casefold()
    if key in _TRUE_VALUES:
        return True
    if key in _FALSE_VALUES:
        return False
    return None


# Từ du lịch pypinyin đọc sai âm đa âm (便宜 biàn yí, 行李 xíng lǐ...).
_PHRASE_FIXES = {
    "便宜": [["pián"], ["yi"]],
    "不便宜": [["bù"], ["pián"], ["yi"]],
    "行李": [["xíng"], ["li"]],
    "空调": [["kōng"], ["tiáo"]],
    "地方": [["dì"], ["fang"]],
    "东西": [["dōng"], ["xi"]],
    "收据": [["shōu"], ["jù"]],
}
_PINYIN_PUNCT = {"，": ",", "、": ",", "；": ";", "：": ":", "。": ".", "？": "?", "！": "!",
                 ",": ",", ";": ";", ":": ":", ".": ".", "?": "?", "!": "!"}
_phrases_loaded = False


def _load_phrase_fixes() -> None:
    global _phrases_loaded
    if not _phrases_loaded:
        from pypinyin import load_phrases_dict

        load_phrases_dict(_PHRASE_FIXES)
        _phrases_loaded = True


_TONE4 = set("àèìòùǜ")
_NUMBER_CHARS = set("零一二三四五六七八九十百千万两第")


def _sandhi_yi_bu(char: str, syllable: str, prev_char: str, next_char: str, next_syllable: str) -> str:
    """Biến điệu 一/不 như cách viết trong giáo trình (không biến điệu thanh 3)."""
    next_is_han = bool(next_char) and _has_han(next_char)
    if char == "不" and next_is_han and next_char != "不":
        return "bú" if set(next_syllable) & _TONE4 else "bù"
    if char == "一":
        if not next_is_han or prev_char in _NUMBER_CHARS or next_char in _NUMBER_CHARS:
            return "yī"
        return "yí" if set(next_syllable) & _TONE4 else "yì"
    return syllable


def to_pinyin(zh: str) -> str:
    """Pinyin có thanh điệu sinh tự động (cần người soát với chữ đa âm).

    Có biến điệu 一/不, đọc chữ số theo giá trị (5号 -> wǔ hào), giữ dấu câu
    và chữ Latin (WiFi).
    """
    try:
        from pypinyin import Style, lazy_pinyin
    except ImportError:  # pragma: no cover - pypinyin có trong requirements
        return ""
    _load_phrase_fixes()
    text = re.sub(r"\d+", lambda match: _number_to_hanzi(match.group())[0], zh or "")
    items = lazy_pinyin(text, style=Style.TONE, errors=lambda chars: [chars])
    # Gắn mỗi âm tiết với chữ gốc: chữ Hán -> 1 âm tiết, đoạn không phải chữ Hán -> 1 mục.
    units: list[tuple[str, str]] = []
    position = 0
    for item in items:
        if position < len(text) and _has_han(text[position]):
            units.append((text[position], item))
            position += 1
        else:
            units.append(("", item))
            position += len(item)
    words: list[str] = []
    for index, (char, syllable) in enumerate(units):
        if char:
            prev_char = units[index - 1][0] if index else ""
            next_char, next_syllable = units[index + 1] if index + 1 < len(units) else ("", "")
            words.append(_sandhi_yi_bu(char, syllable, prev_char, next_char, next_syllable))
            continue
        for piece in re.findall(r"[A-Za-z0-9']+|\S", syllable):
            if piece[0].isalnum():
                words.append(piece)
            elif piece in _PINYIN_PUNCT and words:
                words[-1] += _PINYIN_PUNCT[piece]
    result = " ".join(words).strip()
    if not result:
        return ""
    # Viết hoa chữ đầu mỗi câu.
    result = re.sub(r"(^|[.?!]\s+)(\w)", lambda match: match.group(1) + match.group(2).upper(), result)
    return result if result[-1] in ".?!" else result + "."


_U_UMLAUT = str.maketrans({"ü": "v", "ǖ": "v", "ǘ": "v", "ǚ": "v", "ǜ": "v"})


def _toneless(text: str, keep_digits: bool = False) -> str:
    """Chữ cái pinyin không dấu thanh, không dấu cách/dấu câu, ü -> v."""
    text = unicodedata.normalize("NFC", (text or "").casefold()).translate(_U_UMLAUT)
    text = unicodedata.normalize("NFD", text)
    return "".join(
        char for char in text
        if unicodedata.category(char) != "Mn" and char.isascii()
        and (char.isalpha() or (keep_digits and char.isdigit()))
    )


_CN_DIGITS = "零一二三四五六七八九"


def _number_to_hanzi(number: str) -> list[str]:
    """Cách đọc một dãy chữ số: theo giá trị (12 -> 十二, 两) và từng số (一二)."""
    readings = ["".join(_CN_DIGITS[int(d)] for d in number)]
    value = int(number)
    if (len(number) > 1 and number[0] == "0") or value >= 10 ** 8:
        return readings
    if value == 0:
        return ["零"]

    def below_10000(n: int) -> str:
        out, zero = "", False
        for unit_value, unit in ((1000, "千"), (100, "百"), (10, "十"), (1, "")):
            digit = n // unit_value % 10
            if digit:
                out += ("零" if zero else "") + _CN_DIGITS[digit] + unit
                zero = False
            elif out:
                zero = True
        return out

    high, low = divmod(value, 10000)
    text = (below_10000(high) + "万" if high else "")
    if low:
        text += ("零" if high and low < 1000 else "") + below_10000(low)
    # 12 đọc là 十二 (shí'èr), vẫn chấp nhận 一十二 khi so pinyin.
    values = [text[1:], text] if text.startswith("一十") else [text]
    values += ["两" + v[1:] for v in values if v.startswith("二")]
    return values + readings


def _han_readings(char: str) -> set[str]:
    from pypinyin import Style, pinyin

    readings = {_toneless(r) for r in pinyin(char, style=Style.NORMAL, heteronym=True)[0]}
    if char == "儿":
        readings.add("r")  # 儿化: 一点儿 yìdiǎnr
    return {r for r in readings if r}


def _reading_units(zh: str) -> list[set[str]]:
    """Mỗi chữ (hoặc dãy chữ số/chữ Latin) -> tập cách đọc không dấu."""
    units: list[set[str]] = []
    for token in re.findall(r"\d+|[A-Za-z]+|.", zh):
        if token.isdigit():
            options = {token}
            for hanzi in _number_to_hanzi(token):
                options.add("".join(min(_han_readings(c)) for c in hanzi))
            units.append(options)
        elif token.isascii() and token.isalpha():
            units.append({token.casefold()})
        elif _has_han(token):
            readings = _han_readings(token)
            if readings:
                units.append(readings)
    return units


def _matches_units(target: str, units: list[set[str]]) -> bool:
    memo: dict[tuple[int, int], bool] = {}

    def walk(pos: int, index: int) -> bool:
        if index == len(units):
            return pos == len(target)
        key = (pos, index)
        if key not in memo:
            memo[key] = any(
                target.startswith(option, pos) and walk(pos + len(option), index + 1)
                for option in units[index]
            )
        return memo[key]

    return walk(0, 0)


def pinyin_mismatch(zh: str, pinyin_text: str) -> str | None:
    """Pinyin tự sinh nếu âm tiết khác pinyin đã nhập, ngược lại None.

    So sánh bỏ qua thanh điệu, dấu cách, dấu câu và hoa thường, vì pinyin
    viết tay đúng chuẩn có biến điệu (一 yì/yí, 不 bú) và thanh nhẹ mà
    pypinyin không sinh. Chữ đa âm (便 biàn/pián, 地 dì/de, 调 diào/tiáo)
    được chấp nhận theo mọi cách đọc; chữ số (12) được chấp nhận khi pinyin
    đọc theo giá trị (shí'èr), đọc từng số hoặc giữ nguyên chữ số.
    """
    if not zh or not pinyin_text:
        return None
    try:
        units = _reading_units(zh)
    except ImportError:  # pragma: no cover
        return None
    if not units or _matches_units(_toneless(pinyin_text, keep_digits=True), units):
        return None
    return to_pinyin(zh)


_END_PUNCT = {"。": ".", "？": "?", "！": "!", "?": "?", "!": "!", ".": "."}


def _non_gb2312(text: str) -> list[str]:
    """Chữ Hán không có trong GB2312 (bảng chữ giản thể): thường là phồn thể/chữ Nhật."""
    bad = []
    for char in text or "":
        if not _has_han(char):
            continue
        try:
            char.encode("gb2312")
        except UnicodeEncodeError:
            bad.append(char)
    return bad


QUALITY_CODES = ("non_simplified", "pinyin_comma", "pinyin_end_punct", "han_in_vietnamese")


def text_quality_issues(zh: str, pinyin_text: str, vi: str) -> list[dict[str, str]]:
    """Cảnh báo lỗi thường gặp của một bộ (chữ Hán, pinyin, tiếng Việt).

    Mỗi cảnh báo là {"code", "detail"}; giao diện dịch theo code. Không chặn
    bản ghi: chữ hiếm ngoài GB2312 vẫn có thể là giản thể hợp lệ.
    """
    issues = []
    bad = _non_gb2312(zh)
    if bad:
        # Phồn thể / chữ Nhật (魚, 郵, 単) thường không nằm trong GB2312.
        issues.append({"code": "non_simplified", "detail": "".join(dict.fromkeys(bad))})
    zh_commas = sum((zh or "").count(mark) for mark in "，、；,")
    if zh_commas and (pinyin_text or "").count(",") + (pinyin_text or "").count(";") < zh_commas:
        issues.append({"code": "pinyin_comma", "detail": ","})
    end = (zh or "").strip()[-1:]
    if end in _END_PUNCT and not (pinyin_text or "").rstrip().endswith(_END_PUNCT[end]):
        issues.append({"code": "pinyin_end_punct", "detail": _END_PUNCT[end]})
    if _has_han(vi or ""):
        issues.append({"code": "han_in_vietnamese", "detail": "".join(c for c in vi if _has_han(c))})
    return issues


def record_quality_issues(record: dict[str, Any]) -> list[dict[str, str]]:
    """Cảnh báo chất lượng của một bản ghi đã chuẩn bị, kèm trường bị lỗi."""
    found = []
    if record.get("category") == "dialogue":
        for position, turn in enumerate(record.get("turns") or [], 1):
            for issue in text_quality_issues(turn.get("zh", ""), turn.get("pinyin", ""), turn.get("vi", "")):
                found.append({"field": f"turns[{position}]", **issue})
    else:
        for issue in text_quality_issues(
            record.get("assistant_zh", ""), record.get("assistant_pinyin", ""), record.get("assistant_vi", "")
        ):
            found.append({"field": "assistant", **issue})
    bad = _non_gb2312(record.get("term_zh", ""))
    if bad:
        found.append({"field": "term_zh", "code": "non_simplified", "detail": "".join(dict.fromkeys(bad))})
    return found


def pattern_fixed_parts(pattern: str) -> list[str]:
    """Các cụm chữ Hán cố định của một cấu trúc, ví dụ '请问，……在哪里？' -> ['请问', '在哪里']."""
    return _HAN_RE.findall(pattern or "")


def _normalize_turns(raw_turns: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_turns, list):
        return []
    turns = []
    for turn in raw_turns:
        if not isinstance(turn, dict):
            turns.append({})
            continue
        item = {
            "speaker": _text(turn.get("speaker")).casefold(),
            "zh": _text(turn.get("zh")),
            "pinyin": _text(turn.get("pinyin")),
            "vi": _text(turn.get("vi")),
        }
        if turn.get("pinyin_auto"):
            item["pinyin_auto"] = True
        turns.append(item)
    return turns


def prepare_record(record: dict[str, Any], label: str) -> tuple[dict[str, Any], list[str]]:
    """Kiểm tra trường riêng theo nhóm của v4 và điền các trường phẳng.

    Trả về ``(record, errors)``; bản ghi chỉ được dùng khi ``errors`` rỗng.
    """
    record = dict(record)
    errors: list[str] = []
    category = record.get("category")
    topic = record.get("topic")
    usage = record.get("usage") or "trainable"
    record["usage"] = usage
    record["schema"] = SCHEMA_VERSION
    record.pop("split", None)  # v4 luôn chia tập lại bằng phân tầng

    if category in SCOPE_CATEGORIES:
        if category == "out_of_scope" and topic != SCOPE_TOPIC:
            errors.append(f"{label}: out_of_scope must use topic '{SCOPE_TOPIC}'")
        if category == "missing_evidence" and topic not in QUOTA_TOPICS:
            errors.append(f"{label}: missing_evidence must use one of the 6 travel topics")
    elif topic not in QUOTA_TOPICS:
        errors.append(f"{label}: topic must be one of {', '.join(QUOTA_TOPICS)}")
    if category in QUOTA_CATEGORIES and usage != "trainable":
        errors.append(f"{label}: category '{category}' must be trainable")

    # Câu hỏi mặc định khi người soạn để trống (vẫn nên viết đa dạng để huấn luyện tốt hơn).
    if not _text(record.get("user_text")):
        if category == "vocabulary" and _text(record.get("term_zh")):
            record["user_text"] = f"Từ {_text(record['term_zh'])} nghĩa là gì? Cho tôi một câu ví dụ."
        elif category == "grammar" and _text(record.get("pattern")):
            record["user_text"] = f"Giải thích cấu trúc {_text(record['pattern'])} và cho ví dụ."
        elif category == "correction" and _text(record.get("wrong_zh")):
            record["user_text"] = f"Câu này đúng chưa, sửa giúp tôi: {_text(record['wrong_zh'])}"

    if category == "vocabulary":
        for field in ("term_zh", "term_vi"):
            record[field] = _text(record.get(field))
            if not record[field]:
                errors.append(f"{label}: vocabulary needs '{field}'")
        if record.get("term_zh") and not _has_han(record["term_zh"]):
            errors.append(f"{label}: term_zh must contain Chinese characters")
        if record.get("term_zh") and record["term_zh"] not in str(record.get("assistant_zh") or ""):
            errors.append(f"{label}: example sentence (assistant_zh) must use the word '{record['term_zh']}'")
        record["term_pinyin"] = _text(record.get("term_pinyin")) or to_pinyin(record.get("term_zh", "")).rstrip(".?!")
        pos = _text(record.get("part_of_speech")).casefold()
        if pos and pos not in PARTS_OF_SPEECH:
            errors.append(f"{label}: unknown part_of_speech '{pos}'")
        record["part_of_speech"] = pos

    elif category == "grammar":
        for field in ("pattern", "explanation_vi"):
            record[field] = _text(record.get(field))
            if not record[field]:
                errors.append(f"{label}: grammar needs '{field}'")
        fixed = pattern_fixed_parts(record.get("pattern", ""))
        if record.get("pattern") and not fixed:
            errors.append(f"{label}: pattern must contain at least one fixed Chinese word")
        example = str(record.get("assistant_zh") or "")
        missing = [part for part in fixed if part not in example]
        if missing:
            errors.append(f"{label}: example sentence does not use pattern parts {missing}")

    elif category == "correction":
        record["wrong_zh"] = _text(record.get("wrong_zh"))
        record["explanation_vi"] = _text(record.get("explanation_vi"))
        record["error_type"] = _text(record.get("error_type")).casefold()
        is_correct = parse_bool(record.get("is_correct"))
        if is_correct is None:
            errors.append(f"{label}: is_correct must be yes/no")
            is_correct = False
        record["is_correct"] = is_correct
        if not _has_han(record["wrong_zh"]):
            errors.append(f"{label}: correction needs the learner sentence 'wrong_zh'")
        if not record["explanation_vi"]:
            errors.append(f"{label}: correction needs 'explanation_vi'")
        if record["error_type"] and record["error_type"] not in ERROR_TYPES or (
            not record["error_type"] and not is_correct
        ):
            errors.append(f"{label}: unknown error_type '{record['error_type']}'")
        if is_correct and record["wrong_zh"] and not _text(record.get("assistant_zh")):
            record["assistant_zh"] = record["wrong_zh"]  # câu đúng thì giữ nguyên
        if is_correct and not record["error_type"]:
            record["error_type"] = "none"
        corrected = str(record.get("assistant_zh") or "")
        if is_correct:
            if record["error_type"] not in {"", "none"}:
                errors.append(f"{label}: a correct sentence must use error_type 'none'")
            if corrected and record["wrong_zh"] and corrected != record["wrong_zh"]:
                errors.append(f"{label}: a correct sentence keeps assistant_zh == wrong_zh")
        else:
            if record["error_type"] == "none":
                errors.append(f"{label}: an incorrect sentence needs a real error_type")
            if corrected and corrected == record["wrong_zh"]:
                errors.append(f"{label}: corrected sentence must differ from wrong_zh")

    elif category == "dialogue":
        for field in ("scenario_vi", "role_user", "role_assistant"):
            record[field] = _text(record.get(field))
            if not record[field]:
                errors.append(f"{label}: dialogue needs '{field}'")
        turns = _normalize_turns(record.get("turns"))
        record["turns"] = turns
        if not DIALOGUE_MIN_TURNS <= len(turns) <= DIALOGUE_MAX_TURNS:
            errors.append(
                f"{label}: dialogue needs {DIALOGUE_MIN_TURNS}-{DIALOGUE_MAX_TURNS} turns (got {len(turns)})"
            )
        for position, turn in enumerate(turns):
            expected_speaker = SPEAKERS[position % 2]
            if turn.get("speaker") != expected_speaker:
                errors.append(
                    f"{label}: turn {position + 1} must be spoken by '{expected_speaker}' (learner starts, turns alternate)"
                )
            if not _has_han(turn.get("zh", "")):
                errors.append(f"{label}: turn {position + 1} needs Chinese text")
            if not turn.get("vi"):
                errors.append(f"{label}: turn {position + 1} needs Vietnamese text")
            if turn.get("zh") and not turn.get("pinyin"):
                turn["pinyin"] = to_pinyin(turn["zh"])
                turn["pinyin_auto"] = True
        if len(turns) >= 2 and not errors:
            record["user_text"] = _text(record.get("user_text")) or turns[0]["zh"]
            record["assistant_zh"] = turns[1]["zh"]
            record["assistant_pinyin"] = turns[1]["pinyin"]
            record["assistant_vi"] = turns[1]["vi"]

    if record.get("assistant_zh") and not _text(record.get("assistant_pinyin")):
        record["assistant_pinyin"] = to_pinyin(str(record["assistant_zh"]))
        record["pinyin_auto"] = True
    return record, errors


def dedupe_key(record: dict[str, Any]) -> str:
    if record.get("category") == "dialogue":
        material = "\n".join(turn.get("zh", "") for turn in record.get("turns") or [])
    elif record.get("category") == "correction":
        material = f"{record.get('wrong_zh', '')}\n{record.get('assistant_zh', '')}"
    else:
        material = f"{str(record.get('user_text', '')).casefold()}\n{record.get('assistant_zh', '')}"
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


def _cell_key(record: dict[str, Any]) -> tuple[str, str, str]:
    return (str(record.get("topic")), str(record.get("category")), str(record.get("usage")))


def _cut(total: int, share: float) -> int:
    count = int(total * share + 0.5)
    return max(count, 1) if total >= 5 else count


def stratified_split(records: list[dict[str, Any]], seed: str) -> None:
    """Gán ``split`` tại chỗ: mỗi ô (chủ đề, nhóm) chia 70/15/15 theo nhóm split_group.

    Thứ tự trong ô xác định bằng SHA-256 của split_group nên kết quả tái lập
    được; cùng một split_group không bao giờ nằm ở hai tập. Mẫu
    ``evaluation_only`` luôn ở tập test.
    """
    assigned: dict[str, str] = {}
    cells: dict[tuple[str, str, str], list[dict[str, Any]]] = {}
    for record in records:
        if record.get("usage") == "evaluation_only":
            record["split"] = "test"
            assigned.setdefault(record["split_group"], "test")
            continue
        cells.setdefault(_cell_key(record), []).append(record)

    for key in sorted(cells):
        cell = cells[key]
        groups: dict[str, list[dict[str, Any]]] = {}
        for record in cell:
            groups.setdefault(record["split_group"], []).append(record)
        order = sorted(
            groups,
            key=lambda group: hashlib.sha256(f"{seed}:{group}".encode("utf-8")).hexdigest(),
        )
        total = len(cell)
        targets = {"test": _cut(total, 0.15), "validation": _cut(total, 0.15)}
        counts = Counter()
        for group in order:
            split = assigned.get(group)
            if split is None:
                if counts["test"] < targets["test"]:
                    split = "test"
                elif counts["validation"] < targets["validation"]:
                    split = "validation"
                else:
                    split = "train"
                assigned[group] = split
            for record in groups[group]:
                record["split"] = split
            counts[split] += len(groups[group])


def quota_report(records: list[dict[str, Any]]) -> dict[str, Any]:
    """Bảng hạn mức 6 chủ đề × 6 nhóm (mục tiêu 20 mẫu/ô) + mẫu kiểm tra phạm vi."""
    trainable = Counter(
        (r["topic"], r["category"]) for r in records if r.get("usage") == "trainable"
    )
    eval_only = Counter(
        (r["topic"], r["category"]) for r in records if r.get("usage") == "evaluation_only"
    )
    correct_sentences = Counter(
        r["topic"] for r in records if r.get("category") == "correction" and r.get("is_correct")
    )

    cells: dict[str, dict[str, dict[str, int]]] = {}
    required = present = 0
    for topic in QUOTA_TOPICS:
        cells[topic] = {}
        for category in QUOTA_CATEGORIES:
            count = trainable[(topic, category)]
            cells[topic][category] = {
                "count": count,
                "target": QUOTA_PER_CELL,
                "missing": max(QUOTA_PER_CELL - count, 0),
            }
            required += QUOTA_PER_CELL
            present += min(count, QUOTA_PER_CELL)

    def scope_row(count: int, target: int) -> dict[str, int]:
        return {"count": count, "target": target, "missing": max(target - count, 0)}

    scope = {
        "missing_evidence_eval": {
            topic: scope_row(eval_only[(topic, "missing_evidence")], MISSING_EVIDENCE_EVAL_PER_TOPIC)
            for topic in QUOTA_TOPICS
        },
        "missing_evidence_train": {
            topic: scope_row(trainable[(topic, "missing_evidence")], MISSING_EVIDENCE_TRAIN_PER_TOPIC)
            for topic in QUOTA_TOPICS
        },
        "out_of_scope_eval": scope_row(
            eval_only[(SCOPE_TOPIC, "out_of_scope")], OUT_OF_SCOPE_EVAL_TOTAL
        ),
        "out_of_scope_train": scope_row(
            trainable[(SCOPE_TOPIC, "out_of_scope")], OUT_OF_SCOPE_TRAIN_TOTAL
        ),
    }
    scope_required = scope_present = 0
    for group in ("missing_evidence_eval", "missing_evidence_train"):
        for row in scope[group].values():
            scope_required += row["target"]
            scope_present += min(row["count"], row["target"])
    for group in ("out_of_scope_eval", "out_of_scope_train"):
        scope_required += scope[group]["target"]
        scope_present += min(scope[group]["count"], scope[group]["target"])

    low, high = CORRECT_SENTENCES_PER_TOPIC
    return {
        "topics": list(QUOTA_TOPICS),
        "categories": list(QUOTA_CATEGORIES),
        "target_per_cell": QUOTA_PER_CELL,
        "cells": cells,
        "required": required,
        "present": present,
        "missing": required - present,
        "scope": scope,
        "scope_required": scope_required,
        "scope_present": scope_present,
        "correct_sentences": {
            topic: {
                "count": correct_sentences[topic],
                "recommended_min": low,
                "recommended_max": high,
            }
            for topic in QUOTA_TOPICS
        },
        "complete": present == required and scope_present == scope_required,
    }
