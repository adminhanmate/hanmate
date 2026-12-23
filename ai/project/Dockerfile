FROM nvidia/cuda:12.0.1-cudnn8-runtime-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/data/huggingface \
    AI_TTS_MODEL_DIR=/data/tts

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-pip python3-venv \
    && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:${PATH}"
ENV LD_LIBRARY_PATH="/opt/venv/lib/python3.10/site-packages/nvidia/cudnn/lib:/opt/venv/lib/python3.10/site-packages/nvidia/cuda_runtime/lib:/usr/local/cuda/lib64:${LD_LIBRARY_PATH}"

WORKDIR /workspace/hanmate/ai/project
RUN pip install --no-cache-dir \
        --timeout 300 \
        --retries 10 \
        "torch==2.7.1+cu118" \
        --extra-index-url https://download.pytorch.org/whl/cu118

COPY requirements.txt ./
RUN pip install --no-cache-dir \
        --timeout 300 \
        --retries 10 \
        "nvidia-cuda-runtime-cu12==12.0.146" \
        "nvidia-cudnn-cu12==9.1.0.70" \
        -r requirements.txt

RUN pip uninstall -y onnxruntime \
    && pip install --no-cache-dir \
        --timeout 300 \
        --retries 10 \
        --no-deps \
        --force-reinstall \
        "onnxruntime-gpu==1.20.2" \
    && python -c "import onnxruntime as ort; providers = ort.get_available_providers(); assert ort.__version__ == '1.20.2', f'Unexpected ONNX Runtime version: {ort.__version__}'; assert 'CUDAExecutionProvider' in providers, f'CUDAExecutionProvider missing from {providers}'"

COPY app ./app
COPY data/sql ./data/sql
# Manifest dataset + kết quả thực nghiệm để endpoint research-status hiển thị trên admin.
COPY data/datasets/built ./data/datasets/built
COPY data/csv/templates ./data/csv/templates
COPY models/model_a/v2/result.json ./models/model_a/v2/result.json
COPY models/model_b/v1/result.json ./models/model_b/v1/result.json
COPY models/model_b/v1/adapter ./models/model_b/v1/adapter

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
