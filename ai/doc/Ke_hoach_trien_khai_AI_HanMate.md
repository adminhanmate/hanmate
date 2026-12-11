# Kế hoạch triển khai AI HanMate — AI local với MySQL

> **Trạng thái:** Kế hoạch triển khai đề xuất, cần xác nhận cấu hình mô hình và tài nguyên trước khi huấn luyện.  
> **Phạm vi:** Gia sư tiếng Trung du lịch, hỏi đáp và sửa câu, hội thoại theo tình huống, nhận dạng giọng nói từng từ/cụm từ, RAG, đánh giá hai hướng mô hình và tích hợp vào website HanMate hiện có.
> **Ưu tiên:** Dịch vụ AI và dữ liệu AI chạy local trước bằng MySQL 8.0; backend website tiếp tục dùng Cloudflare D1/Worker như hiện tại.  
> **Ranh giới:** Không migrate hoặc import database nghiệp vụ website vào MySQL. Không triển khai AI local lên production và không gọi API AI bên thứ ba cho chức năng AI cốt lõi.

## 1. Tóm tắt phương án

Giữ nguyên backend website, Database Worker và D1. Chạy riêng dịch vụ AI FastAPI trên máy phát triển và dùng MySQL local `hanmate_ai` để lưu metadata kho tri thức, chunks và lịch sử AI thử nghiệm. Không sao chép users/courses/exams từ D1 sang MySQL và không dùng MySQL này làm database website. MySQL Workbench là client quản trị; MySQL Server 8.0 chạy cục bộ ở `127.0.0.1:3306`. AI local hiện chỉ dành cho phát triển/demo trên máy có dịch vụ này; backend Cloudflare không thể tự truy cập service chỉ bind localhost.

| Thành phần | Phương án triển khai |
|---|---|
| Giao diện | React 19 + Vite; thêm feature chat vào dashboard học viên, không viết lại website. |
| Backend website | Java + Spring Boot và Database Worker/D1 hiện có; giữ nguyên, không migrate trong phạm vi đồ án AI local. |
| Cơ sở dữ liệu website | Cloudflare D1 qua Worker như cấu hình hiện tại; không đổi schema hoặc dữ liệu. |
| Dịch vụ AI | Python 3.11 + FastAPI, chỉ chạy local trước; không expose trực tiếp ra Internet. |
| Cơ sở dữ liệu AI | MySQL Server 8.0 local, schema riêng `hanmate_ai`; MySQL Workbench dùng để quản trị. |
| Truy xuất vector | FAISS local nếu cần embedding/vector search; MySQL lưu văn bản và metadata. |
| Tệp/media | Checkpoint, index FAISS và audio tạm lưu trên local filesystem; không lưu audio nhị phân vào MySQL. |
| Tích hợp | AI service được kiểm thử độc lập trên localhost; không cấu hình backend Cloudflare truy cập máy phát triển. |

### Mục tiêu triển khai local đầu tiên

MySQL Server `MySQL80` đang chạy trên máy phát triển và lắng nghe cổng `3306`; dịch vụ MySQL của XAMPP dùng cổng `3307`. AI dùng `MySQL80` trên `127.0.0.1:3306`, không dùng database PostgreSQL trong Compose và không đụng D1.

- Database riêng: `hanmate_ai`, charset `utf8mb4`; tài khoản ứng dụng `hanmate_ai` chỉ có quyền CRUD trong schema này.
- Dùng `ai/project/scripts/setup_mysql.py` để đọc mật khẩu AI từ `.env`, hỏi thông tin admin an toàn, rồi tạo database/tài khoản/schema. SQL Workbench không tự đọc `.env`.
- Đặt `AI_DB_HOST`, `AI_DB_PORT`, `AI_DB_NAME`, `AI_DB_USER`, `AI_DB_PASSWORD` trong `.env` bị Git ignore; không ghi mật khẩu thật vào tài liệu hoặc Git.
- FastAPI chạy tại `127.0.0.1:8000`; endpoint `/api/health/database` xác nhận kết nối MySQL.
- Không import backup D1, users, courses, lessons, materials hoặc exams vào `hanmate_ai`.
- MySQL do Windows service quản lý; không dùng `docker compose down` để dừng MySQL và không khởi động thêm server container trên cùng cổng.

**Trạng thái hiện tại:** Có hai MySQL Server service trên máy; `MySQL80` dùng cổng `3306`, XAMPP MySQL dùng `3307`. Schema AI chưa được tạo/xác minh bằng credential quản trị; backend website vẫn giữ nguyên Cloudflare D1/Worker.

### Quyết định và giả định cần giữ nhất quán

1. D1/Worker tiếp tục là database nghiệp vụ website; `hanmate_ai` là MySQL local riêng cho AI, không có foreign key tới bảng users trong D1.
2. FastAPI local là thành phần duy nhất dùng tài khoản MySQL AI; không gửi thông tin DB từ frontend/backend public. Dùng FAISS local cho vector search nếu cần, không gọi embedding/vector API bên ngoài.
3. AI local chỉ dùng để phát triển/demo; không cấu hình backend Cloudflare production trỏ về máy cá nhân.
4. Chọn model, tokenizer, ASR/TTS và cấu hình fine-tune sau khi kiểm tra giấy phép, hỗ trợ tiếng Trung, bộ nhớ và thời gian chạy. Không xem tên model nào là quyết định sẵn khi tài liệu nguồn chưa chốt.
5. Hội thoại giọng nói là xử lý theo lượt: ASR nhận dạng transcript; hệ thống so transcript với từ/cụm từ mục tiêu để xác nhận khớp hay không. ASR không được mô tả là chấm điểm thanh điệu hay phát âm chi tiết.
6. “AI học theo từng từ” được hiểu là mô hình ASR học dữ liệu âm thanh gắn nhãn từng từ/cụm từ, không có nghĩa mỗi từ là một lịch sử hội thoại hoặc dữ liệu văn bản tự động thay đổi mô hình.

