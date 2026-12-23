"""Luyện đặt câu: tiếng Việt -> câu tiếng Trung đúng; câu tiếng Trung -> kiểm tra, sửa.

- Người học nhập tiếng Việt: trả câu tiếng Trung (ưu tiên câu đã soát tay trong
  dataset v4, sau đó Model B dịch) kèm pinyin và phân tích ngữ pháp.
- Người học nhập tiếng Trung: đoán câu định nói và sửa theo thứ tự
  (1) mẫu sửa câu trong dataset, (2) câu chuẩn trong dataset, (3) luật trật tự
  từ chỉ thời gian, (4) mô hình gốc sửa câu; rồi so từng chữ giữa câu gốc và
  câu đúng để chỉ ra chỗ sai bằng tiếng Việt.

Mô hình 0.5B có giới hạn: phần do mô hình tạo luôn được đánh dấu source="model"
để giao diện ghi rõ là kết quả tự động, có thể chưa chính xác.
Module này không gọi mô hình trực tiếp: nhận đối tượng ``PracticeModel`` để
kiểm thử được không cần GPU.
"""

from __future__ import annotations

import difflib
import logging
import re
import threading
from pathlib import Path
from typing import Any, Protocol

from app.dataset.schema_v4 import ERROR_TYPES, pattern_fixed_parts, to_pinyin
from app.services.learning.dataset_lookup import DATASET_PATH, DatasetIndex, find_by_vietnamese, load_index, normalize_zh
from app.services.llm.roleplay import (
    first_han_line,
    has_han,
    parse_suggestion,
    parse_translation,
)
from app.services.learning.sentence_patterns import analyze_sentence

logger = logging.getLogger(__name__)

MAX_INPUT_CHARS = 300
# Mô hình viết lại quá nhiều (độ giống < ngưỡng) thì coi như đổi nghĩa, không dùng.
MIN_CORRECTION_SIMILARITY = 0.6

MEASURE_WORDS = {
    "个": "dùng chung cho người, đồ vật",
    "张": "vật mỏng, phẳng (vé, giấy, bàn, ảnh)",
    "本": "sách, vở",
    "件": "quần áo, sự việc",
    "杯": "cốc, ly đồ uống",
    "位": "người (lịch sự)",
    "条": "vật dài (đường, sông, quần, cá)",
    "双": "đôi (giày, đũa)",
    "瓶": "chai",
    "碗": "bát",
    "只": "con vật, một chiếc",
    "辆": "xe",
    "家": "cửa hàng, công ty, nhà hàng",
    "间": "phòng",
    "块": "miếng; đồng (tiền)",
    "份": "phần (đồ ăn), bản",
    "把": "vật có tay cầm (ô, ghế, chìa khoá)",
    "台": "máy móc",
    "次": "lần",
    "斤": "cân (0,5 kg)",
}
QUESTION_WORDS = {
    "哪", "哪里", "哪儿", "什么", "谁", "几", "多少", "怎么", "怎么样", "为什么",
    "什么时候", "多久", "哪个", "哪些",
}
MODAL_VERBS = {"想", "要", "想要", "能", "会", "可以", "应该", "需要", "得", "愿意", "打算", "可能"}
TIME_WORDS = {
    "今天", "明天", "昨天", "后天", "前天", "现在", "早上", "晚上", "上午", "下午", "中午",
    "刚才", "以后", "以前", "马上", "今年", "明年", "去年", "周末",
}
LOCATION_PREPOSITIONS = {"在", "从", "到", "往", "向"}
PARTICLE_LABELS = {
    "了": "Trợ từ 了 (hành động đã xong / thay đổi)",
    "过": "Trợ từ 过 (đã từng)",
    "着": "Trợ từ 着 (đang tiếp diễn)",
    "的": "Trợ từ 的 (nối định ngữ với danh từ)",
    "地": "Trợ từ 地 (trạng ngữ + động từ)",
    "得": "Trợ từ 得 (động từ + bổ ngữ mức độ)",
    "吗": "Trợ từ nghi vấn 吗",
    "呢": "Trợ từ ngữ khí 呢",
    "吧": "Trợ từ ngữ khí 吧",
    "啊": "Trợ từ ngữ khí 啊",
}
BASIC_ORDER_NOTE = (
    "Phân tích tự động theo từ loại. Trật tự cơ bản của câu tiếng Trung: "
    "Chủ ngữ + (Thời gian) + (Địa điểm) + Động từ + Tân ngữ."
)
# Từ du lịch mà jieba hay gắn sai từ loại.
_CUSTOM_WORDS = (
    ("办理", "v"), ("手续", "n"), ("登机", "v"), ("晚点", "v"), ("可以", "v"), ("能", "v"),
    ("太", "d"), ("贵", "a"), ("便宜", "a"), ("刷卡", "v"), ("高兴", "a"), ("登机牌", "n"),
    ("护照", "n"), ("行李", "n"), ("托运", "v"), ("洗手间", "n"), ("地铁站", "n"),
    ("火车站", "n"), ("机场", "n"), ("酒店", "n"), ("退房", "v"), ("入住", "v"),
    ("请问", "l"), ("登机口", "n"), ("机票", "n"), ("房间", "n"), ("菜单", "n"),
    ("登机手续", "n"), ("好吃", "a"), ("好喝", "a"), ("好看", "a"), ("好玩", "a"),
)
_DEGREE_ADVERBS = set("太很真最更挺好")
_DEMONSTRATIVES = {"这", "那", "哪", "每"}
_SPLIT_PAIRS = (("本", "书"), ("张", "票"), ("杯", "咖啡"), ("件", "衣服"))
_POS_TO_JIEBA = {
    "noun": "n", "verb": "v", "adjective": "a", "adverb": "d", "measure_word": "q",
    "pronoun": "r", "preposition": "p", "conjunction": "c", "particle": "u", "number": "m",
    "phrase": "l",
}
_CN_NUMBER_CHARS = set("零一二三四五六七八九十百千万两几半")


