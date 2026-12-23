"""Khớp câu hỏi của người học với câu trả lời huấn luyện do admin thêm.

Khớp chính xác sau khi bỏ dấu câu/khoảng trắng được ưu tiên; khớp chứa một
phần (câu mẫu nằm trong câu hỏi hoặc ngược lại) chỉ dùng khi đủ dài để tránh
khớp nhầm các câu quá ngắn.
"""

from __future__ import annotations

import unicodedata
from typing import Any


def normalize_question(text: str) -> str:
    normalized = unicodedata.normalize("NFC", text or "").casefold()
    return "".join(char for char in normalized if char.isalnum())


def find_training_example_reply(
    user_message: str,
    examples: list[dict[str, Any]],
) -> str | None:
    normalized_user = normalize_question(user_message)
    if not normalized_user:
        return None

    best: tuple[int, dict[str, Any]] | None = None
    for example in examples:
        question = normalize_question(str(example.get("question") or ""))
        if not question:
            continue
        if question == normalized_user:
            score = 1000
        elif len(question) >= 4 and question in normalized_user:
            score = 100 + len(question)
        elif len(normalized_user) >= 4 and normalized_user in question:
            score = 50 + len(normalized_user)
        else:
            continue
        if best is None or score > best[0]:
            best = (score, example)

    if best is None:
        return None
    example = best[1]
    return (
        f"{str(example['answer_zh']).strip()}\n"
        f"Pinyin: {str(example['answer_pinyin']).strip()}\n"
        f"Tiếng Việt: {str(example['answer_vi']).strip()}"
    )
