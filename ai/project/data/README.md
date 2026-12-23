# Dữ liệu của dịch vụ AI (`ai/project/data/`)

Mọi file dữ liệu, CSV, SQL và kết quả đánh giá nằm trong thư mục này. Code lấy đường dẫn từ [`app/core/paths.py`](../app/core/paths.py). Muốn dời thư mục thì sửa file đó, cùng `Dockerfile` và `docker-compose.yml`.

Danh mục mọi nguồn dữ liệu (đang dùng, dự kiến, đã loại; giấy phép; cách ghi nguồn vào CSV) nằm ở [`NGUON_DU_LIEU.md`](NGUON_DU_LIEU.md).

```text
data/
├─ NGUON_DU_LIEU.md    Danh mục nguồn dữ liệu và giấy phép
├─ datasets/           Dữ liệu dạy máy (JSONL)
│  ├─ travel_zh_v1.jsonl   66 mẫu tự soạn (bản đầu, KHÔNG sửa)
│  ├─ travel_zh_v2.jsonl   v1 + câu Tatoeba: đã dùng để train Mô hình A, B (KHÔNG sửa)
│  ├─ travel_zh_v4.jsonl   bản hiện hành: trang admin và lệnh nạp CSV ghi vào đây
│  └─ built/v1|v2|v4/      sinh tự động: train/validation/test + manifest.json (không sửa tay)
├─ csv/
│  ├─ templates/v4/        7 file CSV mẫu + HUONG_DAN.md (cách điền từng cột)
│  ├─ templates/data_mau.csv  mẫu CSV kiểu cũ (v1/v2)
│  └─ import/              file CSV đã soạn, chờ nạp qua trang admin (ví dụ san_bay_v4.csv)
├─ evaluation/
│  ├─ heldout_vi_zh_v1.jsonl       bộ test độc lập 150 câu (không được đưa vào train)
│  ├─ heldout_vi_zh_v1_ket_qua.csv kết quả chấm tay từng câu của các mô hình
│  ├─ rubric_v1.json               thang chấm tay 7 tiêu chí
│  ├─ baseline|model-a|model-b*.json(l), SUMMARY.md   kết quả so sánh đợt v2
│  └─ dataset_pairplot.png         biểu đồ dữ liệu cho trang admin
├─ sql/                Schema MySQL hanmate_ai (000…009), xem database/README.md ở gốc repo
└─ external/raw/       File Tatoeba gốc tải về (không commit)
```

## Việc thường làm

| Muốn làm gì | Làm ở đâu |
|---|---|
| Lấy dữ liệu từ nguồn mới | Ghi nguồn vào `NGUON_DU_LIEU.md` trước (mục 3: quy trình), tải file gốc vào `external/raw/` |
| Soạn dữ liệu mới | Chép mẫu trong `csv/templates/v4/`, điền theo `HUONG_DAN.md`, lưu vào `csv/import/` |
| Nạp dữ liệu | Trang admin → Tài liệu AI → Nhập dữ liệu CSV, hoặc `scripts/import_csv_dataset.py --input data/csv/import/<file>.csv` |
| Xem/sửa từng mẫu | Trang admin → tab Bộ dữ liệu (ghi thẳng vào `datasets/travel_zh_v4.jsonl`) |
| Chia lại train/val/test | Tự động sau mỗi lần nạp, hoặc chạy `scripts/build_dataset.py` |
| Thêm bảng MySQL | Tạo `sql/010_….sql`; dịch vụ AI tự chạy khi khởi động |

Trong Docker, cả thư mục `data/` được gắn từ máy thật vào container (`docker-compose.yml`), nên dữ liệu sửa trên trang admin không bị mất khi build lại.
