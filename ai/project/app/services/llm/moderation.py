import re
import unicodedata


_CJK_CHARACTER = re.compile(r"[\u3400-\u9fff]")


def normalize_moderation_text(text: str) -> str:
    return " ".join(unicodedata.normalize("NFC", text).casefold().split())


def contains_prohibited_term(text: str, terms: list[str]) -> bool:
    normalized_text = normalize_moderation_text(text)
    for term in terms:
        normalized_term = normalize_moderation_text(term)
        if not normalized_term:
            continue
        if _CJK_CHARACTER.search(normalized_term):
            if normalized_term in normalized_text:
                return True
            continue
        pattern = rf"(?<!\w){re.escape(normalized_term)}(?!\w)"
        if re.search(pattern, normalized_text):
            return True
    return False
