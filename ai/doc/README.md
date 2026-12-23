# Hệ thống AI hỗ trợ học tiếng Trung du lịch — HanMate AI

Đồ án xây dựng hệ thống AI hỗ trợ người học tiếng Trung trong lĩnh vực du lịch, tích hợp vào website HanMate hiện có. Website giữ nguyên vai trò giao diện học tập; AI là dịch vụ FastAPI riêng. Phạm vi đồ án **không** bao gồm xây lại website, thanh toán hay đưa AI lên production. File đề cương `DTC235200239_Hoàng_Văn_Hải.docx` trong thư mục này là căn cứ — **không sửa file đó**.

- **Sinh viên:** Hoàng Văn Hải — DTC235200239 · **GVHD:** TS. Vũ Đức Thái
- **Thời gian:** 10 tuần, 12/11/2026–21/01/2027 · Phần cứng hiện tại: GTX 1050 Ti 4GB

## Bảng trạng thái chi tiết

✅ Đã làm · 🔄 Đang làm / còn thiếu một phần · ⬜ Chưa làm

| Hạng mục | Trạng thái | Kết quả hiện tại | Còn thiếu |
|---|---|---|---|
| Website nền (React + Spring Boot + Cloudflare D1) | ✅ Đã làm | Có từ trước đồ án AI, giữ nguyên | Không thuộc phạm vi đồ án AI |
| Dịch vụ AI FastAPI + MySQL riêng `hanmate_ai` | ✅ Đã làm | Chạy độc lập, không thay thế D1; schema ở `ai/project/data/sql/` | — |
| Chat văn bản (Qwen2.5-0.5B-Instruct + adapter Mô hình B, GPU bắt buộc) | ✅ Đã làm | Hội thoại nhiều lượt, lưu lịch sử vào MySQL; trả lời **streaming qua SSE** (hiện chữ dần, giọng đọc bắt đầu ngay khi câu tiếng Trung đầu tiên xong); câu khớp Câu trả lời huấn luyện do admin thêm được trả ngay mẫu chuẩn trước khi gọi mô hình | Chất lượng câu tự do vẫn phụ thuộc mô hình nhỏ |
| Định dạng trả lời 3 dòng (Hán / Pinyin / Tiếng Việt) | ✅ Đã làm | Backend kiểm tra, sinh lại 1 lần nếu sai format; frontend tách dòng hiển thị và ẩn/hiện pinyin, tiếng Việt độc lập | Độ đúng pinyin/dịch vẫn phải rà soát thủ công |
| Sửa lỗi trắng màn hình khi gửi tin nhắn (Enter) | ✅ Đã làm | Đã sửa crash null khi render tin nhắn người dùng, build + Docker đã cập nhật | — |
| Hội thoại đóng vai theo 6 tình huống du lịch | ✅ Đã làm | Kịch bản sân bay, khách sạn, nhà hàng, mua sắm, hỏi đường, phương tiện; câu chào/mở đầu tình huống soạn sẵn trong `app/services/llm/scenarios.py`; 8 nhóm câu hỏi quen thuộc (lấy vé, cổng lên máy bay, hành lý, nhà vệ sinh, thực đơn, thanh toán, trả phòng, nhận phòng) trả lời bằng mẫu chuẩn; lượt đóng vai không bị chặn bởi fallback thiếu căn cứ | Chất lượng các lượt tự do vẫn phụ thuộc mô hình nhỏ; fallback trong vai là câu xin nhắc lại |
| Chuẩn hóa cách xưng hô (tên/xưng hô) | 🔄 Đang làm | Có preference lưu DB | Tên lưu còn dính cụm mô tả (“Hải đẹp trai đây”); cần chỉ giữ tên ngắn khi lưu |
| Hội thoại giọng nói ASR→LLM→TTS | ✅ Đã làm (demo) | Whisper Base nhận dạng tiếng Trung; giọng Mandarin phát bằng Kokoro PyTorch + misaki-zh (**đúng thanh điệu**) hoặc giọng đọc tích hợp của trình duyệt do người dùng tự chọn; model được nạp trước ở nền (startup/preload) nên lượt đầu không phải chờ nạp | Chưa benchmark CER/WER và chất lượng TTS; ASR không phải chấm phát âm |
| RAG tri thức theo từ khóa + citations | ✅ Đã làm (baseline) | Kho hiện có **6 tài liệu v2** (116 mẫu train gom theo chủ đề, đã nhập từ tab Bộ dữ liệu, bản v1 trùng đã xóa); chỉ tài liệu `active` thuộc tập train được truy xuất, kèm trích dẫn | ⬜ Chưa embedding/vector search (FAISS), chưa đo retrieval recall/precision |
| Trang quản trị Tài liệu AI | ✅ Đã làm | Quản lý tài liệu tri thức, ca kiểm thử, chỉ dẫn runtime (**sửa được**), **Câu trả lời huấn luyện** (thêm/sửa/xóa), từ hạn chế, giọng TTS, tab **Nhập CSV**, tab **Bộ dữ liệu** (xem/sửa/thêm/xóa từng mẫu, phân trang 20/trang, tìm kiếm) và **nhập điểm rubric bằng tay** ngay trong khối Kiểm thử mô hình | ⬜ Chạy ca kiểm thử chưa lưu lịch sử chạy |
| Thẻ “Kiểm thử mô hình” trên admin | ✅ Đã làm | Thanh ngang Dataset/Mô hình A/Mô hình B ngay dưới hàng tab ở Tổng quan + bảng so sánh tự động `baseline` vs `model-b` và chi tiết từng câu (đáp án kỳ vọng, hai đáp án, điểm tự động, ô nhập điểm tay lưu vào DB) qua `/api/v1/admin/evaluation-results` | Sau mỗi đợt train/đánh giá mới cần chạy lại script đánh giá để cập nhật số |
| Pipeline dữ liệu (chuẩn hóa, loại trùng, chia tập) | ✅ Đã làm | `app/dataset/pipeline.py`: Unicode NFC, kiểm tra nguồn/license, chia theo `split_group` chống rò rỉ, tự áp dụng migration SQL khi khởi động; nhận dữ liệu CSV/Excel qua cả script (`scripts/import_csv_dataset.py`) lẫn nút nhập trên admin (mẫu: `data/csv/templates/data_mau.csv`) | — |
| Dataset v1 tự biên soạn | ✅ Đã làm | 66 mẫu, 6 chủ đề, 7 nhóm tác vụ; nguồn/license `project-original-for-thesis` | Tập test mới 17 mẫu, thiếu nhóm “tạo câu/hội thoại” |
| Dataset v2 mở rộng Tatoeba | ✅ Đã làm | Thêm 78 mẫu Tatoeba Trung–Việt (bắc cầu qua tiếng Anh) vào train → 144 mẫu; train 116 / validation 11 / test 17 | 🔄 Chưa rà soát tay pinyin tự sinh và bản dịch cầu nối của 78 mẫu |
| Mở rộng tập test lên 40–60 câu có kiểm duyệt | ⬜ Chưa làm | Mới có đề xuất | Soạn/kiểm duyệt câu test khóa cứng trước mọi đợt train tiếp theo |
| Corpus tiếng Trung lớn cho Mô hình A (~1.855 câu Tatoeba) | ⬜ Chưa làm | Mới lọc đếm ứng viên | Triển khai file corpus zh-only riêng cho Mô hình A |
| Rubric đánh giá v1 | ✅ Đã làm (tạm chốt) | 7 tiêu chí thang 0–2 ở `data/evaluation/rubric_v1.json` | Chờ giảng viên nhận xét rồi chốt chính thức |
| Mô hình A — Transformer decoder-only từ đầu | ✅ Đã làm | Char-tokenizer + GPT nhỏ 845.440 tham số; train GPU, có log/checkpoint/result. v2: validation perplexity **29,41** (v1 tốt nhất 52,9) | Sinh văn bản vẫn yếu do dữ liệu nhỏ; cần corpus lớn hơn |
| Mô hình B — Qwen2.5-0.5B + LoRA | ✅ Đã làm | LoRA r=8, trainable 0,88%, 10 epoch; loss trung bình 0,455; peak GPU 2.496MB; adapter tại `models/model_b/v1/` **đang được nối vào dịch vụ chat trong Docker** (`AI_SERVE_MODEL_B=1`, adapter lỗi tự quay lại model gốc) | Ngữ nghĩa/pinyin vẫn còn lỗi ở một số câu mở; chất lượng phụ thuộc độ sạch của dữ liệu train |
| Đánh giá so sánh A / B / baseline bằng rubric | 🔄 Đang làm | Đã chạy cả 3 trên cùng 17 câu test (`data/evaluation/`, SUMMARY.md): format 100% cả hai bản chat; semantic proxy B 0,529 > baseline 0,353; scope B 0,667 < baseline 2,0 (adapter hay cố trả lời câu thiếu căn cứ); A: test perplexity 75,25 + sinh tiếp nối còn yếu. Đã có công cụ nhập 6 tiêu chí chấm tay trên admin (lưu vào DB) | Chưa có đợt chấm tay chính thức nào được nhập; chờ người/giảng viên chấm trên admin |
| Docker (AI + frontend) | ✅ Đã làm | Đã build lại image, container healthy, GPU nhận đúng trong container; AI qua proxy `/ai`, backend qua `/api` | Máy này `docker compose build` lỗi bake với đường dẫn Windows — dùng `docker build` trực tiếp (mục Cách chạy) |
| Kiểm thử tự động | ✅ Đã làm | Backend 137 unit tests OK (chạy lại toàn bộ tại thời điểm cập nhật này); frontend build + lint exit 0 | Cần chạy lại sau mỗi thay đổi lớn |
| Báo cáo đồ án 3 chương + slide/demo | ⬜ Chưa làm | Mới có báo cáo tiến độ (.docx) và tài liệu kỹ thuật trong `ai/` | Chương 1 Tổng quan · Chương 2 Phương pháp/Dữ liệu/Mô hình · Chương 3 Thực nghiệm/Đánh giá/Kết luận |
| Bảo mật cho production | ⬜ Chưa làm | Đang ở mức local: AI bind `127.0.0.1`, chưa expose ra mạng | Ngoài phạm vi demo đồ án; chỉ làm nếu triển khai thật |