## 2. Căn cứ và hiện trạng repository

- [So_tay_trien_khai_do_an_AI_HanMate.md](./So_tay_trien_khai_do_an_AI_HanMate.md), [Bao_cao_do_an_TNR13.docx](./Bao_cao_do_an_TNR13.docx) và [DTC235200239_Hoàng_Văn_Hải.docx](./DTC235200239_Hoàng_Văn_Hải.docx) mô tả phạm vi đồ án, dữ liệu, hai hướng mô hình, RAG, voice, rubric và kế hoạch 10 tuần.
- [README.md](../../README.md) có thiết kế website và database, nhưng một số phần là đề xuất hoặc chưa đồng nhất với code đang chạy.
- [docker-compose.yml](../../docker-compose.yml) hiện khởi chạy `database-worker`, Spring Boot và frontend. Worker được cấu hình với D1; backend dùng `DatabaseWorkerClient`.
- Code Spring Boot được Docker Compose build từ `backend/backend`; cần coi đây là đường dẫn triển khai hiện hành và đối chiếu thư mục `backend/src` trước khi sửa để tránh thay nhầm bản mã.
- [frontend/src/features/dashboard/user/UserDashboardContent.jsx](../../frontend/src/features/dashboard/user/UserDashboardContent.jsx) đã có tab AI nhưng hiện chỉ hiển thị trạng thái “đang phát triển”; [frontend/src/ARCHITECTURE.md](../../frontend/src/ARCHITECTURE.md) yêu cầu feature mới tự sở hữu API, hooks và UI.
- [ai/project/app/main.py](../project/app/main.py) mới có FastAPI health/GPU endpoints; đây là điểm bắt đầu cho API AI, chưa phải chatbot hoàn chỉnh.
- `workers/database-worker/migrations` và D1 là nguồn dữ liệu nghiệp vụ hiện tại; không import vào MySQL AI và không thay đổi chúng trong phạm vi này.

**Phạm vi không bao gồm:** xây lại website; thanh toán/Freemium; thay đổi quy trình đăng nhập không liên quan; xóa dữ liệu hoặc ngừng database cũ trước khi migration và rollback được nghiệm thu.

## 3. Kiến trúc đích

```text
Trình duyệt React
    │ HTTPS + JWT hiện có
    ▼
Spring Boot
    └── Website API/data hiện tại ─────────► Database Worker ─► Cloudflare D1

FastAPI AI độc lập (127.0.0.1:8000; kiểm thử local)
    └── MySQL local (127.0.0.1:3306; database hanmate_ai)
```

**Baseline local đã triển khai:** FastAPI có health checks, CRUD hội thoại, text inference với Qwen2.5-0.5B-Instruct, ASR với Whisper Base và voice-turn end-to-end. Frontend local gọi FastAPI trực tiếp; MySQL `hanmate_ai` lưu hội thoại/lượt chat, không lưu audio. Đã có truy xuất RAG baseline theo từ khóa trên tài liệu active/train, kèm citations; admin có CRUD tài liệu AI, ca kiểm thử và quản lý model TTS Kokoro ONNX/speaker Mandarin nam-nữ. Weights TTS không được đóng gói sẵn; admin cần tải model/voice pack có nguồn và license rõ ràng, nghe thử và đánh giá tiếng Trung, độ trễ, tài nguyên theo đề cương trước khi kích hoạt. Smoke test chỉ xác nhận luồng kỹ thuật, không phải benchmark độ chính xác. Chưa có dataset được kiểm duyệt, fine-tuning, vector search, CER/WER hoặc xác thực/ownership cho API hội thoại. FastAPI và MySQL chỉ chạy trên máy phát triển. Backend Cloudflare production không thể truy cập `127.0.0.1` của máy cá nhân; tích hợp AI lên production là giai đoạn khác, cần hạ tầng và duyệt riêng.

### Ranh giới luồng hiện tại

- Spring Boot, JWT, Database Worker và D1 giữ nguyên; frontend AI local gọi FastAPI trực tiếp, chưa proxy qua website backend.
- FastAPI local kiểm tra độc lập và dùng tài khoản MySQL AI riêng; health endpoint không tự tạo database/schema.
- Hội thoại text, tình huống/random, voice-turn và truy xuất từ khóa/citations hoạt động trong demo local. Embedding/vector search, benchmark, ownership, xác thực cho API hội thoại và production integration chưa triển khai.

## 4. Thiết kế database

### 4.1 Ranh giới database nghiệp vụ và AI

- Không chuyển D1 sang MySQL. Backend website, Database Worker, đăng nhập, khóa học, tài liệu và bài thi tiếp tục dùng cấu hình hiện tại.
- MySQL `hanmate_ai` chỉ lưu hội thoại/dữ liệu tri thức được tạo riêng cho đồ án. `external_user_id` là chuỗi tham chiếu tùy chọn, không phải foreign key tới D1.
- Không import backup website vào MySQL AI, không dual-write và không thay đổi production.
- MySQL Workbench là client; dùng MySQL Server 8.0 service `MySQL80` trên `127.0.0.1:3306`. XAMPP MySQL trên `3307` không phải instance đích.
- Tài khoản AI chỉ có quyền CRUD trong `hanmate_ai`; DDL/schema chạy riêng bằng tài khoản quản trị qua Workbench.

### 4.2 Bảng AI đề xuất

Schema MySQL nằm trong `ai/project/sql/001_ai_schema.sql`; có thể chạy lại an toàn bằng `CREATE TABLE IF NOT EXISTS`.

