# SỔ TAY TRIỂN KHAI ĐỒ ÁN
# Xây dựng hệ thống AI hỗ trợ người dùng học tiếng Trung trong lĩnh vực du lịch

> Tài liệu hướng dẫn phân tích, cài đặt môi trường, phát triển mô hình học máy, tích hợp website, kiểm thử và triển khai hệ thống.
>
> **Sinh viên:** Hoàng Văn Hải  
> **Mã sinh viên:** DTC235200239  
> **Lớp:** CNTT K22E  
> **Thời gian theo đề cương:** 10 tuần, từ 12/11/2026 đến 21/01/2027  
> **Website tích hợp:** HanMate

---

## 0. Cách sử dụng tài liệu và quy ước

Tài liệu này kết hợp thông tin từ đề cương đồ án, README và báo cáo tóm tắt cấu hình repository HanMate. Các nội dung được phân biệt như sau:

- **Đã xác nhận:** công nghệ hoặc yêu cầu đã xuất hiện trong tài liệu/repository được cung cấp.
- **Đề xuất triển khai:** lựa chọn kỹ thuật phù hợp để bắt đầu thực hiện; cần kiểm tra phiên bản, giấy phép, phần cứng và thử nghiệm trước khi chốt.
- **Cần quyết định:** nội dung đề cương chưa chỉ định công nghệ cụ thể.

Không coi một công nghệ đề xuất là công nghệ đã triển khai. Khi thực hiện xong một hạng mục, cập nhật trạng thái, phiên bản, cấu hình và kết quả thực tế trong tài liệu này.

### Mục tiêu cuối cùng

Xây dựng dịch vụ AI riêng, tích hợp vào website HanMate hiện có, hỗ trợ:

1. Chat văn bản bằng tiếng Việt hoặc tiếng Trung.
2. Giải thích từ vựng và ngữ pháp tiếng Trung.
3. Phân tích, kiểm tra và đề xuất sửa câu.
4. Tạo ví dụ, mẫu câu và hội thoại trong bối cảnh du lịch.
5. Luyện hội thoại giọng nói theo lượt, bao gồm hội thoại tự nhiên và đóng vai theo tình huống.
6. Truy xuất kho tri thức bằng RAG, thông báo khi thiếu căn cứ và từ chối câu hỏi ngoài phạm vi.
7. Thực nghiệm, đánh giá và so sánh hai hướng mô hình ngôn ngữ.

**Ranh giới quan trọng:** Không xây dựng lại toàn bộ website. Website hiện có tiếp tục đảm nhiệm giao diện và nghiệp vụ hiện tại; phần xử lý AI được tách thành dịch vụ riêng. Không sử dụng API AI bên thứ ba cho chức năng AI cốt lõi. ASR/TTS có thể dùng mô hình pretrained tự vận hành.

---

# PHẦN I. TỔNG QUAN HỆ THỐNG

## 1. Kiến trúc tổng thể

### 1.1. Các thành phần

| Thành phần | Công nghệ đã xác nhận / định hướng | Nhiệm vụ |
|---|---|---|
| Giao diện website | React 19, Vite, React Router | Hiển thị website, giao diện chatbot và luyện hội thoại |
| Backend website | Java 25, Spring Boot 4.1.2, Spring MVC/Web | Xử lý nghiệp vụ hiện có; không sửa để kết nối AI trong giai đoạn local-first |
| Cơ sở dữ liệu website | Cloudflare D1 qua Database Worker | Giữ nguyên theo code hiện tại; không chuyển trong phạm vi AI |
| Cơ sở dữ liệu AI | MySQL Server 8.0 local (`hanmate_ai`) | Chỉ lưu hội thoại/dữ liệu đồ án AI; độc lập với D1 |
| AI service | Python + FastAPI tại `127.0.0.1:8000` | Chạy local để phát triển/demo; không expose ra Internet |
| Đóng gói | Docker, Docker Compose | Chuẩn hóa môi trường chạy các dịch vụ |
| Dịch vụ AI | Python 3.11+, FastAPI | API local cho hội thoại, model inference, ASR và health checks |
| Huấn luyện mô hình | **Đề xuất:** PyTorch | Xây dựng và huấn luyện Transformer từ đầu |
| Fine-tuning | **Đề xuất:** Transformers, Datasets, PEFT | Nạp mô hình pretrained và fine-tune dữ liệu riêng |
| RAG | **Đề xuất:** sentence-transformers và FAISS local; MySQL lưu nội dung/metadata | MySQL 8.0 không dùng pgvector; vector index nằm local |
| ASR/TTS | Whisper Base local; Kokoro ONNX local làm ứng viên TTS | Admin tải weights/voice pack, đăng ký speaker Mandarin có giới tính; người học chỉ chọn đúng hồ sơ nam/nữ |

Backend website tiếp tục dùng Cloudflare D1/Worker. MySQL80 local dùng cổng `3306`, XAMPP MySQL dùng `3307`; AI chỉ dùng MySQL80 và schema riêng `hanmate_ai`. PostgreSQL service trong Compose không được AI dùng. Local demo hiện chọn Qwen2.5-0.5B-Instruct (Apache-2.0) và Whisper Base (Apache-2.0 theo model repository) làm baseline; chưa fine-tune hoặc đánh giá chất lượng. Đã có truy xuất từ khóa trên tài liệu active/train và trang admin quản lý tài liệu/ca kiểm thử; dữ liệu tri thức hiện trống, migration bảng ca kiểm thử còn cần áp dụng. Embedding/vector search, PEFT và mô hình A huấn luyện từ đầu vẫn là phần nghiên cứu tiếp theo.

### 1.2. Sơ đồ kiến trúc mục tiêu (tích hợp giai đoạn sau)

```text
                    NGƯỜI HỌC
                        |
                        v
             WEBSITE HANMATE HIỆN CÓ
                React 19 + Vite
                        |
                        v
             BACKEND WEBSITE HIỆN CÓ
          Java 25 + Spring Boot 4.1.2
               +--------+---------+
               |                  |
        Database Worker       local dev only
               |                  |
               v                  v
        CLOUDFLARE D1        DỊCH VỤ AI RIÊNG
                             Python + FastAPI
                                     |
                                     +------> MySQL local (AI data)
                                     +------> FAISS local (optional)
        +---------------+----------------+
        |               |                |
        v               v                v
  Quản lý hội thoại    RAG         Bộ điều phối tác vụ
  và ngữ cảnh       Kho tri thức       |
        |               |              |
        +---------------+--------------+
                        |
                        v
                MÔ HÌNH NGÔN NGỮ
                  +-----------+
                  | Mô hình A|
                  | Transformer|
                  | huấn luyện |
                  | từ đầu    |
                  +-----------+
                  +-----------+
                  | Mô hình B |
                  | Pretrained|
                  | fine-tune |
                  +-----------+
                        |
             +----------+----------+
             |                     |
             v                     v
       Văn bản trả lời       Luồng giọng nói
                             Âm thanh đầu vào
                                    |
                                    v
                                   ASR
                                    |
                                    v
                             Văn bản nhận dạng
                                    |
                                    v
                              LLM + RAG
                                    |
                                    v
                                   TTS
                                    |
                                    v
                           Âm thanh phản hồi
```

Sơ đồ trên là kiến trúc mục tiêu đầy đủ. Hiện tại Spring Boot và D1 giữ nguyên; FastAPI chạy độc lập trên localhost, có health checks, model inference và endpoint hội thoại text/voice. Giao diện React gọi trực tiếp dịch vụ AI local khi chạy trên localhost; đây là cấu hình demo chưa có xác thực cho API hội thoại, không dùng production. Đã triển khai truy xuất từ khóa baseline và citations; admin có thể quản lý Kokoro ONNX weights/voice pack và speaker catalog, còn chất lượng TTS cần benchmark theo đề cương trước khi bật dùng chính thức. Embedding/vector search chưa triển khai. Backend Cloudflare production không thể gọi địa chỉ loopback của máy phát triển. Âm thanh thu được chỉ xử lý trong request, không lưu audio nhị phân vào MySQL.

### 1.3. Luồng chat văn bản mục tiêu (tích hợp backend production chưa triển khai)

**Hiện trạng local:** giao diện React gọi trực tiếp FastAPI local; hội thoại text được sinh bằng Qwen2.5-0.5B-Instruct và lưu vào MySQL AI. Đã có truy xuất từ khóa trên tài liệu active/train và trả citations khi có nguồn phù hợp. Chưa có xác thực/ownership cho API hội thoại hoặc proxy từ Spring Boot; các bước dưới đây mô tả kiến trúc tích hợp mục tiêu, không phải luồng đã hoàn thành.

1. Người dùng nhập câu hỏi tiếng Việt hoặc tiếng Trung trên website.
2. Website gửi yêu cầu tới backend hiện có.
3. Backend xác thực người dùng và chuyển tiếp yêu cầu tới dịch vụ AI.
4. Dịch vụ AI xác định tác vụ: hỏi đáp, giải thích, sửa câu, tạo ví dụ hoặc hội thoại.
5. Bộ kiểm soát phạm vi xác định câu hỏi có thuộc tiếng Trung du lịch hay không.
6. Nếu cần kiến thức, RAG truy xuất các đoạn dữ liệu liên quan.
7. Dịch vụ AI đưa câu hỏi, ngữ cảnh hội thoại và dữ liệu truy xuất vào mô hình.
8. Mô hình sinh câu trả lời.
9. Dịch vụ kiểm tra kết quả, bổ sung nguồn/căn cứ nếu có và trả về backend.
10. Backend trả dữ liệu cho giao diện website.

### 1.4. Luồng xử lý giọng nói

**Hiện trạng local:** trình duyệt gửi bản ghi theo lượt tới FastAPI; Whisper Base nhận dạng tiếng nói, Qwen sinh phản hồi, transcript và câu trả lời được lưu. FastAPI tổng hợp câu trả lời qua Kokoro ONNX weights/voice pack do admin tải lên; người dùng chọn giọng đã kích hoạt theo đúng hồ sơ nam/nữ. ID giọng và tên AI lưu trên trình duyệt. Luồng dùng cùng truy xuất từ khóa/citations như hội thoại text. Chưa có model weights mặc định được đóng gói và chưa có benchmark TTS/CER/WER; cần upload mô hình có license hợp lệ, nghe thử và ghi nhận chất lượng/độ trễ/tài nguyên trước khi nghiệm thu.

```text
Microphone
    |
    v
Âm thanh tiếng Trung
    |
    v
Tiền xử lý âm thanh
    |
    v
ASR - nhận dạng tiếng nói
    |
    v
Văn bản tiếng Trung
    |
    v
Quản lý hội thoại + RAG + LLM
    |
    v
Nội dung phản hồi
    |
    v
TTS - tổng hợp tiếng nói
    |
    v
Âm thanh phản hồi cho người học
```

