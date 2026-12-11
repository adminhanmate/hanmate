# Cài đặt môi trường và chạy AI service

Hướng dẫn này dành cho Windows PowerShell, chạy riêng AI service và MySQL local. Backend website, Spring Boot và Cloudflare D1 không bị thay đổi.

> **Trạng thái hiện tại:** local text chat dùng Qwen2.5-0.5B-Instruct; voice-turn dùng Whisper Base cho ASR và Kokoro ONNX local làm ứng viên TTS. Text, ASR và TTS bắt buộc chạy inference trên GPU CUDA; không tự chuyển sang CPU khi CUDA không khả dụng. Admin tải `.onnx` + voice pack `.bin`, đăng ký speaker Mandarin có giới tính và chỉ kích hoạt sau khi nghe thử/đánh giá. Câu nghe thử dùng tiếng Trung; giọng nam tự xưng 王林 (Vương Lâm), giọng nữ tự xưng 李慕婉 (Lý Mộ Uyển). Người học chỉ chọn giọng nam cho Vương Lâm, nữ cho Lý Mộ Uyển; danh mục giọng đến từ FastAPI thay vì voice cài trên thiết bị. Chưa có weights TTS mặc định hoặc benchmark chất lượng/độ trễ. Đầu ra hội thoại được giới hạn tối đa 112 token mỗi lượt role-play và 128 token cho chat tự do để giảm thời gian chờ; lượt đầu sau khi khởi động vẫn cần nạp model. Đã có truy xuất tài liệu baseline theo từ khóa, chưa dùng embedding/vector search; dữ liệu tri thức chưa được dùng để fine-tune. Bộ ca kiểm thử được quản lý riêng và cần đánh giá thủ công theo rubric. API hội thoại chưa có xác thực, chỉ dùng local.

## 1. Yêu cầu

- Python 3.11.
- MySQL Server 8.0 đang chạy trên `127.0.0.1:3306` (MySQL80). MySQL Workbench là công cụ quản trị, không phải database server.
- Một tài khoản quản trị MySQL để tạo database và tài khoản AI.
- Model inference yêu cầu NVIDIA GPU với CUDA. PyTorch text/ASR và ONNX Runtime GPU cho TTS phải nhận diện được CUDA; service trả lỗi thay vì chạy inference CPU nếu GPU/provider không khả dụng.
- Trình duyệt/hệ điều hành cần có giọng đọc tiếng Trung zh-CN để phát câu trả lời giọng nói.

Không nhầm MySQL80 cổng `3306` với MySQL XAMPP cổng `3307`.

Kiểm tra service MySQL trong PowerShell:

```powershell
Get-Service MySQL80
```

## 2. Cấu hình `.env`

Mở file `.env` tại thư mục gốc `D:\Do_an\hanmate\.env` và thêm các biến sau, không xóa hoặc ghi đè các biến đang có:

```env
AI_DB_HOST=127.0.0.1
AI_DB_PORT=3306
AI_DB_NAME=hanmate_ai
AI_DB_USER=hanmate_ai
AI_DB_PASSWORD=THAY_BANG_MAT_KHAU_LOCAL_DAI_VA_RIENG
```

Đặt mật khẩu local dài và khó đoán. Có thể dùng ký tự như `@`; nếu giá trị có `#` hoặc khoảng trắng, đặt toàn bộ giá trị trong dấu nháy kép. Không commit hoặc gửi nội dung `.env`. Xem [.env.example](../../.env.example) để tham khảo tên biến; các giá trị trong đó chỉ là placeholder.

## 3. Tạo môi trường Python và cài dependencies

Chạy các lệnh sau trong PowerShell:

```powershell
Set-Location D:\Do_an\hanmate\ai\project

if (-not (Test-Path .venv\Scripts\python.exe)) {
    python -m venv .venv
}

.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip install --no-deps --force-reinstall onnxruntime-gpu==1.20.2
```

Dependencies nằm trong [requirements.txt](./requirements.txt). Không cần kích hoạt virtual environment; các lệnh gọi trực tiếp Python bên trong `.venv`.

Dừng AI service trước khi cài/cập nhật dependencies. Bước thứ hai cài lại gói GPU sau gói CPU dùng chung namespace `onnxruntime`, để provider CUDA không bị ghi đè. ONNX Runtime GPU được ghim ở phiên bản 1.20.2 cho driver CUDA 12.0 hiện tại. Trên Windows, requirements cài thêm CUDA Runtime 12.0, cuBLAS 12.0 và cuDNN 9; service tự thêm các thư mục DLL này vào đường dẫn nạp thư viện. Xác nhận PyTorch thấy GPU qua `http://127.0.0.1:8000/api/gpu`; ONNX Runtime cần có `CUDAExecutionProvider` để TTS hoạt động.

Lần đầu dùng text hoặc voice chat cần Internet để tải model weights (`Qwen/Qwen2.5-0.5B-Instruct` và `openai/whisper-base`) vào Hugging Face cache. Các lần inference tiếp theo chạy local. Có thể đặt `AI_TEXT_MODEL` và `AI_ASR_MODEL` trong `.env` để đổi model; kiểm tra tương thích và giấy phép trước khi thay.