class PracticeModel(Protocol):
    """Các lần gọi mô hình cần cho luyện câu (trả văn bản thô, lỗi thì raise)."""

    def suggest(self, text: str) -> str: ...  # tiếng Việt -> tiếng Trung (Model B)

    def correct(self, zh: str) -> str: ...  # câu tiếng Trung -> câu đã sửa (mô hình gốc)

    def translate(self, zh: str) -> str: ...  # câu tiếng Trung -> tiếng Việt (mô hình gốc)


# ---------------------------------------------------------------- tách từ, ngữ pháp

_jieba_lock = threading.Lock()
_jieba_vocab_ids: set[int] = set()
_jieba_ready = False


def _prepare_jieba(index: DatasetIndex):
    global _jieba_ready
    import logging as _logging

    import jieba
    import jieba.posseg

    with _jieba_lock:
        if not _jieba_ready:
            jieba.setLogLevel(_logging.WARNING)
            for word, tag in _CUSTOM_WORDS:
                jieba.add_word(word, tag=tag)
            for pair in _SPLIT_PAIRS:
                jieba.suggest_freq(pair, tune=True)
            _jieba_ready = True
        if id(index) not in _jieba_vocab_ids:
            for term, info in index.vocabulary.items():
                tag = _POS_TO_JIEBA.get(info.get("pos") or "")
                if tag and has_han(term):
                    jieba.add_word(term, tag=tag)
            _jieba_vocab_ids.add(id(index))
    return jieba.posseg