Hệ thống ưu tiên hội thoại theo lượt. ASR chỉ chuyển tiếng nói thành văn bản; **không được mô tả ASR là chức năng chấm điểm phát âm**. Nếu muốn đánh giá phát âm, đó là một bài toán và mô-đun riêng, nằm ngoài chức năng ASR cơ bản.

---

## 2. Phân tích chức năng

### 2.1. Chatbot văn bản

| Chức năng | Đầu vào | Đầu ra mong muốn |
|---|---|---|
| Hỏi đáp | Câu hỏi tiếng Việt/Trung | Câu trả lời có căn cứ trong miền du lịch |
| Giải thích từ vựng | Từ hoặc cụm từ tiếng Trung | Nghĩa, pinyin nếu có, cách dùng, ví dụ |
| Giải thích ngữ pháp | Câu hoặc cấu trúc tiếng Trung | Giải thích cấu trúc và ví dụ |
| Kiểm tra câu | Câu tiếng Trung | Nhận xét câu đúng/sai và lý do |
| Sửa câu | Câu cần sửa | Câu đề xuất và giải thích thay đổi |
| Tạo ví dụ | Từ/cấu trúc/chủ đề | Các câu ví dụ phù hợp |
| Tạo hội thoại | Tình huống du lịch | Hội thoại theo vai và ngữ cảnh |
| Hỏi ngoài phạm vi | Nội dung không thuộc miền | Từ chối lịch sự, nêu phạm vi hỗ trợ |
| Thiếu căn cứ | Câu hỏi không có dữ liệu hỗ trợ | Thông báo rõ dữ liệu hiện có chưa đủ |

### 2.2. Hội thoại theo tình huống

Các tình huống ưu tiên:

- Sân bay: làm thủ tục, hỏi cổng, hành lý.
- Khách sạn: đặt phòng, nhận/trả phòng, yêu cầu dịch vụ.
- Nhà hàng: gọi món, hỏi thành phần, thanh toán.
- Mua sắm: hỏi giá, kích cỡ, mặc cả.
- Hỏi đường: địa điểm, phương hướng, khoảng cách.
- Phương tiện: taxi, xe buýt, tàu, vé và lịch trình.

Khi bắt đầu một phiên đóng vai, lưu tối thiểu:

- Tình huống.
- Vai của người học.
- Vai của AI.
- Mục tiêu giao tiếp.
- Ngôn ngữ phản hồi.
- Lịch sử hội thoại trong phiên.

---

# PHẦN II. NGÔN NGỮ, FRAMEWORK VÀ CÔNG CỤ

## 3. Các ngôn ngữ lập trình được sử dụng

| Ngôn ngữ | Trạng thái | Dùng ở đâu | Vai trò |
|---|---|---|---|
| Java | Đã xác nhận trong website | Backend Spring Boot | API nghiệp vụ, xác thực, tích hợp dịch vụ AI |
| JavaScript | Đã xác nhận trong website | React/Vite và các cấu hình Node.js | Logic giao diện, tương tác người dùng |
| TypeScript | Cần kiểm tra trực tiếp cấu trúc source | Có thể dùng trong frontend nếu repository đang cấu hình | Bổ sung kiểu dữ liệu cho giao diện và API |
| Python | Đề xuất cho phần AI | Dịch vụ AI, dữ liệu, huấn luyện và suy luận | Ngôn ngữ chính cho ML/DL/LLM |
| SQL | Đã có trong hệ quản trị dữ liệu | Migration và truy vấn cơ sở dữ liệu | Lưu và truy vấn dữ liệu quan hệ |
| HTML/CSS | Thành phần của frontend web | Giao diện website | Cấu trúc và trình bày giao diện |
| YAML/JSON | Công cụ cấu hình | Docker Compose, cấu hình ứng dụng, dữ liệu API | Khai báo cấu hình và trao đổi dữ liệu |

Không cần đưa toàn bộ chức năng AI sang Java. Phương án đề xuất là giữ Java/Spring Boot cho backend website và sử dụng Python cho dịch vụ AI.

## 4. Framework và công cụ

### 4.1. Công nghệ website đã xác nhận

- **React 19:** xây dựng giao diện người dùng.
- **Vite:** công cụ phát triển và build frontend.
- **React Router:** điều hướng giữa các trang.
- **Java 25:** ngôn ngữ backend theo cấu hình repository được tổng hợp.
- **Spring Boot 4.1.2:** framework backend.
- **Spring MVC/Web:** xây dựng API và xử lý HTTP.
- **Cloudflare D1/Worker:** database/backend nghiệp vụ website hiện tại; giữ nguyên, không thay schema.
- **MySQL Server 8.0:** database local riêng cho AI, MySQL80 trên `127.0.0.1:3306`; Workbench là client quản trị.
- **FAISS:** vector index local tùy chọn; MySQL 8.0 lưu nội dung và metadata, không dùng pgvector.
- **Docker / Docker Compose:** đóng gói và điều phối dịch vụ.

Trước khi cài đặt, kiểm tra `docker-compose.yml` và các cấu hình thực tế. PostgreSQL service có trong Compose nhưng không dùng cho AI; backend website tiếp tục phụ thuộc Database Worker/D1. Không đổi cấu hình hoặc dữ liệu backend để chạy AI local.

### 4.2. Công nghệ AI đề xuất

| Công nghệ | Mục đích | Ghi chú |
|---|---|---|
| Python 3.11 hoặc phiên bản tương thích | Môi trường dịch vụ AI | Chọn phiên bản tương thích với thư viện và hệ điều hành |
| PyTorch | Tensor, autograd, xây dựng Transformer và huấn luyện | Kiểm tra CUDA nếu có GPU NVIDIA |
| Hugging Face Transformers | Nạp mô hình pretrained, tokenizer, huấn luyện và sinh văn bản | Kiểm tra giấy phép model riêng |
| Hugging Face Datasets | Quản lý bộ dữ liệu | Có thể thay bằng pipeline dữ liệu tự xây dựng |
| Tokenizers | Huấn luyện/nạp tokenizer | Chọn tokenizer phù hợp dữ liệu tiếng Trung |
| PEFT | Fine-tuning tiết kiệm tham số | LoRA là một lựa chọn nếu phần cứng phù hợp |
| FastAPI | Xây dựng HTTP API cho dịch vụ AI | Đề xuất để tách khỏi backend Java |
| Uvicorn | Chạy ứng dụng ASGI | Thường dùng cùng FastAPI |
| pandas | Phân tích và xử lý dữ liệu dạng bảng | Không bắt buộc cho mọi pipeline |
| scikit-learn | Chia dữ liệu, tiện ích đánh giá và baseline | Không thay thế PyTorch cho LLM |
| sentence-transformers | Tạo embedding văn bản | Chọn model có hỗ trợ tiếng Trung |
| FAISS local | Tìm kiếm vector cho RAG | Phù hợp với MySQL AI local; metadata và chunk lưu trong MySQL |
| pytest | Kiểm thử dịch vụ Python | Có thể kết hợp kiểm thử API |
| MLflow hoặc công cụ ghi log tương đương | Theo dõi thực nghiệm | Tùy quy mô, không bắt buộc |

### 4.3. Cách chốt phiên bản

Không cài tất cả thư viện theo phiên bản mới nhất một cách tùy ý. Thực hiện theo thứ tự:

1. Chọn phiên bản Python.
2. Chọn PyTorch phù hợp CPU hoặc CUDA.
3. Chọn Transformers/PEFT tương thích với PyTorch.
4. Thử nạp tokenizer và mô hình tiếng Trung.
5. Ghi lại phiên bản đã chạy thành công.
6. Khóa dependency trong `requirements.txt` hoặc lock file.
7. Chạy lại trên môi trường sạch để xác nhận có thể tái lập.

---

# PHẦN III. CÀI ĐẶT MÔI TRƯỜNG

## 5. Phần cứng và điều kiện trước khi cài

### 5.1. Kiểm tra máy tính

Trên Windows PowerShell:

```powershell
# Thông tin Windows
Get-ComputerInfo | Select-Object WindowsProductName, WindowsVersion, OsArchitecture

# CPU
Get-CimInstance Win32_Processor |
    Select-Object Name, NumberOfCores, NumberOfLogicalProcessors

# RAM
Get-CimInstance Win32_ComputerSystem |
    Select-Object @{Name="RAM_GB";Expression={[math]::Round($_.TotalPhysicalMemory / 1GB, 2)}}

# GPU NVIDIA nếu có
nvidia-smi
```

Nếu `nvidia-smi` không chạy, máy có thể không có GPU NVIDIA hoặc chưa cài driver phù hợp. Vẫn có thể phát triển API, xử lý dữ liệu và thử mô hình nhỏ bằng CPU, nhưng huấn luyện LLM có thể rất chậm.

### 5.2. Lưu ý tài nguyên

- Transformer tự huấn luyện từ đầu cần dữ liệu, thời gian và tài nguyên đáng kể.
- Fine-tune mô hình lớn có thể vượt RAM/VRAM hiện có.
- LoRA/PEFT giúp giảm số tham số cần cập nhật nhưng không làm mô hình lớn trở nên không tốn bộ nhớ.
- Cần thử với mô hình nhỏ trước, đo VRAM/RAM và thời gian rồi mới tăng quy mô.
- Không cam kết một mô hình cụ thể chạy được trước khi kiểm tra phần cứng và model card.

## 6. Cài đặt công cụ nền

Các hướng dẫn dưới đây dành cho Windows. Có thể dùng PowerShell hoặc Windows Terminal.

### 6.1. Git

Kiểm tra:

```powershell
git --version
```

Nếu chưa có, cài Git for Windows từ trang chính thức:

- https://git-scm.com/download/win

### 6.2. Node.js

Website hiện có dùng React/Vite và Node.js.

Kiểm tra:

```powershell
node -v
npm -v
```

README dự án HanMate cần Node.js phù hợp với cấu hình repository. Nếu source quy định Node 20+, cài Node.js 20 trở lên; nên dùng bản LTS tương thích với dự án.

Trang tải chính thức:

- https://nodejs.org/

### 6.3. Java JDK

Kiểm tra:

```powershell
java -version
javac -version
```

Repository được tổng hợp đang sử dụng Java 25 và Spring Boot 4.1.2. Cài đúng JDK mà `pom.xml`/cấu hình build yêu cầu. Không tự ý đổi JDK chỉ vì máy đang có phiên bản khác.

Có thể kiểm tra Maven Wrapper trong repository:

```powershell
Get-ChildItem -Force
```

Nếu dự án có `mvnw.cmd`, ưu tiên dùng Maven Wrapper thay vì cài Maven toàn cục.

### 6.4. Python

Đề xuất bắt đầu với Python 3.11 nếu các thư viện AI được chọn hỗ trợ phiên bản này.

Kiểm tra:

```powershell
py --version
python --version
```

Nếu Windows có nhiều bản Python:

```powershell
py -0p
```

