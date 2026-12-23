# Báo cáo tiến độ dự án HanMate AI

Cập nhật: 23/12/2026 · Sinh viên: Hoàng Văn Hải (DTC235200239) · Đề tài: hệ thống AI hỗ trợ học tiếng Trung lĩnh vực du lịch.

Trạng thái mã nguồn:
- Bản đã đẩy lên git: commit `595e245` (cấu trúc dataset v4).
- Các thay đổi ở mục 6 **chưa commit/deploy**, chờ thống nhất với giảng viên. Bản tích hợp Qwen 3B đang chạy thử ở máy local (Docker).

---

## 1. Tóm tắt nhanh

| Hạng mục theo đề cương | Trạng thái | Ghi chú ngắn |
|---|---|---|
| Dịch vụ AI riêng (FastAPI + MySQL `hanmate_ai`) | ✅ Xong | Chạy trong Docker, dùng GPU GTX 1050 Ti 4GB |
| Mô hình A (Transformer tự viết, train từ đầu) | ✅ Xong (bản thử nghiệm) | Chỉ để so sánh, chưa dùng thật vì sinh câu còn rất yếu |
| Mô hình B (Qwen2.5-0.5B + LoRA) | ✅ Đã train, **tạm ngừng dùng trong web** | **Bị học thuộc lòng**: câu mới chỉ đúng 40%, kém mô hình gốc 61% (mục 5) |
| Mô hình chữ trong web: **Qwen2.5-3B** (llama.cpp, GPU) | ✅ Đã tích hợp (chưa commit) | Đo qua đúng luồng code của web: **86,7%** trên bộ test độc lập (mục 5.4) |
| RAG (truy xuất tri thức) | ✅ Bản cơ bản | Tìm theo từ khóa, 6 tài liệu / 20 đoạn; chưa có vector search |
| Giọng nói ASR → LLM → TTS | ✅ Demo chạy được | Whisper Base + Kokoro; chưa đo CER/WER |
| Dữ liệu v4 (720 mẫu: 6 chủ đề × 6 nhóm × 20) | 🔄 Mới đạt ~16% | 117/720 mẫu huấn luyện; nhóm hội thoại còn 0 (mục 3) |
| Đánh giá độ chính xác | ✅ Đã đo lần 1 | Bộ test độc lập 150 câu, 7 cấu hình, chấm tay (mục 5.2); cần người soát lại |
| Yêu cầu độ chính xác ≥ 85% (sau này ≥ 90%) | ✅ Đạt mốc 85% (lần đo 1) | Bản cũ 0.5B: 61%, Mô hình B: 40%; **bản tích hợp Qwen 3B: 86,7%** (cần người soát lại điểm; 90% chưa đạt) |
| Báo cáo 3 chương + slide | ⬜ Chưa làm | — |

---

## 2. Hệ thống đang chạy gồm những gì

```text
Website HanMate (React) ──/ai──> Dịch vụ AI FastAPI (Docker, GPU)
                                   ├─ gọi HTTP ──> container llm: llama.cpp + Qwen2.5-3B-Instruct nén 4-bit (GPU)
                                   │               chat, đóng vai, gợi ý câu, dịch, sửa câu
                                   ├─ Whisper Base: nhận dạng giọng nói tiếng Trung
                                   ├─ Kokoro: đọc câu tiếng Trung (TTS)
                                   ├─ Dữ liệu v4 (file JSONL): tra câu mẫu đã soát tay
                                   └─ MySQL hanmate_ai: hội thoại, kho tri thức, điểm chấm, cấu hình admin
```

Chức năng người học dùng được:
1. **Nói chuyện với AI** (chat tự do hoặc đóng vai 6 tình huống du lịch), có pinyin, nghĩa tiếng Việt và giọng đọc.
2. **Luyện đặt câu** (mới, mục 6A): nhập câu tiếng Việt hoặc tiếng Trung, AI đưa câu đúng, ngữ pháp và chỉ ra lỗi sai.

Admin quản lý được: tài liệu tri thức, bộ dữ liệu (thêm/sửa/xóa, nhập CSV), câu trả lời mẫu, từ cấm, giọng TTS, mẫu ngữ pháp, điểm chấm tay.

Dữ liệu hiện có trong CSDL AI (chỉ đọc để thống kê):