def tokenize(
    zh: str,
    index: DatasetIndex | None = None,
    keep_punctuation: bool = False,
) -> list[tuple[str, str]]:
    """Từ + từ loại (jieba); tách 两张 -> 两 + 张, 这件 -> 这 + 件.

    Mặc định bỏ dấu câu; keep_punctuation giữ lại (gắn nhãn "x") để ghép pinyin.
    """
    posseg = _prepare_jieba(index or DatasetIndex())
    tokens: list[tuple[str, str]] = []
    for word, tag in posseg.cut(zh or ""):
        word = word.strip()
        if not word:
            continue
        if not has_han(word):
            if keep_punctuation:
                tokens.append((word, "x"))
            continue
        head = word[:-1]
        if len(word) > 1 and word[-1] in MEASURE_WORDS and (
            all(char in _CN_NUMBER_CHARS for char in head) or head in _DEMONSTRATIVES
        ):
            tokens.append((head, "r" if head in _DEMONSTRATIVES else "m"))
            tokens.append((word[-1], "q"))
            continue
        if len(word) == 2 and word[0] in _DEGREE_ADVERBS and not tag.startswith(("d", "a", "v")):
            # jieba hay gộp "太贵", "很贵" thành một từ (gắn nhầm là tên người).
            tokens.append((word[0], "d"))
            tokens.append((word[1], "a"))
            continue
        if word in QUESTION_WORDS:
            tag = "rq"
        elif word in TIME_WORDS:
            tag = "t"
        tokens.append((word, tag))
    return tokens


# Trợ từ đọc thanh nhẹ (pypinyin hay đọc 地 thành dì, 得 thành dé).
_NEUTRAL_PARTICLES = {
    "的": "de", "地": "de", "得": "de", "了": "le", "着": "zhe", "过": "guo",
    "吗": "ma", "呢": "ne", "吧": "ba", "啊": "a",
}


def _word_pinyin(word: str, tag: str = "") -> str:
    if word in _NEUTRAL_PARTICLES and (tag.startswith("u") or tag == "y" or word in {"吗", "呢", "吧", "啊"}):
        return _NEUTRAL_PARTICLES[word]
    value = to_pinyin(word).rstrip(".?!")
    value = value.replace(" ", "")
    return value[:1].lower() + value[1:] if value else ""


def sentence_pinyin(zh: str, index: DatasetIndex | None = None) -> str:
    """Pinyin viết liền theo từ như giáo trình: Wǒ míngtiān xiǎng qù jīchǎng."""
    words: list[str] = []
    for word, tag in tokenize(zh, index, keep_punctuation=True):
        if tag == "x" and any(char.isalnum() for char in word):
            # Chữ số đọc theo giá trị (5 -> wǔ), chữ Latin (WiFi) giữ nguyên.
            words.append(to_pinyin(word).rstrip(".?!").lower() if word.isdigit() else word)
            continue
        if tag == "x":
            mark = "".join({"，": ",", "、": ",", "。": ".", "？": "?", "！": "!", "：": ":", "；": ";"}.get(c, c)
                           for c in word if not c.isspace())
            if words:
                words[-1] += mark
            elif mark.isalnum():
                words.append(mark)
            continue
        words.append(_word_pinyin(word, tag))
    text = " ".join(words).strip()
    if not text:
        return to_pinyin(zh)
    text = re.sub(r"(^|[.?!]\s+)(\w)", lambda match: match.group(1) + match.group(2).upper(), text)
    return text if text[-1] in ".?!" else text + "."


def _first_predicate(tokens: list[tuple[str, str]]) -> int | None:
    for position, (word, tag) in enumerate(tokens):
        if tag.startswith("v") or word in MODAL_VERBS:
            return position
    return None