Tải từ:

- https://www.python.org/downloads/windows/

Khi cài Python, bật tùy chọn thêm Python vào PATH nếu trình cài đặt cung cấp.

### 6.5. Docker Desktop

Kiểm tra:

```powershell
docker --version
docker compose version
```

Cài Docker Desktop:

- https://www.docker.com/products/docker-desktop/

Khởi động Docker Desktop trước khi chạy các lệnh Compose. Nếu dùng WSL 2, kiểm tra WSL:

```powershell
wsl --status
```

### 6.6. Chuẩn bị MySQL local cho AI

Trên máy này, dùng MySQL Server 8.0 service `MySQL80` ở cổng `3306`. XAMPP MySQL chạy trên `3307`; không chọn nhầm instance. MySQL Workbench là ứng dụng client, không phải database server.

1. Đảm bảo MySQL80 chạy ở `127.0.0.1:3306`; Workbench có thể dùng để kiểm tra server.
2. Thêm biến `AI_DB_*` vào `.env` hiện có; đặt mật khẩu AI trong `AI_DB_PASSWORD`. Không đưa password thật vào Git hoặc tài liệu.
3. Từ `ai/project`, chạy `python scripts/setup_mysql.py`. Script đọc mật khẩu AI từ `.env`, hỏi thông tin admin MySQL (không lưu mật khẩu admin), rồi tạo database, tài khoản ứng dụng, quyền giới hạn và schema.
4. Chỉ dùng `000_setup_mysql.sql` nếu thiết lập thủ công trong Workbench; SQL không tự đọc được `.env` và cần thay password placeholder trực tiếp trong cửa sổ Workbench.
5. Backend nghiệp vụ vẫn dùng Database Worker/D1; không chạy import dữ liệu website vào `hanmate_ai`.

---

## 7. Mở và chạy website HanMate hiện có

> Thực hiện trong repository HanMate thực tế. Không tạo một website mới thay thế repository hiện tại.

### 7.1. Lấy mã nguồn

Nếu chưa có source trên máy, clone repository bằng URL Git của dự án mà bạn đang sử dụng:

```powershell
git clone <URL_REPOSITORY_HANMATE>
cd <THU_MUC_HANMATE>
```

Nếu đã có source, chuyển tới thư mục dự án:

```powershell
cd <DUONG_DAN_HANMATE>
```

### 7.2. Kiểm tra cấu trúc và trạng thái Git

```powershell
git status
git branch
Get-ChildItem -Force
```

Không chạy `git reset --hard` nếu chưa chắc chắn vì lệnh này có thể xóa thay đổi chưa commit.

### 7.3. Cài frontend

```powershell
npm install
```

Kiểm tra các script:

```powershell
Get-Content package.json
```

Chạy theo script thực tế trong `package.json`. Ví dụ thường gặp:

```powershell
npm run dev
```

### 7.4. Chạy backend Java

Nếu có Maven Wrapper:

```powershell
.\mvnw.cmd spring-boot:run
```

Nếu repository quy định cách chạy khác, làm theo README và cấu hình thực tế. Kiểm tra cổng backend, profile và biến môi trường trước khi chạy.

Backend hiện tại dùng `DatabaseWorkerClient` và Cloudflare D1; giữ nguyên. MySQL `hanmate_ai` chỉ dùng cho dữ liệu AI local, không thay database đăng nhập/khóa học/bài thi.

### 7.5. Kiểm tra website trước khi tích hợp AI

- Đăng nhập và đăng xuất.
- Truy cập các trang hiện có.
- Kiểm tra API hiện có.
- Kiểm tra kết nối website tới Database Worker/D1 theo cấu hình hiện tại.
- Kiểm tra AI database riêng tại `/api/health/database` sau khi tạo schema/tài khoản MySQL.
- Xác nhận frontend gọi backend bình thường.
- Ghi lại cổng chạy và biến môi trường cần thiết.

Website tiếp tục dùng Cloudflare D1/Worker; MySQL local không thay thế database đó. AI chạy riêng local để phát triển/demo; không cấu hình backend Cloudflare production trỏ về máy cá nhân.

---

## 8. Tạo môi trường Python riêng cho dịch vụ AI

Nên đặt dịch vụ AI trong một thư mục độc lập với frontend và backend Java.

Ví dụ:

```text
HanMate/
├── frontend/
├── backend/
├── ai-service/
└── docker-compose.yml
```

Tên thư mục thực tế cần điều chỉnh theo repository hiện tại.

### 8.1. Tạo virtual environment

Tại thư mục gốc dự án:

```powershell
mkdir ai-service
cd ai-service

py -3.11 -m venv .venv
```

Kích hoạt:

```powershell
.\.venv\Scripts\Activate.ps1
```

Nếu PowerShell chặn script trong phiên hiện tại, có thể chạy:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
```

Xác nhận:

```powershell
python --version
where.exe python
```

### 8.2. Cập nhật pip

```powershell
python -m pip install --upgrade pip setuptools wheel
```

### 8.3. Cài PyTorch

Chọn lệnh cài đặt tại trang chính thức dựa trên hệ điều hành, phiên bản Python và CPU/CUDA:

- https://pytorch.org/get-started/locally/

Sau khi cài, kiểm tra:

```powershell
python -c "import torch; print('PyTorch:', torch.__version__); print('CUDA available:', torch.cuda.is_available())"
```

Nếu có CUDA:

```powershell
python -c "import torch; print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU')"
```

Không cài một wheel CUDA bất kỳ nếu driver/GPU không tương thích.

### 8.4. Cài các thư viện AI ban đầu

Sau khi PyTorch hoạt động, có thể cài nhóm thư viện nền sau. Đây là bộ khởi đầu đề xuất; cần kiểm tra tương thích rồi khóa phiên bản:

```powershell
pip install transformers datasets tokenizers accelerate
pip install peft safetensors sentence-transformers
pip install fastapi "uvicorn[standard]" pydantic
pip install numpy pandas scikit-learn
pip install pytest httpx python-multipart
```

Nếu dùng FAISS, cài gói phù hợp với hệ điều hành và Python. Trên Windows, cần kiểm tra khả năng cài đặt của phiên bản FAISS được chọn; không giả định mọi bản đều hỗ trợ Windows giống nhau.

### 8.5. Kiểm tra import

```powershell
python -c "import torch, transformers, datasets, fastapi; print('Environment OK')"
```

### 8.6. Lưu dependency

```powershell
pip freeze > requirements-lock.txt
```

Có thể duy trì thêm `requirements.txt` ngắn gọn theo nhóm thư viện trực tiếp sử dụng. `requirements-lock.txt` ghi lại phiên bản môi trường đã kiểm thử.

Không commit thư mục `.venv`, cache mô hình lớn hoặc checkpoint vào Git nếu không có chủ đích.

---

# PHẦN IV. CẤU TRÚC SOURCE CODE ĐỀ XUẤT

## 9. Cấu trúc thư mục tổng thể

Cấu trúc dưới đây là đề xuất tổ chức phần AI; cần ghép vào repository HanMate mà không phá vỡ cấu trúc sẵn có.

```text
HanMate/
│
├── frontend/                     # React/Vite hiện có
│
├── backend/                      # Java/Spring Boot hiện có
│
├── ai-service/                   # Dịch vụ AI mới
│   ├── app/
│   │   ├── main.py               # Khởi tạo FastAPI
│   │   ├── api/
│   │   │   ├── chat.py            # API chat
│   │   │   ├── voice.py           # API giọng nói
│   │   │   └── health.py          # Health check
│   │   ├── schemas/
│   │   │   ├── chat.py            # Request/response
│   │   │   └── voice.py
│   │   ├── services/
│   │   │   ├── chat_service.py    # Điều phối chat
│   │   │   ├── model_service.py   # Nạp và gọi mô hình
│   │   │   ├── rag_service.py     # Truy xuất tri thức
│   │   │   ├── scope_service.py   # Kiểm soát phạm vi
│   │   │   ├── session_service.py # Quản lý ngữ cảnh
│   │   │   ├── asr_service.py     # Nhận dạng tiếng nói
│   │   │   └── tts_service.py     # Tổng hợp tiếng nói
│   │   └── core/
│   │       ├── config.py
│   │       └── logging.py
│   │
│   ├── ml/
│   │   ├── data/
│   │   │   ├── raw/
│   │   │   ├── processed/
│   │   │   └── splits/
│   │   ├── tokenizer/
│   │   ├── model_a/
│   │   │   ├── model.py
│   │   │   ├── train.py
│   │   │   └── evaluate.py
│   │   ├── model_b/
│   │   │   ├── prepare_data.py
│   │   │   ├── finetune.py
│   │   │   └── evaluate.py
│   │   ├── rag/
│   │   │   ├── ingest.py
│   │   │   ├── chunking.py
│   │   │   ├── embeddings.py
│   │   │   └── retrieval.py
│   │   └── common/
│   │       ├── config.py
│   │       └── metrics.py
│   │
│   ├── tests/
│   ├── artifacts/                 # Checkpoint/log cục bộ, không nhất thiết commit
│   ├── requirements.txt
│   ├── requirements-lock.txt
│   ├── .env.example
│   └── README.md
│
├── docs/
│   ├── architecture.md
│   ├── dataset.md
│   ├── experiments.md
│   └── deployment.md
│
├── docker-compose.yml
└── README.md
```

### 9.1. Nguyên tắc tổ chức

- `app/`: mã nguồn phục vụ API và ứng dụng.
- `ml/`: pipeline dữ liệu, huấn luyện và đánh giá.
- `data/raw/`: dữ liệu thô, giữ nguyên bản gốc và thông tin nguồn.
- `data/processed/`: dữ liệu đã làm sạch.
- `data/splits/`: train, validation, test.
- `artifacts/`: checkpoint, log, tokenizer và kết quả thực nghiệm.
- `tests/`: kiểm thử tự động.
- `docs/`: tài liệu kỹ thuật.

Không để dữ liệu cá nhân, secret, token truy cập hoặc dữ liệu có bản quyền không được phép trong repository.

---

# PHẦN V. XÂY DỰNG DỮ LIỆU TIẾNG TRUNG DU LỊCH

## 10. Xác định dữ liệu cần thu thập

### 10.1. Nhóm dữ liệu

| Nhóm | Ví dụ nội dung |
|---|---|
| Từ vựng | Từ tiếng Trung, pinyin, nghĩa tiếng Việt, chủ đề |
| Mẫu câu | Câu hỏi giá, hỏi đường, đặt phòng |
| Ngữ pháp | Cấu trúc câu, giải thích, ví dụ |
| Câu đúng/sai | Câu gốc, nhãn hoặc nhận xét, câu sửa |
| Hỏi đáp | Câu hỏi, câu trả lời, nguồn tham chiếu |
| Hội thoại | Các lượt nói giữa hai vai |
| Tình huống | Sân bay, khách sạn, nhà hàng, mua sắm |
| Chỉ dẫn học tập | Mục tiêu, cấp độ, chủ đề và bài luyện |

### 10.2. Nguồn dữ liệu và quyền sử dụng

Với mỗi nguồn, ghi lại:

- Tên nguồn.
- Đường dẫn hoặc thông tin xuất xứ.
- Ngày thu thập.
- Loại giấy phép/quyền sử dụng.
- Điều kiện ghi công hoặc hạn chế tái phân phối.
- Phạm vi nội dung được phép sử dụng.
- Phiên bản dữ liệu.
- Người thực hiện thu thập.

Không sao chép hàng loạt nội dung từ website hoặc sách khi chưa kiểm tra quyền sử dụng. Ưu tiên dữ liệu mở, dữ liệu tự biên soạn và nguồn cho phép sử dụng đúng mục đích.

### 10.3. Định dạng dữ liệu đề xuất

Ví dụ dữ liệu từ vựng dạng JSONL:

```json
{"id":"vocab_0001","type":"vocabulary","topic":"hotel","chinese":"预订房间","pinyin":"yùdìng fángjiān","vietnamese":"đặt phòng","example_zh":"我想预订一个房间。","example_vi":"Tôi muốn đặt một phòng.","source":"...","license":"..."}
```

Ví dụ instruction/response:

```json
{"id":"qa_0001","instruction":"Giải thích câu 我想预订一个房间。","input":"","response":"Câu này có nghĩa là Tôi muốn đặt một phòng. ...","topic":"hotel","source":"..."}
```

Ví dụ hội thoại:

```json
{"id":"dialog_0001","topic":"restaurant","scenario":"Gọi món tại nhà hàng","messages":[{"role":"user","content":"你好，我想看菜单。"},{"role":"assistant","content":"好的，这是菜单。"}],"source":"...","license":"..."}
```

Các trường chỉ là ví dụ cấu trúc; cần thống nhất schema cuối cùng trước khi tạo dữ liệu quy mô lớn.

## 11. Tiền xử lý dữ liệu

Pipeline đề xuất:

```text
Dữ liệu thô
    |
    v