| Bảng | Cột/quan hệ chính | Mục đích |
|---|---|---|
| `ai_conversations` | `id`, `external_user_id`, `title`, `mode`, `scenario`, `status`, timestamps | Phiên chat/đóng vai local; không FK sang users D1. |
| `ai_messages` | `id`, `conversation_id`, `sequence_no`, `role`, `task_type`, `content LONGTEXT`, `citations JSON`, `metadata JSON` | Lịch sử user/assistant và nguồn trích dẫn; unique `(conversation_id, sequence_no)`. |
| `ai_practice_items` | `id`, `topic`, `text_zh`, `pinyin`, `text_vi`, `difficulty`, `source`, `license`, `status`, `version` | Từ/cụm từ mục tiêu dùng trong bài luyện giọng theo tình huống; không lưu audio nhị phân. |
| `ai_practice_attempts` | `id`, `conversation_id`, `practice_item_id`, `recognized_text`, `match_result`, `model_name`, `latency_ms`, `created_at` | Bản ghi kết quả nhận dạng/khớp mục tiêu; audio tạm được xóa theo retention. |
| `ai_knowledge_documents` | `id`, `source_name`, `source_uri`, `license`, `topic`, `language`, `content_hash`, `version`, `status`, `created_at` | Theo dõi nguồn, quyền sử dụng và phiên bản dữ liệu RAG. Không ingest tài liệu không rõ quyền. |
| `ai_knowledge_chunks` | `id`, `document_id`, `chunk_no`, `content LONGTEXT`, `token_count`, `metadata JSON` | Chunks local, FK tới document; lưu vector index bằng FAISS riêng nếu cần. |

**Ràng buộc:** các bảng AI không FK tới users D1; khi có API hội thoại cần xác thực/ownership trước khi public. Xóa mềm hội thoại; lưu retention và giới hạn độ dài; không đưa đáp án kiểm thử vào kho tri thức huấn luyện; không lưu audio nhị phân trong MySQL. Nếu dùng FAISS, giữ mapping chunk ID ↔ vector ID và version model/index để có thể re-index.

### 4.3 Migration application code

- Không thay `DatabaseWorkerClient`, Spring Boot datasource hoặc migrations của website.
- FastAPI đọc `AI_DB_HOST`, `AI_DB_PORT`, `AI_DB_NAME`, `AI_DB_USER`, `AI_DB_PASSWORD` từ `.env`; credentials chỉ cấp cho process AI local.
- `/api/health/database` chạy `SELECT 1`; service health không tự tạo database hoặc schema.
- Chạy `python scripts/setup_mysql.py` một lần để khởi tạo database/tài khoản/schema. FastAPI không tự tạo account/database lúc khởi động.
- MySQL 8.0 lưu nội dung/metadata; dùng FAISS local nếu đồ án cần vector similarity. Không dùng `pgvector` hoặc giả định backend website đã tích hợp AI.

## 5. API và dữ liệu trao đổi

Backend website/D1 và API nghiệp vụ hiện tại không thay đổi. Trong giai đoạn này, kiểm thử AI trực tiếp qua FastAPI local; kết nối Spring Boot/Cloudflare tới AI local không thuộc phạm vi triển khai.

### 5.1 Backend website hiện tại

Giữ nguyên API, JWT, D1 và Database Worker. Không thêm endpoint hoặc thay đổi cấu hình Spring Boot trong local-first AI setup.

### 5.2 API AI service local

- `GET /api/health`: health tổng quát của FastAPI.
- `GET /api/health/database`: kiểm tra kết nối tới MySQL AI bằng `SELECT 1`; không trả credential.
- `GET /api/health/models`: model IDs, trạng thái load và thiết bị inference.
- `POST /api/v1/conversations`: tạo hội thoại local.
- `GET /api/v1/conversations`: liệt kê hội thoại local theo trang.
- `GET /api/v1/conversations/{id}`: lấy hội thoại và lịch sử tin nhắn.
- `POST /api/v1/conversations/{id}/start`: sinh câu mở đầu cho lượt luyện tập.
- `POST /api/v1/conversations/{id}/turns`: sinh và lưu lượt chat văn bản.
- `POST /api/v1/conversations/{id}/voice-turn`: nhận audio và optional `target_text`, ASR tạo transcript, so transcript với mục tiêu, sinh câu trả lời và lưu kết quả; giới hạn 10 MB/30 giây.
- `POST /api/v1/conversations/{id}/messages`: endpoint legacy chỉ lưu tin nhắn, không gọi model.
- API hội thoại hiện chưa có xác thực, chỉ dùng local; không expose endpoint hoặc trỏ backend Cloudflare vào máy cá nhân.

## 6. Pipeline dữ liệu, RAG và mô hình

### 6.1 Dữ liệu

Có ba nhóm dữ liệu khác nhau, không được gộp thành một tập không phân loại:

1. **Dữ liệu ASR âm thanh:** file âm thanh hoặc đường dẫn file, transcript tiếng Trung tham chiếu, pinyin (nếu cần), speaker/giọng, điều kiện thu âm, chủ đề và split. Dữ liệu này dùng để huấn luyện hoặc benchmark nhận dạng giọng nói.
2. **Dữ liệu luyện từ/cụm từ:** danh sách từ/cụm từ du lịch, giản thể, pinyin, nghĩa tiếng Việt, chủ đề và phiên bản câu hỏi; dữ liệu chủ yếu là text.
3. **Dữ liệu hội thoại/RAG:** mẫu câu, cấu trúc ngữ pháp, câu đúng/sai, câu sửa, hỏi đáp, ví dụ và tài liệu du lịch có nguồn. Dữ liệu này dùng cho mô hình hội thoại hoặc kho tra cứu.

Với từng mẫu, lưu manifest gồm định danh, tác giả/chủ sở hữu, URL/nguồn, license, ngày thu thập/tải, phiên bản, ngôn ngữ, chủ đề, người phê duyệt, phân chia tập và điều kiện sử dụng. Khởi tạo source license gate trước khi tải, ingest, fine-tune hoặc phân phối.

