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


# Câu mở đầu đã soạn sẵn cho từng tình huống (đầu vào sạch, đã kiểm tra pinyin/nghĩa).
# Dùng khi người học chào hỏi hoặc khi mô hình không sinh được câu mở đầu đúng định dạng,
# để AI luôn mở đầu trong vai thay vì trả lời xin lỗi chung chung.
OPENING_LINES = {
    "airport": (
        "您好，欢迎来到机场。请问您需要什么帮助？\n"
        "Pinyin: Nín hǎo, huānyíng lái dào jīchǎng. Qǐngwèn nín xūyào shénme bāngzhù?\n"
        "Tiếng Việt: Xin chào, chào mừng bạn đến sân bay. Bạn cần giúp gì ạ?"
    ),
    "hotel": (
        "您好，欢迎来到酒店。请问您想办理入住吗？\n"
        "Pinyin: Nín hǎo, huānyíng lái dào jiǔdiàn. Qǐngwèn nín xiǎng bànlǐ rùzhù ma?\n"
        "Tiếng Việt: Xin chào, chào mừng bạn đến khách sạn. Bạn muốn làm thủ tục nhận phòng phải không ạ?"
    ),
    "restaurant": (
        "您好，欢迎来到餐厅。请问您想吃什么？\n"
        "Pinyin: Nín hǎo, huānyíng lái dào cāntīng. Qǐngwèn nín xiǎng chī shénme?\n"
        "Tiếng Việt: Xin chào, chào mừng bạn đến nhà hàng. Bạn muốn ăn gì ạ?"
    ),
    "shopping": (
        "您好，欢迎光临。请问您想买什么？\n"
        "Pinyin: Nín hǎo, huānyíng guānglín. Qǐngwèn nín xiǎng mǎi shénme?\n"
        "Tiếng Việt: Xin chào, chào mừng quý khách. Bạn muốn mua gì ạ?"
    ),
    "directions": (
        "您好，请问您要去哪里？我可以告诉您怎么走。\n"
        "Pinyin: Nín hǎo, qǐngwèn nín yào qù nǎlǐ? Wǒ kěyǐ gàosu nín zěnme zǒu.\n"
        "Tiếng Việt: Xin chào, bạn muốn đi đâu ạ? Tôi có thể chỉ đường cho bạn."
    ),
    "transport": (
        "您好，欢迎乘坐。请问您要去哪里？\n"
        "Pinyin: Nín hǎo, huānyíng chéngzuò. Qǐngwèn nín yào qù nǎlǐ?\n"
        "Tiếng Việt: Xin chào, chào mừng bạn đi xe. Bạn muốn đi đâu ạ?"
    ),
}


# Vai bằng tiếng Trung + vài lượt mẫu cho lượt đóng vai: mô hình 0.5B làm theo prompt
# ngắn bằng tiếng Trung và ví dụ cụ thể tốt hơn nhiều so với system prompt dài tiếng Anh.
ROLEPLAY_PERSONAS = {
    "airport": {
        "role_zh": "机场的工作人员",
        "guest_zh": "旅客",
        "examples": [
            ("我想办理登机手续。", "好的，请出示您的护照和机票。"),
            ("洗手间在哪儿？", "洗手间在前面左边。"),
        ],
    },
    "hotel": {
        "role_zh": "酒店前台的工作人员",
        "guest_zh": "客人",
        "examples": [
            ("我预订了一个房间。", "好的，请给我您的护照，我帮您查一下。"),
            ("早餐几点开始？", "早餐早上七点开始，在二楼餐厅。"),
        ],
    },
    "restaurant": {
        "role_zh": "餐厅的服务员",
        "guest_zh": "客人",
        "examples": [
            ("有两个人的位子吗？", "有的，请跟我来。这是菜单。"),
            ("这个菜辣吗？", "有一点儿辣，您可以少放辣椒。"),
        ],
    },
    "shopping": {
        "role_zh": "商店的店员",
        "guest_zh": "顾客",
        "examples": [
            ("这件衣服多少钱？", "这件一百五十块。您想试一下吗？"),
            ("可以刷卡吗？", "可以，我们也可以用手机支付。"),
        ],
    },
    "directions": {
        "role_zh": "热心的当地人",
        "guest_zh": "游客",
        "examples": [
            ("请问，地铁站怎么走？", "一直往前走，到路口右转就到了。"),
            ("远吗？", "不远，走路大概五分钟。"),
        ],
    },
    "transport": {
        "role_zh": "车站的工作人员",
        "guest_zh": "乘客",
        "examples": [
            ("去火车站的票多少钱？", "一张票三块钱。您要几张？"),
            ("下一班车几点？", "下一班车十点半出发。"),
        ],
    },
}


def match_scenario_selection(user_message: str) -> str | None:
    normalized = unicodedata.normalize("NFC", user_message).casefold().strip()
    # Chỉ coi là từ chối khi phủ định đi kèm hành động chọn/chủ đề
    # (ví dụ "không muốn sân bay") — câu hỏi kết thúc bằng "không?"
    # như "bạn có thể giới thiệu chủ đề sân bay cho tôi không" không phải từ chối.
    if any(
        marker in normalized
        for marker in (
            "không muốn",
            "không chọn",
            "không phải",
            "không lấy",
            "khong muon",
            "khong chon",
            "不想",
            "不要",
            "不是",
        )
    ) or re.search(r"\b(?:don't want|do not want|not this)\b", normalized):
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