| Bảng | Số dòng | Ý nghĩa |
|---|---:|---|
| Tài liệu tri thức / đoạn (RAG) | 6 / 20 | Lấy từ 116 mẫu train của v2, gom theo chủ đề |
| Hội thoại / tin nhắn | 55 / 266 | Lịch sử chat thử nghiệm |
| Câu trả lời mẫu do admin thêm | 1 | |
| Điểm chấm tay theo rubric | 2 | Chưa có đợt chấm chính thức |
| Ca kiểm thử / mẫu ngữ pháp | 0 / 0 | Chưa nhập |

---

## 3. Dữ liệu dùng để dạy máy

### 3.1 Các file dữ liệu (thư mục `ai/project/data/`)

| File | Số mẫu | Nguồn | Dùng để làm gì |
|---|---:|---|---|
| `travel_zh_v1.jsonl` | 66 | Tự biên soạn | Bộ đầu tiên, 6 chủ đề × 7 nhóm |
| `travel_zh_v2.jsonl` | 144 | v1 + 78 câu Tatoeba | **Dữ liệu đã dùng để train Mô hình A và B** (train 116 / val 11 / test 17) |
| `travel_zh_v4.jsonl` | 123 | v2 chuyển sang cấu trúc mới, đã soát tay (66 tự soạn + 57 Tatoeba) | Đang dùng để **tra câu mẫu** trong web; **chưa dùng để train** |
| `built/v1`, `built/v2`, `built/v4` | — | Sinh tự động | Bản đã chia train/validation/test, có mã kiểm tra SHA-256 |
| `templates/v4/*.csv` (7 file) + `HUONG_DAN.md` | 2–12 dòng mẫu/file | Mẫu điền | Biểu mẫu để soạn đủ 720 mẫu v4 |
| `data_mau.csv` | — | Mẫu | Mẫu nhập CSV trên trang admin |
| `rubric_v1.json` | 7 tiêu chí | Tự đề xuất | Thang chấm 0–2 mỗi tiêu chí, chờ giảng viên duyệt |
| `evaluation/` (cũ) | 17 câu | Tập test v2 | Kết quả so sánh baseline / A / B đợt trước |
| `evaluation/heldout_vi_zh_v1.jsonl` (**mới**) | 150 | Câu tiếng Việt thật từ Tatoeba, **không trùng** dữ liệu train | Bộ test độc lập để đo độ chính xác (mục 5) |
| `external/raw/` | — | Tatoeba gốc | Dữ liệu thô, không commit |

Mỗi mẫu gồm: câu người học (`user_text`), câu tiếng Trung đúng, pinyin, nghĩa tiếng Việt, chủ đề, nhóm, nguồn và giấy phép. Dữ liệu được chia train/validation/test sao cho một nhóm câu không nằm ở hai tập.

### 3.2 Tiến độ dữ liệu v4 so với yêu cầu 20 mẫu/nhóm/chủ đề

| Chủ đề | Hỏi đáp | Từ vựng | Ngữ pháp | Sửa câu | Hội thoại | Sinh câu | Tổng / 120 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Sân bay | 5 | 1 | 2 | 1 | 0 | 10 | 19 |
| Khách sạn | 6 | 1 | 1 | 1 | 0 | 9 | 18 |
| Nhà hàng | 5 | 2 | 1 | 1 | 0 | 4 | 13 |
| Mua sắm | 5 | 1 | 1 | 1 | 0 | 15 | 23 |
| Hỏi đường | 5 | 2 | 1 | 1 | 0 | 11 | 20 |
| Phương tiện | 6 | 1 | 1 | 1 | 0 | 15 | 24 |
| **Tổng** | 32 | 8 | 7 | 6 | **0** | 64 | **117 / 720** |

Ngoài ra có 6 mẫu kiểm tra phạm vi (3 thiếu căn cứ, 3 ngoài phạm vi). Còn thiếu khoảng **600 mẫu**, trong đó thiếu nhiều nhất là hội thoại, sửa câu, ngữ pháp và từ vựng.

---

## 4. Các mô hình

| | Mô hình A | Mô hình B | Mô hình gốc (Qwen 0.5B) |
|---|---|---|---|
| Là gì | Transformer decoder-only tự viết, tách theo ký tự | Qwen2.5-0.5B-Instruct + LoRA (r=8) | Qwen2.5-0.5B-Instruct không train thêm |
| Tham số train | 845.440 (toàn bộ) | 4,4 triệu (0,88%) | — |
| Dữ liệu train | 116 câu (v2) | 116 mẫu (v2), 10 epoch | — |
| Chỉ số đã có | Validation perplexity 29,41 | Loss 0,455; đúng định dạng 3 dòng 94,1% | — |
| Đang dùng trong web | Không | Không (đã thay bằng Qwen 3B, mục 5.4) | Không (vẫn bật lại được bằng `AI_TEXT_BACKEND=transformers`) |
| Vị trí | `models/model_a/v2/` | `models/model_b/v1/adapter` | Tải từ Hugging Face |

