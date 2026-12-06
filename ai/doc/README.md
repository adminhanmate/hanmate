# Hệ thống AI hỗ trợ học tiếng Trung du lịch

Đồ án xây dựng hệ thống AI hỗ trợ người học tiếng Trung trong lĩnh vực du lịch, tích hợp vào website học tiếng Trung hiện có. Website tiếp tục là giao diện học tập; phần xử lý AI được triển khai thành dịch vụ riêng để tiếp nhận yêu cầu, xử lý hội thoại và trả kết quả. Phạm vi đồ án không bao gồm xây dựng lại toàn bộ website.

> Mô hình và cấu hình cụ thể sẽ được lựa chọn sau khi khảo sát, kiểm tra giấy phép và thử nghiệm trên tài nguyên tính toán thực tế.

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
Website học tiếng Trung hiện có
        ▼
Spring Boot ──> Database Worker ──> Cloudflare D1
                 (website hiện tại, giữ nguyên)

AI local, chạy độc lập để phát triển/kiểm thử:
FastAPI (127.0.0.1:8000; hiện chỉ có health checks)
        └── MySQL local (127.0.0.1:3306; dữ liệu AI riêng)
```

MySQL local trên máy này chạy qua dịch vụ MySQL80 ở `127.0.0.1:3306`; XAMPP dùng cổng khác (`3307`), nên không trộn hai server. Spring Boot và D1 tiếp tục như hiện tại; dịch vụ AI local không được xem là production và chưa khả dụng từ backend Cloudflare khi chạy ngoài máy phát triển.

## Chạy AI local

1. Trong MySQL Workbench, kết nối MySQL80 trên `127.0.0.1:3306`, chạy lần lượt `ai/project/sql/000_setup_mysql.sql` và `ai/project/sql/001_ai_schema.sql`. Thay password placeholder trong script setup bằng mật khẩu local riêng trước khi chạy.
2. Thêm các biến `AI_DB_*` trong `.env.example` vào `.env` hiện có; đặt cùng mật khẩu với tài khoản vừa tạo. Không ghi đè các biến backend/Cloudflare.
3. Trong PowerShell, từ `ai/project`, chạy:

   ```powershell
   if (-not (Test-Path .venv)) { python -m venv .venv }
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```

4. Kiểm tra `/api/health` và `/api/health/database`. Endpoint database trả lỗi 503 nếu chưa cấu hình credential hoặc MySQL chưa sẵn sàng.

Hiện FastAPI mới có health checks; model inference, chat, RAG ingestion và voice endpoints chưa được triển khai. Đây là nền tảng AI/MySQL local, chưa phải bản AI hoàn chỉnh để triển khai production.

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