Kiểm tra định dạng và nguồn
    |
    v
Chuẩn hóa Unicode và dấu câu
    |
    v
Loại dữ liệu lỗi / rỗng
    |
    v
Loại trùng và gần trùng
    |
    v
Chuẩn hóa trường dữ liệu
    |
    v
Phân loại chủ đề và tác vụ
    |
    v
Kiểm tra chất lượng thủ công
    |
    v
Chia train / validation / test
    |
    v
Phiên bản hóa bộ dữ liệu
```

### 11.1. Các bước bắt buộc

1. Chuẩn hóa Unicode để tránh cùng một ký tự có biểu diễn khác nhau.
2. Chuẩn hóa khoảng trắng và dấu câu nhưng không làm mất ý nghĩa tiếng Trung.
3. Loại bản ghi rỗng, lỗi encoding hoặc không đúng schema.
4. Loại bản ghi trùng lặp.
5. Gắn chủ đề: sân bay, khách sạn, nhà hàng, mua sắm, hỏi đường, phương tiện.
6. Gắn loại tác vụ: vocabulary, grammar, correction, QA, dialogue.
7. Kiểm tra câu tiếng Trung và nghĩa tiếng Việt.
8. Lưu lại số lượng bản ghi trước/sau từng bước.

### 11.2. Chia dữ liệu

Chia thành:

- `train`: dùng huấn luyện.
- `validation`: theo dõi quá trình huấn luyện và chọn cấu hình.
- `test`: chỉ dùng đánh giá cuối cùng.

Có thể bắt đầu với tỷ lệ tham khảo 80/10/10 nếu phù hợp quy mô và cấu trúc dữ liệu. Đây không phải tỷ lệ bắt buộc của đề cương. Với các hội thoại hoặc bản ghi cùng nguồn, cần chia theo nhóm để tránh các mẫu gần như giống nhau xuất hiện ở cả train và test.

**Không dùng tập test để điều chỉnh mô hình liên tục.** Điều này giúp giảm rò rỉ dữ liệu và giữ kết quả đánh giá khách quan hơn.

### 11.3. Hồ sơ dataset

Mỗi phiên bản dữ liệu cần có:

```text
dataset/
├── raw/
├── processed/
├── train.jsonl
├── validation.jsonl
├── test.jsonl
├── dataset_card.md
└── manifest.json
```

`dataset_card.md` nên ghi:

- Mục đích bộ dữ liệu.
- Nguồn và quyền sử dụng.
- Ngôn ngữ.
- Số lượng bản ghi.
- Nhóm tác vụ.
- Quy trình tiền xử lý.
- Cách chia tập.
- Hạn chế và sai lệch có thể có.

---

# PHẦN VI. MÔ HÌNH A - TRANSFORMER DECODER-ONLY HUẤN LUYỆN TỪ ĐẦU

## 12. Mục tiêu mô hình A

Mô hình A là Transformer decoder-only quy mô nhỏ, tự thiết kế và huấn luyện từ đầu trên dữ liệu đã chuẩn bị.

Mục tiêu học:

\[
P(x_t \mid x_1, x_2, \ldots, x_{t-1})
\]

Mô hình dự đoán token tiếp theo dựa trên các token đứng trước, theo phương pháp causal language modeling.

Đây là mô hình thực nghiệm trong phạm vi dữ liệu và tài nguyên của đồ án; không mặc định có chất lượng tương đương mô hình ngôn ngữ lớn thương mại.

## 13. Các thành phần kiến trúc

Một decoder-only Transformer tối thiểu gồm:

1. Token embedding: biến token ID thành vector.
2. Positional embedding/positional encoding: biểu diễn vị trí token.
3. Causal self-attention: chỉ cho phép nhìn token hiện tại và token trước đó.
4. Multi-head attention: nhiều nhánh attention.
5. Feed-forward network: biến đổi đặc trưng.
6. Residual connection: kết nối tắt.
7. Layer normalization: ổn định quá trình học.
8. Linear head: dự đoán phân phối token tiếp theo.

### 13.1. Causal mask

Causal mask ngăn mô hình nhìn các token tương lai khi dự đoán token hiện tại. Nếu chuỗi có độ dài `T`, vị trí `t` chỉ được phép chú ý đến vị trí không lớn hơn `t`.

### 13.2. Các siêu tham số cần thử

| Tham số | Ý nghĩa |
|---|---|
| `vocab_size` | Kích thước từ vựng tokenizer |
| `context_length` | Số token tối đa trong một chuỗi |
| `d_model` | Kích thước vector ẩn |
| `n_heads` | Số attention heads |
| `n_layers` | Số decoder blocks |
| `dropout` | Tỷ lệ dropout |
| `learning_rate` | Tốc độ học |
| `batch_size` | Số mẫu mỗi batch |
| `epochs` | Số vòng lặp dữ liệu |
| `weight_decay` | Điều chuẩn trọng số |

Bắt đầu với cấu hình nhỏ, kiểm tra khả năng chạy và theo dõi loss. Chỉ tăng kích thước sau khi đã đo tài nguyên.

## 14. Tokenizer tiếng Trung

Tokenizer chuyển văn bản thành chuỗi token ID và ngược lại.

Các phương án cần khảo sát:

- Character-level: mỗi ký tự là một đơn vị; đơn giản nhưng chuỗi có thể dài.
- Subword/BPE: chia thành các đơn vị con; cần huấn luyện hoặc chọn tokenizer phù hợp.
- Tokenizer đi kèm mô hình pretrained: thường nên dùng đúng tokenizer của mô hình B.

Không mặc định dùng chung tokenizer của mô hình A và B. Nếu tokenizer khác nhau, cách tính perplexity và độ dài chuỗi có thể khác nhau.

Quy trình:

1. Thu thập văn bản train.
2. Chuẩn hóa dữ liệu.
3. Huấn luyện tokenizer hoặc chọn tokenizer.
4. Kiểm tra encode/decode.
5. Kiểm tra ký tự tiếng Trung, dấu câu, tiếng Việt và ký tự đặc biệt.
6. Lưu tokenizer cùng checkpoint.

## 15. Quy trình huấn luyện mô hình A

```text
train.jsonl
    |
    v
Đọc và chuẩn hóa văn bản
    |
    v
Tokenizer
    |
    v
Token IDs
    |
    v
Tạo chuỗi input và target lệch một vị trí
    |
    v
Decoder-only Transformer
    |
    v
Cross Entropy Loss
    |
    v
Backpropagation
    |
    v
Optimizer cập nhật trọng số
    |
    v