**Mô hình đang chạy trong web từ đợt này:** Qwen2.5-3B-Instruct bản GGUF nén 4-bit (Q4_K_M, 2,1 GB), chạy bằng llama.cpp trong container riêng `hanmate-llm`, không train thêm. Mô hình A và B được giữ lại để so sánh trong báo cáo.

---

## 5. Đánh giá độ chính xác (mới làm, 23/12/2026)

**Cách chấm:** một câu được tính đúng khi giữ **đúng nghĩa và đúng ngữ pháp**. Chấm tay từng câu, vì chỉ số tự động (chrF / Char F1) chấm câu dịch đúng chỉ khoảng 0,26 điểm, nên không dùng được để đo 85%.

### 5.1 Đo trên câu có trong dữ liệu v4 (96 câu Việt → Trung)

| Cách | Tất cả | Câu Model B đã học (79) | Câu Model B chưa học (17) |
|---|---:|---:|---:|
| Qwen 0.5B gốc + 4 câu ví dụ | 54% | 57% | 41% |
| Qwen 0.5B gốc + RAG 4 câu ví dụ | 50% | 52% | 41% |
| Mô hình B (LoRA) | 74% | **86%** | **18%** |

**Kết luận:**
- Mô hình B **học thuộc lòng** dữ liệu train (10 epoch trên 116 câu), không dịch tốt câu mới.
- Con số 74–86% **không được dùng** làm độ chính xác của hệ thống, vì 79/96 câu test đã nằm sẵn trong dữ liệu train.

### 5.2 Đo trên bộ test độc lập 150 câu (câu mới, chưa mô hình nào được học)

- **Bộ test:** `data/evaluation/heldout_vi_zh_v1.jsonl`, gồm 150 câu tiếng Việt thật lấy từ Tatoeba, 25 câu mỗi chủ đề, không trùng v1/v2/v4.
- **Cách chạy:** mọi cấu hình dùng cùng prompt và cùng 4 câu ví dụ. Bản "+ RAG" thay 4 câu cố định bằng 4 câu giống nhất lấy từ dữ liệu v2/v4.
- **Bảng chấm chi tiết từng câu:** `data/evaluation/heldout_vi_zh_v1_ket_qua.csv`.

| Cấu hình | Đúng | Sân bay | Khách sạn | Nhà hàng | Mua sắm | Hỏi đường | Phương tiện | Dung lượng |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Qwen 0.5B (đang chạy trong web)** | **61%** | 15 | 16 | 16 | 18 | 15 | 12 | ~1 GB |
| **Mô hình B (0.5B + LoRA)** | **40%** | 7 | 12 | 10 | 13 | 8 | 10 | ~1 GB |
| Qwen 0.5B nén 4-bit | 61% | 14 | 18 | 17 | 18 | 17 | 8 | 0,5 GB |
| Qwen 1.5B nén 4-bit | 82% | 19 | 22 | 21 | 20 | 22 | 19 | 1,1 GB |
| Qwen 1.5B nén 4-bit + RAG | 86% | 23 | 23 | 23 | 20 | 22 | 18 | 1,1 GB |
| **Qwen 3B nén 4-bit** | **88%** | 21 | 22 | 24 | 20 | 23 | 22 | 2,1 GB |
| Qwen 3B nén 4-bit + RAG | 88% | 24 | 20 | 24 | 22 | 22 | 20 | 2,1 GB |

(Số trong các cột chủ đề là số câu đúng trên 25.)

**Nhận xét:**
1. **Mô hình B (40%) kém hơn cả mô hình gốc chưa train (61%).** LoRA trên 116 câu làm mô hình học thuộc và quên bớt khả năng dịch chung. Cần train lại (mục 7).
2. **Kích thước mô hình quyết định độ chính xác:** 0.5B được 61%, 1.5B được 82%, 3B được 88%. Nén 4-bit gần như không làm giảm chất lượng (0.5B nén vẫn 61%).
3. **RAG** giúp 1.5B tăng từ 82% lên 86%, nhưng không giúp thêm cho 3B.
4. **Lỗi còn lại của 3B (18 câu):**
   - chèn tiếng Anh (2 câu, sửa được bằng bộ kiểm tra + sinh lại);
   - sai tên riêng hoặc tên đồ ăn (Narita, quả mâm xôi, tương cà);
   - "gần đây" bị dịch thành 最近 (dạo này) thay vì 附近 (gần đây);
   - nhầm ngôi "anh/em" trong câu;
   - vài câu lệch nghĩa.

