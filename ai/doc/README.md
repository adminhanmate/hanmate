# Hệ thống AI hỗ trợ học tiếng Trung du lịch

Đồ án xây dựng hệ thống AI hỗ trợ người học tiếng Trung trong lĩnh vực du lịch, tích hợp vào website học tiếng Trung hiện có. Website tiếp tục là giao diện học tập; phần xử lý AI được triển khai thành dịch vụ riêng để tiếp nhận yêu cầu, xử lý hội thoại và trả kết quả. Phạm vi đồ án không bao gồm xây dựng lại toàn bộ website.

> Bản demo local hiện dùng Qwen2.5-0.5B-Instruct cho hội thoại và Whisper Base cho nhận dạng tiếng nói. Đây là baseline đã chọn theo giấy phép và phần cứng hiện có; chưa phải kết quả so sánh hai hướng mô hình của đồ án.

## Mục tiêu

- Xây dựng bộ dữ liệu tiếng Trung du lịch có ghi nhận nguồn và quyền sử dụng; làm sạch, chuẩn hóa, phân loại và chia thành tập huấn luyện, xác thực, kiểm thử.
- Nghiên cứu và so sánh hai hướng mô hình trên cùng bộ kiểm thử:
  1. Transformer decoder-only quy mô nhỏ, tự thiết kế và huấn luyện từ đầu.
  2. Mô hình ngôn ngữ pretrained tải về và fine-tune bằng dữ liệu riêng.
- Phát triển chatbot văn bản để hỏi đáp bằng tiếng Việt hoặc tiếng Trung, giải thích từ vựng/ngữ pháp, kiểm tra và đề xuất sửa câu, tạo ví dụ và hội thoại.
- Hỗ trợ hội thoại giọng nói theo lượt, gồm hội thoại tự nhiên và đóng vai theo tình huống du lịch.
- Ưu tiên khai thác kho dữ liệu đã chuẩn bị. Khi thiếu căn cứ, hệ thống thông báo rõ; câu hỏi ngoài phạm vi được từ chối.
- Tích hợp dịch vụ AI vào website hiện có và đánh giá hệ thống bằng dữ liệu kiểm thử, tiêu chí và điều kiện thực nghiệm được xác định.

## Phạm vi chức năng

### Chatbot văn bản

- Hỏi đáp nội dung tiếng Trung du lịch bằng tiếng Việt hoặc tiếng Trung.
- Giải thích từ vựng và ngữ pháp.
- Phân tích câu tiếng Trung, kiểm tra và đề xuất sửa câu.
- Tạo câu ví dụ và hội thoại mới trong phạm vi tiếng Trung du lịch.
- Truy xuất dữ liệu liên quan (RAG), kiểm soát phạm vi và xử lý trường hợp dữ liệu chưa đủ căn cứ.

### Hội thoại giọng nói

Luồng xử lý theo lượt:

```text
Âm thanh tiếng Trung → ASR → mô hình ngôn ngữ và quản lý hội thoại → TTS → âm thanh phản hồi
```

Hỗ trợ luyện hội thoại tự nhiên và đóng vai theo tình huống, chẳng hạn sân bay, khách sạn, nhà hàng, mua sắm, hỏi đường và phương tiện. ASR dùng để nhận dạng tiếng nói, không phải chức năng chấm điểm phát âm. ASR/TTS có thể dùng mô hình pretrained tự vận hành phù hợp với tài nguyên.

## Ranh giới và nguyên tắc