## Kết quả thực nghiệm hiện tại (để viết báo cáo)

| | Mô hình A (v2) | Mô hình B |
|---|---|---|
| Kiến trúc | Transformer decoder-only tự viết, char tokenizer (vocab 343) | Qwen2.5-0.5B-Instruct đóng băng + LoRA r=8 |
| Tham số trainable | 845.440 (toàn bộ) | 4.399.104 (0,88%) |
| Dữ liệu train | 116 mẫu (text tiếng Trung) | 116 mẫu instruction 3 dòng |
| Chỉ số chính | Validation perplexity **29,41** | Loss trung bình quá trình train **0,455** (10 epoch); đúng định dạng test **94,1%** |
| Tài nguyên | Train 24 epoch trên GTX 1050 Ti | Peak 2.496MB/4GB, ~423 giây (đợt train 10 epoch) |

Lưu ý trung thực: hai chỉ số trên đo hai thứ khác nhau (A: perplexity trên văn bản tiếng Trung, B: tỉ lệ đúng định dạng) nên chưa thể kết luận mô hình nào “tốt hơn” — việc chấm cùng rubric trên cùng tập test là phần còn thiếu ở bảng trên.

## Kiến trúc tóm tắt

```text
Website (localhost:5174)
  ├── Spring Boot → Database Worker → Cloudflare D1   (giữ nguyên, không đổi)
  └── AIExperience --(proxy /ai)--> FastAPI (127.0.0.1:8000)
        ├── Qwen2.5-0.5B-Instruct + LoRA (Mô hình B)  chat văn bản streaming
        ├── Whisper Base            ASR tiếng Trung
        ├── Kokoro PyTorch (misaki-zh)  TTS Mandarin đúng thanh điệu, hoặc giọng trình duyệt
        └── MySQL hanmate_ai        hội thoại, kho tri thức, ca kiểm thử, giọng TTS
```

