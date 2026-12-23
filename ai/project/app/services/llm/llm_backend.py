"""Client gọi mô hình chữ chạy trên llama.cpp server (API tương thích OpenAI).

Dùng khi AI_TEXT_BACKEND=llamacpp: Qwen2.5-3B-Instruct (GGUF 4-bit) chạy trong
container riêng (`llm`) trên cùng GPU, dịch vụ AI chỉ gửi HTTP thay vì tự nạp
mô hình bằng transformers. Chỉ dùng thư viện chuẩn (urllib) để không thêm phụ thuộc.
"""

from __future__ import annotations

import json
import logging
import math
import urllib.error
import urllib.request
from typing import Any, Callable

logger = logging.getLogger(__name__)


class LLMBackendError(RuntimeError):
    """llama.cpp server không phản hồi hoặc trả lỗi."""


class LLMContextTooLongError(ValueError):
    """Hội thoại dài hơn ngữ cảnh của mô hình kể cả sau khi đã bỏ bớt lịch sử."""


def _mean_confidence(logprobs: list[float]) -> float | None:
    if not logprobs:
        return None
    return math.exp(sum(logprobs) / len(logprobs))


class LlamaCppBackend:
    """Gọi llama-server: /v1/chat/completions (có stream và logprobs), /tokenize."""

    def __init__(self, base_url: str, *, timeout: float = 120.0, label: str = "") -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.label = label or base_url

    # ---- HTTP ----
    def _request(self, path: str, payload: dict[str, Any] | None = None, *, timeout: float | None = None):
        data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
        request = urllib.request.Request(
            f"{self.base_url}{path}",
            data=data,
            headers={"Content-Type": "application/json"},
            method="GET" if payload is None else "POST",
        )
        try:
            return urllib.request.urlopen(request, timeout=timeout or self.timeout)
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")[:300]
            if exc.code == 400 and "context" in detail.lower():
                raise LLMContextTooLongError(detail) from exc
            raise LLMBackendError(f"llama.cpp server error {exc.code}: {detail}") from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise LLMBackendError(f"llama.cpp server unreachable at {self.base_url}: {exc}") from exc

    def _json(self, path: str, payload: dict[str, Any] | None = None, *, timeout: float | None = None) -> Any:
        with self._request(path, payload, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))

    def health(self) -> bool:
        try:
            return self._json("/health", timeout=3).get("status") == "ok"
        except (LLMBackendError, ValueError):
            return False

    def count_prompt_tokens(self, messages: list[dict[str, str]]) -> int:
        prompt = self._json("/apply-template", {"messages": messages})["prompt"]
        return len(self._json("/tokenize", {"content": prompt})["tokens"])

    # ---- Sinh văn bản ----
    def generate(
        self,
        messages: list[dict[str, str]],
        max_new_tokens: int,
        *,
        max_input_tokens: int,
        deterministic: bool = False,
        on_delta: Callable[[str], None] | None = None,
    ) -> tuple[str, float | None]:
        """Trả (câu trả lời, độ tin cậy 0–1).

        Giống bản transformers: nếu prompt quá dài thì bỏ dần tin nhắn cũ nhất
        (giữ system prompt và tin nhắn cuối); vẫn quá dài thì báo lỗi.
        """
        while self.count_prompt_tokens(messages) > max_input_tokens:
            if len(messages) <= 2:
                raise LLMContextTooLongError("The message is too long for the model context")
            del messages[1]

        payload: dict[str, Any] = {
            "messages": messages,
            "max_tokens": max_new_tokens,
            "logprobs": True,
            "top_logprobs": 1,  # bản llama.cpp mới: 0 = không trả logprobs
            "stream": on_delta is not None,
        }
        if deterministic:
            payload["temperature"] = 0.0
        else:
            # Cùng tham số lấy mẫu với bản transformers trước đây.
            payload.update({"temperature": 0.4, "top_p": 0.85, "repeat_penalty": 1.08})

        if on_delta is None:
            body = self._json("/v1/chat/completions", payload)
            choice = body["choices"][0]
            text = (choice.get("message") or {}).get("content") or ""
            logprobs = [
                item["logprob"]
                for item in ((choice.get("logprobs") or {}).get("content") or [])
                if isinstance(item.get("logprob"), (int, float))
            ]
            return text.strip(), _mean_confidence(logprobs)

        parts: list[str] = []
        logprobs: list[float] = []
        with self._request("/v1/chat/completions", payload) as response:
            for raw_line in response:
                line = raw_line.decode("utf-8", "replace").strip()
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    break
                try:
                    chunk = json.loads(data)
                except ValueError:
                    continue
                for choice in chunk.get("choices") or []:
                    delta = (choice.get("delta") or {}).get("content")
                    if delta:
                        parts.append(delta)
                        on_delta(delta)
                    for item in (choice.get("logprobs") or {}).get("content") or []:
                        if isinstance(item.get("logprob"), (int, float)):
                            logprobs.append(item["logprob"])
        return "".join(parts).strip(), _mean_confidence(logprobs)