- Tích hợp vào website học tiếng Trung hiện có; không xây dựng lại website.
- Phần xử lý AI chạy dưới dạng dịch vụ riêng, kết nối với website.
- Backend website tiếp tục dùng Cloudflare Database Worker/D1; không thay đổi database nghiệp vụ hoặc dữ liệu đang có.
- Dịch vụ AI chạy local trước và dùng MySQL 8.0 local riêng (`hanmate_ai`, host `127.0.0.1`, port `3306`). Database này chỉ lưu dữ liệu của đồ án AI, không thay thế D1 và không nhập dữ liệu người dùng/khóa học từ D1.
- FastAPI kết nối MySQL bằng tài khoản `hanmate_ai` riêng; không đưa credential database ra trình duyệt hoặc API public. Dữ liệu mô hình và tệp lớn được lưu local riêng; không lưu audio nhị phân trong MySQL.
- MySQL 8.0 không được giả định có vector index tương thích pgvector. Metadata và đoạn tri thức lưu trong MySQL; embedding/index thử nghiệm lưu local bằng FAISS nếu cần.
- Không sử dụng API AI bên thứ ba cho chức năng AI cốt lõi.
- Mô hình cụ thể, tokenizer, cấu hình huấn luyện và phương pháp fine-tuning được quyết định sau khảo sát giấy phép và thử nghiệm thực tế.
- Bộ dữ liệu phải ghi nhận nguồn, quyền sử dụng, quy trình tiền xử lý và cách chia tập; giữ độc lập tập kiểm thử để hạn chế rò rỉ dữ liệu.
- Hai hướng mô hình được đánh giá trên cùng bộ câu hỏi, rubric, thiết lập sinh và điều kiện có thể kiểm soát.

## Dữ liệu và thực nghiệm

Bộ dữ liệu dự kiến bao gồm từ vựng, mẫu câu, cấu trúc ngữ pháp, câu đúng/sai và câu sửa, hỏi đáp, hội thoại và tình huống giao tiếp du lịch. Quy trình dữ liệu gồm ghi nhận nguồn và quyền sử dụng, làm sạch, chuẩn hóa Unicode/ký tự/dấu câu, loại trùng, phân loại chủ đề và chia tập train/validation/test.

Tập kiểm thử độc lập cần có các nhóm mẫu: hỏi đáp kiến thức, giải thích từ vựng/ngữ pháp, sửa câu, tạo câu/hội thoại, câu hỏi thiếu căn cứ và câu hỏi ngoài phạm vi. Báo cáo số lượng mẫu, hướng dẫn chấm, người hoặc quy trình chấm và điều kiện thực nghiệm.

Tiêu chí đánh giá theo từng tác vụ:

- **Huấn luyện/ngôn ngữ:** loss và perplexity khi cách tính, tokenizer cho phép diễn giải phù hợp. Không so sánh trực tiếp perplexity tuyệt đối giữa các tokenizer khác nhau.
- **Chất lượng câu trả lời:** rubric về tính đúng ngữ pháp, đúng ngữ nghĩa, phù hợp ngữ cảnh, tự nhiên và hữu ích.
- **Độ tin cậy:** mức độ bám căn cứ dữ liệu, tỷ lệ từ chối đúng câu hỏi ngoài phạm vi và tỷ lệ thông báo thiếu dữ liệu đúng.
- **Hiệu năng:** thời gian phản hồi, kích thước mô hình và mức sử dụng tài nguyên.
- **Giọng nói:** CER/WER khi có bản chép tham chiếu, độ phù hợp của phản hồi và độ trễ toàn luồng; không xem ASR là đánh giá phát âm.

Kết quả so sánh cần phân tích chất lượng ngôn ngữ, độ chính xác, phù hợp ngữ cảnh, bám dữ liệu, kiểm soát phạm vi, thời gian phản hồi và tài nguyên khi đo được. Nêu nguyên nhân khác biệt và hạn chế; không kết luận chỉ dựa trên một chỉ số.

## Sản phẩm bàn giao

- Bộ dữ liệu tiếng Trung du lịch cùng tài liệu mô tả nguồn và tiền xử lý.
- Mã nguồn, cấu hình, log và checkpoint của mô hình Transformer huấn luyện từ đầu và mô hình pretrained fine-tune, trong phạm vi có thể bàn giao.
- Bộ kiểm thử và kết quả đánh giá, so sánh.
- Cơ chế truy xuất dữ liệu (RAG) và kiểm soát phạm vi.
- Dịch vụ AI và giao diện tích hợp vào website hiện có.
- Tài liệu cài đặt, vận hành, hướng dẫn sử dụng và kịch bản kiểm thử.