Validation + lưu checkpoint
```

### 15.1. Input và target

Ví dụ chuỗi token:

```text
[我, 想, 预订, 一个, 房间]
```

Input và target được dịch một vị trí:

```text
Input : [我, 想, 预订, 一个]
Target: [想, 预订, 一个, 房间]
```

Mô hình học dự đoán token tiếp theo tại mỗi vị trí.

### 15.2. Loss

Dùng Cross Entropy cho bài toán dự đoán token tiếp theo. Theo dõi:

- Training loss.
- Validation loss.
- Learning rate.
- Thời gian mỗi epoch.
- Mức sử dụng CPU/RAM/GPU.
- Số token đã huấn luyện.

Nếu training loss giảm nhưng validation loss tăng, có thể mô hình đang overfit.

### 15.3. Checkpoint

Mỗi checkpoint cần lưu tối thiểu:

- Model state.
- Optimizer state nếu cần tiếp tục huấn luyện.
- Epoch/step.
- Cấu hình mô hình.
- Cấu hình tokenizer.
- Phiên bản dataset.
- Seed và thông tin môi trường.

Ví dụ:

```text
artifacts/model_a/
├── checkpoint-000100/
├── checkpoint-best/
├── tokenizer/
├── config.json
└── training_log.csv
```

## 16. Kết quả cần có của mô hình A

- Mã nguồn kiến trúc Transformer decoder-only.
- Tokenizer và cấu hình tokenizer.
- Script huấn luyện.
- Script sinh văn bản.
- Log train/validation.
- Checkpoint có thể nạp lại.
- Báo cáo cấu hình và giới hạn tài nguyên.
- Kết quả đánh giá trên tập test độc lập.

---

# PHẦN VII. MÔ HÌNH B - PRETRAINED VÀ FINE-TUNING

## 17. Mục tiêu mô hình B

Mô hình B sử dụng mô hình ngôn ngữ pretrained có hỗ trợ tiếng Trung, sau đó fine-tune trên dữ liệu riêng của đề tài.

Khác mô hình A, mô hình B không bắt đầu từ trọng số ngẫu nhiên. Nó tận dụng tri thức ngôn ngữ đã học trong giai đoạn pretraining.

Tên mô hình cụ thể chỉ được chốt sau khi kiểm tra:

- Hỗ trợ tiếng Trung.
- Model card và kiến trúc.
- Giấy phép sử dụng.
- Dung lượng tải về.
- RAM/VRAM cần thiết.
- Khả năng fine-tune.
- Khả năng chạy suy luận tại môi trường triển khai.
- Điều kiện phân phối checkpoint.

Không chọn mô hình chỉ dựa vào số lượng tham số hoặc độ phổ biến.

## 18. Quy trình chọn mô hình pretrained

1. Lập danh sách một số mô hình có hỗ trợ tiếng Trung.
2. Đọc model card.
3. Kiểm tra giấy phép.
4. Kiểm tra tokenizer.
5. Kiểm tra yêu cầu RAM/VRAM.
6. Tải thử và chạy inference với một số câu tiếng Trung.
7. Đo thời gian phản hồi.
8. Chọn mô hình phù hợp với mục tiêu và phần cứng.

## 19. Chuẩn bị dữ liệu fine-tune

Có thể chuẩn hóa dữ liệu thành instruction/response:

```json
{"instruction":"Giải thích từ 预订 trong ngữ cảnh khách sạn.","input":"","output":"预订 có nghĩa là đặt trước..."}
{"instruction":"Sửa câu tiếng Trung sau.","input":"我想要一个房间预订","output":"Có thể diễn đạt tự nhiên hơn là..."}
```

Với dữ liệu hội thoại, dùng cấu trúc role/message tương thích với mô hình đã chọn. Nếu mô hình có chat template riêng, cần dùng đúng template của model.

### 19.1. Tránh lỗi dữ liệu

- Không đưa câu trả lời sai vào dữ liệu tốt.
- Không để dữ liệu test lọt vào train.
- Không trộn lẫn nhãn hoặc format.
- Không tự tạo nguồn tham chiếu giả.
- Kiểm tra tiếng Trung giản thể/phồn thể theo phạm vi dữ liệu.
- Giữ lại thông tin nguồn và giấy phép.

## 20. Fine-tuning toàn phần và LoRA/PEFT

### Fine-tuning toàn phần

Cập nhật toàn bộ hoặc phần lớn tham số mô hình. Có thể tốn nhiều VRAM và thời gian.

### LoRA

LoRA bổ sung các ma trận hạng thấp để cập nhật một phần nhỏ tham số hiệu dụng. Có thể giảm chi phí huấn luyện so với fine-tuning toàn phần.

PEFT là nhóm phương pháp fine-tuning tiết kiệm tham số; LoRA là một lựa chọn trong nhóm này.

Quyết định dùng LoRA khi:

- Phần cứng không đủ cho fine-tuning toàn phần.
- Mô hình và kiến trúc hỗ trợ.
- Kết quả thử nghiệm đáp ứng yêu cầu.
- Có thể lưu, nạp và triển khai adapter ổn định.

## 21. Quy trình fine-tune

```text
Chọn mô hình pretrained
        |
        v
Kiểm tra giấy phép + tokenizer
        |
        v
Tải model và tokenizer
        |
        v
Chuẩn bị instruction / conversation dataset
        |
        v
Tokenize + tạo labels
        |
        v
Cấu hình fine-tuning
        |
        v
Train + validation
        |
        v
Lưu adapter/checkpoint
        |
        v
Đánh giá trên test độc lập
```

### 21.1. Thông tin phải lưu

- Tên và phiên bản mô hình gốc.
- Nguồn tải.
- Giấy phép.
- Tokenizer.
- Phương pháp fine-tuning.
- Các tham số huấn luyện.
- Phiên bản dataset.
- Log và checkpoint/adapter.
- Phần cứng.
- Thời gian huấn luyện.
- Hạn chế đã biết.

## 22. So sánh mô hình A và B

Hai mô hình phải được đánh giá trên cùng:

- Bộ câu hỏi test.
- Rubric.
- Ngữ cảnh đầu vào.
- Điều kiện sinh văn bản có thể kiểm soát.
- Quy trình chấm.
- Phần cứng và cách đo hiệu năng được ghi rõ.

Không so sánh trực tiếp perplexity tuyệt đối nếu tokenizer khác nhau hoặc cách tính không tương đương.

---

# PHẦN VIII. RAG - TRUY XUẤT KHO TRI THỨC

## 23. RAG là gì và tại sao cần dùng?

RAG (Retrieval-Augmented Generation) kết hợp truy xuất dữ liệu với mô hình sinh văn bản.

Thay vì chỉ dựa vào kiến thức đã học trong trọng số, hệ thống tìm các đoạn tri thức liên quan rồi đưa vào ngữ cảnh để mô hình trả lời.

Mục tiêu trong đồ án:

- Ưu tiên kiến thức tiếng Trung du lịch đã thu thập.
- Tăng khả năng bám căn cứ.
- Giảm câu trả lời tự suy diễn.
- Thông báo khi dữ liệu không đủ.
- Từ chối câu hỏi ngoài phạm vi.

RAG không đảm bảo câu trả lời luôn đúng. Cần đánh giá chất lượng truy xuất và chất lượng sinh riêng biệt.

## 24. Pipeline RAG

```text
Tài liệu / dữ liệu tri thức
        |
        v
Làm sạch và chuẩn hóa
        |
        v
Chia thành chunks
        |
        v
Embedding model
        |
        v
Vector index / metadata
        |
        v
Người dùng đặt câu hỏi
        |
        v
Embedding câu hỏi
        |
        v
Truy xuất top-k chunks
        |
        v
Lọc theo điểm và metadata
        |
        v
Đưa context vào prompt
        |
        v
LLM sinh câu trả lời có căn cứ
```

## 25. Các thành phần RAG

### 25.1. Chunking

Chia tài liệu thành các đoạn nhỏ để truy xuất. Không chia tùy tiện giữa một cặp câu hỏi-trả lời hoặc giữa các lượt hội thoại có quan hệ chặt chẽ.

Metadata mỗi chunk nên có:

- `chunk_id`
- `document_id`
- `topic`
- `source`
- `license`
- `language`
- `content`
- `created_at` hoặc phiên bản dữ liệu

### 25.2. Embedding

Embedding biến văn bản thành vector số. Cần chọn embedding model hỗ trợ tiếng Trung và kiểm tra khả năng truy xuất tiếng Việt nếu người dùng đặt câu hỏi bằng tiếng Việt.

Không mặc định embedding model của LLM là embedding model tốt cho RAG.

### 25.3. Vector store

MySQL 8.0 lưu tài liệu/chunks và metadata; không dùng `pgvector`. Nếu cần vector similarity, tạo FAISS index local và lưu mapping tới chunk ID trong MySQL. Không dùng dịch vụ vector/API bên ngoài.

Chốt lựa chọn dựa trên:

- Khối lượng dữ liệu.
- Khả năng lưu metadata.
- Hiệu năng truy vấn.
- Khả năng backup.
- Khả năng triển khai.
- Độ phức tạp vận hành.

### 25.4. Kiểm soát câu trả lời

Prompt cần yêu cầu mô hình:

- Chỉ dùng context được cung cấp khi trả lời câu hỏi kiến thức cần căn cứ.
- Không bịa nguồn.
- Nêu rõ khi context không đủ.
- Từ chối câu hỏi ngoài miền tiếng Trung du lịch.
- Phân biệt thông tin trong dữ liệu với nội dung ví dụ được tạo mới.

Cần có logic kiểm soát ở phía ứng dụng, không chỉ trông chờ vào prompt.

## 26. Đánh giá RAG

Tạo các nhóm test:

1. Câu hỏi có tài liệu liên quan rõ ràng.
2. Câu hỏi có nhiều tài liệu liên quan.
3. Câu hỏi không có tài liệu.
4. Câu hỏi mơ hồ.
5. Câu hỏi ngoài miền.
6. Câu hỏi yêu cầu thông tin trái với dữ liệu.

Theo dõi:

- Retrieval hit rate/recall@k nếu có nhãn tài liệu liên quan.
- Độ liên quan của các chunk truy xuất.
- Mức độ câu trả lời bám context.
- Tỷ lệ thông báo thiếu dữ liệu đúng.
- Tỷ lệ từ chối ngoài phạm vi đúng.

---

# PHẦN IX. DỊCH VỤ AI VÀ TÍCH HỢP WEBSITE

## 27. Vì sao tách dịch vụ AI?

Backend Java hiện có tiếp tục xử lý nghiệp vụ website. Dịch vụ Python chuyên trách:

- Nạp mô hình.
- Xử lý dữ liệu đầu vào.
- Điều phối RAG.
- Sinh câu trả lời.
- Xử lý ASR/TTS.
- Quản lý logic AI.
- Ghi log thực nghiệm và hiệu năng.

Cách tách này giúp không phải đưa toàn bộ thư viện ML/DL vào backend Java và cho phép phát triển mô hình độc lập.

## 28. API hiện có và đề xuất

Các endpoint local được liệt kê dưới đây gồm CRUD, text inference và ASR/voice turn. API chưa có xác thực; danh sách hội thoại dùng chung, không expose ra mạng hoặc production.

| Method | Endpoint | Chức năng |
|---|---|---|
| GET | `/api/health` | Kiểm tra dịch vụ |
| GET | `/api/health/database` | Kiểm tra kết nối MySQL AI local |
| GET | `/api/health/models` | Model ID, trạng thái load và thiết bị inference |
| POST | `/api/v1/conversations` | Tạo hội thoại local |
| GET | `/api/v1/conversations` | Liệt kê hội thoại, hỗ trợ phân trang |
| GET | `/api/v1/conversations/{id}` | Lấy hội thoại và tin nhắn đã lưu |
| POST | `/api/v1/conversations/{id}/messages` | Legacy: lưu riêng tin nhắn người dùng, không gọi model |
| POST | `/api/v1/conversations/{id}/start` | Sinh và lưu câu mở đầu cho hội thoại |
| POST | `/api/v1/conversations/{id}/turns` | Sinh và lưu một lượt text user/assistant |
| POST | `/api/v1/conversations/{id}/voice-turn` | Nhận audio, ASR, sinh phản hồi, lưu transcript và câu trả lời |

Voice-turn nhận raw audio (tối đa 10 MB/30 giây). Âm thanh không lưu trong MySQL; frontend phát phản hồi bằng giọng tiếng Trung người dùng đã chọn cho hồ sơ AI hiện hành. Các API `/api/v1/chat`, `/chat/stream`, `/models` và `/feedback` trong phần đề xuất cũ chưa được triển khai.

### 28.1. Request chat mẫu

```json
{
  "session_id": "session-demo-001",
  "message": "Ở khách sạn, tôi muốn nói câu đặt một phòng bằng tiếng Trung như thế nào?",
  "language": "vi",
  "scenario": "hotel",
  "task": "explain"
}
```

### 28.2. Response chat mẫu

```json
{
  "session_id": "session-demo-001",
  "answer": "Bạn có thể nói: 我想预订一个房间。",
  "language": "vi",
  "sources": [],
  "insufficient_evidence": false,
  "out_of_scope": false
}
```

Đây là ví dụ schema, không phải kết quả thực tế của mô hình.

### 28.3. Khởi tạo FastAPI tối thiểu

Ví dụ thiết kế tối thiểu dưới đây chỉ minh họa hợp đồng chat; không thay thế `ai/project/app/main.py` hiện tại.

```python
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="HanMate AI Service", version="0.1.0")


