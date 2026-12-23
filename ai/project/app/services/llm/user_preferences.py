import re
import unicodedata


_PRONOUN = r"[\w][\w'-]*(?:\s+[\w][\w'-]*){0,2}?"
_PREFERENCE_BOUNDARY = (
    r"(?=\s*(?:[,;.!?]|$|\b(?:và|rồi|còn|nhưng|gọi|xưng)\b))"
)
_ASSISTANT_PRONOUN_PATTERN = re.compile(
    rf"\b(?:AI\s+)?(?:hãy\s+)?(?:tự\s+)?xưng(?!\s+hô)\s+"
    rf"(?:là\s+)?(?P<pronoun>{_PRONOUN}){_PREFERENCE_BOUNDARY}",
    re.IGNORECASE,
)
_USER_PRONOUN_PATTERN = re.compile(
    rf"\b(?:gọi|xưng hô với)\s+(?:tôi|mình|tớ)\s+"
    rf"(?:là|bằng)\s+(?P<pronoun>{_PRONOUN}){_PREFERENCE_BOUNDARY}",
    re.IGNORECASE,
)
_AMBIGUOUS_PAIR_PATTERN = re.compile(
    r"\bxưng(?:\s+hô)?\b.{0,40}(?:/|\bvà\b|-)",
    re.IGNORECASE | re.DOTALL,
)
def _normalize_pronoun(value: str) -> str:
    return " ".join(unicodedata.normalize("NFC", value).split()).strip(" ,.!?;:")


def _is_specific_pronoun(value: str) -> bool:
    return value.casefold() not in {
        "gì",
        "nào",
        "sao",
        "thế nào",
        "như thế nào",
    }


def extract_address_preferences(message: str) -> dict[str, str]:
    normalized = unicodedata.normalize("NFC", message)
    preferences = {}
    assistant_match = _ASSISTANT_PRONOUN_PATTERN.search(normalized)
    user_match = _USER_PRONOUN_PATTERN.search(normalized)
    if assistant_match:
        pronoun = _normalize_pronoun(
            assistant_match.group("pronoun")
        )
        if not _is_specific_pronoun(pronoun):
            return {}
        preferences["assistant_pronoun"] = pronoun
    if user_match:
        pronoun = _normalize_pronoun(
            user_match.group("pronoun")
        )
        if not _is_specific_pronoun(pronoun):
            return {}
        preferences["user_pronoun"] = pronoun
    return {key: value for key, value in preferences.items() if value}


def is_address_preference_request(message: str) -> bool:
    normalized = unicodedata.normalize("NFC", message)
    has_address_terms = (
        _ASSISTANT_PRONOUN_PATTERN.search(normalized) is not None
        or _USER_PRONOUN_PATTERN.search(normalized) is not None
        or _AMBIGUOUS_PAIR_PATTERN.search(normalized) is not None
    )
    return has_address_terms
