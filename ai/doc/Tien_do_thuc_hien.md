# Tiến độ thực hiện đồ án AI — tuần 5–7

> Gộp từ hai file cũ Thuc_hien_tuan5-6_du_lieu_va_model_A.md và Thuc_hien_tuan6-7_dataset_v2_va_model_B.md. Trạng thái tổng hợp hiện tại xem README.md.

# Thực hiện tuần 5–6: Dataset v1, rubric và Mô hình A

> Phạm vi: chỉ thư mục `ai/`. File đề cương `DTC235200239_Hoàng_Văn_Hải.docx` không bị sửa đổi; nội dung dưới đây thực hiện theo đề cương trong file đó.
> Ngày thực hiện: 11/12/2026.

## 1. Đầu ra đã hoàn thành

### 1.1 Dataset v1

- Nguồn: `ai/project/data/datasets/travel_zh_v1.jsonl` — 66 mẫu do nhóm tự biên soạn cho đồ án (`source_name = HanMate project original (team-authored)`, `license = project-original-for-thesis`).
- 6 chủ đề: airport, hotel, restaurant, shopping, directions, transport (+ general_travel cho mẫu ngoài phạm vi).
- 7 nhóm tác vụ: qa, vocabulary, grammar, correction, generation, missing_evidence, out_of_scope.
- Pipeline: `ai/project/app/dataset_pipeline.py` + `scripts/build_dataset.py`.
  - Chuẩn hóa Unicode NFC, kiểm tra trường bắt buộc, kiểm tra `assistant_zh` có chữ Hán.
  - Loại trùng `id` và trùng cặp (user_text, assistant_zh).
  - Chia tập theo `split_group` bằng SHA-256 xác định (70/15/15 cho mẫu trainable); cùng một nhóm không nằm ở hai tập. Mẫu `evaluation_only` (thiếu căn cứ/ngoài phạm vi) luôn khóa ở tập test.
- Kết quả build tại `data/datasets/built/v1/`: train 38, validation 11, test 17 (trong đó test có 3 missing_evidence + 3 out_of_scope), `leaked_split_groups = []`, có `content_sha256` trong manifest.

### 1.2 Rubric v1

`data/evaluation/rubric_v1.json`: 7 tiêu chí thang 0–2 (ngữ pháp, ngữ nghĩa, phù hợp ngữ cảnh, tự nhiên, định dạng 3 dòng Hán/Pinyin/Tiếng Việt, bám căn cứ, xử lý thiếu căn cứ/ngoài phạm vi), có ghi rõ tiêu chí nào kiểm tự động được và tiêu chí nào chấm thủ công. Đây là bản đề xuất theo đề cương, cần giảng viên duyệt trước khi dùng làm rubric chính thức.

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

---

# Thực hiện tuần 6–7: Dataset v2 (Tatoeba) và Mô hình B (Qwen + LoRA)

> Căn cứ: đề cương trong `DTC235200239_Hoàng_Văn_Hải.docx` (không sửa file này).
> Các lựa chọn đã được sinh viên chốt: Mô hình B = Qwen2.5-0.5B-Instruct + LoRA;
> dataset lấy từ bên ngoài (mẫu khuyến nghị); rubric giữ bản v1 chờ giảng viên nhận xét.

## 1. Dataset v2: Tatoeba Trung–Việt + mẫu tự biên soạn