**Lưu ý trung thực:**
- Đáp án tham khảo và việc chấm đều do AI làm, chỉ có **một người chấm**. Cần bạn hoặc giảng viên soát lại file CSV trước khi đưa số liệu vào báo cáo chính thức.
- Với 150 câu, sai số khoảng **±5%**: 88% có thể nằm trong khoảng 83–93%. Muốn khẳng định chắc "≥ 85%" thì nên tăng bộ test lên 300–400 câu và có thêm người chấm thứ hai.
- Thời gian đo trên CPU (i5-8300H): 3B khoảng 1,8 giây/câu, 1.5B khoảng 0,9 giây/câu, 0.5B khoảng 0,5 giây/câu.

### 5.3 Thử chạy Qwen 3B trên GPU GTX 1050 Ti 4GB (23/12/2026)

Chạy bằng llama.cpp bản Vulkan. Bản CUDA dựng sẵn không còn hỗ trợ card Pascal (compute 6.1).

| Thành phần chạy cùng lúc trên GPU | VRAM đã dùng |
|---|---:|
| Qwen2.5-3B nén 4-bit (ngữ cảnh 4096 token) | 2.071 MiB |
| + Whisper Base (nhận giọng nói) | 2.979 MiB |
| + Kokoro (đọc tiếng Trung) | **3.739 MiB / 4.096 MiB** |

| Tốc độ | Kết quả |
|---|---|
| Qwen 3B sinh chữ | 34 token/giây (đọc prompt 221 token/giây) |
| Dịch 1 câu | 0,4–1,0 giây (câu đầu tiên sau khi khởi động khoảng 3,8 giây) |
| Kokoro đọc 1 câu | 0,5 giây (lần đầu nạp model khoảng 27 giây) |
| Whisper nhận 1 câu | 0,3 giây |

**Kết luận:**
- Cả 3 mô hình **vừa đủ chạy cùng lúc** trên GPU 4GB, còn dư khoảng 350 MiB.
- Tốc độ trả lời nhanh hơn bản 0.5B hiện tại.
- Rủi ro: bộ nhớ còn dư ít, nên cần giới hạn độ dài ngữ cảnh và độ dài audio.
- Để tích hợp vào web, cần thay cách chạy mô hình chữ trong dịch vụ AI: chuyển từ transformers sang llama.cpp. Việc này cần build llama.cpp hỗ trợ card Pascal trong Docker (đã làm, mục 5.4).

### 5.4 Đo lại sau khi tích hợp Qwen 3B vào web (23/12/2026)

- **Cách đo:** chạy 150 câu bộ test độc lập qua **đúng hàm gợi ý câu của dịch vụ AI** (prompt dịch 5 câu ví dụ, giải mã tham lam, tự sinh lại nếu lẫn chữ Latin), mô hình chạy trong container `hanmate-llm` trên GPU.
- **Chấm:** 111 câu ra giống hệt lần đo 5.2 được giữ điểm cũ; 39 câu khác được chấm tay lại theo cùng tiêu chí. Kết quả ở cột `qwen3b_web_llamacpp_gpu` trong file CSV.

| | Đúng | Sân bay | Khách sạn | Nhà hàng | Mua sắm | Hỏi đường | Phương tiện |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Qwen 3B trong web (llama.cpp, GPU)** | **130/150 = 86,7%** | 22 | 21 | 24 | 20 | 22 | 21 |

- 2 câu mô hình chèn tiếng Anh ("will", "ATM") cả 2 lần thử nên web báo "chưa chắc chắn" (tính là sai). Nếu chỉ tính câu có trả lời: 130/148 = 87,8%.
- Lỗi còn lại giống 5.2: thêm thông tin không có trong câu gốc, dùng sai từ (缺席, 博物馆院), sai tên riêng (Waikiki), nhầm ngôi (cho tôi → 您).
- So với 88% ở mục 5.2 (cùng mô hình, prompt 4 câu ví dụ): chênh 2 câu, nằm trong sai số ±5%.