def _role(tokens: list[tuple[str, str]], position: int, predicate: int | None) -> tuple[str, str]:
    """(nhãn tiếng Việt, kind) của một từ theo từ loại và vị trí so với động từ đầu tiên."""
    word, tag = tokens[position]
    before = predicate is None or position < predicate
    previous = tokens[position - 1] if position else ("", "")
    if word in PARTICLE_LABELS and (tag.startswith("u") or tag == "y" or word in {"吗", "呢", "吧"}):
        return PARTICLE_LABELS[word], "fixed"
    if tag == "rq":
        return "Từ để hỏi", "slot"
    if tag == "t":
        return "Thời gian", "slot"
    if word == "请问":
        return "Từ lịch sự (xin hỏi)", "fixed"
    if word in _DEMONSTRATIVES or word in {"这个", "那个", "这里", "那里", "这儿", "那儿"}:
        return "Đại từ chỉ định", "slot"
    if tag.startswith("v") or word in MODAL_VERBS:
        following = tokens[position + 1][1] if position + 1 < len(tokens) else ""
        if word in MODAL_VERBS and following.startswith("v"):
            return "Động từ năng nguyện", "slot"
        return "Động từ", "slot"
    if tag == "p":
        if word == "在" and predicate is None:
            return "Động từ 在 (ở)", "fixed"
        return "Giới từ", "fixed"
    if previous[0] in LOCATION_PREPOSITIONS and previous[1] == "p" and tag[:1] in {"n", "s", "r"}:
        return "Địa điểm", "slot"
    if tag == "m":
        return "Số từ", "slot"
    if tag == "q":
        return "Lượng từ", "slot"
    if tag in {"a", "b"} or tag.startswith("a"):
        return ("Vị ngữ (tính từ)" if predicate is None else "Tính từ"), "slot"
    if tag.startswith("d"):
        return "Phó từ", "slot"
    if tag.startswith("c"):
        return "Liên từ", "fixed"
    if tag[:1] in {"n", "r", "s"}:
        return ("Chủ ngữ" if before else "Tân ngữ"), "slot"
    return "Thành phần khác", "slot"


def pos_segments(zh: str, index: DatasetIndex | None = None) -> list[dict[str, Any]]:
    index = index or DatasetIndex()
    tokens = tokenize(zh, index)
    predicate = _first_predicate(tokens)
    segments = []
    for position, (word, _tag) in enumerate(tokens):
        label, kind = _role(tokens, position, predicate)
        segment = {"text": word, "pinyin": _word_pinyin(word, _tag), "label": label, "kind": kind}
        meaning = (index.vocabulary.get(word) or {}).get("vi")
        if meaning:
            segment["meaning"] = meaning
        segments.append(segment)
    return segments


def _formula(segments: list[dict[str, Any]]) -> str:
    parts: list[str] = []
    for segment in segments:
        part = segment["text"] if segment["kind"] == "fixed" else segment["label"]
        if not parts or parts[-1] != part:
            parts.append(part)
    return " + ".join(parts)


def _dataset_grammar(zh: str, index: DatasetIndex) -> dict[str, str] | None:
    """Mẫu ngữ pháp trong dataset có đủ các cụm chữ cố định, theo đúng thứ tự."""
    best = None
    for item in index.grammar:
        fixed = pattern_fixed_parts(item["pattern"])
        if not fixed:
            continue
        position = 0
        for part in fixed:
            found = zh.find(part, position)
            if found < 0:
                break
            position = found + len(part)
        else:
            length = sum(len(part) for part in fixed)
            if best is None or length > best[0]:
                best = (length, item)
    return best[1] if best else None


def analyze_grammar(
    zh: str,
    patterns: list[dict[str, Any]] | None = None,
    index: DatasetIndex | None = None,
) -> dict[str, Any] | None:
    """Phân tích ngữ pháp: cấu trúc admin > mẫu ngữ pháp dataset > tự động theo từ loại."""
    if not has_han(zh):
        return None
    index = index or DatasetIndex()
    if patterns:
        structure = analyze_sentence(zh, patterns)
        if structure:
            return {**structure, "source": "pattern"}
    segments = pos_segments(zh, index)
    if not segments:
        return None
    grammar = _dataset_grammar(zh, index)
    if grammar:
        return {
            "pattern": grammar["pattern"],
            "title": None,
            "explanation": grammar["explanation_vi"],
            "segments": segments,
            "source": "dataset",
        }
    return {
        "pattern": _formula(segments),
        "title": None,
        "explanation": BASIC_ORDER_NOTE,
        "segments": segments,
        "source": "auto",
    }


# ---------------------------------------------------------------- sửa câu tiếng Trung

_CORRECTION_SHOTS = (
    ("我想要一个票。", "我想要一张票。"),
    ("我昨天去了机场。", "我昨天去了机场。"),
    ("你去哪里吗？", "你去哪里？"),
    ("我们在饭店吃饭了昨天。", "我们昨天在饭店吃饭了。"),
    ("这个多少钱？", "这个多少钱？"),
)


