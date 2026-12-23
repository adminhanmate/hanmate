"""Đường dẫn dùng chung của dịch vụ AI.

Mọi đường dẫn tới dữ liệu, SQL và mô hình đều lấy từ đây. Khi muốn dời thư mục,
chỉ cần sửa file này (cùng Dockerfile và docker-compose.yml).

    ai/project/
    ├─ data/
    │  ├─ datasets/     travel_zh_v*.jsonl (nguồn) + built/ (đã chia train/val/test)
    │  ├─ csv/          templates/v4 (mẫu CSV để soạn), import/ (file chờ nạp)
    │  ├─ evaluation/   bộ test độc lập, kết quả đánh giá, rubric chấm tay
    │  ├─ sql/          schema MySQL hanmate_ai (000…009)
    │  └─ external/     dữ liệu thô Tatoeba (không commit)
    └─ models/          Mô hình A, Mô hình B (adapter LoRA), TTS
"""

from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]  # ai/project
REPOSITORY_ROOT = PROJECT_ROOT.parents[1]  # thư mục gốc repo hanmate
ENV_FILE = REPOSITORY_ROOT / ".env"

DATA_DIR = PROJECT_ROOT / "data"
DATASETS_DIR = DATA_DIR / "datasets"
CSV_DIR = DATA_DIR / "csv"
CSV_TEMPLATES_DIR = CSV_DIR / "templates" / "v4"
CSV_IMPORT_DIR = CSV_DIR / "import"
EVALUATION_DIR = DATA_DIR / "evaluation"
SQL_DIR = DATA_DIR / "sql"
EXTERNAL_RAW_DIR = DATA_DIR / "external" / "raw"

MODELS_DIR = PROJECT_ROOT / "models"