## 4. Tạo database, tài khoản và schema AI

Chạy:

```powershell
.\.venv\Scripts\python.exe scripts\setup_mysql.py
```

Script đọc `AI_DB_PASSWORD` từ `.env`, sau đó hỏi:

1. **MySQL admin host/IP:** nhấn Enter để dùng `127.0.0.1`. Đây là host, không phải port; port được lấy từ `AI_DB_PORT`.
2. **MySQL admin user:** nhấn Enter để dùng `root`, hoặc nhập tài khoản admin của bạn.
3. **MySQL admin password:** nhập mật khẩu admin. Ký tự nhập không hiển thị và mật khẩu này không được lưu vào `.env`.

Script tạo database `hanmate_ai`, đặt/cập nhật mật khẩu tài khoản ứng dụng theo `AI_DB_PASSWORD`, cấp quyền CRUD giới hạn và áp dụng tuần tự các migration SQL được đánh số, gồm schema tài liệu AI và bảng ca kiểm thử. Cần chạy lại script bằng tài khoản quản trị MySQL khi có migration mới. Khi thành công, sẽ hiện `Local AI database and schema are ready.`

Sau khi chạy migration, đăng nhập trang quản trị website và mở mục **Tài liệu AI** để tạo tài liệu và ca kiểm thử. Chỉ tài liệu đang dùng thuộc tập Huấn luyện được đưa vào ngữ cảnh hội thoại; tập Xác thực/Kiểm thử không được truy xuất để tránh rò rỉ dữ liệu. Chỉ thêm nội dung có nguồn và quyền sử dụng phù hợp.

Nếu nhập `3306` tại câu hỏi host/IP, script sẽ giải thích và hỏi lại. Nhấn Enter để dùng host mặc định.

`000_setup_mysql.sql` chỉ là phương án thiết lập thủ công trong Workbench. SQL không tự đọc được `.env`; nếu chạy thủ công, phải thay placeholder bằng tay. Thông thường, hãy dùng `setup_mysql.py`.

## 5. Chạy AI service

Trong thư mục `D:\Do_an\hanmate\ai\project`, chạy:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Giữ cửa sổ PowerShell này mở khi sử dụng service. Service chỉ bind vào máy local.

### Docker và máy GPU thuê

Docker image chứa CUDA runtime/cuDNN, không chứa NVIDIA driver. Cài driver NVIDIA và NVIDIA Container Toolkit trên host GPU; Compose đã khai báo `gpus: all`. `kokoro-onnx` kéo `onnxruntime` CPU như dependency gián tiếp, vì vậy image gỡ gói CPU và cài lại `onnxruntime-gpu` sau khi cài dependencies. Build kiểm tra đúng phiên bản GPU runtime và dừng nếu thiếu `CUDAExecutionProvider`. Healthcheck cũng yêu cầu cả PyTorch CUDA lẫn ONNX CUDA provider, tránh báo healthy khi GPU chưa sẵn sàng.

Sau khi chạy Docker, kiểm tra `docker compose exec ai nvidia-smi` và `http://127.0.0.1:8000/api/gpu`; kết quả cần có `cuda_available: true` và `cuda_execution_provider_available: true`. Với GPU thuê, chạy AI container trên chính host GPU và kết nối backend qua mạng riêng hoặc reverse proxy TLS. Không trỏ production về `127.0.0.1` của máy cá nhân hay mở trực tiếp API AI chưa được bảo vệ ra Internet.

## 6. Kiểm tra health và thử lưu hội thoại

Mở một cửa sổ PowerShell khác:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health
Invoke-RestMethod http://127.0.0.1:8000/api/health/database
Invoke-RestMethod http://127.0.0.1:8000/api/health/models
Invoke-RestMethod -Method Post http://127.0.0.1:8000/api/health/warmup
```

- `/api/health` xác nhận FastAPI đang chạy.
- `/api/gpu` xác nhận PyTorch và ONNX Runtime nhận GPU CUDA.
- `/api/health/database` phải trả `status: healthy` và `database: mysql`.
- `/api/health/models` hiển thị model ID; `*_loaded: false` là bình thường trước khi warm-up.
- `/api/health/warmup` nạp model văn bản lên GPU để lượt chat đầu không phải chờ tải model. Frontend tự gọi endpoint này khi mở trang AI; nếu CUDA không sẵn sàng, endpoint trả lỗi thay vì dùng CPU.
- Admin TTS cần chạy migration `003_ai_tts.sql` (được `scripts/setup_mysql.py` chạy cùng các migration khác), sau đó tải lên model Kokoro `.onnx` và voice pack `.bin`. File weights được lưu trong `AI_TTS_MODEL_DIR` hoặc mặc định tại `ai/project/models/tts`; thư mục này không được commit.
- Có thể mở `http://127.0.0.1:8000/docs` để xem API hiện có.