def correction_messages(zh: str) -> list[dict[str, str]]:
    messages = [{
        "role": "system",
        "content": (
            "你是中文老师。检查学生写的中文句子。如果句子正确，原样输出；"
            "如果有语法或用词错误，只输出改正后的句子。不要解释。"
        ),
    }]
    for wrong, right in _CORRECTION_SHOTS:
        messages += [{"role": "user", "content": wrong}, {"role": "assistant", "content": right}]
    messages.append({"role": "user", "content": zh})
    return messages


def _trailing_punct(text: str) -> str:
    match = re.search(r"[。？！?!.]+$", text.strip())
    return match.group() if match else ""


def fix_time_order(zh: str, index: DatasetIndex | None = None) -> str | None:
    """Từ chỉ thời gian đứng sau động từ -> chuyển lên sau chủ ngữ (trước động từ).

    Ví dụ 我想去机场明天。 -> 我明天想去机场。 Trả None nếu không cần sửa.
    """
    tokens = tokenize(zh, index)
    predicate = _first_predicate(tokens)
    if predicate is None:
        return None
    late = [position for position, (_w, tag) in enumerate(tokens) if tag == "t" and position > predicate]
    if not late:
        return None
    time_tokens = [tokens[position] for position in late]
    rest = [token for position, token in enumerate(tokens) if position not in late]
    subject_end = 0
    while subject_end < len(rest) and rest[subject_end][1][:1] in {"r", "n"} and rest[subject_end][1] != "rq":
        subject_end += 1
    reordered = rest[:subject_end] + time_tokens + rest[subject_end:]
    return "".join(word for word, _tag in reordered) + _trailing_punct(zh)


def _question_word_in(text: str) -> str | None:
    for word in sorted(QUESTION_WORDS, key=len, reverse=True):
        if word in text:
            return word
    return None


def _explain_replace(wrong: str, right: str, corrected: str) -> tuple[str, str]:
    if right in MEASURE_WORDS and (wrong in MEASURE_WORDS or len(wrong) == 1):
        return "measure_word", (
            f"Sai lượng từ: dùng “{right}” thay cho “{wrong}”; “{right}” dùng cho {MEASURE_WORDS[right]}."
        )
    if {wrong, right} <= {"的", "地", "得"}:
        reason = {
            "的": "“的” đứng trước danh từ (định ngữ + 的 + danh từ)",
            "地": "“地” đứng trước động từ (trạng ngữ + 地 + động từ, ví dụ 高兴地说)",
            "得": "“得” đứng sau động từ để nói mức độ (động từ + 得 + bổ ngữ, ví dụ 说得很好)",
        }[right]
        return "wrong_word", f"Dùng “{right}” thay cho “{wrong}”: {reason}."
    if {wrong, right} == {"不", "没"}:
        reason = (
            "“没” phủ định việc đã xảy ra hoặc sự sở hữu (没有)"
            if right == "没"
            else "“不” phủ định thói quen, ý muốn hoặc việc tương lai"
        )
        return "wrong_word", f"Dùng “{right}” thay cho “{wrong}”: {reason}."
    if wrong == "二" and right == "两":
        return "wrong_word", "Trước lượng từ dùng “两”, không dùng “二” (两张票)."
    return "wrong_word", f"Dùng “{right}” thay cho “{wrong}”."


def _explain_delete(wrong: str, corrected: str) -> tuple[str, str]:
    if wrong == "吗":
        question = _question_word_in(corrected)
        if question:
            return "extra_word", f"Câu đã có từ để hỏi “{question}” nên không thêm “吗”."
    if wrong in MEASURE_WORDS:
        return "measure_word", (
            f"Thừa lượng từ “{wrong}”: giữa số từ và danh từ chỉ dùng một lượng từ."
        )
    return "extra_word", f"Bỏ “{wrong}” (thừa)."


