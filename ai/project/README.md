# Dịch vụ AI HanMate (`ai/project/`)

FastAPI + MySQL `hanmate_ai`. Phần này phục vụ chat/đóng vai, luyện đặt câu, giọng nói (ASR/TTS) và các trang quản trị AI. Cách cài đặt và chạy: [runpy.md](runpy.md). Dữ liệu: [data/README.md](data/README.md).

## Cấu trúc thư mục

```text
ai/project/
├─ app/                        Code dịch vụ (uvicorn app.main:app)
│  ├─ main.py                  Tạo FastAPI, gắn router, nạp mô hình khi khởi động
│  ├─ core/                    Hạ tầng dùng chung
│  │  ├─ paths.py              MỌI đường dẫn tới data/, models/, .env
│  │  ├─ database.py           Kết nối MySQL
│  │  ├─ migrations.py         Tự chạy data/sql/*.sql khi khởi động
│  │  └─ auth.py               Kiểm tra JWT (người học, admin)
│  ├─ api/                     Endpoint HTTP (chỉ nhận/trả dữ liệu, gọi xuống services)
│  │  ├─ conversations.py      Chat, đóng vai, lượt giọng nói (SSE)
│  │  ├─ practice.py           Luyện đặt câu
│  │  ├─ tts.py                Đọc câu tiếng Trung
│  │  ├─ sentence_patterns.py  Mẫu ngữ pháp
│  │  └─ admin_ai.py           Trang quản trị AI (tài liệu, bộ dữ liệu, đánh giá…)
│  ├─ schemas/                 Kiểu dữ liệu vào/ra của API (Pydantic)
│  │  ├─ learner.py            API người học
│  │  ├─ admin.py              API quản trị
│  │  └─ sentence_patterns.py
│  ├─ repositories/            Đọc/ghi MySQL (mỗi file một nhóm bảng)
│  ├─ dataset/                 Xử lý bộ dữ liệu dạy máy
│  │  ├─ pipeline.py           Kiểm tra, loại trùng, chia train/val/test
│  │  ├─ schema_v4.py          Quy tắc dữ liệu v4, pinyin tự sinh, hạn mức
│  │  ├─ csv_import.py         Đọc file CSV/Excel
│  │  ├─ admin.py              Thêm/sửa/xóa mẫu cho trang admin
│  │  └─ tatoeba_import.py
│  └─ services/                Nghiệp vụ
│     ├─ llm/                  Mô hình chữ: conversation_model (điều phối), llm_backend
│     │                        (gọi container llama.cpp), roleplay, scenarios, knowledge_base
│     │                        (RAG), moderation (từ cấm), training_examples, user_preferences
│     ├─ speech/               speech_recognition (Whisper), tts (Kokoro), cuda_context
│     ├─ learning/             sentence_practice, sentence_patterns, dataset_lookup
│     ├─ admin/                evaluation, research_status
│     └─ preload.py            Nạp sẵn mô hình khi container khởi động
├─ data/                       Dữ liệu, CSV, kết quả đánh giá, SQL (xem data/README.md)
├─ models/                     Mô hình A, Mô hình B (adapter LoRA), file TTS (không commit)
├─ training/                   Code train Mô hình A (tự viết) và Mô hình B (LoRA)
├─ scripts/                    Lệnh chạy tay: build/nạp dữ liệu, đánh giá, cài MySQL
├─ colab/                      Notebook train trên Google Colab
├─ tests/                      Unit test (python -m unittest discover -s tests)
└─ Dockerfile, requirements.txt
```

Mô hình chữ Qwen2.5-3B chạy ở container riêng [`ai/llm/`](../llm/) (llama.cpp), dịch vụ AI gọi tới qua HTTP.

## Luồng một yêu cầu

```text
Frontend ──/ai──> api/*.py ──> services/** ──> repositories/*.py ──> MySQL
                     │              └──> llm_backend ──> container llm (Qwen 3B)
                     └── schemas/*.py kiểm tra dữ liệu vào/ra
```

## Muốn sửa/thêm thì vào đâu

| Việc | File |
|---|---|
| Thêm endpoint mới | `app/api/<nhóm>.py` (gắn router trong `app/main.py`) + schema trong `app/schemas/` |
| Đổi prompt, cách AI trả lời | `app/services/llm/conversation_model.py`, `roleplay.py` |
| Thêm tình huống đóng vai | `app/services/llm/scenarios.py` |
| Quy tắc sửa câu tiếng Trung | `app/services/learning/sentence_practice.py` |
| Thêm cột/quy tắc dữ liệu v4 | `app/dataset/schema_v4.py`, `csv_import.py`, mẫu trong `data/csv/templates/v4/` |
| Thêm bảng MySQL | `data/sql/010_….sql` + hàm đọc/ghi trong `app/repositories/` |
| Đổi chỗ lưu file | `app/core/paths.py` |