| Đo trong web (GPU GTX 1050 Ti) | Kết quả |
|---|---|
| Thời gian dịch 1 câu | trung vị **0,32 giây**, chậm nhất 0,67 giây (150 câu hết 50 giây) |
| Tốc độ sinh chữ | khoảng 31 token/giây |
| VRAM khi nạp đủ Qwen 3B + Whisper + Kokoro | **3.706 / 4.096 MiB** |
| Luyện đặt câu (thử 8 câu) | đúng cả 8, ví dụ: "Gần đây có trạm tàu điện ngầm không?" → 附近有地铁站吗？; 我昨天不去商店。 → 我昨天没去商店。 |

---

## 6. Thay đổi trong đợt này (chưa commit)

### A. Màn "Luyện đặt câu" (thay cho "Xem câu gợi ý")
- **Nhập tiếng Việt:** AI trả câu tiếng Trung đúng, kèm pinyin, nghĩa và phân tích ngữ pháp từng từ.
- **Nhập tiếng Trung:** AI đoán câu người dùng định nói. Câu đúng thì báo "Câu đúng"; câu sai thì chỉ chỗ sai (đỏ → xanh), giải thích bằng tiếng Việt và đưa câu đúng.
- **Thứ tự ưu tiên:** dữ liệu v4 đã soát tay → quy tắc ngữ pháp viết sẵn → mô hình AI → nếu không chắc thì báo "chưa chắc chắn".
- **Quy tắc hiện có:** trật tự từ chỉ thời gian, lượng từ, 的/地/得, 不/没, 二/两, không dùng 吗 cùng từ để hỏi.
- **Ví dụ:** 我要两个张票 → 我要两张票 (thừa lượng từ 个); 我想去机场明天 → 我明天想去机场.

### B. Sửa chế độ đóng vai
- **Lỗi cũ:** người học nhập tiếng Việt thì AI dịch lại câu đó, vì Mô hình B chỉ được dạy dịch.
- **Bây giờ, mỗi lượt có 2 bước:**
  1. thẻ **"Bạn có thể nói"** (câu tiếng Trung + pinyin + nghĩa);
  2. AI **trả lời đúng vai** (nhân viên sân bay, khách sạn…).
- Sửa thêm nhiều lỗi pinyin: biến điệu 一/不, cách đọc số, các từ hay đọc sai (便宜, 行李, 地方…).

### C. Tích hợp Qwen2.5-3B vào web
- Mô hình chữ chạy trong container mới **`hanmate-llm`** (llama.cpp tự build cho card Pascal, CUDA 12.0, compute 6.1). File mô hình 2,1 GB được tải một lần vào volume `hanmate-llm-models`.
- Dịch vụ AI gọi container này qua HTTP (`AI_TEXT_BACKEND=llamacpp`). Đổi lại mô hình cũ chỉ cần đặt `AI_TEXT_BACKEND=transformers`.
- Độ tin cậy câu trả lời vẫn tính từ xác suất từng token (logprobs) như trước; chat vẫn hiện chữ dần (stream).
- Gợi ý câu và sửa câu dùng giải mã tham lam (luôn ra cùng một kết quả), nếu lẫn chữ Latin thì sinh lại một lần.
- Sửa lỗi phát sinh: khi mô hình chữ không còn nạp trong dịch vụ AI, Whisper/Kokoro là nơi đầu tiên dùng GPU và bị lỗi "CUDA operation not supported" trên Docker/WSL. Đã thêm bước khởi tạo GPU trước khi nạp.

### Danh sách file
- **Thêm:**
  - `ai/llm/Dockerfile`, `ai/llm/entrypoint.sh` (container llama.cpp);
  - `app/services/llm/llm_backend.py`, `app/services/speech/cuda_context.py`, `tests/test_llm_backend.py` (10 test);
  - `app/services/learning/sentence_practice.py`, `app/services/learning/dataset_lookup.py`, `app/services/llm/roleplay.py`;
  - `app/api/practice.py` (API `POST /api/v1/sentence-practice`);
  - 2 file test (32 test);
  - `frontend/.../SentencePractice.jsx/.css`;
  - `data/evaluation/heldout_vi_zh_v1.jsonl`, `heldout_vi_zh_v1_ket_qua.csv`.