Chuẩn hóa Unicode tiếng Trung, giản thể/phồn thể, dấu câu và transcript theo chính sách rõ ràng. Loại dữ liệu trùng, gần trùng, rỗng, encoding sai, transcript mâu thuẫn và PII. Chia train/validation/test theo nguồn/chủ đề trước khi tạo biến thể để giảm leakage. Khóa test set; không nạp test set vào training, prompt tuning hoặc kho RAG đánh giá.

Ví dụ manifest cho một bài luyện từ:

```json
{
  "id": "transport-ticket-001",
  "audio_uri": "data/asr/train/transport-ticket-001.wav",
  "text_zh": "买票",
  "pinyin": "mǎi piào",
  "text_vi": "Mua vé",
  "topic": "transport",
  "source": "lab_recording",
  "license": "project-recording-consent",
  "speaker_id": "speaker-001",
  "split": "train"
}
```

### 6.1.1 Nguồn dữ liệu có thể khảo sát

Các nguồn dưới đây chỉ là nơi khảo sát; license và điều khoản của từng phiên bản/dataset phải được kiểm tra trước khi sử dụng. Ưu tiên nguồn có transcript chuẩn, phương pháp thu thập rõ và license cho phép nghiên cứu/phân phối trong phạm vi đồ án.

| Nguồn | Loại dữ liệu | Cách dùng |
|---|---|---|
| [Mozilla Common Voice](https://commonvoice.mozilla.org/) | Giọng nói cộng đồng và transcript | Benchmark/test ASR hoặc bổ sung giọng đa speaker; xem license và ngôn ngữ/phiên bản tải. |
| [THCHS-30 trên OpenSLR](https://www.openslr.org/18/) | Tiếng Trung đọc và transcript | Baseline ASR trong môi trường lab; kiểm tra license và cách trích dẫn. |
| [AISHELL-1 trên OpenSLR](https://www.openslr.org/33/) | Tiếng Trung phổ thông đọc và transcript | Đánh giá ASR, đa speaker và CER/WER; kiểm tra điều khoản AISHELL. |
| [AISHELL-3 trên OpenSLR](https://www.openslr.org/93/) | Giọng nói đa speaker tiếng Trung | Khảo sát đa giọng; không tự động xem là dữ liệu fine-tune phát âm. |
| [MagicData trên OpenSLR](https://www.openslr.org/68/) | Giọng nói tiếng Trung đọc | Bổ sung speaker/điều kiện thu âm; kiểm tra license của phiên bản tải. |
| Tự thu thập tại lớp/phòng lab | Từ/cụm từ du lịch theo danh sách đã duyệt | Tạo consent, mẫu ghi âm, noise level, thiết bị và transcript chuẩn; nguồn do nhóm sở hữu theo thỏa thuận. |
| Giảng viên/người biết tiếng Trung cung cấp | Hội thoại, câu đúng/sai, mục tiêu phát âm và rubric | Tự biên soạn, rà soát và ghi người biên soạn/người duyệt/phiên bản. |
| Tatoeba, Wiktionary, Hugging Face, OPUS | Text song ngữ, từ vựng, câu và hội thoại | Chỉ dùng sau khi kiểm tra license từng dataset; ưu tiên làm kho text/RAG, không giả định mọi câu phù hợp du lịch. |

Không sử dụng hàng loạt sách giáo khoa, truyện, phim, phụ đề, khóa học trả phí hoặc nội dung cá nhân khi chưa có quyền. Với dữ liệu thu thập tại lab, lưu consent và metadata, không lưu thông tin nhận dạng người nói không cần thiết. Không lưu test audio/text vào RAG hoặc training để tránh leakage.

### 6.2 RAG và kiểm soát phạm vi

- Ingest tài liệu đã phê duyệt → làm sạch → chia chunk theo ranh giới câu/đoạn → tạo embedding bằng model tự vận hành → lưu document/chunk/version.
- Truy xuất top-k bằng vector + filter chủ đề/ngôn ngữ; benchmark với truy xuất từ khóa/full-text. Ghi lại nguồn trích dẫn để đánh giá khả năng bám căn cứ.
- Áp ngưỡng relevance đã hiệu chỉnh bằng validation; nếu không đủ căn cứ, trả thông báo thiếu dữ liệu. Không bịa nguồn và không khẳng định thông tin ngoài phạm vi.
- System prompt quy định trợ lý tiếng Việt/Trung, phạm vi tiếng Trung du lịch, cấu trúc giải thích/sửa câu và cách từ chối. Không cho phép nội dung retrieved ghi đè quy tắc hệ thống.
- Đo riêng retrieval recall/precision hoặc hit rate trên tập câu hỏi có nguồn chuẩn; đánh giá câu trả lời theo rubric, không chỉ dựa vào điểm similarity.

### 6.3 Hai hướng mô hình cần so sánh

**Mô hình A — Transformer decoder-only tự huấn luyện**
- Chốt tokenizer/vocab và kích thước nhỏ theo tài nguyên thực tế; causal language modeling, lưu seed, config, log, loss và checkpoint.
- Báo cáo loss/perplexity theo cách tính nhất quán; không so sánh perplexity tuyệt đối với mô hình dùng tokenizer khác.
- Mục tiêu là thí nghiệm học thuật có thể tái lập; không mặc định đây là model tốt nhất để phục vụ ứng dụng.

**Mô hình B — pretrained fine-tune**
- Lập bảng model card, giấy phép, hỗ trợ tiếng Trung, bộ nhớ, license cho weights/tokenizer và điều kiện phân phối.
- Chạy inference thử trên phần cứng mục tiêu trước; chọn fine-tune phù hợp (LoRA/PEFT nếu khả thi), lưu adapter/config/checkpoint và hash phiên bản.
- Giữ nguyên test set độc lập; không đưa nội dung test vào training hoặc prompt templates.

Model serving dùng interface chung để đổi A/B bằng cấu hình, không tạo hai bản logic nghiệp vụ. Báo cáo model được chọn cho demo cùng lý do, giới hạn phần cứng, license và điểm yếu quan sát được.

### 6.4 ASR/TTS

- Chọn model pretrained tự vận hành sau khi thử tiếng Trung phổ thông, chất lượng transcript/giọng đọc, license, kích thước, latency và bộ nhớ.
- Chuẩn hóa âm thanh đầu vào (sample rate/channels/codec) theo model; kiểm tra file giả mạo, dung lượng, thời lượng và cleanup file tạm.
- Mỗi bài luyện giọng lưu `target_text`, `text_zh`, `pinyin` và nghĩa. Khi người học ghi âm: ASR tạo transcript; API chuẩn hóa và so transcript với mục tiêu; trả `recognized_text`, `match_result` và câu phản hồi nếu có.
- `match_result` chỉ mô tả khớp hoặc không khớp với từ/cụm từ mục tiêu. Không chấp nhận kết quả ASR là bằng chứng phát âm thanh điệu hoặc phát âm chi tiết đã đạt.
- Hội thoại theo lượt: ASR → transcript/so khớp mục tiêu → pipeline RAG/LLM text theo tình huống → TTS. Có fallback hiển thị transcript và câu trả lời text nếu TTS lỗi.
- Đo CER/WER với transcript tham chiếu; thêm tỷ lệ nhận diện đúng theo từng từ/cụm từ và chủ đề du lịch. Báo cáo latency riêng ASR, LLM, TTS và tổng end-to-end.

## 7. Tích hợp giao diện

Tạo feature độc lập theo cấu trúc frontend hiện tại:

```text
frontend/src/features/ai/
├── components/       # MessageList, Composer, SourceList, VoiceTurn, ScenarioPicker
├── hooks/            # quản lý gửi/nhận, loading, lỗi và hủy yêu cầu
├── services/         # ai.api.js gọi authFetch/authFetchForm
├── pages/            # AI learning page nếu cần route riêng
└── ai.config.js      # tác vụ và tình huống được hỗ trợ
```

- Thay panel “đang phát triển” trong dashboard bằng điểm vào feature; tôn trọng route guard và role hiện có.
- MVP text có danh sách hội thoại, luồng message, trạng thái gửi/đang trả lời/lỗi/thử lại, citations, nút xóa hội thoại và hướng dẫn bắt đầu.
- Bổ sung màn hình luyện từ/cụm từ: mục tiêu giản thể, pinyin, nghĩa tiếng Việt, nút nghe mẫu, nút ghi âm, transcript nhận dạng, trạng thái khớp/không khớp và nút đọc lại.
- Trong phần “hội thoại ngẫu nhiên”, chỉ chọn ngẫu nhiên một trong các tình huống du lịch đã duyệt; không biến thành chat ngoài miền du lịch.
- Cung cấp lựa chọn tác vụ: hỏi đáp, giải thích từ/ngữ pháp, sửa câu, tạo ví dụ/hội thoại. Với sửa câu, hiển thị câu gốc, bản đề xuất và giải thích.
- Voice theo lượt có record/stop, preview transcript, trạng thái xử lý, phát/dừng audio và fallback text; xin quyền microphone chỉ khi người dùng bắt đầu ghi âm.
- Thêm bản dịch UI cho `vi`, `zh`, `en`; accessibility bàn phím, nhãn cho microphone/player, responsive và trạng thái rỗng/loading/error.
- Không đưa URL/token AI service trực tiếp vào frontend. Gọi API qua `services/api/client.js`.

## 8. Các giai đoạn và task triển khai

### Giai đoạn 1 — Khảo sát, chốt ràng buộc, môi trường

- [x] **T001** Xác định ranh giới: backend website/D1 giữ nguyên; AI dùng database local độc lập, không import dữ liệu nghiệp vụ.
- [x] **T002** Xác định MySQL80 trên port `3306` là server AI đích; không dùng XAMPP MySQL trên `3307`.
- [ ] **T003** Kiểm tra model cards/license ASR/TTS/LLM/embedding, chọn shortlist và tạo benchmark nhỏ trên máy triển khai dự kiến.
- [ ] **T004** Viết schema JSONL/manifest dữ liệu, rubric và tập test độc lập; ghi rõ người chấm và hướng dẫn chấm.
- [ ] **T005** Thiết kế API public/internal, timeout, giới hạn request, authentication service-to-service và quy tắc lưu/xóa hội thoại/audio.

**Cổng hoàn thành:** MySQL local instance đúng cổng được xác nhận, database AI tách biệt với D1, credential không commit và dịch vụ AI chỉ bind localhost.

### Giai đoạn 2 — Dựng schema MySQL AI local

- [x] **T006** Xác nhận MySQL80 đang lắng nghe port `3306`; giữ nguyên service Cloudflare Worker và PostgreSQL Compose hiện có, không sử dụng chúng cho AI.
- [x] **T007** Chạy `ai/project/scripts/setup_mysql.py` để tạo database `hanmate_ai`, tài khoản app local least-privilege và schema từ biến mật khẩu `.env`.
- [x] **T008** Thêm cấu hình MySQL cho FastAPI bằng biến `AI_DB_*`, không lưu secret trong source; thêm endpoint database health.
- [x] **T009** Kiểm thử `SELECT 1` qua FastAPI và xác nhận lỗi cấu hình/kết nối trả health status 503 không lộ credential.
- [ ] **T010** Kiểm tra schema AI, charset `utf8mb4`, unique constraints, foreign keys và quyền tài khoản app bằng MySQL Workbench.
- [ ] **T011** Nạp dữ liệu tri thức được cấp phép vào database AI khi ingestion pipeline sẵn sàng; không import bảng người dùng/khóa học từ D1.
- [ ] **T012** Viết hướng dẫn MySQL Workbench, `.env`, chạy/dừng FastAPI và backup/restore database `hanmate_ai`.

**Cổng hoàn thành local:** MySQL AI schema được tạo, FastAPI health check xác nhận kết nối, dữ liệu website/D1 và backend hiện tại không bị thay đổi. AI model/RAG có thể được triển khai tiếp trên nền local này.

### Giai đoạn 3 — Dataset và thực nghiệm mô hình

- [ ] **T013** Tạo pipeline thu thập/manifest cho ba loại dữ liệu: âm thanh ASR, từ/cụm từ luyện, văn bản hội thoại/RAG. Lưu license gate, làm sạch, normalize, dedupe và phân loại dữ liệu.
- [ ] **T014** Tạo train/validation/test không leakage; chạy validator và xuất thống kê dataset/version.
- [ ] **T015** Cài đặt training script/config cho Transformer nhỏ; ghi seed, tokenizer, loss, thời gian, tài nguyên và checkpoint.
- [ ] **T016** Tải model pretrained đã duyệt license; chạy inference baseline và fine-tune theo tài nguyên khả dụng.
- [ ] **T017** Thiết lập runner đánh giá dùng chung: cùng prompts/decoding/test set/rubric cho A và B; lưu output thô, latency và điều kiện thực nghiệm.
- [ ] **T018** Chọn model phục vụ demo dựa trên chất lượng, grounding, latency, license và tài nguyên; ghi cả hạn chế nếu một hướng không đủ tốt.
- [ ] **T018A** Nếu fine-tune ASR được chọn: tạo tập âm thanh train/validation/test có transcript chuẩn, kiểm tra license/consent, đánh giá CER/WER và tỷ lệ nhận dạng đúng từng từ/cụm từ. Không gọi kết quả là điểm phát âm chi tiết.

**Cổng hoàn thành:** hai hướng có cấu hình/log/checkpoint khả dụng trong mức tài nguyên; nếu training từ đầu không đạt chất lượng ứng dụng thì vẫn báo cáo kết quả thực nghiệm, không che giấu hay gán nhãn là model production.

### Giai đoạn 4 — RAG, API AI và hội thoại

- [x] **T019** Tạo và chạy schema MySQL cho `ai_conversations`, `ai_messages`, `ai_knowledge_documents`, `ai_knowledge_chunks`; dùng FAISS local cho vector index nếu cần.
- [ ] **T020** Tạo package FastAPI cho settings, schemas, routes, services, repositories, model adapters, retrieval và health. (Phần API/model/repository/health đã có; retrieval/RAG còn thiếu.)
- [ ] **T021** Tạo ingestion CLI có license gate, chunking, embedding version, re-index và báo cáo lỗi.
- [ ] **T022** Xây retriever, ngưỡng thiếu căn cứ, citation mapping và policy từ chối ngoài phạm vi; đánh giá trên validation.
- [ ] **T023** Tạo AI orchestration cho QA/explain/correct/example/dialogue/practice; quản lý context hội thoại, giới hạn token và model timeout. (Hiện có chat tổng quát và role-play theo topic/random; các tác vụ học ngôn ngữ chuyên biệt và timeout cần hoàn thiện.)
- [ ] **T024** Tạo API nội bộ FastAPI, service authentication, schema/versioning và health checks; không expose endpoint inference trực tiếp ra public. (Local API/health đã có; service authentication/versioning còn thiếu.)
- [ ] **T025** Chưa thay đổi Spring Boot trong phạm vi local-first; hiện kiểm thử FastAPI trực tiếp trên localhost. Tích hợp backend production là giai đoạn sau.
- [ ] **T026** Kiểm thử prompt injection qua tài liệu retrieved, câu hỏi ngoài miền, dữ liệu không đủ và user cố đọc conversation của người khác.

**Cổng hoàn thành:** text endpoint trả được câu trả lời có căn cứ hoặc thông báo thiếu căn cứ/từ chối; nguồn trích dẫn truy ngược tới document/chunk hợp lệ.

### Giai đoạn 5 — UI chat và voice theo lượt

- [ ] **T027** Tạo `frontend/src/features/ai` và API module gọi backend qua `authFetch`; bổ sung nội dung dịch cho vi/zh/en. (Feature/API/UI local đã có; auth proxy chưa triển khai.)
- [ ] **T028** Tích hợp tab AI dashboard với trang/feature chat; triển khai conversation list, message composer, citations và loading/error/empty states. (Composer và trạng thái chat đã có; history list/citations chưa có.)
- [x] **T029** Thêm scenario templates sân bay, khách sạn, nhà hàng, mua sắm, hỏi đường và phương tiện; truyền persona/scenario tách khỏi system policy.
- [ ] **T030** Chọn và tích hợp ASR tiếng Trung self-host; thêm dữ liệu mục tiêu từ/cụm từ, đo CER/WER và tỷ lệ khớp mục tiêu, đồng thời ghi rõ giới hạn audio. (Whisper Base local và giới hạn audio đã có; benchmark CER/WER còn thiếu.)
- [ ] **T030A** Thêm API/UI cho bài luyện giọng: `target_text`, `pinyin`, `text_vi`, transcript nhận dạng, `match_result` và nút nghe lại câu mẫu.
- [ ] **T031** Chọn và tích hợp TTS self-host; xử lý phát audio, fallback text và cleanup temp files.
- [ ] **T032** Hoàn thiện `voice-turn` orchestration và UI record/review/transcript/answer/audio; kiểm thử trên trình duyệt và thiết bị mục tiêu. (API và luồng ghi âm/phản hồi đã có; review transcript trước gửi và browser/device QA còn thiếu.)
- [ ] **T033** Thêm giới hạn request theo user, timeout/cancel, quota và logging không chứa audio/token/nội dung nhạy cảm.

**Cổng hoàn thành:** user học viên đăng nhập được, dùng text chat; voice hội thoại chạy trọn lượt hoặc có fallback rõ ràng khi model/phần cứng không đáp ứng.

### Giai đoạn 6 — Nghiệm thu local và bàn giao

- [ ] **T034** Kiểm thử FastAPI/MySQL local, schema, ownership, retention và lỗi mạng; xác nhận backend D1/Worker không bị thay đổi.
- [ ] **T035** Chạy benchmark test set: rubric answer quality, grounding, refusal, latency/resource; CER/WER khi có transcript tham chiếu.
- [ ] **T036** Kiểm thử backup/restore MySQL local, AI model reload, AI service down, MySQL down, disk đầy, audio quá lớn và timeout.
- [ ] **T037** Thực hiện lại quy trình tạo database `hanmate_ai` sạch → chạy SQL setup/schema → xác nhận kết nối và schema.
- [ ] **T038** Ghi nhận kết quả và quyết định tiếp theo; không cutover production trong giai đoạn local-first.
- [ ] **T039** Bàn giao source, dataset manifest, quyền dữ liệu, model/license, config không chứa secret, log/checkpoint, rubric, test report và hướng dẫn chạy.
- [ ] **T040** Cập nhật README/deployment docs để hướng dẫn MySQL AI local và khẳng định backend website/D1 vẫn giữ nguyên.

## 9. Kế hoạch tiến độ tham khảo

Tài liệu gốc đề xuất 10 tuần (12/11/2026–21/01/2027). Bảng dưới ưu tiên dựng dịch vụ AI/MySQL local; backend website/D1 không nằm trong migration.

| Tuần | Trọng tâm | Kết quả kiểm chứng |
|---|---|---|
| 1 | Kết nối MySQL80 local, tạo database/tài khoản/schema AI và health check. | FastAPI kiểm tra `SELECT 1`; database AI tách biệt với D1. |
| 2 | Chuẩn hóa dữ liệu AI gồm text, mục tiêu luyện từ và dữ liệu âm thanh; manifest nguồn và ingestion pipeline local. | Dữ liệu có nguồn/license/consent, không nhập dữ liệu nghiệp vụ website. |
| 3 | Xây dựng model baseline và lựa chọn model theo license/tài nguyên. | Có benchmark ban đầu trên máy local. |
| 4 | Bổ sung retrieval local/FAISS, citations và API FastAPI. | Truy xuất nội dung có nguồn; backend Cloudflare không bị sửa. |
| 5 | Chuẩn hóa/chia train/validation/test cho text và âm thanh; kiểm tra model/license/tài nguyên. | Dataset có version, không leakage và kết quả thử model. |
| 6 | Huấn luyện Transformer nhỏ và benchmark pretrained/fine-tune. | Model A/B cùng log/config trong phạm vi tài nguyên. |
| 7 | Đánh giá A/B và xây RAG/index local. | Test report sơ bộ, retriever có citations. |
| 8 | FastAPI internal service, API Spring AI và UI text. | Chat văn bản chạy end-to-end local. |
| 9 | Tích hợp voice, bài luyện từ/cụm từ, CER/WER, security, latency và kiểm thử tích hợp. | Demo nhận dạng mục tiêu và danh sách giới hạn được kiểm chứng. |
| 10 | Backup/restore rehearsal, hoàn thiện báo cáo/tài liệu/demo. | Bản bàn giao chạy lại được trên máy local. |

Nếu thời gian/phần cứng thiếu, ưu tiên theo thứ tự: MySQL AI local + schema → chatbot text có RAG/grounding → đánh giá hai model → voice theo lượt. Không được bỏ qua test set độc lập, kiểm tra license, backup/restore hay xác thực/ownership. Chuyển AI lên production là giai đoạn sau, cần hạ tầng và kế hoạch riêng.

## 10. Kiểm thử và tiêu chí nghiệm thu

### Chức năng

- Hỏi đáp tiếng Việt/Trung; giải thích từ vựng/ngữ pháp; phân tích/sửa câu; tạo ví dụ/hội thoại trong miền du lịch.
- Có bài luyện từ/cụm từ theo tình huống, hiển thị text/pinyin/nghĩa; ghi âm và nhận transcript; so transcript với mục tiêu và báo khớp/không khớp.
- Scenario voice hoạt động theo lượt và lưu được ngữ cảnh cần thiết trong conversation.
- Trả citations khi có dữ liệu hỗ trợ; thông báo thiếu căn cứ và từ chối đúng khi ngoài miền.
- User không thể đọc/xóa hội thoại của tài khoản khác; API AI cần đăng nhập và quota.
- Lỗi ASR/TTS/LLM không làm mất message đã lưu; hiển thị fallback hữu ích.

### Chất lượng và thực nghiệm

- Mọi nguồn dataset có manifest và quyền sử dụng được ghi nhận; test set độc lập khỏi train/validation/RAG.
- Dữ liệu ASR là âm thanh kèm transcript/nhãn; dữ liệu hội thoại/RAG là text có nguồn. Các tập được version, chia train/validation/test và không leakage.
- Bài luyện từ chỉ tuyên bố “khớp/không khớp với mục tiêu” dựa trên ASR; không ghi nhãn “phát âm đúng/sai” nếu chưa có bộ dữ liệu và phương pháp đánh giá phát âm.
- Hai hướng model dùng cùng bộ câu hỏi, rubric và điều kiện sinh được kiểm soát; công bố tokenizer/config và điều kiện phần cứng.
- Rubric đánh giá riêng tính đúng ngữ pháp, đúng ngữ nghĩa, phù hợp bối cảnh, tự nhiên/hữu ích và bám nguồn.
- Báo cáo tỷ lệ trả lời có căn cứ, thiếu dữ liệu, từ chối ngoài miền; latency p50/p95 nếu đủ mẫu; model size và resource.
- Voice báo cáo CER/WER nếu có reference và latency theo từng công đoạn/toàn luồng; không tuyên bố chấm phát âm.

### Database và vận hành

- MySQL local `/api/health/database` trả healthy khi kết nối thành công; trả 503 rõ ràng khi chưa cấu hình hoặc server không sẵn sàng.
- Schema `hanmate_ai` dùng `utf8mb4`, foreign key và unique constraints; backup/restore local được kiểm thử.
- MySQL AI không phụ thuộc D1/Worker; backend website tiếp tục dùng D1 và không thay đổi auth/course/material/exam.
- Không có credential trong frontend/repository/log; AI API chỉ chạy local trong giai đoạn này.

Ngưỡng số cụ thể cho chất lượng/latency phải chốt ở giai đoạn 1 dựa trên phần cứng, rubric và baseline; không đặt con số đạt chuẩn tùy ý trước khi đo.

## 11. Rủi ro và cách xử lý

| Rủi ro | Ảnh hưởng | Giảm thiểu |
|---|---|---|
| Kết nối nhầm MySQL instance (MySQL80/XAMPP) | Schema được tạo trên server không dùng | Dùng MySQL80 port `3306`; kiểm tra host/port trong Workbench và `.env`. |
| MySQL AI lỗi hoặc chưa có schema | FastAPI không lưu/đọc dữ liệu AI | Health endpoint kiểm tra riêng; chạy setup/schema SQL trước; không ảnh hưởng database D1. |
| MySQL 8.0 không có vector index tương thích pgvector | RAG vector chưa khả dụng | Lưu chunks/metadata trong MySQL; dùng FAISS local nếu cần vector search. |
| Phần cứng yếu cho fine-tune/voice | Trễ tiến độ hoặc chất lượng thấp | Benchmark tuần 1; chọn model nhỏ/quantization phù hợp; ghi rõ giới hạn; ưu tiên text trước voice. |
| License dữ liệu/model không phù hợp | Không thể bàn giao/phân phối | Manifest nguồn và license gate trước ingestion/download; thay model/dataset khi không đạt. |
| Dataset không đại diện tình huống/một nhóm giọng nói | Đo ASR chủ quan hoặc thiên lệch | Tự thu thập có consent, bổ sung nguồn mở có license và ghi phân bố speaker/topic/device/noise. |
| Mô hình trả lời sai hoặc prompt injection | Thông tin học sai, vượt phạm vi | RAG citations, ngưỡng abstain, kiểm thử retrieval injection, rubric và hiển thị giới hạn. |
| Voice/audio có dữ liệu cá nhân | Rủi ro riêng tư và chi phí storage | Không lưu audio mặc định, file tạm có cleanup, retention/quota và consent rõ ràng. |

## 12. Requirement mapping

| Mã PI/nhóm | Phạm vi yêu cầu từ đề cương | Bằng chứng triển khai |
|---|---|---|
| PI 1.1 | Xác định bài toán, đầu vào/đầu ra và miền tiếng Trung du lịch | Phần 1, 3, 5, 7 và acceptance tests |
| PI 1.2 | Nguồn/quyền dữ liệu, yêu cầu chức năng/phi chức năng, tiền xử lý/chia tập | Phần 6.1, 8, 10 |
| PI 1.3 | Hai hướng mô hình, tokenizer, giả thiết/tài nguyên và ASR→LLM→TTS | Phần 1, 3, 6.3–6.4 |
| PI 1.4 | Rubric câu trả lời, grounding/refusal, latency/resource, CER/WER | Phần 6.3–6.4, 10 |
| PI 2.1 | Chọn kiến trúc/model dựa trên dữ liệu, giấy phép, bộ nhớ | Phần 1, 6.3–6.4, 8 |
| PI 2.2 | Pipeline dữ liệu, huấn luyện/fine-tune, log/checkpoint tái lập | Phần 6.1, 6.3, T013–T018 |
| PI 3.1 | Đánh giá trên tập test độc lập theo tác vụ/rubric | Phần 6.1, 10 |
| PI 3.2 | So sánh A/B trên cùng câu hỏi/điều kiện và phân tích giới hạn | Phần 6.3, T017–T018, 10 |
| PI 4.1 | Dịch vụ riêng, tích hợp website, text/voice, context/scenario | Phần 3, 5, 7, T019–T033 |
| PI 4.2 | Kiểm thử, vận hành, hoàn thiện và bàn giao | Phần 8–11, T034–T040 |

## 13. Tài liệu cần cập nhật sau khi được duyệt

- [README.md](../../README.md): ghi rõ backend Cloudflare hiện tại và AI/MySQL local riêng.
- [docker-compose.yml](../../docker-compose.yml), `backend/backend/` và `workers/database-worker/`: giữ nguyên; không đổi schema hoặc luồng nghiệp vụ website.
- `ai/project/requirements.txt`, `ai/project/app/` và `ai/project/sql/`: connector, health check, schema MySQL local và các module AI.
- `frontend/src/features/ai/`, dashboard, locales và API tests.
- `.env.example`: ghi biến `AI_DB_*` và placeholder; không đưa giá trị secret vào docs hay Git.

### Nguồn đã đọc

- `ai/doc/README.md`
- `ai/doc/So_tay_trien_khai_do_an_AI_HanMate.md`
- `ai/doc/Bao_cao_do_an_TNR13.docx`
- `ai/doc/DTC235200239_Hoàng_Văn_Hải.docx`
- `README.md`, `docker-compose.yml`, `frontend/src/ARCHITECTURE.md`
- `frontend/src/features/dashboard/user/UserDashboardContent.jsx`, `frontend/src/services/api/client.js`
- `backend/backend/pom.xml`, `backend/backend/src/main/java/com/example/backend/database/DatabaseWorkerClient.java`, `backend/backend/src/main/resources/application.properties`
- `workers/database-worker/migrations/*.sql`, `workers/database-worker/wrangler.jsonc`
- `ai/project/app/main.py`