def _explain_insert(right: str, corrected: str) -> tuple[str, str]:
    if right in MEASURE_WORDS:
        return "measure_word", (
            f"Thiếu lượng từ “{right}” giữa số từ và danh từ; “{right}” dùng cho {MEASURE_WORDS[right]}."
        )
    if right == "的":
        return "missing_word", "Thêm “的” để nối định ngữ với danh từ."
    return "missing_word", f"Thiếu “{right}”."


def explain_diff(original: str, corrected: str) -> list[dict[str, str]]:
    """So từng chữ (bỏ dấu câu) giữa câu người học và câu đúng, giải thích bằng tiếng Việt."""
    source, target = normalize_zh(original), normalize_zh(corrected)
    if source == target:
        return []
    if sorted(source) == sorted(target):
        moved = [word for word in TIME_WORDS if word in target and source.find(word) != target.find(word)]
        message = (
            f"Sai trật tự từ: từ chỉ thời gian “{moved[0]}” đặt trước động từ, thường ngay sau chủ ngữ."
            if moved
            else "Sai trật tự từ: sắp xếp lại các thành phần theo câu đúng."
        )
        return [{"type": "word_order", "wrong": original.strip(), "correct": corrected.strip(), "message": message}]
    items = []
    for operation, a1, a2, b1, b2 in difflib.SequenceMatcher(None, source, target).get_opcodes():
        wrong, right = source[a1:a2], target[b1:b2]
        if operation == "equal":
            continue
        if operation == "replace":
            error_type, message = _explain_replace(wrong, right, target)
        elif operation == "delete":
            error_type, message = _explain_delete(wrong, target)
        else:
            error_type, message = _explain_insert(right, target)
        items.append({"type": error_type, "wrong": wrong, "correct": right, "message": message})
    return items


def _valid_correction(original: str, candidate: str | None) -> bool:
    if not candidate or not has_han(candidate) or re.search(r"[A-Za-z]", candidate):
        return False
    ratio = difflib.SequenceMatcher(None, normalize_zh(original), normalize_zh(candidate)).ratio()
    return ratio >= MIN_CORRECTION_SIMILARITY


# ---------------------------------------------------------------- kết quả


def _sentence(zh: str, pinyin: str | None, vi: str | None, source: str, vi_source: str | None) -> dict[str, Any]:
    return {
        "zh": zh,
        "pinyin": pinyin or sentence_pinyin(zh, load_index()),
        "vi": vi or "",
        "source": source,
        "vi_source": vi_source,
    }


def _vietnamese_for(zh: str, index: DatasetIndex, model: PracticeModel | None) -> tuple[str | None, str | None]:
    entry = index.by_zh.get(normalize_zh(zh))
    if entry:
        return entry["vi"], "dataset"
    if model is None:
        return None, None
    for _attempt in range(2):
        try:
            vi = parse_translation(model.translate(zh))
        except Exception:  # noqa: BLE001 - thiếu nghĩa tiếng Việt không chặn kết quả
            logger.warning("Could not translate practice sentence", exc_info=True)
            return None, None
        if vi:
            return vi, "model"
    return None, None


def practice_vietnamese(
    text: str,
    model: PracticeModel | None,
    patterns: list[dict[str, Any]] | None = None,
    dataset_path: Path = DATASET_PATH,
) -> dict[str, Any]:
    index = load_index(dataset_path)
    found = find_by_vietnamese(text, dataset_path)
    notices = []
    if found:
        sentence = _sentence(found["zh"], found["pinyin"], found["vi"], "dataset", "dataset")
    else:
        suggestion = None
        if model is not None:
            try:
                suggestion = parse_suggestion(model.suggest(text), text)
            except Exception:  # noqa: BLE001 - báo "chưa dịch được" thay vì lỗi 500
                logger.warning("Could not translate practice sentence to Chinese", exc_info=True)
        if suggestion is None:
            return {
                "input_language": "vi",
                "input": text,
                "status": "unsure",
                "sentence": None,
                "corrections": [],
                "grammar": None,
                "explanation": "",
                "notices": ["AI chưa dịch được câu này. Hãy thử viết câu ngắn và rõ hơn."],
            }
        sentence = _sentence(suggestion["zh"], None, text.strip(), "model", "input")
        notices.append("Câu tiếng Trung do AI dịch tự động, có thể chưa chuẩn; hãy đối chiếu với giáo trình.")
    return {
        "input_language": "vi",
        "input": text,
        "status": "translated",
        "sentence": sentence,
        "corrections": [],
        "grammar": analyze_grammar(sentence["zh"], patterns, index),
        "explanation": "",
        "notices": notices,
    }