class ChatRequest(BaseModel):
    session_id: str | None = None
    message: str
    language: str = "vi"
    scenario: str | None = None
    task: str = "chat"


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "hanmate-ai"}


@app.post("/api/v1/chat")
def chat(request: ChatRequest):
    # TODO:
    # 1. Kiểm tra phạm vi.
    # 2. Lấy ngữ cảnh hội thoại.
    # 3. Truy xuất RAG nếu cần.
    # 4. Gọi mô hình đã nạp.
    # 5. Trả kết quả theo schema thống nhất.
    return {
        "session_id": request.session_id,
        "answer": "AI service is running. Model integration is not implemented yet.",
        "sources": [],
        "insufficient_evidence": False,
        "out_of_scope": False,
    }
```

Ví dụ bên dưới chỉ minh họa hợp đồng chat dự kiến, chưa phải endpoint hiện có. Chạy service thực tế từ `ai/project`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Mở:

- API docs: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/api/health`
- MySQL health check: `http://127.0.0.1:8000/api/health/database`

Endpoint trên chỉ xác nhận dịch vụ API hoạt động; chưa phải chatbot AI hoàn chỉnh.

## 29. Tích hợp Spring Boot với dịch vụ AI (giai đoạn sau)

Phần này là kiến trúc tham khảo cho giai đoạn tích hợp production, không thuộc cấu hình local-first hiện tại. Hiện tại Spring Boot, Database Worker và D1 giữ nguyên; backend Cloudflare không thể gọi AI service đang bind vào localhost.

Luồng đề xuất:

```text
React
  |
  v
Spring Boot API
  |
  | HTTP request nội bộ
  v
Python AI Service
  |
  v
Model + RAG
  |
  v
Python response
  |
  v
Spring Boot
  |
  v
React
```

Nguyên tắc:

- Frontend không cần biết đường dẫn nội bộ hoặc secret của dịch vụ AI.
- Backend Java xác thực người dùng và kiểm tra quyền trước khi chuyển yêu cầu.
- Backend Java gọi dịch vụ Python qua HTTP nội bộ.
- Có timeout, xử lý lỗi và giới hạn kích thước request.
- Không gửi token bí mật tới trình duyệt.
- Không để dịch vụ AI công khai không có bảo vệ.
- Thống nhất schema request/response giữa Java và Python.

Có thể dùng HTTP client phù hợp với Spring Boot hiện tại, ví dụ `WebClient` hoặc cơ chế HTTP client đang được dự án sử dụng. Kiểm tra dependency và phiên bản trước khi thêm thư viện.

## 30. Quản lý phiên hội thoại

Mỗi phiên cần có:

- Session ID.
- User ID hoặc định danh nội bộ phù hợp.
- Tình huống.
- Vai của người học và AI.
- Lịch sử lượt nói.
- Thời điểm tạo/cập nhật.
- Giới hạn số lượt hoặc độ dài ngữ cảnh.

Không gửi toàn bộ lịch sử vô hạn vào mô hình. Cần giới hạn token, tóm tắt hoặc loại bỏ các lượt cũ theo chính sách được thiết kế.

---

# PHẦN X. HỘI THOẠI GIỌNG NÓI - ASR VÀ TTS

## 31. ASR

ASR (Automatic Speech Recognition) chuyển âm thanh thành văn bản.

Quy trình:

1. Nhận file âm thanh.
2. Kiểm tra định dạng, dung lượng và thời lượng.
3. Chuẩn hóa sample rate/channel nếu mô hình yêu cầu.
4. Gọi mô hình ASR tự vận hành.
5. Nhận transcript tiếng Trung.
6. Chuyển transcript tới luồng chat.
7. Lưu thông tin cần thiết theo chính sách dữ liệu.

Khi lựa chọn mô hình ASR, kiểm tra:

- Hỗ trợ tiếng Trung.
- Giản thể/phồn thể.
- Độ chính xác trong môi trường có nhiễu.
- Định dạng âm thanh hỗ trợ.
- Tốc độ xử lý.
- RAM/VRAM.
- Giấy phép và điều kiện phân phối.

## 32. TTS

TTS (Text-to-Speech) chuyển văn bản thành âm thanh.

Quy trình:

1. Nhận câu trả lời văn bản.
2. Chuẩn hóa nội dung và dấu câu.
3. Chọn giọng đọc/ngôn ngữ nếu mô hình hỗ trợ.
4. Sinh âm thanh.
5. Trả file hoặc luồng âm thanh cho website.

Tiêu chí lựa chọn:

- Chất lượng phát âm tiếng Trung.
- Độ tự nhiên.
- Giọng đọc.
- Tốc độ sinh âm thanh.
- Định dạng đầu ra.
- Tài nguyên cần thiết.
- Giấy phép.

ASR/TTS có thể sử dụng mô hình pretrained tự vận hành; không đồng nghĩa phải tự huấn luyện ASR/TTS từ đầu.

## 33. Kiểm thử giọng nói

- Âm thanh rõ và có nhiễu.
- Người nói nhanh/chậm.
- Câu ngắn/dài.
- Các từ dễ nhầm.
- Nhiều tình huống du lịch.
- Lỗi file hoặc file quá lớn.
- Độ trễ từ lúc gửi âm thanh tới lúc nhận phản hồi.

Đánh giá ASR bằng CER/WER khi có transcript tham chiếu. Không sử dụng CER/WER để kết luận trực tiếp về khả năng phát âm của người học.

---

# PHẦN XI. KIỂM THỬ VÀ ĐÁNH GIÁ

## 34. Thiết kế bộ kiểm thử

Bộ test cần độc lập với dữ liệu train và validation.

| Nhóm kiểm thử | Nội dung |
|---|---|
| Hỏi đáp kiến thức | Câu hỏi về giao tiếp du lịch |
| Từ vựng | Nghĩa và cách dùng từ |
| Ngữ pháp | Giải thích cấu trúc |
| Sửa câu | Phát hiện và đề xuất sửa lỗi |
| Tạo câu | Tạo ví dụ đúng ngữ cảnh |
| Hội thoại | Tạo hội thoại theo tình huống |
| Thiếu căn cứ | Câu hỏi không có dữ liệu hỗ trợ |
| Ngoài phạm vi | Nội dung không liên quan tiếng Trung du lịch |
| RAG | Kiểm tra truy xuất và bám nguồn |
| Voice | Kiểm tra ASR, LLM, TTS và độ trễ |

Mỗi nhóm cần có số lượng mẫu, cách tạo mẫu và tiêu chí chấm được ghi lại.

## 35. Rubric chất lượng câu trả lời

Có thể dùng thang điểm 1–5 cho từng tiêu chí:

| Tiêu chí | Nội dung đánh giá |
|---|---|
| Đúng ngữ pháp | Câu tiếng Trung có đúng cấu trúc không |
| Đúng ngữ nghĩa | Có truyền đạt đúng ý không |
| Phù hợp ngữ cảnh | Có đúng tình huống du lịch không |
| Tự nhiên | Cách diễn đạt có tự nhiên không |
| Hữu ích | Có giúp người học hiểu và sử dụng được không |
| Bám căn cứ | Có dựa trên dữ liệu truy xuất khi cần không |

Cần viết hướng dẫn chấm cụ thể cho từng mức điểm, tránh chấm tùy cảm tính. Nên có ít nhất hai lượt chấm hoặc cơ chế rà soát mẫu nếu điều kiện cho phép.

## 36. Chỉ số đánh giá

### 36.1. Huấn luyện mô hình ngôn ngữ

- Training loss.
- Validation loss.
- Perplexity khi phép tính và tokenizer cho phép diễn giải phù hợp.

Không so sánh trực tiếp perplexity tuyệt đối giữa các tokenizer khác nhau.

### 36.2. Chất lượng trả lời

- Điểm rubric trung bình.
- Tỷ lệ câu trả lời đúng theo tiêu chí.
- Mức độ phù hợp ngữ cảnh.
- Mức độ bám dữ liệu.

### 36.3. Kiểm soát phạm vi và thiếu căn cứ

- Tỷ lệ từ chối đúng câu hỏi ngoài phạm vi.
- Tỷ lệ từ chối nhầm câu hỏi hợp lệ.
- Tỷ lệ thông báo thiếu dữ liệu đúng.
- Tỷ lệ trả lời khi không có căn cứ.

### 36.4. Hiệu năng

- Thời gian phản hồi trung bình.
- Median và p95 latency nếu đo được.
- Kích thước mô hình.
- RAM/VRAM sử dụng.
- Thời gian tải mô hình.
- Thời gian sinh token hoặc tốc độ sinh.

### 36.5. Giọng nói

- CER (Character Error Rate).
- WER (Word Error Rate) khi phù hợp với cách tách từ.
- Độ trễ ASR.
- Độ trễ LLM.
- Độ trễ TTS.
- Độ trễ toàn luồng.

## 37. Bảng so sánh mô hình

Mẫu bảng để điền kết quả thực tế:

| Tiêu chí | Mô hình A: Transformer từ đầu | Mô hình B: Pretrained fine-tune |
|---|---:|---:|
| Tên mô hình / cấu hình | Chưa đo | Chưa đo |
| Tokenizer | Chưa chốt | Chưa chốt |
| Dataset version | Chưa ghi | Chưa ghi |
| Training loss | Chưa đo | Chưa đo |
| Validation loss | Chưa đo | Chưa đo |
| Perplexity | Chỉ báo cáo nếu phù hợp | Chỉ báo cáo nếu phù hợp |
| Điểm rubric | Chưa đo | Chưa đo |
| Bám căn cứ RAG | Chưa đo | Chưa đo |
| Từ chối ngoài phạm vi | Chưa đo | Chưa đo |
| Latency | Chưa đo | Chưa đo |
| RAM/VRAM | Chưa đo | Chưa đo |
| Kích thước checkpoint | Chưa đo | Chưa đo |

Không điền số liệu ước lượng vào bảng kết quả thực nghiệm. Chỉ cập nhật sau khi chạy kiểm thử và lưu log.

---

# PHẦN XII. BẢO MẬT, LOG VÀ QUẢN LÝ CẤU HÌNH

## 38. Biến môi trường

Tạo `.env.example` để mô tả tên biến, không ghi secret thật.

Ví dụ:

