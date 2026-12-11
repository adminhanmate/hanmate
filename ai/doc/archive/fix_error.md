# HANMATE AI – TIẾN ĐỘ DỰ ÁN

**Ngày cập nhật:** 08/12/2026  
**Thư mục:** `D:\Do_an\hanmate\ai\project`

## 1. Trạng thái đã hoàn thành

| Hạng mục | Trạng thái |
|---|---|
| MySQL80 | Đang chạy |
| Python virtual environment | Đã có |
| Kích hoạt `.venv` | Thành công |
| FastAPI | Khởi động thành công |
| Uvicorn | Hoạt động |
| API TTS voices | 200 OK |
| API TTS synthesize | 200 OK |
| ONNX Runtime | Đã khởi tạo, có cảnh báo |
| API hội thoại | Chưa hoàn thành – 401 |

## 2. Cấu trúc đã xác định

```text
project/
├── .venv/
├── app/
│   ├── main.py
│   ├── database.py
│   ├── admin_auth.py
│   ├── routes/
│   │   ├── conversations.py
│   │   ├── admin_ai.py
│   │   └── tts.py
│   └── services/
│       ├── conversation_model.py
│       └── speech_recognition.py
└── requirements.txt
```

## 3. Lệnh khởi động đã chạy thành công

Mở PowerShell:

```powershell
cd D:\Do_an\hanmate\ai\project
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Log xác nhận:

```text
Uvicorn running on http://127.0.0.1:8000
Started server process
Application startup complete.
```

**Lưu ý:** Giữ cửa sổ PowerShell chạy Uvicorn mở trong khi kiểm thử API.

## 4. Các API hiện có

| Endpoint | Chức năng |
|---|---|
| `GET /` | Kiểm tra dịch vụ |
| `GET /api/health` | Health check |
| `GET /api/health/database` | Kiểm tra MySQL |
| `GET /api/gpu` | Kiểm tra GPU |
| `GET /api/health/models` | Kiểm tra mô hình AI |
| `POST /api/health/warmup` | Khởi động mô hình văn bản |
| `POST /api/health/warmup/speech` | Khởi động mô hình nhận dạng giọng nói |

Swagger:

http://127.0.0.1:8000/docs

## 5. Kết quả thực tế đã ghi nhận

### TTS

```text
GET /api/v1/tts/voices 200 OK
POST /api/v1/tts/synthesize 200 OK
```

TTS đã hoạt động ở mức API trả về thành công.

### ONNX Runtime

Đã xuất hiện các cảnh báo:

- Memcpy nodes được thêm vào CUDA graph.
- Một số node được thực thi bằng CPU.
- ScatterND cảnh báo về indices trùng lặp.

Chưa có bằng chứng các cảnh báo này gây lỗi chức năng.

**Không tự ý cài lại CUDA, ONNX Runtime hoặc PyTorch.**

### API hội thoại

Khi gọi:

```text
POST /api/v1/conversations
```

Máy chủ trả về:

```text
401 Unauthorized
```

Đây là lỗi xác thực, không phải lỗi kết nối TCP đến FastAPI.

Chưa xác nhận được nguyên nhân chính xác vì chưa kiểm tra mã xác thực.

## 6. Cách tiếp tục lần sau

### Bước 1: Khởi động MySQL

```powershell
Get-Service MySQL80
```

Nếu chưa chạy:

```powershell
Start-Service MySQL80
```

### Bước 2: Khởi động FastAPI

```powershell
cd D:\Do_an\hanmate\ai\project
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Bước 3: Kiểm tra sức khỏe dịch vụ

Mở PowerShell thứ hai:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health
```

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health/database
```

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health/models | Format-List
```

### Bước 4: Kiểm tra xác thực

Đọc ba file:

```powershell
Get-Content .\app\admin_auth.py
```

```powershell
Get-Content .\app\routes\conversations.py
```

```powershell
Get-Content .\app\routes\admin_ai.py
```

Mục tiêu:

- Xác định API hội thoại yêu cầu loại token nào.
- Xác định Spring Boot cấp token hay FastAPI có cơ chế đăng nhập riêng.
- Xác định JWT secret và cách xác minh token.
- Xác định quyền truy cập và quyền sở hữu cuộc hội thoại.

Không vô hiệu hóa xác thực để vượt qua lỗi 401.

Không chia sẻ JWT thật, mật khẩu hoặc secret.

## 7. Kế hoạch kiểm thử hội thoại

Sau khi giải quyết xác thực:

1. Tạo hội thoại:
   - Title: `Hotel practice`
   - Mode: `topic`
   - Scenario: `hotel`

2. Gọi API start để tạo lời mở đầu.

3. Gửi câu tiếng Trung:

```text
我想订一个房间。
```

4. Nhận phản hồi AI.

5. Kiểm tra tin nhắn được lưu trong MySQL.

6. Truy xuất lại hội thoại.

7. Kiểm tra lịch sử vẫn tồn tại sau các request mới.

Sử dụng đúng schema thực tế trong Swagger và `conversations.py`.

## 8. Kiến trúc HanMate cần duy trì

- Spring Boot: nghiệp vụ website và quản lý người dùng.
- FastAPI: dịch vụ AI độc lập.
- MySQL: dữ liệu riêng của AI.
- Cloudflare: phần lưu trữ và thông tin người dùng theo kiến trúc hiện tại.

Mục tiêu dài hạn: AI có thể truy xuất lịch sử trò chuyện phù hợp với đúng người dùng, tiếp tục hỗ trợ học tập mà không phải đưa toàn bộ lịch sử vào mỗi request.

## 9. Checklist tiến độ

- [x] MySQL80 đang chạy.
- [x] Có môi trường `.venv`.
- [x] Kích hoạt `.venv`.
- [x] Xác định đúng file `app/main.py`.
- [x] Xác định đúng lệnh Uvicorn.
- [x] FastAPI khởi động thành công.
- [x] TTS voices trả về 200.
- [x] TTS synthesize trả về 200.
- [ ] Xác nhận API health.
- [ ] Xác nhận kết nối MySQL qua API health.
- [ ] Xác định cơ chế xác thực.
- [ ] Khắc phục 401.
- [ ] Tạo hội thoại Hotel.
- [ ] Kiểm tra AI phản hồi.
- [ ] Xác nhận lịch sử được lưu trong MySQL.
- [ ] Xác nhận truy xuất lại lịch sử.

---

**ĐIỂM BẮT ĐẦU LẦN SAU:**

Đọc `app/admin_auth.py`, `app/routes/conversations.py` và `app/routes/admin_ai.py` để xử lý lỗi 401.

Không cần cài lại FastAPI hoặc tạo lại môi trường Python.