def practice_chinese(
    text: str,
    model: PracticeModel | None,
    patterns: list[dict[str, Any]] | None = None,
    dataset_path: Path = DATASET_PATH,
) -> dict[str, Any]:
    index = load_index(dataset_path)
    key = normalize_zh(text)
    notices: list[str] = []
    explanation = ""

    known_error = index.corrections.get(key)
    if known_error and known_error["zh"]:
        final, source = known_error["zh"], "dataset"
        label = ERROR_TYPES.get(known_error["error_type"], "")
        explanation = " ".join(part for part in (label + ("." if label else ""), known_error["explanation_vi"]) if part)
        vi, vi_source = known_error["vi"] or None, "dataset"
    elif key in index.by_zh:
        entry = index.by_zh[key]
        final, source = entry["zh"], "dataset"
        vi, vi_source = entry["vi"], "dataset"
    else:
        candidate = fix_time_order(text, index) or text.strip()
        source = "rule" if candidate != text.strip() else "model"
        model_failed = model is None
        if model is not None:
            try:
                corrected = first_han_line(model.correct(candidate))
            except Exception:  # noqa: BLE001 - vẫn trả kết quả theo luật/dataset
                logger.warning("Could not correct practice sentence", exc_info=True)
                corrected, model_failed = None, True
            if _valid_correction(text, corrected):
                if normalize_zh(corrected) != normalize_zh(candidate):
                    source = "model"
                candidate = corrected
        if model_failed and source != "rule":
            return {
                "input_language": "zh",
                "input": text,
                "status": "unsure",
                "sentence": None,
                "corrections": [],
                "grammar": analyze_grammar(text, patterns, index),
                "explanation": "",
                "notices": ["AI chưa sẵn sàng để kiểm tra câu này. Hãy thử lại sau."],
            }
        final = candidate
        vi, vi_source = _vietnamese_for(final, index, model)
        notices.append(
            "Kết quả kiểm tra do AI tạo tự động (mô hình nhỏ), có thể bỏ sót lỗi; "
            "câu đúng trong dữ liệu đã soát tay sẽ được ưu tiên khi có."
        )

    corrections = explain_diff(text, final)
    return {
        "input_language": "zh",
        "input": text,
        "status": "corrected" if corrections else "correct",
        "sentence": _sentence(final, None if source != "dataset" else _dataset_pinyin(final, index), vi, source, vi_source),
        "corrections": corrections,
        "grammar": analyze_grammar(final, patterns, index),
        "explanation": explanation,
        "notices": notices,
    }


def _dataset_pinyin(zh: str, index: DatasetIndex) -> str | None:
    entry = index.by_zh.get(normalize_zh(zh))
    if entry:
        return entry["pinyin"]
    for item in index.corrections.values():
        if normalize_zh(item["zh"]) == normalize_zh(zh) and item["pinyin"]:
            return item["pinyin"]
    return None


def practice_sentence(
    text: str,
    model: PracticeModel | None,
    patterns: list[dict[str, Any]] | None = None,
    dataset_path: Path = DATASET_PATH,
) -> dict[str, Any]:
    """Có chữ Hán -> kiểm tra/sửa câu tiếng Trung; không có -> dịch câu tiếng Việt."""
    text = (text or "").strip()
    if has_han(text):
        return practice_chinese(text, model, patterns, dataset_path)
    return practice_vietnamese(text, model, patterns, dataset_path)
