"""Nạp trước mô hình khi container khởi động (bật bằng AI_PRELOAD_MODELS=1).

Lần suy luận đầu tiên trên GPU phải trả chi phí nạp model/khởi tạo kernel
kéo dài hàng chục giây. Nạp trước ở luồng nền ngay khi service khởi động
giúp người dùng mở trang là các lượt giọng nói đầu tiên không còn chờ phần này.
Mỗi bước độc lập: lỗi ở một model không chặn các model còn lại.
"""

from __future__ import annotations

import logging
import time

logger = logging.getLogger(__name__)


def warmup_all_models() -> None:
    from app.services.llm.conversation_model import warmup_model
    from app.services.speech.speech_recognition import warmup_speech_model

    for stage, warmup in (("text", warmup_model), ("speech", warmup_speech_model)):
        # CUDA có thể báo lỗi tạm thời khi vừa khởi động (đang tranh chấp với
        # healthcheck) — thử lại một lần trước khi bỏ qua stage này.
        for attempt in (1, 2):
            try:
                warmup()
                logger.info("Preload warmup completed: %s", stage)
                break
            except Exception:
                logger.warning(
                    "Preload warmup failed: %s (attempt %s/2)", stage, attempt, exc_info=True
                )
                if attempt == 1:
                    time.sleep(5)

    try:
        from app.repositories.tts import get_tts_voice, list_tts_voices
        from app.services.speech.tts import synthesize_wav

        voices = list_tts_voices(active_only=True)
        if voices:
            voice = get_tts_voice(voices[0]["id"])
            if voice and voice.get("storage_key"):
                synthesize_wav(
                    voice["storage_key"],
                    "你好。",
                    voice["voice_id"],
                    voice.get("language") or "zh",
                )
                logger.info("Preload warmup completed: tts")
    except Exception:
        logger.warning("Preload warmup failed: tts", exc_info=True)
