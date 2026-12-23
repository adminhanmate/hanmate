#!/bin/sh
# Tải mô hình GGUF vào volume /models ở lần chạy đầu, sau đó khởi động llama-server.
set -eu

MODEL_PATH="/models/${LLM_MODEL_FILE}"
if [ ! -s "${MODEL_PATH}" ]; then
    echo "Model ${LLM_MODEL_FILE} not found in /models, downloading from ${LLM_MODEL_URL}"
    curl -fL --retry 5 --retry-delay 5 -o "${MODEL_PATH}.part" "${LLM_MODEL_URL}"
    mv "${MODEL_PATH}.part" "${MODEL_PATH}"
fi

# -np 1: một lượt sinh tại một thời điểm, dùng trọn ngữ cảnh LLM_CTX.
# -ngl 99: đưa toàn bộ các lớp lên GPU.
exec llama-server \
    --model "${MODEL_PATH}" \
    --host 0.0.0.0 \
    --port 8080 \
    --n-gpu-layers 99 \
    --ctx-size "${LLM_CTX}" \
    --ubatch-size "${LLM_UBATCH}" \
    --parallel 1 \
    --no-webui \
    "$@"