## Kiến trúc mức cao

```text
Website học tiếng Trung (localhost:5174)
        ├── Spring Boot → Database Worker → Cloudflare D1 (giữ nguyên)
        └── FastAPI local (127.0.0.1:8000)
              ├── Qwen2.5-0.5B-Instruct (hội thoại text)
              ├── Whisper Base (ASR tiếng Trung)
              ├── Kokoro ONNX local (ứng viên TTS có speaker Mandarin nam/nữ)
              └── MySQL local (127.0.0.1:3306; lịch sử hội thoại)
```

MySQL local trên máy này chạy qua dịch vụ MySQL80 ở `127.0.0.1:3306`; XAMPP dùng cổng khác (`3307`), nên không trộn hai server. Spring Boot và D1 tiếp tục như hiện tại; dịch vụ AI local không được xem là production và chưa khả dụng từ backend Cloudflare khi chạy ngoài máy phát triển.

Qwen2.5-0.5B-Instruct hỗ trợ tiếng Trung, có 0,49 tỷ tham số và model card ghi giấy phép Apache-2.0. Whisper Base hỗ trợ tiếng Trung; model repository ghi giấy phép Apache-2.0. Cả hai được nạp local bằng Transformers và yêu cầu GPU/CUDA; dịch vụ không hỗ trợ chạy inference trên CPU. Lần chạy đầu cần Internet để tải weights vào Hugging Face cache; nội dung hội thoại và âm thanh được xử lý local, không gửi tới dịch vụ inference bên thứ ba. Tài liệu model: [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct), [Whisper Base](https://huggingface.co/openai/whisper-base).

TTS hiện dùng Kokoro ONNX self-hosted với model weights do admin tải lên; file `.onnx` và voice pack `.bin` được lưu local, metadata/giấy phép và catalog giọng lưu trong MySQL. Admin đăng ký từng speaker Mandarin (`zf_` nữ, `zm_` nam), nghe thử, rồi mới kích hoạt. Câu nghe thử là `你好，我是{name}。很高兴能陪伴你。人生如梦，岁月如歌。有些相遇，注定难以忘怀。无论前方有多少困难，都不要忘记自己的初心。`; giọng nam tự xưng 王林 (Vương Lâm), giọng nữ 李慕婉 (Lý Mộ Uyển). Giao diện người học chỉ hiển thị giọng cùng giới tính với hồ sơ AI và gửi text đến AI local để nhận WAV; không fallback sang voice trình duyệt. Mô hình phải được lựa chọn/đánh giá theo đề cương (chất lượng tiếng Trung, độ trễ, tài nguyên, giấy phép); voice Mandarin trong model card hiện là ứng viên cần benchmark, chưa được tuyên bố đạt chất lượng. Không có weights nào được đóng gói sẵn; admin cần tải model và voice pack từ nguồn có quyền sử dụng rõ ràng.

Để giảm thời gian phản hồi, đầu ra hội thoại giới hạn tối đa 112 token mỗi lượt role-play và 128 token cho chat tự do; chỉ giữ tối đa 8 tin nhắn lịch sử gần nhất. Lần gọi đầu sau khi khởi động vẫn có thể chậm do nạp model vào GPU.

## Chạy AI local

### Chạy toàn bộ bằng Docker

Từ thư mục gốc repository, đặt các giá trị secret trong `.env` (không dùng nguyên placeholder trong `.env.example`) rồi chạy:

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps
Invoke-RestMethod http://127.0.0.1:8000/api/health
Invoke-RestMethod http://127.0.0.1:8000/api/health/database
```

Mở website tại `http://localhost:5174`. Frontend gọi AI qua Nginx cùng origin (`/ai`), Nginx chuyển tiếp vào container FastAPI; trình duyệt không cần kết nối trực tiếp tới `127.0.0.1:8000` hay phụ thuộc CORS. FastAPI vẫn được publish trên `127.0.0.1:8000` để kiểm tra trực tiếp, còn MySQL riêng của AI chỉ nằm trong mạng Docker. Schema AI được tạo tự động khi khởi tạo volume database lần đầu. MySQL AI và cache model được lưu ở Docker volumes để không mất khi dừng/chạy lại container. Lần đầu tải image và model cần Internet.

Sau lần `docker compose up` đầu tiên, các container AI/MySQL sẽ tự khởi động lại cùng Docker Desktop nhờ restart policy. Nếu đã chạy `docker compose stop` hoặc `docker compose down`, hãy chạy lại `docker compose up -d` để bật dịch vụ.

Các model text, ASR và TTS hiện yêu cầu CUDA; service AI được cấu hình dùng NVIDIA GPU. Docker Desktop cần bật GPU support cho WSL2. Có thể kiểm tra GPU trong container sau khi chạy bằng:

```powershell
docker compose exec ai python -c "import torch; print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CUDA unavailable')"
```

Nếu service không healthy, xem `docker compose logs ai ai-mysql`.

Backend website vẫn phụ thuộc cấu hình Cloudflare Worker/D1, SMTP và Google OAuth trong `.env`; MySQL của AI không thay thế database website. Các luồng Docker hiện chỉ dành cho local development.

Để dừng các container nhưng giữ nguyên dữ liệu:

```powershell
docker compose down
```

### Chạy FastAPI trực tiếp trên Windows

1. Đảm bảo MySQL80 đang chạy trên `127.0.0.1:3306`.
2. Thêm các biến `AI_DB_*` trong `.env.example` vào `.env` hiện có. Đặt mật khẩu local riêng trong `AI_DB_PASSWORD`; không ghi đè các biến backend/Cloudflare.
3. Trong PowerShell, từ `ai/project`, chạy:

   ```powershell
   if (-not (Test-Path .venv)) { python -m venv .venv }
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   python scripts/setup_mysql.py
   python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```

   Setup script đọc mật khẩu AI từ `.env`, hỏi tài khoản/mật khẩu quản trị MySQL (không lưu mật khẩu quản trị) rồi tạo database, tài khoản ứng dụng, quyền giới hạn và schema.
4. Kiểm tra `/api/health`, `/api/health/database` và `/api/health/models`. Endpoint database trả lỗi 503 nếu chưa cấu hình credential hoặc MySQL chưa sẵn sàng.

Khi cập nhật dự án có migration mới, chạy lại `python scripts/setup_mysql.py` từ `ai/project`. Script áp dụng các file SQL có số thứ tự và cần thông tin quản trị MySQL; tài khoản ứng dụng AI chỉ có quyền đọc/ghi, không có quyền tự thay đổi schema.

Không chạy `000_setup_mysql.sql` để tự lấy biến `.env`: SQL Workbench không tự đọc file môi trường. File SQL đó chỉ dành cho thiết lập thủ công; nếu dùng, cần thay placeholder trực tiếp trong Workbench.

FastAPI hỗ trợ hai luồng luyện hội thoại: chọn tình huống du lịch có sẵn hoặc để server chọn ngẫu nhiên một tình huống. Hội thoại text được sinh bằng mô hình local và lưu theo lượt vào MySQL. Luồng giọng nói nhận âm thanh trình duyệt tối đa 30 giây/10 MB, nhận dạng bằng Whisper Base, sinh phản hồi qua cùng model và phát bằng giọng tiếng Trung người dùng đã chọn trong hồ sơ AI; tệp âm thanh không được lưu vào database.

Trong trang quản trị, mục **Tài liệu AI** quản lý tài liệu tri thức và bộ ca kiểm thử riêng. Tab tổng quan hiển thị phân bố thực tế theo tập dữ liệu bằng biểu đồ thanh; phần đánh giá mô hình được dành cho giai đoạn sau và hiện chưa có kết quả tự động. Tài liệu yêu cầu ghi nguồn, giấy phép/quyền sử dụng, ngôn ngữ, chủ đề và tập dữ liệu; nội dung được chia đoạn vào `ai_knowledge_chunks`. Chỉ tài liệu **Đang dùng** thuộc tập **Huấn luyện** được truy xuất từ khóa và đưa làm ngữ cảnh cho chatbot. Tập Xác thực và Kiểm thử không được dùng làm ngữ cảnh. Quản trị viên có thể chạy ca thuộc tập Kiểm thử, xem câu trả lời/nguồn và đối chiếu thủ công theo rubric.

Mọi lượt trả lời của chatbot, gồm lời mở đầu, chat, hội thoại theo tình huống và hội thoại giọng nói, phải dùng đúng ba dòng riêng: chữ Hán giản thể, pinyin đầy đủ và nghĩa tiếng Việt (`我想订一间房。`). Backend kiểm tra cấu trúc và yêu cầu sinh lại một lần; nếu model vẫn thiếu dòng, hệ thống trả lời bằng câu làm rõ hoặc lời mở đầu theo tình huống đã chuẩn bị sẵn, vẫn đủ ba dòng và không gắn nguồn tri thức như thể đó là câu trả lời đã truy xuất. Câu dự phòng giúp người học tiếp tục hội thoại, không chứng minh model đã hiểu yêu cầu. Một số câu dịch phổ biến (ví dụ muốn đặt phòng khách sạn bằng tiếng Trung) được ánh xạ trực tiếp trước khi gọi model; đây không phải dữ liệu fine-tuning. Việc kiểm tra bảo đảm định dạng, không thay thế đánh giá độ chính xác của pinyin/nghĩa dịch. Khi phát giọng, frontend chỉ gửi dòng chữ Hán tới TTS. Trong header AI, người học có thể ẩn/hiện pinyin và tiếng Việt độc lập; lựa chọn được lưu trong trình duyệt.

Các endpoint chính gồm `POST /api/v1/conversations`, `POST /{id}/start`, `POST /{id}/turns`, `POST /{id}/voice-turn`, `GET /api/v1/tts/voices`, `POST /api/v1/tts/synthesize` và `POST /api/health/warmup`. Admin dùng `/api/v1/admin/tts-models` để tải/xóa model và `/api/v1/admin/tts-models/{id}/voices` cùng `/api/v1/admin/tts-voices` để đăng ký/quản lý speaker. Frontend gọi warm-up khi mở trang AI để nạp model văn bản; khi có giọng được chọn, frontend chuẩn bị TTS trước và tổng hợp sẵn câu trả lời gần nhất. Người học xác nhận sẵn sàng trước khi bắt đầu; lời mở đầu tự phát sau tối thiểu một giây kể từ khi nội dung và âm thanh đã sẵn sàng. Nhận dạng giọng nói vẫn nạp Whisper khi có voice-turn đầu tiên. `/api/health/models` cho biết trạng thái nạp. Nếu model không tải hoặc không sinh được âm thanh, API trả lỗi rõ ràng.

Hiện tại đây vẫn là baseline Qwen hội thoại: phần truy xuất tài liệu dùng ghép từ khóa, chưa dùng embedding/vector search; dữ liệu quản trị mới là kho tri thức, chưa được dùng để fine-tune mô hình. Ca kiểm thử hiển thị đáp án thực tế và rubric nhưng chưa tự động chấm hay lưu lịch sử chạy. Đề cương còn yêu cầu hoàn thiện dữ liệu có nguồn/quyền sử dụng, pipeline làm sạch và chia tập, huấn luyện Transformer từ đầu, fine-tune mô hình pretrained, so sánh hai hướng trên cùng tập kiểm thử và báo cáo tiêu chí thực nghiệm; các mục đó chưa được hoàn thành chỉ bằng màn quản trị này. Không dùng kết quả demo để tuyên bố độ chính xác của AI. Các endpoint hội thoại hiện chưa có xác thực và dữ liệu hội thoại local chưa gắn ownership; chỉ bind `127.0.0.1`, không expose ra mạng hoặc đưa vào production.

## Tiến độ dự kiến: 10 tuần

| Tuần | Công việc | Kết quả dự kiến |
|---|---|---|
| 1 | Khảo sát bài toán, người học, nhóm tác vụ, phạm vi, yêu cầu chức năng/phi chức năng và tiêu chí đánh giá. | Đặc tả bài toán, yêu cầu và kế hoạch 10 tuần. |
| 2 | Tìm kiếm, thu thập, đánh giá và phân loại nguồn dữ liệu; ghi nhận nguồn và quyền sử dụng. | Danh mục nguồn và dữ liệu thô có thông tin nguồn. |
| 3 | Làm sạch, chuẩn hóa, loại trùng, gắn nhãn/chủ đề, chia tập; khảo sát tokenizer, mô hình và môi trường. | Bộ dữ liệu phiên bản đầu, pipeline và thiết kế sơ bộ hai hướng mô hình. |
| 4 | Cài đặt và huấn luyện Transformer decoder-only nhỏ từ đầu; lưu log và checkpoint. | Mã nguồn, cấu hình, log, checkpoint và nhận xét ban đầu cho mô hình A. |
| 5 | Chọn mô hình pretrained dựa trên hỗ trợ tiếng Trung, giấy phép và tài nguyên; chuẩn bị dữ liệu và fine-tune. | Mô hình B đã fine-tune cùng cấu hình, log, checkpoint và giới hạn tài nguyên. |
| 6 | Hoàn thiện tập kiểm thử và rubric; đánh giá ban đầu hai mô hình trên cùng tác vụ. | Bộ kiểm thử, hướng dẫn chấm và kết quả so sánh sơ bộ. |
| 7 | Xây dựng kho tri thức, truy xuất, kiểm soát phạm vi và logic hội thoại tự nhiên/theo tình huống. | Cơ chế RAG, kiểm soát phạm vi và quản lý ngữ cảnh. |
| 8 | Xây dựng dịch vụ AI, tích hợp chatbot văn bản vào website và luồng giọng nói theo lượt ASR–LLM–TTS. | Phiên bản ứng dụng tích hợp và kết quả kiểm thử sơ bộ. |
| 9 | Đánh giá lại mô hình, kiểm thử tích hợp, trường hợp thiếu dữ liệu/ngoài phạm vi, độ trễ và ASR/TTS; sửa lỗi. | Kết quả thực nghiệm cuối, báo cáo so sánh và ứng dụng đã kiểm thử. |
| 10 | Hoàn thiện báo cáo, mã nguồn, dữ liệu, cấu hình, tài liệu cài đặt/vận hành và bản trình diễn. | Báo cáo đồ án, tài liệu bàn giao và bản demo. |

## Cấu trúc báo cáo đồ án

1. **Chương 1. Tổng quan và cơ sở lý thuyết** — bối cảnh, phát biểu bài toán và nền tảng AI/ML/DL/LLM.
2. **Chương 2. Phương pháp, mô hình và thiết kế hệ thống** — dữ liệu, quy trình xây dựng mô hình, thuật toán và kiến trúc giải pháp.
3. **Chương 3. Thực nghiệm, đánh giá và kết luận** — kết quả, phân tích hiệu năng, so sánh, kết luận và hướng phát triển.

## Thông tin đề tài

- **Tên đề tài:** Xây dựng hệ thống AI hỗ trợ người dùng học tiếng Trung.
- **Lĩnh vực ứng dụng:** tiếng Trung du lịch.
- **Thời gian dự kiến:** 10 tuần, từ 12/11/2026 đến 21/01/2027.
