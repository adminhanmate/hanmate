# Thực hiện tuần 5–6: Dataset v1, rubric và Mô hình A

> Phạm vi: chỉ thư mục `ai/`. File đề cương `DTC235200239_Hoàng_Văn_Hải.docx` không bị sửa đổi; nội dung dưới đây thực hiện theo đề cương trong file đó.
> Ngày thực hiện: 11/12/2026.

## 1. Đầu ra đã hoàn thành

### 1.1 Dataset v1

- Nguồn: `ai/project/datasets/travel_zh_v1.jsonl` — 66 mẫu do nhóm tự biên soạn cho đồ án (`source_name = HanMate project original (team-authored)`, `license = project-original-for-thesis`).
- 6 chủ đề: airport, hotel, restaurant, shopping, directions, transport (+ general_travel cho mẫu ngoài phạm vi).
- 7 nhóm tác vụ: qa, vocabulary, grammar, correction, generation, missing_evidence, out_of_scope.
- Pipeline: `ai/project/app/dataset_pipeline.py` + `scripts/build_dataset.py`.
  - Chuẩn hóa Unicode NFC, kiểm tra trường bắt buộc, kiểm tra `assistant_zh` có chữ Hán.
  - Loại trùng `id` và trùng cặp (user_text, assistant_zh).
  - Chia tập theo `split_group` bằng SHA-256 xác định (70/15/15 cho mẫu trainable); cùng một nhóm không nằm ở hai tập. Mẫu `evaluation_only` (thiếu căn cứ/ngoài phạm vi) luôn khóa ở tập test.
- Kết quả build tại `datasets/built/v1/`: train 38, validation 11, test 17 (trong đó test có 3 missing_evidence + 3 out_of_scope), `leaked_split_groups = []`, có `content_sha256` trong manifest.

### 1.2 Rubric v1

`datasets/rubric_v1.json`: 7 tiêu chí thang 0–2 (ngữ pháp, ngữ nghĩa, phù hợp ngữ cảnh, tự nhiên, định dạng 3 dòng Hán/Pinyin/Tiếng Việt, bám căn cứ, xử lý thiếu căn cứ/ngoài phạm vi), có ghi rõ tiêu chí nào kiểm tự động được và tiêu chí nào chấm thủ công. Đây là bản đề xuất theo đề cương, cần giảng viên duyệt trước khi dùng làm rubric chính thức.

### 1.3 Mô hình A (Transformer decoder-only từ đầu)

- Mã: `training/model_a.py` (tokenizer ký tự học **chỉ từ tập train**, GPT nhỏ tự cài bằng PyTorch, causal mask, tying embedding/lm_head, sinh văn bản, lưu/nạp checkpoint) và `training/train_model_a.py`.
- Cấu hình bản v1: d_model 128, 4 layer, 4 head, block_size 64, vocab 113, **816.000 tham số**, seed 42, thiết bị CUDA.
- Đã huấn luyện 120 epoch, lưu tại `models/model_a/v1/`: `checkpoint.pt`, `config.json`, `result.json`, `training_log.jsonl`.
- Kết quả cuối: train perplexity 1,003; **validation perplexity 140,03**.

### 1.4 Hiển thị trạng thái nghiên cứu trên admin

- Backend: `GET /api/v1/admin/research-status` (chỉ ADMIN) trả manifest dataset và `result.json` của Mô hình A từ đĩa; không có file thì trả `*_available = false` thay vì bịa số liệu.
- Frontend: thẻ "Kiểm thử mô hình" trong Tổng quan Tài liệu AI hiển thị dataset v1 (tổng mẫu, train/validation/test, sha256 ngắn) và Mô hình A (device, epochs, tham số, train/validation perplexity) khi có dữ liệu; ngược lại hiển thị hướng dẫn chạy build/train.
- Chat AI: sửa trường hợp bong bóng trống khi câu trả lời không parse được thành Hán/Pinyin/Tiếng Việt (hoặc người học ẩn cả hai dòng phụ) — hiển thị nguyên văn nội dung thay vì để trống.

## 2. Cách tái lập

```powershell
cd D:\Do_an\hanmate\ai\project
.\.venv\Scripts\python.exe scripts\build_dataset.py
.\.venv\Scripts\python.exe -m training.train_model_a --epochs 120 --output models/model_a/v1
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Frontend: `npm run build` và `npm run lint` trong thư mục `frontend`.

## 3. Phân tích trung thực kết quả Mô hình A

Validation perplexity cao (140) trong khi train perplexity ~1 cho thấy mô hình **ghi nhớ** tập train (38 câu ngắn) chứ chưa tổng quát hóa sang tập validation. Nguyên nhân chính: quy mô dữ liệu rất nhỏ (566 ký tự Hán), chia tập theo `split_group` khiến nhiều câu validation chứa mẫu câu/ký tự chưa có ở train (tokenizer ký tự sinh `<unk>`), và mô hình được huấn luyện đủ lâu để overfit. Kết quả này dùng làm bằng chứng thực nghiệm ban đầu của Mô hình A theo đề cương (có log/checkpoint/tái lập được), **không** được trình bày là mô hình đã đạt chất lượng hội thoại. Hướng cải thiện thuộc phần chưa chốt ở mục 4.

## 4. Phần đề cương chưa chốt — cần xác nhận trước khi triển khai tiếp

1. **Mô hình B:** tên mô hình pretrained cụ thể (tokenizer, giấy phép, hỗ trợ tiếng Trung, bộ nhớ) và phương pháp fine-tune (LoRA/PEFT hay full). Đề cương yêu cầu chốt sau khảo sát model card và chạy thử thực tế.
2. **Mở rộng dataset:** ngoài 66 mẫu tự biên soạn, có lấy nguồn ngoài (ví dụ Tatoeba/Common Voice/AISHELL...) hay không, và mức độ rà soát của giảng viên đối với dữ liệu tự biên soạn.
3. **Rubric chính thức:** thang điểm và ngưỡng đạt (bản v1 là đề xuất 0–2/tiêu chí), người chấm và quy trình chấm.
4. **Phạm vi đánh giá giọng nói:** baseline hiện có (Whisper + Kokoro) chỉ kiểm thử chức năng; CER/WER chỉ thực hiện khi có transcript chuẩn và dữ liệu được phép sử dụng.

Các mục trên chưa được tự ý quyết định trong đợt triển khai này.
