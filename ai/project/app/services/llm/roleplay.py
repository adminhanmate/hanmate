"""Lượt đóng vai theo tình huống (chế độ "topic").

Model B (LoRA) được huấn luyện chủ yếu trên mẫu "câu tiếng Việt -> câu tiếng
Trung", nên khi người học gõ tiếng Việt trong lúc đóng vai, nó dịch lại câu
của người học thay vì trả lời trong vai. Lượt đóng vai vì vậy tách thành:

1. Gợi ý cách nói: câu tiếng Việt của người học -> câu tiếng Trung. Ưu tiên câu
   đã soát tay trong dataset v4, sau đó mới tới Model B (đúng thế mạnh của nó).
2. Trả lời trong vai: mô hình gốc (tắt LoRA) với prompt ngắn bằng tiếng Trung
   và vài lượt mẫu, chỉ sinh một câu tiếng Trung.
3. Dịch câu trả lời sang tiếng Việt bằng mô hình gốc; pinyin tính bằng pypinyin
   thay vì để mô hình 0.5B tự viết (hay sai).

Module này chỉ chứa phần thuần (prompt, phân tích, tra dataset) để kiểm thử
không cần mô hình; phần gọi mô hình nằm ở conversation_model.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from app.dataset.schema_v4 import to_pinyin
from app.services.llm.scenarios import ROLEPLAY_PERSONAS
from app.services.learning.dataset_lookup import DATASET_PATH, find_by_vietnamese
MAX_HISTORY_TURNS = 6
MAX_SUGGESTION_CHARS = 60
MAX_REPLY_CHARS = 32
SUGGESTION_PROMPT = "Tôi muốn nói câu này bằng tiếng Trung du lịch: {text}"
UNTRANSLATED_VI = "(AI chưa dịch được câu này sang tiếng Việt)"

_HAN_RE = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
_LATIN_RE = re.compile(r"[A-Za-z]")
_SPEAKER_PREFIX_RE = re.compile(r"^\s*[\w\u4e00-\u9fff]{1,6}[：:]\s*")
_TRANSLATION_SHOTS = (
    ("请出示您的护照和机票。", "Xin vui lòng xuất trình hộ chiếu và vé máy bay."),
    ("您要去哪里？", "Bạn muốn đi đâu?"),
    ("洗手间在前面左边。", "Nhà vệ sinh ở phía trước bên trái."),
    ("请稍等，我帮您看一下。", "Xin chờ một chút, tôi xem giúp bạn."),
    ("您有几件行李要托运？", "Bạn có mấy kiện hành lý cần ký gửi?"),
)


def has_han(text: str | None) -> bool:
    return bool(_HAN_RE.search(text or ""))


def is_roleplay_conversation(conversation: dict[str, Any]) -> bool:
    return (
        conversation.get("mode") == "topic"
        and conversation.get("scenario") in ROLEPLAY_PERSONAS
    )


def is_vietnamese_learner_line(text: str | None) -> bool:
    """Người học gõ chữ cái (tiếng Việt) mà không có chữ Hán nào."""
    return bool(text) and not has_han(text) and any(char.isalpha() for char in text)


def dataset_suggestion(text: str, path: Path = DATASET_PATH) -> dict[str, str] | None:
    """Câu đã soát tay trong dataset v4 khớp câu tiếng Việt của người học."""
    return find_by_vietnamese(text, path)


def suggestion_messages(text: str) -> list[dict[str, str]]:
    """Đúng định dạng mẫu huấn luyện của Model B (câu tiếng Việt -> tiếng Trung)."""
    return [{"role": "user", "content": SUGGESTION_PROMPT.format(text=text.strip())}]


def first_han_line(raw: str) -> str | None:
    for line in (raw or "").splitlines():
        line = line.strip()
        if not line or line.lower().startswith(("pinyin", "tiếng việt")):
            continue
        if has_han(line):
            return _SPEAKER_PREFIX_RE.sub("", line).strip().strip("\"“”「」")
    return None


def parse_suggestion(raw: str, text: str) -> dict[str, str] | None:
    """Câu tiếng Trung đầu tiên Model B sinh ra; bỏ nếu lẫn chữ Latin hoặc quá dài."""
    zh = first_han_line(raw)
    if not zh or _LATIN_RE.search(zh) or len(zh) > MAX_SUGGESTION_CHARS:
        return None
    return {"zh": zh, "pinyin": to_pinyin(zh), "vi": text.strip(), "source": "model"}


def _history_line(message: dict[str, Any]) -> str | None:
    """Lịch sử đưa vào mô hình chỉ gồm câu tiếng Trung của hai bên."""
    content = message.get("content") or ""
    if message.get("role") == "assistant":
        return first_han_line(content)
    suggestion = (message.get("metadata") or {}).get("suggestion") or {}
    if suggestion.get("zh"):
        return suggestion["zh"]
    return content.strip() if has_han(content) else None


def roleplay_messages(conversation: dict[str, Any], learner_line: str) -> list[dict[str, str]]:
    persona = ROLEPLAY_PERSONAS[conversation["scenario"]]
    role, guest = persona["role_zh"], persona["guest_zh"]
    messages = [{
        "role": "system",
        "content": (
            f"你是{role}，正在帮助一位外国{guest}。用简体中文回答{guest}，"
            "只说一到两句简短、自然、礼貌的话，一共不超过二十五个字，可以问一个相关的问题。"
            f"不要重复{guest}的话，不要翻译，不要写拼音或越南语。"
        ),
    }]
    for user_line, reply in persona["examples"]:
        messages += [
            {"role": "user", "content": user_line},
            {"role": "assistant", "content": reply},
        ]
    history = []
    for message in conversation.get("messages", []):
        if message.get("role") not in {"user", "assistant"}:
            continue
        line = _history_line(message)
        if line:
            history.append({"role": message["role"], "content": line})
    history = history[-MAX_HISTORY_TURNS:]
    # Chat template cần lượt người dùng ngay sau ví dụ: bỏ câu AI đứng đầu lịch sử.
    while history and history[0]["role"] == "assistant":
        history.pop(0)
    messages += history
    messages.append({"role": "user", "content": learner_line})
    return messages


def _compact(text: str) -> str:
    return re.sub(r"[\W_]+", "", text or "")


def _shorten(zh: str) -> str:
    """Giữ tối đa 2 câu và không quá MAX_REPLY_CHARS (cắt ở cuối câu).

    Câu càng dài, mô hình 0.5B càng dễ bịa chi tiết và người học càng khó theo.
    """
    sentences = re.findall(r"[^。！？!?]+[。！？!?]?", zh)
    kept = ""
    for sentence in sentences[:2]:
        if kept and len(kept) + len(sentence) > MAX_REPLY_CHARS:
            break
        kept += sentence
    return kept.strip() or zh


def parse_roleplay_line(raw: str, learner_line: str) -> str | None:
    """Câu trả lời trong vai: một dòng tiếng Trung ngắn, không lặp lại câu người học."""
    zh = first_han_line(raw)
    if not zh or _compact(zh) == _compact(learner_line):
        return None
    return _shorten(zh)


# Prompt dịch Việt -> Trung dùng cho mô hình không phải Model B (vd. Qwen2.5-3B qua llama.cpp).
# Bốn câu ví dụ đầu là đúng cấu hình đã đo 88% trên bộ test độc lập 150 câu
# (data/evaluation/heldout_vi_zh_v1.jsonl); câu thứ năm thêm để phân biệt
# "gần đây" = 附近 (gần chỗ này) với 最近 (dạo này), lỗi hay gặp nhất khi đo.
_VI_TO_ZH_SYSTEM = (
    "Translate each Vietnamese sentence into natural, short Simplified Chinese as spoken by a "
    "traveler. Keep the exact meaning. Only translate; never answer."
)
_VI_TO_ZH_SHOTS = (
    ("Tôi muốn làm thủ tục lên máy bay.", "我想办理登机手续。"),
    ("Nhà vệ sinh ở đâu?", "洗手间在哪儿？"),
    ("Cái này bao nhiêu tiền?", "这个多少钱？"),
    ("Tôi bị lạc đường rồi.", "我迷路了。"),
    ("Gần đây có hiệu thuốc không?", "附近有药店吗？"),
)


def vi_to_zh_messages(text: str) -> list[dict[str, str]]:
    messages = [{"role": "system", "content": _VI_TO_ZH_SYSTEM}]
    for vietnamese, chinese in _VI_TO_ZH_SHOTS:
        messages += [
            {"role": "user", "content": vietnamese},
            {"role": "assistant", "content": chinese},
        ]
    messages.append({"role": "user", "content": text.strip()})
    return messages


def translation_messages(zh: str) -> list[dict[str, str]]:
    messages = [{
        "role": "system",
        "content": (
            "Translate each Chinese sentence into Vietnamese. Never answer or "
            "reply to the sentence; only translate it."
        ),
    }]
    for chinese, vietnamese in _TRANSLATION_SHOTS:
        messages += [
            {"role": "user", "content": chinese},
            {"role": "assistant", "content": vietnamese},
        ]
    messages.append({"role": "user", "content": zh})
    return messages


def parse_translation(raw: str) -> str | None:
    """Dòng tiếng Việt đầu tiên; bỏ nếu lẫn chữ Hán hoặc toàn chữ ASCII (thường là tiếng Anh)."""
    for line in (raw or "").splitlines():
        line = re.sub(r"^\s*(tiếng việt|vietnamese)\s*[:：]\s*", "", line.strip(), flags=re.I)
        if line:
            if has_han(line) or (line.isascii() and len(line.split()) >= 2):
                return None
            return line
    return None


def compose_reply(zh: str, vi: str) -> str:
    return f"{zh}\nPinyin: {to_pinyin(zh)}\nTiếng Việt: {vi}"
