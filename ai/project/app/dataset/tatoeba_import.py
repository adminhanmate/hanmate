"""Nhập dữ liệu Tatoeba (tiếng Trung ↔ tiếng Việt) cho đồ án AI HanMate.

Nguồn: https://tatoeba.org — câu được cộng đồng đóng góp. Bản đồ án này dùng
bản tải ``cmn_sentences.tsv.bz2`` + ``vie_sentences.tsv.bz2`` + ``links.tar.bz2``
(chứa ``links.csv`` dạng ``sentence_id<TAB>translation_id``). Cần ghi attribution
theo giấy phép của Tatoeba khi sử dụng/phân phối lại các câu này.

Chỉ câu chứa từ khóa du lịch, ngắn (4–30 ký tự) và có bản dịch tiếng Việt mới
được giữ; pinyin sinh bằng pypinyin (cần rà soát thủ công các câu đa âm).
"""

from __future__ import annotations

import bz2
import tarfile
from collections import Counter
from pathlib import Path
from typing import Any, Iterable, Iterator

TOPIC_KEYWORDS: dict[str, tuple[str, ...]] = {
    "airport": ("机场", "飞机", "登机", "行李", "航班", "护照", "签证", "机场", "无人机"),
    "hotel": ("酒店", "房间", "旅馆", "宾馆", "入住", "退房", "前台", "住店"),
    "restaurant": ("饭店", "餐厅", "菜单", "点菜", "结账", "饭馆", "打包", "服务员"),
    "shopping": ("商店", "超市", "多少钱", "价格", "便宜", "贵", "买东西", "购物", "打折"),
    "directions": ("在哪里", "怎么走", "左转", "右转", "前面", "附近", "迷路", "一直走", "拐弯"),
    "transport": ("火车", "汽车", "公共汽车", "地铁", "出租车", "票", "车站", "公交", "下车", "上车"),
}

LICENSE = "CC BY 2.0 FR (Tatoeba)"
SOURCE_NAME = "Tatoeba (tatoeba.org)"


def _open_text(path: Path):
    if path.suffix == ".bz2":
        return bz2.open(path, "rt", encoding="utf-8", errors="replace")
    return path.open(encoding="utf-8", errors="replace")


def iter_sentences(path: Path) -> Iterator[tuple[int, str]]:
    """Đọc TSV Tatoeba dạng id <TAB> lang <TAB> text (text có thể chứa TAB)."""
    with _open_text(path) as handle:
        for line in handle:
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 3:
                continue
            try:
                sentence_id = int(parts[0])
            except ValueError:
                continue
            text = "\t".join(parts[2:]).strip()
            if text:
                yield sentence_id, text


def _han_ratio(text: str) -> float:
    han = sum(1 for char in text if "一" <= char <= "鿿")
    return han / max(len(text), 1)


# Ký tự chỉ dùng trong chữ Hán phồn thể (khác giản thể) — loại khỏi dataset giản thể.
TRADITIONAL_ONLY_CHARS = set("們這裡請國學點開關門時後麼還邊進過遠運達飛機場車錢飯館誰麼時個們")


def match_travel_topic(text: str) -> str | None:
    if not (4 <= len(text) <= 30) or _han_ratio(text) < 0.5:
        return None
    if "http" in text or "www." in text:
        return None
    if any(char in TRADITIONAL_ONLY_CHARS for char in text):
        return None
    for topic, keywords in TOPIC_KEYWORDS.items():
        if any(keyword in text for keyword in keywords):
            return topic
    return None


def to_pinyin(zh: str) -> str:
    """Sinh pinyin có thanh điệu; yêu cầu đã cài pypinyin."""
    from pypinyin import Style, pinyin

    syllables = [
        parts[0]
        for parts in pinyin(zh, style=Style.TONE, heteronym=False)
        if any(char.isalpha() for char in parts[0])
    ]
    result = " ".join(syllables).strip()
    if result:
        result = result[0].upper() + result[1:]
    if zh.endswith("？") or zh.endswith("?"):
        result += "?"
    elif zh.endswith("！") or zh.endswith("!"):
        result += "!"
    elif result:
        result += "."
    return result