- **Sửa:**
  - `docker-compose.yml` (thêm service `llm`, biến môi trường cho `ai`);
  - `app/services/llm/conversation_model.py`, `app/services/llm/scenarios.py`, `app/services/speech/speech_recognition.py`, `app/services/speech/tts.py`,
    `app/api/conversations.py`, `app/repositories/conversations.py`, `app/dataset/schema_v4.py`, `app/schemas/learner.py`, `app/main.py`;
  - `AIExperience.jsx/.css`, `SentenceStructure.jsx/.css`, `ai.api.js`;
  - 3 file test cũ.
- **Xóa:** màn "Xem câu gợi ý", danh sách câu ví dụ cố định `AI_EXAMPLES`, CSS `.ai-example-*`.
- **Kiểm thử:** 254/254 test đạt, frontend build thành công. Dữ liệu v1/v2 và CSDL không bị thay đổi.
- Đường dẫn trong danh sách trên đã ghi theo cấu trúc mới ở mục D.

### D. Sắp xếp lại thư mục dịch vụ AI (23/12/2026)
- **Code** `ai/project/app/` chia theo chức năng:
  - `core/`: kết nối DB, migration, xác thực, đường dẫn;
  - `api/`: endpoint HTTP;
  - `schemas/`: kiểu dữ liệu vào/ra;
  - `repositories/`: đọc/ghi MySQL;
  - `dataset/`: xử lý bộ dữ liệu;
  - `services/llm|speech|learning|admin`: nghiệp vụ.
- **Dữ liệu** gom vào `ai/project/data/`:
  - `datasets/`: JSONL và bản đã chia tập;
  - `csv/`: mẫu CSV và file chờ nạp;
  - `evaluation/`: bộ test và kết quả;
  - `sql/`: schema MySQL.
- Mọi đường dẫn lấy từ một file duy nhất `app/core/paths.py`.
- Bản đồ thư mục: `ai/project/README.md`, `ai/project/data/README.md`, `database/README.md` (vị trí mọi file SQL của repo).
- Xóa thư mục `database/main-app/`: bản sao cũ của migration D1, không được dùng. Bản thật vẫn ở `workers/database-worker/migrations/` và giữ nguyên.
- Chỉ đổi vị trí và tên module, không đổi logic. 254/254 test vẫn đạt.

---

## 7. Việc còn thiếu để đạt 85% → 90%

1. **Chốt cách đo** với giảng viên:
   - độ chính xác = tỉ lệ câu đúng nghĩa và đúng ngữ pháp (chấm tay theo rubric) trên **bộ test độc lập**;
   - báo cáo kèm tỉ lệ câu hệ thống trả lời được.
2. ~~Đổi mô hình nền sang Qwen2.5-3B~~ → **đã làm** (mục 6C), đo trong web được 86,7%.
   - Để lên 90%: thêm tầng tra dữ liệu/RAG cho tên riêng, món ăn; kiểm tra câu dịch có thêm ý không có trong câu gốc.
   - Mô hình B mới (theo đề cương: pretrained + LoRA) sẽ là 3B + LoRA train trên v4. **Chỉ chấp nhận nếu điểm trên bộ test độc lập cao hơn bản chưa train (86,7%).**
   - Lưu ý GPU: 3B + Whisper + Kokoro dùng 3,7/4 GB, train LoRA cho 3B trên card 4 GB sẽ khó, có thể phải train trên Colab/GPU thuê.
3. **Hoàn thành dữ liệu v4** (còn khoảng 600 mẫu), đặc biệt là nhóm hội thoại và sửa câu.
4. **Train lại LoRA đúng cách:**
   - dùng dữ liệu v4;
   - có tập validation để dừng sớm, tránh học thuộc;
   - thêm dữ liệu câu sai tự sinh bằng quy tắc cho phần sửa câu.
5. **Ở cấp hệ thống:**
   - câu có trong dữ liệu thì trả từ dữ liệu;
   - câu không chắc thì báo "chưa chắc chắn" thay vì trả sai.

## 8. Câu hỏi cần thống nhất với giảng viên

1. Định nghĩa "độ chính xác 85%" như mục 7.1 có được chấp nhận không? Ai là người chấm?
2. Việc đổi sang Qwen 3B (không tự train) để đạt 85% có được chấp nhận không, hay bắt buộc mô hình trong web phải là mô hình đã fine-tune (Mô hình B)?
3. Có cần lưu lịch sử "Luyện đặt câu" vào CSDL để thống kê lỗi hay gặp không?
4. Mô hình A và B chỉ dùng để so sánh trong báo cáo (không chạy trong web) có được không?
5. Có ưu tiên hoàn thành dữ liệu v4 (720 mẫu) trước khi train lại không?
