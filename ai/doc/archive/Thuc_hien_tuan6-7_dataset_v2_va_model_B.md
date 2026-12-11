# Thực hiện tuần 6–7: Dataset v2 (Tatoeba) và Mô hình B (Qwen + LoRA)

> Căn cứ: đề cương trong `DTC235200239_Hoàng_Văn_Hải.docx` (không sửa file này).
> Các lựa chọn đã được sinh viên chốt: Mô hình B = Qwen2.5-0.5B-Instruct + LoRA;
> dataset lấy từ bên ngoài (mẫu khuyến nghị); rubric giữ bản v1 chờ giảng viên nhận xét.

## 1. Dataset v2: Tatoeba Trung–Việt + mẫu tự biên soạn

- Nguồn ngoài: Tatoeba (https://tatoeba.org) — tải `cmn_sentences.tsv.bz2` (89.381 câu),
  `vie_sentences.tsv.bz2` (33.328 câu), `eng_sentences.tsv.bz2`, `links.tar.bz2`.
  File thô nằm ở `ai/project/datasets/external/raw/` (không commit, đã gitignore);
  cần attribution Tatoeba khi phân phối lại các câu này (license ghi trong từng bản ghi:
  CC BY 2.0 FR (Tatoeba)).
- Lọc: câu 4–30 ký tự, chủ yếu chữ Hán, chứa từ khóa 1 trong 6 chủ đề du lịch,
  loại chữ Hán phồn thể. Liên kết trực tiếp cmn→vie chỉ có 14/1.855 ứng viên,
  nên bắc cầu qua tiếng Anh (cmn→eng→vie) trong cùng lượt đọc `links.csv`,
  được thêm 65, tổng giữ **78 mẫu Tatoeba**.
- Pinyin sinh bằng pypinyin — cần rà soát thủ công các câu đa âm trước khi dùng chính thức.
- Trộn với 66 mẫu tự biên soạn v1 → `datasets/travel_zh_v2.jsonl` (144 mẫu).
  Mẫu ngoài đặt `split=train` qua cơ chế split override; tập validation (11) và test (17)
  giữ nguyên của v1 để so sánh công bằng → `datasets/built/v2/` (train 116, validation 11, test 17).
- Mã: `app/tatoeba_import.py`, `scripts/import_tatoeba.py`, `scripts/build_dataset.py --version hanmate-travel-zh-v2`.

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
.\.venv\Scripts\python.exe scripts\build_dataset.py --input datasets/travel_zh_v2.jsonl --output-dir datasets/built/v2 --version hanmate-travel-zh-v2
.\.venv\Scripts\python.exe -m training.train_model_a --data-dir datasets/built/v2 --epochs 24 --output models/model_a/v2
.\.venv\Scripts\python.exe -m training.model_b --epochs 5 --learning-rate 2e-4 --eval-test --output models/model_b/v1
```

## 6. Chưa làm trong đợt này

- Chấm rubric thủ công/chưa so sánh A–B theo rubric trên tập test (đợt kiểm thử tuần 8).
- Rà soát pinyin tự sinh và bản dịch cầu nối qua tiếng Anh của 78 mẫu Tatoeba.
- Nối adapter Mô hình B vào dịch vụ chat (hiện adapter là sản phẩm thực nghiệm offline,
  giống Mô hình A); quyết định này cần chốt sau đánh giá so sánh.