def iter_links_tsv(lines: Iterable[str]) -> Iterator[tuple[int, int]]:
    for line in lines:
        parts = line.strip().split("\t")
        if len(parts) != 2:
            continue
        try:
            yield int(parts[0]), int(parts[1])
        except ValueError:
            continue


def build_tatoeba_records(
    cmn_path: Path,
    vie_path: Path,
    links_source: Path,
    *,
    max_per_topic: int = 120,
    eng_path: Path | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Đọc file Tatoeba (streaming) và trả (records, stats).

    ``links_source`` có thể là file ``links.csv`` thuần hoặc ``links.tar.bz2``.
    Liên kết trực tiếp cmn→vie rất thưa trên Tatoeba, nên khi có ``eng_path``
    sẽ bắc cầu qua tiếng Anh: cmn→eng→vie (cùng một lượt đọc links).
    """
    vietnamese = dict(iter_sentences(vie_path))
    english = dict(iter_sentences(eng_path)) if eng_path else {}

    candidates: dict[int, tuple[str, str]] = {}
    for sentence_id, text in iter_sentences(cmn_path):
        topic = match_travel_topic(text)
        if topic:
            candidates[sentence_id] = (text, topic)

    # Ánh xạ câu tiếng Trung ứng viên -> câu tiếng Việt (ánh xạ đầu tiên có bản dịch).
    translation_by_cmn: dict[int, int] = {}
    cmn_to_eng: dict[int, int] = {}
    eng_to_vie: dict[int, int] = {}

    def consume(lines: Iterable[str]) -> None:
        for first_id, second_id in iter_links_tsv(lines):
            if first_id in candidates and second_id in vietnamese:
                translation_by_cmn.setdefault(first_id, second_id)
            if english:
                if first_id in candidates and second_id in english:
                    cmn_to_eng.setdefault(first_id, second_id)
                if first_id in english and second_id in vietnamese:
                    eng_to_vie.setdefault(first_id, second_id)

    if links_source.suffix == ".bz2":
        with tarfile.open(links_source, "r|bz2") as archive:
            for member in archive:
                if member.name != "links.csv":
                    continue
                handle = archive.extractfile(member)
                if handle is None:
                    break
                consume(line.decode("utf-8", "replace") for line in handle)
                break
    else:
        with links_source.open(encoding="utf-8", errors="replace") as handle:
            consume(handle)

    for cmn_id, eng_id in cmn_to_eng.items():
        vie_id = eng_to_vie.get(eng_id)
        if vie_id is not None:
            translation_by_cmn.setdefault(cmn_id, vie_id)

    records: list[dict[str, Any]] = []
    per_topic: Counter[str] = Counter()
    for cmn_id in sorted(translation_by_cmn):
        zh, topic = candidates[cmn_id]
        if per_topic[topic] >= max_per_topic:
            continue
        vi = vietnamese[translation_by_cmn[cmn_id]].strip()
        if not vi or len(vi) > 120:
            continue
        per_topic[topic] += 1
        records.append(
            {
                "id": f"tatoeba-{cmn_id}",
                "category": "generation",
                "topic": topic,
                "user_text": f"Tôi muốn nói câu này bằng tiếng Trung du lịch: {vi}",
                "assistant_zh": zh,
                "assistant_pinyin": to_pinyin(zh),
                "assistant_vi": vi,
                "split_group": f"tatoeba-{cmn_id}",
                "split": "train",
                "source_name": SOURCE_NAME,
                "source_uri": f"https://tatoeba.org/en/sentences/show/{cmn_id}",
                "license": LICENSE,
                "usage": "trainable",
            }
        )

    stats = {
        "chinese_candidates": len(candidates),
        "with_vietnamese_translation": len(translation_by_cmn),
        "kept_records": len(records),
        "by_topic": dict(per_topic.most_common()),
    }
    return records, stats
