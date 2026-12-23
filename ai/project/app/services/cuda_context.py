"""Tạo CUDA context thật trước khi nạp mô hình PyTorch lên GPU.

Trên Docker Desktop/WSL2 với GTX 1050 Ti, nếu nạp trọng số (from_pretrained)
trước khi tiến trình cấp phát bộ nhớ GPU lần đầu, lệnh `.to("cuda")` sau đó
báo "CUDA error: operation not supported". Trước đây mô hình chữ (transformers)
luôn nạp trước nên Whisper/Kokoro không gặp; từ khi mô hình chữ chạy ở container
llama.cpp riêng, Whisper/Kokoro thành nơi dùng CUDA đầu tiên nên cần bước này.
`torch.cuda.init()` không đủ, phải cấp phát một tensor.
"""

from __future__ import annotations

import threading

_lock = threading.Lock()
_ready = False


def ensure_cuda_context() -> None:
    global _ready
    if _ready:
        return
    with _lock:
        if _ready:
            return
        import torch

        torch.empty(1, device="cuda")
        torch.cuda.synchronize()
        _ready = True