```dotenv
AI_HOST=127.0.0.1
AI_PORT=8000
AI_MODEL_PATH=./artifacts/model
AI_DEVICE=auto
AI_LOG_LEVEL=INFO
AI_MAX_INPUT_LENGTH=2048
AI_REQUEST_TIMEOUT=60

# MySQL local dành riêng cho AI; MySQL80, không phải database backend website
AI_DB_HOST=127.0.0.1
AI_DB_PORT=3306
AI_DB_NAME=hanmate_ai
AI_DB_USER=hanmate_ai
AI_DB_PASSWORD=<local-only-password>
```

Backend website tiếp tục dùng Database Worker/D1. Chỉ FastAPI local đọc `AI_DB_*`; không đưa credential vào frontend hoặc log. Mật khẩu thật chỉ lưu trong `.env` bị Git ignore, không dùng mật khẩu production.

Quy tắc:

- Không commit `.env`.
- Không ghi API token hoặc mật khẩu vào source.
- Không đưa thông tin xác thực vào log.
- Không trả đường dẫn nội bộ hoặc stack trace nhạy cảm cho người dùng.
- Giới hạn dung lượng file âm thanh.
- Kiểm tra loại file trước khi xử lý.
- Giới hạn độ dài prompt và lịch sử hội thoại.
- Kiểm soát quyền truy cập dịch vụ AI từ backend.

## 39. Log và khả năng tái lập

Mỗi lần thực nghiệm cần ghi:

- Experiment ID.
- Thời điểm chạy.
- Git commit.
- Dataset version.
- Model/tokenizer version.
- Hyperparameters.
- Seed.
- Thiết bị.
- Training/validation metrics.
- Checkpoint path.
- Lỗi phát sinh và ghi chú.

Không ghi nội dung nhạy cảm của người dùng vào log nếu không cần thiết. Nếu cần lưu hội thoại để đánh giá, phải có chính sách dữ liệu rõ ràng.

---

# PHẦN XIII. DOCKER VÀ TRIỂN KHAI

## 40. Môi trường phát triển và môi trường triển khai

Nên tách:

- **Development:** chạy frontend, backend và AI service trên máy cá nhân.
- **Testing:** kiểm thử tích hợp với cấu hình gần môi trường thật.
- **Production/demo:** cấu hình ổn định, secret riêng, log và giám sát.

Không mặc định máy chủ triển khai có GPU. Nếu chỉ có CPU, cần chọn mô hình nhỏ hoặc cấu hình suy luận phù hợp.

## 41. Dockerfile mẫu cho AI service

Đây là mẫu khởi đầu, cần điều chỉnh theo phiên bản Python, thư viện PyTorch và cách đóng gói model đã chọn.

```dockerfile
FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY ml ./ml

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

Nếu cần CUDA, không dùng image CPU ở trên một cách máy móc. Phải chọn base image và runtime tương thích với driver, CUDA và PyTorch.

## 42. Docker Compose

Giai đoạn local-first chạy FastAPI trực tiếp trên Windows để kết nối tới MySQL80 `127.0.0.1:3306`. Không sửa Compose website và không thêm PostgreSQL dependency cho AI. Chỉ container hóa AI sau này nếu cấu hình mạng cho phép truy cập MySQL an toàn; không dùng `localhost` bên trong container để trỏ tới Windows host.

## 43. Triển khai dịch vụ AI

Các bước tổng quát:

1. Chốt mô hình và dependency.
2. Kiểm tra giấy phép mô hình, tokenizer, embedding, ASR/TTS.
3. Đóng gói dịch vụ.
4. Cấu hình secret và biến môi trường.
5. Cấu hình lưu trữ checkpoint và vector index.
6. Chỉ cấu hình mạng cho backend truy cập AI service khi triển khai một giai đoạn tích hợp riêng; không dùng địa chỉ localhost của máy phát triển cho backend production.
7. Chạy health check.
8. Kiểm thử API.
9. Kiểm thử tải và độ trễ.
10. Thiết lập log, backup và phương án khôi phục.

Trong phạm vi hiện tại chỉ triển khai local: backend website giữ Cloudflare D1/Worker; FastAPI và MySQL AI chạy trên máy phát triển. Checkpoint, FAISS index và tệp tạm lưu trên local filesystem. Không cấu hình production backend gọi service `127.0.0.1`.

---

# PHẦN XIV. QUY TRÌNH CHẠY HỆ THỐNG TRONG GIAI ĐOẠN PHÁT TRIỂN

## 44. Thứ tự chạy đề xuất

Để kiểm tra riêng AI/MySQL local, chỉ cần chạy MySQL và AI service; website backend/frontend không bắt buộc. Chỉ khởi động website để kiểm thử giao diện/tích hợp hiện có, không thay đổi cấu hình D1/Worker.

Mở các terminal riêng:

### Terminal 0 - MySQL local

Đảm bảo Windows service `MySQL80` đang chạy; kết nối Workbench tới `127.0.0.1:3306`. Tạo database, tài khoản và schema bằng `python scripts/setup_mysql.py` trước khi chạy FastAPI.

### Terminal 1 - Backend website

Chạy backend theo README và cấu hình hiện có. Backend tiếp tục phụ thuộc Database Worker/D1; không thay datasource sang MySQL.

### Terminal 2 - Frontend

```powershell
npm run dev
```

Chạy trong đúng thư mục frontend hoặc thư mục gốc theo script của repository.

### Terminal 3 - AI service

```powershell
cd ai\project
if (-not (Test-Path .venv)) { python -m venv .venv }
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Terminal 4 - Theo dõi log hoặc huấn luyện

Ví dụ:

```powershell
python -m ml.model_a.train
```

Lệnh trên chỉ chạy được sau khi module và script huấn luyện đã được triển khai đúng cấu trúc.

Không nên huấn luyện mô hình nặng đồng thời với demo nếu máy không đủ tài nguyên.

## 45. Kiểm tra theo từng lớp

| Lớp | Kiểm tra |
|---|---|
| Frontend | Trang tải được, thao tác được |
| Backend | API health/endpoint hiện có hoạt động |
| Website database | Backend tiếp tục truy cập Cloudflare D1 qua Database Worker |
| AI database | `/api/health/database` trả healthy với MySQL `hanmate_ai` |
| AI service | `/api/health` trả trạng thái OK tại `127.0.0.1:8000` |
| Model | Nạp checkpoint thành công |
| RAG | Có thể truy xuất chunk phù hợp |
| Chat | Request/response đúng schema |
| Voice | ASR và TTS xử lý được file mẫu |
| Integration | Kiểm thử riêng ở giai đoạn tích hợp sau; không khả dụng khi AI chỉ bind localhost |

---

# PHẦN XV. KẾ HOẠCH THỰC HIỆN 10 TUẦN

## 46. Tiến độ theo đề cương

| Tuần | Công việc | Đầu ra cần lưu |
|---|---|---|
| 1 | Phân tích bài toán, người học, nhóm tác vụ, phạm vi, yêu cầu chức năng/phi chức năng và tiêu chí | Đặc tả bài toán, yêu cầu, kế hoạch |
| 2 | Thu thập, đánh giá, phân loại nguồn dữ liệu; ghi nguồn và quyền sử dụng | Danh mục nguồn, dữ liệu thô |
| 3 | Làm sạch, chuẩn hóa, loại trùng, chia tập; khảo sát tokenizer, mô hình và môi trường | Dataset phiên bản đầu, pipeline |
| 4 | Thiết kế và huấn luyện Transformer decoder-only từ đầu | Code, config, log, checkpoint A |
| 5 | Chọn pretrained model, chuẩn bị dữ liệu và fine-tune | Model B, log, checkpoint/adapter |
| 6 | Hoàn thiện test set và rubric; đánh giá hai mô hình | Bộ test và kết quả sơ bộ |
| 7 | Xây kho tri thức, RAG, kiểm soát phạm vi và quản lý ngữ cảnh | RAG và hội thoại |
| 8 | Xây API AI, tích hợp chatbot và luồng ASR–LLM–TTS | Bản tích hợp và kiểm thử sơ bộ |
| 9 | Đánh giá lại, kiểm thử tích hợp, độ trễ và ASR/TTS | Kết quả thực nghiệm cuối |
| 10 | Hoàn thiện báo cáo, mã nguồn, cấu hình, tài liệu và demo | Bộ bàn giao |

### 46.1. Checklist theo tuần

#### Tuần 1 - Phân tích
- [ ] Chốt phạm vi tiếng Trung du lịch.
- [ ] Liệt kê tác vụ chat và voice.
- [ ] Xác định input/output.
- [ ] Xác định tiêu chí thành công.
- [ ] Khảo sát website HanMate và luồng backend.

#### Tuần 2 - Thu thập dữ liệu
- [ ] Lập danh sách nguồn.
- [ ] Kiểm tra quyền sử dụng.
- [ ] Thu thập dữ liệu từ vựng.
- [ ] Thu thập dữ liệu ngữ pháp.
- [ ] Thu thập hội thoại và tình huống.
- [ ] Lưu metadata nguồn.

#### Tuần 3 - Tiền xử lý
- [ ] Chuẩn hóa Unicode.
- [ ] Loại dữ liệu lỗi/trùng.
- [ ] Chuẩn hóa schema.
- [ ] Phân loại chủ đề.
- [ ] Chia train/validation/test.
- [ ] Khảo sát tokenizer và mô hình.
- [ ] Kiểm tra môi trường Python/PyTorch.

#### Tuần 4 - Mô hình A
- [ ] Cài tokenizer.
- [ ] Viết decoder-only Transformer.
- [ ] Viết data loader.
- [ ] Viết training loop.
- [ ] Theo dõi loss.
- [ ] Lưu checkpoint.
- [ ] Thử sinh văn bản.

#### Tuần 5 - Mô hình B
- [ ] Lập danh sách pretrained model.
- [ ] Kiểm tra model card và giấy phép.
- [ ] Kiểm tra khả năng chạy.
- [ ] Chuẩn hóa instruction dataset.
- [ ] Fine-tune hoặc LoRA.
- [ ] Lưu log và adapter/checkpoint.

#### Tuần 6 - Đánh giá
- [ ] Hoàn thiện test set.
- [ ] Viết rubric.
- [ ] Chạy cùng bộ test cho A và B.
- [ ] Ghi kết quả định lượng.
- [ ] Phân tích lỗi.

#### Tuần 7 - RAG
- [ ] Xây kho tri thức.
- [ ] Chọn chunking.
- [ ] Chọn embedding.
- [ ] Tạo vector index.
- [ ] Kiểm tra truy xuất.
- [ ] Xử lý thiếu căn cứ.
- [ ] Xử lý câu hỏi ngoài phạm vi.

#### Tuần 8 - API và tích hợp
- [ ] Tạo FastAPI.
- [ ] Nạp mô hình đã chọn.
- [ ] Tạo endpoint chat.
- [ ] Tích hợp backend Java.
- [ ] Tích hợp giao diện React.
- [ ] Thử ASR.
- [ ] Thử TTS.
- [ ] Kiểm thử hội thoại theo lượt.