Nguyên tắc: không gọi API AI bên thứ ba cho chức năng cốt lõi; không lưu audio nhị phân trong MySQL; mọi dữ liệu phải có nguồn/license và tách train/validation/test độc lập. Chi tiết vận hành giọng nói, endpoint và giới hạn local xem hướng dẫn chạy ở `ai/project/runpy.md`.

## Cách chạy và kiểm thử

**Docker (khuyến nghị trên máy này).** Từ gốc repo `hanmate`, đảm bảo `.env` có đủ biến (tham khảo `.env.example`, không commit giá trị thật):

```powershell
# Build trực tiếp (docker compose build lỗi bake trên Windows/Compose 5.6.1 ở máy này)
docker build -t hanmate-ai:latest -f ai/project/Dockerfile ai/project
docker build -t hanmate-frontend:latest --build-arg VITE_API_BASE_URL=/api --build-arg VITE_AI_API_BASE_URL=/ai --build-arg VITE_GOOGLE_CLIENT_ID=<theo .env> -f frontend/Dockerfile frontend
docker compose up -d --force-recreate ai frontend
docker compose ps
```

Chạy bằng PowerShell hoặc đặt `MSYS_NO_PATHCONV=1` trong Git Bash, nếu không `/api` bị chuyển thành đường dẫn Windows gây lỗi “Failed to fetch” khi đăng nhập.