- Nguồn ngoài: Tatoeba (https://tatoeba.org) — tải `cmn_sentences.tsv.bz2` (89.381 câu),
  `vie_sentences.tsv.bz2` (33.328 câu), `eng_sentences.tsv.bz2`, `links.tar.bz2`.
  File thô nằm ở `ai/project/data/external/raw/` (không commit, đã gitignore);
  cần attribution Tatoeba khi phân phối lại các câu này (license ghi trong từng bản ghi:
  CC BY 2.0 FR (Tatoeba)).
- Lọc: câu 4–30 ký tự, chủ yếu chữ Hán, chứa từ khóa 1 trong 6 chủ đề du lịch,
  loại chữ Hán phồn thể. Liên kết trực tiếp cmn→vie chỉ có 14/1.855 ứng viên,
  nên bắc cầu qua tiếng Anh (cmn→eng→vie) trong cùng lượt đọc `links.csv`,
  được thêm 65, tổng giữ **78 mẫu Tatoeba**.
- Pinyin sinh bằng pypinyin — cần rà soát thủ công các câu đa âm trước khi dùng chính thức.
- Trộn với 66 mẫu tự biên soạn v1 → `data/datasets/travel_zh_v2.jsonl` (144 mẫu).
  Mẫu ngoài đặt `split=train` qua cơ chế split override; tập validation (11) và test (17)
  giữ nguyên của v1 để so sánh công bằng → `data/datasets/built/v2/` (train 116, validation 11, test 17).
- Mã: `app/dataset/tatoeba_import.py`, `scripts/import_tatoeba.py`, `scripts/build_dataset.py --version hanmate-travel-zh-v2`.

## 2. Mô hình A trên dataset v2

- Train lại 24 epoch (epoch tốt nhất theo validation trong lần chạy 60 epoch với log đầy đủ):
  vocab 343, 845.440 tham số.
- Kết quả: train perplexity 3,51; **validation perplexity 29,41**.
  So với v1 (tốt nhất 52,9 ở epoch 30, cuối 140,0 ở epoch 120) thì cải thiện rõ,
  nhưng hai tokenizer có vocab khác nhau (113 vs 343) nên chỉ số chỉ mang tính tham khảo.
  Sinh thử vẫn yếu (lặp từ), đúng bản chất mô hình ký tự học từ dữ liệu rất nhỏ.
- Checkpoint tại `models/model_a/v2/`.

## 3. Mô hình B: Qwen2.5-0.5B-Instruct + LoRA

- Mã: `training/model_b.py` (định dạng chat template của Qwen, chỉ tính loss trên phần trả lời;
  tự động tắt hub kernels vì Windows không có triton).
- Cấu hình: LoRA r=8, alpha=16, dropout 0,05, trainable **4.399.104 tham số (0,88%)**,
  lr 2e-4, 5 epoch, 40 optimizer steps trên 116 mẫu train.
- Phần cứng thật: GTX 1050 Ti 4GB — peak GPU 2.496MB, thời gian 267 giây.
- Loss trung bình giảm 1,737 (epoch 1) → 0,839 (epoch 5).
- **Tỉ lệ đúng định dạng 3 dòng trên tập test: 94,1% (16/17)**. Đây chỉ là chỉ số định dạng tự động,
  không phải điểm rubric chất lượng nội dung. Mẫu sinh vẫn còn lỗi ngữ nghĩa/pinyin
  (ví dụ tự sinh “zàn jiǔ diàn zhù” thay vì “jiǔdiàn”, một câu dịch sai),
  nên chưa thể tuyên bố Mô hình B đạt chất lượng hội thoại.
- Adapter tại `models/model_b/v1/adapter`, kết quả tại `models/model_b/v1/result.json`.
  Kiểm tra model card/license của base model trước khi phân phối adapter.

## 4. Hiển thị

`GET /api/v1/admin/research-status` nay trả thêm `model_b`
(base model, epochs, train records, train loss, test format rate).
Thẻ "Kiểm thử mô hình" ở admin hiển thị cả 3 khối: Dataset v2, Mô hình A, Mô hình B.

## 5. Tái lập

```powershell
cd D:\Do_an\hanmate\ai\project
.\.venv\Scripts\python.exe scripts\import_tatoeba.py --no-download --max-per-topic 120
.\.venv\Scripts\python.exe scripts\build_dataset.py --input data/datasets/travel_zh_v2.jsonl --output-dir data/datasets/built/v2 --version hanmate-travel-zh-v2
.\.venv\Scripts\python.exe -m training.train_model_a --data-dir data/datasets/built/v2 --epochs 24 --output models/model_a/v2
.\.venv\Scripts\python.exe -m training.model_b --epochs 5 --learning-rate 2e-4 --eval-test --output models/model_b/v1
```

## 6. Chưa làm trong đợt này

- Chấm rubric thủ công/chưa so sánh A–B theo rubric trên tập test (đợt kiểm thử tuần 8).
- Rà soát pinyin tự sinh và bản dịch cầu nối qua tiếng Anh của 78 mẫu Tatoeba.
- Nối adapter Mô hình B vào dịch vụ chat (hiện adapter là sản phẩm thực nghiệm offline,
  giống Mô hình A); quyết định này cần chốt sau đánh giá so sánh.