#### Tuần 9 - Kiểm thử cuối
- [ ] Kiểm thử end-to-end.
- [ ] Kiểm thử đầu vào lỗi.
- [ ] Kiểm thử thiếu dữ liệu.
- [ ] Kiểm thử ngoài phạm vi.
- [ ] Đo latency.
- [ ] Đo tài nguyên.
- [ ] Đánh giá CER/WER nếu có transcript.
- [ ] Hoàn thiện bảng so sánh.

#### Tuần 10 - Bàn giao
- [ ] Làm sạch source code.
- [ ] Hoàn thiện README.
- [ ] Hoàn thiện hướng dẫn cài đặt.
- [ ] Kiểm tra khả năng chạy lại.
- [ ] Đóng gói dữ liệu/mô hình trong phạm vi được phép.
- [ ] Hoàn thiện báo cáo.
- [ ] Chuẩn bị kịch bản demo và bảo vệ.

---

# PHẦN XVI. LỖI THƯỜNG GẶP VÀ CÁCH XỬ LÝ

## 47. Lỗi môi trường Python

### `python` hoặc `py` không được nhận diện

- Kiểm tra Python đã cài chưa.
- Kiểm tra PATH.
- Chạy `py -0p` để xem các bản Python.
- Mở terminal mới sau khi cài.

### Không kích hoạt được virtual environment

Chạy trong PowerShell:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
```

### Lỗi cài PyTorch/CUDA

- Kiểm tra GPU NVIDIA và driver.
- Kiểm tra phiên bản Python.
- Dùng lệnh cài đặt chính thức của PyTorch.
- Kiểm tra `torch.cuda.is_available()`.
- Nếu không có GPU phù hợp, dùng bản CPU và giảm quy mô thử nghiệm.

### Lỗi thiếu RAM/VRAM

- Giảm batch size.
- Giảm context length.
- Dùng mô hình nhỏ hơn.
- Thử LoRA/PEFT nếu phù hợp.
- Dùng gradient accumulation nếu cần.
- Không chạy nhiều tác vụ nặng đồng thời.

## 48. Lỗi tích hợp API

### Frontend không gọi được AI

Kiểm tra lần lượt:

1. AI service có chạy không?
2. `/api/health` có trả OK không?
3. Nếu đang kiểm thử local, `/api/health/database` có kết nối được tới MySQL không?
4. Port và Docker network có đúng không?
5. Timeout có quá ngắn không?
6. Schema JSON giữa Java và Python có khớp không?

### AI trả lời nhưng không có căn cứ

- Kiểm tra kho tri thức đã được nạp chưa.
- Kiểm tra embedding.
- Kiểm tra top-k.
- Kiểm tra chunking.
- Kiểm tra metadata và ngưỡng truy xuất.
- Kiểm tra prompt và logic từ chối.
- Thêm test riêng cho câu hỏi thiếu căn cứ.

### Mô hình không nạp được

- Kiểm tra đúng đường dẫn checkpoint.
- Kiểm tra model config và tokenizer.
- Kiểm tra phiên bản thư viện.
- Kiểm tra dung lượng RAM/VRAM.
- Kiểm tra checkpoint có đầy đủ file hay không.
- Kiểm tra quyền sử dụng và nguồn mô hình.

---

# PHẦN XVII. SẢN PHẨM BÀN GIAO VÀ TIÊU CHÍ HOÀN THÀNH

## 49. Danh sách sản phẩm

Theo đề cương, các sản phẩm cần hướng tới:

1. Bộ dữ liệu tiếng Trung du lịch có nguồn, quyền sử dụng và tài liệu tiền xử lý.
2. Mã nguồn, cấu hình, log và checkpoint mô hình Transformer huấn luyện từ đầu.
3. Mã nguồn, cấu hình, log và checkpoint/adapter mô hình pretrained fine-tune.
4. Bộ kiểm thử độc lập và rubric.
5. Báo cáo đánh giá và so sánh hai mô hình.
6. Kho tri thức và cơ chế RAG.
7. Cơ chế kiểm soát phạm vi và xử lý thiếu căn cứ.
8. Dịch vụ AI tích hợp website HanMate.
9. Chatbot văn bản.
10. Hội thoại giọng nói theo phạm vi triển khai.
11. Tài liệu cài đặt, vận hành, hướng dẫn sử dụng.
12. Kịch bản kiểm thử và bản trình diễn.

## 50. Điều kiện nghiệm thu nội bộ

- [ ] Website hiện tại vẫn hoạt động sau khi tích hợp.
- [ ] Backend Java gọi được dịch vụ AI.
- [ ] Dịch vụ AI có health check.
- [ ] Chatbot xử lý được các tác vụ đã chốt.
- [ ] Mô hình A có code, log và checkpoint.
- [ ] Mô hình B có thông tin nguồn, giấy phép, log và checkpoint/adapter.
- [ ] Hai mô hình được đánh giá trên cùng test set.
- [ ] RAG truy xuất được dữ liệu liên quan.
- [ ] Hệ thống có thông báo thiếu căn cứ.
- [ ] Hệ thống từ chối câu hỏi ngoài phạm vi.
- [ ] ASR/TTS hoạt động nếu nằm trong phạm vi demo.
- [ ] Có đo thời gian phản hồi và tài nguyên.
- [ ] Có hướng dẫn cài đặt từ môi trường sạch.
- [ ] Không có secret trong repository.
- [ ] Kết quả báo cáo phản ánh số liệu thực nghiệm thật.

---

# PHẦN XVIII. CÁC QUYẾT ĐỊNH KỸ THUẬT CÒN MỞ

## 51. Danh sách cần chốt trước khi triển khai chính thức

| Hạng mục | Hiện trạng | Cách quyết định |
|---|---|---|
| Python version | Đề xuất 3.11+ | Kiểm tra tương thích thư viện |
| Framework huấn luyện | Chưa chốt | Thử PyTorch |
| Tokenizer mô hình A | Chưa chốt | So sánh character/subword |
| Pretrained model B | Chưa chốt | Hỗ trợ tiếng Trung, giấy phép, tài nguyên |
| Fine-tuning | Chưa chốt | Full fine-tune hoặc PEFT/LoRA |
| Embedding model | Chưa chốt | Kiểm tra tiếng Trung và tiếng Việt |
| Vector store | Chưa chốt | MySQL lưu nội dung/metadata; thử FAISS local nếu cần vector search |
| ASR | Chưa chốt | Chất lượng tiếng Trung, tốc độ, giấy phép |
| TTS | Chưa chốt | Giọng tiếng Trung, chất lượng và tốc độ |
| Giao thức API | Đề xuất REST | Thống nhất Java/Python |
| Lưu phiên hội thoại | Chưa chốt | Căn cứ kiến trúc và chính sách dữ liệu |
| Nơi chạy AI service | Chưa chốt | Căn cứ GPU/CPU và chi phí |

## 52. Phiếu ghi nhận quyết định

Sử dụng mẫu sau mỗi khi chốt một công nghệ:

```text
Hạng mục:
Công nghệ được chọn:
Phiên bản:
Lý do lựa chọn:
Các phương án đã thử:
Kết quả thử nghiệm:
Yêu cầu phần cứng:
Giấy phép:
Hạn chế:
Ngày quyết định:
Người thực hiện:
```

---

# PHỤ LỤC A. LỆNH KIỂM TRA NHANH

## A.1. Kiểm tra công cụ

```powershell
git --version
node -v
npm -v
java -version
python --version
docker --version
docker compose version
```

## A.2. Kiểm tra PyTorch

```powershell
python -c "import torch; print(torch.__version__); print(torch.cuda.is_available())"
```

## A.3. Kiểm tra thư viện AI

```powershell
python -c "import transformers, datasets, peft, fastapi; print('AI packages OK')"
```

## A.4. Kiểm tra API

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health
```

## A.5. Kiểm tra Docker

```powershell
docker compose config
docker compose ps
docker compose logs -f ai-service
```

Kiểm tra database local:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health/database
```

---

# PHỤ LỤC B. TÀI LIỆU THAM KHẢO KỸ THUẬT

Các liên kết chính thức để tra cứu phiên bản và hướng dẫn cài đặt. Cần kiểm tra tài liệu tương ứng với phiên bản thực tế đang sử dụng.

- Python: https://www.python.org/
- PyTorch - cài đặt: https://pytorch.org/get-started/locally/
- PyTorch - tài liệu: https://pytorch.org/docs/stable/index.html
- Hugging Face Transformers: https://huggingface.co/docs/transformers/
- Hugging Face Datasets: https://huggingface.co/docs/datasets/
- Hugging Face PEFT: https://huggingface.co/docs/peft/
- FastAPI: https://fastapi.tiangolo.com/
- Uvicorn: https://www.uvicorn.org/
- sentence-transformers: https://www.sbert.net/
- FAISS: https://github.com/facebookresearch/faiss
- React: https://react.dev/
- Vite: https://vite.dev/
- Spring Boot: https://docs.spring.io/spring-boot/
- Docker: https://docs.docker.com/
- MySQL 8.0: https://dev.mysql.com/doc/refman/8.0/en/
- MySQL Connector/Python: https://dev.mysql.com/doc/connector-python/en/

---

# PHỤ LỤC C. NGUYÊN TẮC CẬP NHẬT TÀI LIỆU

Sau mỗi giai đoạn, cập nhật:

1. Công nghệ thực tế đã dùng và phiên bản.
2. Lệnh cài đặt đã kiểm chứng.
3. Cấu trúc thư mục thực tế.
4. Cách chạy từng dịch vụ.
5. Biến môi trường cần thiết (không ghi giá trị secret).
6. Dataset version và nguồn.
7. Model/tokenizer/checkpoint version.
8. Kết quả thực nghiệm.
9. Lỗi đã gặp và cách xử lý.
10. Các giới hạn còn tồn tại.

**Không ghi “đã hoàn thành” nếu mới chỉ có kế hoạch hoặc code mẫu.** Phân biệt rõ phần đã chạy được, phần đang phát triển và phần dự kiến.

---

## KẾT LUẬN

Hướng triển khai phù hợp với đề cương là giữ nguyên website HanMate hiện có, xây dựng dịch vụ AI riêng và kết nối qua API. Phần AI cần có pipeline dữ liệu rõ ràng, hai hướng mô hình để thực nghiệm, RAG để khai thác kho tri thức, cùng luồng ASR–LLM–TTS cho hội thoại giọng nói.

Thứ tự triển khai nên đi từ môi trường và dữ liệu, tới mô hình A/B, đánh giá, RAG, API, tích hợp website, giọng nói và cuối cùng là đóng gói/bàn giao. Mọi lựa chọn mô hình và thư viện phải được kiểm tra bằng thử nghiệm thực tế, giấy phép và tài nguyên máy; mọi kết quả báo cáo phải lấy từ thực nghiệm đã chạy.