**Kiểm tra nhanh:** mở http://localhost:5174 (dùng `localhost`, không dùng `127.0.0.1` vì backend chỉ cho phép origin này), đăng nhập ADMIN → **Tài liệu AI → Tổng quan** để xem 3 thẻ dataset/Mô hình A/Mô hình B. Hoặc gọi trực tiếp `http://127.0.0.1:8000/api/health` và `/api/gpu` (cần `cuda_available: true`).

**Chạy local không Docker:** xem `../project/runpy.md` (tạo venv, MySQL80 cổng 3306, `scripts/setup_mysql.py`, uvicorn cổng 8000). Lưu ý dữ liệu nhập qua giao diện khi chạy Docker nằm ở MySQL trong container, còn chạy local nằm ở MySQL80 — hai nơi không dùng chung.

**Test tự động:**

```powershell
cd ai\project
.\.venv\Scripts\python.exe -m unittest discover -s tests   # 137 tests
cd ..\..\frontend
npm run build; npm run lint
```

**Tái lập dataset/train:** các lệnh cụ thể ở `Tien_do_thuc_hien.md` mục cuối.

## Việc tiếp theo theo thứ tự ưu tiên

1. Chấm tay rubric trên admin cho 17 câu test × 2 mô hình (baseline, Mô hình B) — công cụ nhập điểm đã có sẵn trong khối Kiểm thử mô hình.
2. Rà soát 78 mẫu Tatoeba (pinyin, bản dịch), sửa/bỏ mẫu lỗi ngay trên tab Bộ dữ liệu; mở rộng tập test lên 40–60 câu có kiểm duyệt, gồm nhóm tạo câu.
3. Viết báo cáo 3 chương + kịch bản demo từ số liệu đã đo (perplexity, format, semantic proxy, điểm chấm tay).
4. Chuẩn hóa lưu tên/xưng hô (bỏ cụm mô tả khỏi `display_name`).
5. Sau khi giảng viên chốt: nhập dữ liệu thật qua CSV (tab Nhập CSV trên admin hoặc script), train lại A/B — có thể trên Colab bằng notebook sẵn ở `ai/project/colab/train_hanmate_colab.ipynb` rồi lấy adapter về build lại Docker; tùy thời gian: corpus zh-only lớn hơn cho Mô hình A, RAG embedding, benchmark CER/WER.

## Tài liệu trong thư mục `ai/doc`

| File | Vai trò |
|---|---|
| `README.md` (file này) | Nguồn sự thật duy nhất về trạng thái, cách chạy, kết quả hiện tại |
| `Tien_do_thuc_hien.md` | Nhật ký thực hiện tuần 5–7: dataset, Mô hình A/B, số liệu chi tiết |
| `archive/` | Tài liệu kế hoạch/sổ tay cũ (kế hoạch triển khai, sổ tay 2.126 dòng, so sánh demo, trao đổi giảng viên, fix_error) — giữ để đối chiếu lịch sử, nội dung có thể không còn khớp tiến độ hiện tại; nguồn ưu tiên là README này |
| `*.docx` | Đề cương và báo cáo tiến độ nộp — **không sửa** trừ khi làm báo cáo chính thức |
