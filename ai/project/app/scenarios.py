import re
import unicodedata


SCENARIOS = {
    "airport": {
        "title": "At the airport",
        "title_vi": "Tại sân bay",
        "title_zh": "在机场",
        "title_pinyin": "zài jīchǎng",
        "selection_terms": ["sân bay", "airport", "机场", "飞机场"],
        "description": "Check in, ask about a gate, or find airport services.",
        "learner_role": "a traveler",
        "assistant_role": "an airport employee",
    },
    "hotel": {
        "title": "At a hotel",
        "title_vi": "Tại khách sạn",
        "title_zh": "在酒店",
        "title_pinyin": "zài jiǔdiàn",
        "selection_terms": ["khách sạn", "hotel", "酒店", "宾馆"],
        "description": "Check in, ask about a room, or request hotel help.",
        "learner_role": "a guest",
        "assistant_role": "a hotel receptionist",
    },
    "restaurant": {
        "title": "At a restaurant",
        "title_vi": "Tại nhà hàng",
        "title_zh": "在餐厅",
        "title_pinyin": "zài cāntīng",
        "selection_terms": ["nhà hàng", "restaurant", "餐厅", "饭店"],
        "description": "Ask for a table, order food, or ask about a menu.",
        "learner_role": "a customer",
        "assistant_role": "a restaurant server",
    },
    "shopping": {
        "title": "Shopping",
        "title_vi": "Mua sắm",
        "title_zh": "购物",
        "title_pinyin": "gòuwù",
        "selection_terms": ["mua sắm", "shopping", "购物"],
        "description": "Ask about prices, sizes, or payment.",
        "learner_role": "a shopper",
        "assistant_role": "a shop assistant",
    },
    "directions": {
        "title": "Asking for directions",
        "title_vi": "Hỏi đường",
        "title_zh": "问路",
        "title_pinyin": "wènlù",
        "selection_terms": ["hỏi đường", "đường đi", "directions", "问路"],
        "description": "Ask how to get to a nearby place.",
        "learner_role": "a traveler",
        "assistant_role": "a local resident",
    },
    "transport": {
        "title": "Using transportation",
        "title_vi": "Phương tiện",
        "title_zh": "交通",
        "title_pinyin": "jiāotōng",
        "selection_terms": [
            "phương tiện",
            "giao thông",
            "transport",
            "交通",
            "车站",
        ],
        "description": "Ask about tickets, routes, or getting around town.",
        "learner_role": "a passenger",
        "assistant_role": "a station or taxi employee",
    },
}


def match_scenario_selection(user_message: str) -> str | None:
    normalized = unicodedata.normalize("NFC", user_message).casefold().strip()
    if any(
        marker in normalized
        for marker in ("không", "khong", "不想", "不要", "不是")
    ) or re.search(r"\b(?:not|don't|do not)\b", normalized):
        return None

    matches = [
        scenario_id
        for scenario_id, scenario in SCENARIOS.items()
        if any(
            term.casefold() in normalized
            for term in (
                scenario["title_vi"],
                scenario["title_zh"],
                scenario["title"],
                *scenario["selection_terms"],
            )
        )
    ]
    return matches[0] if len(matches) == 1 else None
