# llama.cpp server chạy Qwen2.5-3B-Instruct (GGUF Q4_K_M) trên GPU.
# Bản CUDA dựng sẵn của llama.cpp không còn kernel cho GPU Pascal (GTX 1050 Ti, compute 6.1),
# nên build từ mã nguồn với CMAKE_CUDA_ARCHITECTURES=61. CUDA 12.0 khớp driver 527 của máy.
# Tắt NCCL (chỉ cần cho nhiều GPU; bản NCCL trong image 12.0 quá cũ so với llama.cpp).
FROM nvidia/cuda:12.0.1-devel-ubuntu22.04 AS build

ARG LLAMA_CPP_REF=b13642
ARG CUDA_ARCHITECTURES=61
# Giới hạn số luồng biên dịch để builder không hết RAM (Docker Desktop ~8 GB)
ARG BUILD_JOBS=4
ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update \
    && apt-get install -y --no-install-recommends git cmake build-essential ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN git clone --depth 1 --branch "${LLAMA_CPP_REF}" https://github.com/ggml-org/llama.cpp /src
WORKDIR /src
RUN cmake -B build \
        -DGGML_CUDA=ON \
        -DGGML_CUDA_NCCL=OFF \
        -DCMAKE_CUDA_ARCHITECTURES="${CUDA_ARCHITECTURES}" \
        -DBUILD_SHARED_LIBS=OFF \
        -DGGML_NATIVE=OFF \
        -DLLAMA_CURL=OFF \
        -DLLAMA_BUILD_TESTS=OFF \
        -DLLAMA_BUILD_EXAMPLES=OFF \
        -DLLAMA_BUILD_SERVER=ON \
        -DCMAKE_BUILD_TYPE=Release \
    && cmake --build build --config Release -j "${BUILD_JOBS}" --target llama-server

FROM nvidia/cuda:12.0.1-runtime-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /src/build/bin/llama-server /usr/local/bin/llama-server
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN sed -i "s/\r$//" /usr/local/bin/entrypoint.sh && chmod +x /usr/local/bin/entrypoint.sh

ENV LLM_MODEL_FILE=qwen2.5-3b-instruct-q4_k_m.gguf \
    LLM_MODEL_URL=https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf \
    LLM_CTX=4096 \
    LLM_UBATCH=256

VOLUME ["/models"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=10 \
    CMD curl -fsS http://127.0.0.1:8080/health || exit 1
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