Để dừng service, quay lại cửa sổ đang chạy Uvicorn và nhấn `Ctrl+C`.

Để thử tạo hội thoại theo chủ đề, sinh câu mở đầu, gửi một lượt text và đọc lịch sử:

```powershell
$conversation = Invoke-RestMethod `
    -Method Post `
    -Uri http://127.0.0.1:8000/api/v1/conversations `
    -ContentType "application/json" `
    -Body (@{
        title = "Hotel practice"
        mode = "topic"
        scenario = "hotel"
    } | ConvertTo-Json)

$conversationUrl = "http://127.0.0.1:8000/api/v1/conversations/$($conversation.id)"

$opening = Invoke-RestMethod `
    -Method Post `
    -Uri "$conversationUrl/start"

$turn = Invoke-RestMethod `
    -Method Post `
    -Uri "$conversationUrl/turns" `
    -ContentType "application/json" `
    -Body (@{
        content = "我想订一个房间。"
        task_type = "conversation"
    } | ConvertTo-Json)

$conversation
$opening
$turn
Invoke-RestMethod $conversationUrl
```

Voice endpoint nạp Whisper ở lần gọi đầu và có thể chờ tải model. Endpoint nhận body âm thanh `audio/webm`, `audio/wav` hoặc định dạng audio được PyAV hỗ trợ tại `POST /api/v1/conversations/{id}/voice-turn`. Frontend cần chạy tại `http://localhost:5174` (Docker) hoặc `http://localhost:5173` (Vite); CORS mặc định chỉ cho phép các origin loopback này. Ghi âm cần người dùng cấp quyền micro.

TTS dùng Kokoro ONNX với ONNX Runtime GPU chạy local trên CUDA và không gọi dịch vụ inference bên thứ ba. Nếu ONNX Runtime không có `CUDAExecutionProvider`, TTS báo lỗi thay vì fallback sang CPU. Giao diện admin yêu cầu metadata nguồn/giấy phép; speaker mới mặc định chưa kích hoạt để admin nghe thử và đánh giá tiếng Trung, độ trễ, tài nguyên trước khi dùng trong hội thoại. Câu nghe thử là `你好，我是{name}。很高兴能陪伴你。人生如梦，岁月如歌。有些相遇，注定难以忘怀。无论前方有多少困难，都不要忘记自己的初心。`; speaker `zm_` thay `{name}` bằng 王林, speaker `zf_` bằng 李慕婉.

Phản hồi giọng nói được tổng hợp bằng Kokoro ONNX local theo speaker ID đã chọn cho hồ sơ AI. Nếu admin chưa tải và kích hoạt giọng cùng giới tính, giao diện báo rõ và không fallback sang voice khác. Tên và ID giọng của hai hồ sơ lưu trong localStorage, danh mục giọng được quản lý tập trung trong MySQL AI. Âm thanh thu được chỉ gửi tới FastAPI local để nhận dạng, không ghi vào MySQL. API hội thoại không có xác thực và danh sách dùng chung trong database local; không expose port `8000` ra mạng hoặc dùng production.

## 7. Xử lý lỗi thường gặp

| Lỗi | Cách kiểm tra |
|---|---|
| `AI MySQL database is not configured` | Kiểm tra các biến `AI_DB_*` trong `.env` ở thư mục gốc; khởi động lại Uvicorn sau khi sửa. |
| `AI MySQL database is unavailable` hoặc `Access denied` | Kiểm tra MySQL80 đang chạy, host/cổng đúng, và nhập đúng tài khoản admin khi chạy setup. Mật khẩu admin khác với `AI_DB_PASSWORD`. |
| Nhập nhầm `3306` ở câu hỏi host | Nhấn Enter để dùng `127.0.0.1`; `3306` là port và đã được lấy từ `.env`. |
| Cổng `8000` đang được sử dụng | Dừng tiến trình đang dùng cổng đó hoặc chọn port khác cho Uvicorn rồi dùng port mới khi kiểm tra URL. |
| Không tải được model | Kiểm tra Internet ở lần chạy đầu, dung lượng đĩa, quyền truy cập model repository và log Uvicorn. |
| CUDA hết bộ nhớ | Đóng ứng dụng GPU khác hoặc đặt model nhỏ hơn trong `AI_TEXT_MODEL`/`AI_ASR_MODEL`; lỗi được trả về thay vì dùng câu trả lời mẫu. |
| Không có CUDA/`CUDAExecutionProvider` | Kiểm tra driver NVIDIA, `torch.cuda.is_available()`, `onnxruntime-gpu`, CUDA Runtime 12.0 và cuDNN 9; hệ thống không fallback sang CPU. |
| Không nghe được TTS | Kiểm tra model/voice pack Kokoro đã tải và giọng cùng giới tính đã kích hoạt trong mục quản lý giọng TTS; nội dung hội thoại vẫn hiển thị bằng văn bản. |

Thông tin bí mật như mật khẩu admin/MySQL không cần gửi để được hỗ trợ; chỉ gửi thông báo lỗi đã loại bỏ thông tin nhạy cảm.
