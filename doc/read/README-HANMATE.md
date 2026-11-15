# HanMate – môi trường chạy local

## 1. Thành phần
- Frontend: React + Vite, build bằng Docker và phục vụ qua Nginx.
- Backend: Java 25 LTS + Spring Boot.
- Database: Cloudflare D1 thông qua Database Worker.
- Local: D1 chạy local bên trong container Worker; dữ liệu được giữ trong Docker volume `hanmate-worker-state`.
- Gói source Worker nhận được hiện chỉ có Database Worker; chưa có source Media Worker/R2.

## 2. Yêu cầu
- Docker Desktop và Docker Compose.
- Gmail có bật xác minh 2 bước và đã tạo Google App Password.

Không cần cài Java, Node.js hoặc Wrangler trên máy để chạy bằng Docker Compose.

## 3. Cấu hình lần đầu (Windows PowerShell)
Tại thư mục `HanMate`, sao chép `.env.example` thành `.env`:

```powershell
Copy-Item .env.example .env
```

Tạo ba secret riêng biệt. Chạy đoạn sau ba lần để tạo chuỗi Base64 ngẫu nhiên:

```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
[Convert]::ToBase64String($bytes)
```

Điền lần lượt:
- `JWT_SECRET`: Base64 của 32 byte ngẫu nhiên (Backend giải mã khóa theo Base64).
- `DATABASE_WORKER_SECRET`: secret ngẫu nhiên tối thiểu 32 ký tự. Worker dùng làm `API_SECRET`, Backend dùng cùng giá trị làm `DATABASE_WORKER_SECRET`.
- `OTP_PEPPER`: secret ngẫu nhiên riêng, tối thiểu 32 ký tự.

Điền `MAIL_USERNAME` là Gmail và `MAIL_PASSWORD` là Google App Password, không phải mật khẩu Gmail thông thường. Không gửi secret qua chat hoặc commit file `.env`.

`VITE_GOOGLE_CLIENT_ID` có thể để trống khi kiểm tra đăng ký/đăng nhập email. Google Sign-In chưa có endpoint xác thực hoàn chỉnh ở Backend trong source được cung cấp.

## 4. Khởi chạy

```powershell
docker compose up -d --build
```

Lần đầu Docker sẽ build Worker, tạo `.dev.vars` bên trong container, áp dụng migration D1 local `0001`–`0004`, khởi động Backend sau khi Worker healthy, sau đó build Frontend.

Mở website: <http://localhost:5174>

Backend health: <http://localhost:8081/api/v1/health>

## 5. Kiểm tra log và dừng

```powershell
docker compose ps
docker compose logs -f database-worker backend frontend
docker compose down
```

Khi sửa source, chạy lại `docker compose up -d --build`. Dữ liệu D1 local được giữ trong volume. Chỉ reset database nếu thực sự muốn xóa dữ liệu:

```powershell
docker compose down -v
```

## 6. Những thay đổi trong gói này
- Thêm các route Worker mà `DatabaseWorkerClient` đang gọi: OTP request, OTP verify và password reset.
- Thêm migration `0004_auth_otp_and_password_reset.sql`.
- OTP lưu dạng hash, hết hạn 5 phút theo Backend, giới hạn nhập sai, giới hạn gửi lại và chỉ sử dụng một lần.
- Xác minh OTP đăng ký tạo tài khoản `STUDENT` và đánh dấu email đã xác minh.
- Password reset dùng token hash một lần; sau khi đổi mật khẩu, các phiên đăng nhập hiện tại bị thu hồi.
- Chuyển Worker thành service trong Docker Compose; Backend gọi qua DNS nội bộ `database-worker`, không phụ thuộc `host.docker.internal`.
- Không đưa `.env`, `.dev.vars`, `node_modules`, `.wrangler` hoặc `target` vào gói source.
- Không chỉnh sửa CSS.

## 7. Giới hạn source đầu vào
Source được cung cấp hiện có Frontend và Backend authentication cơ bản, nhưng Backend Java mới có `AuthController`, health check và test controller; chưa có các controller/API nghiệp vụ cho lớp học, Topic, Lesson, Quiz hoặc quản lý tài khoản Admin. Gói Worker đầu vào cũng chưa có Media Worker/R2. Vì vậy gói này giúp cấu trúc hiện có khởi chạy và sửa luồng OTP; không thể khẳng định các chức năng nghiệp vụ chưa có API đã hoạt động.

Google Sign-In có nút gọi từ Frontend nhưng Backend source chưa có `POST /api/v1/auth/google`; không bật Google Sign-In cho đến khi bổ sung xác minh ID token phía Backend.

## 8. D1 production trên Cloudflare
Docker Compose dùng D1 local để chạy độc lập. Khi triển khai production, cần cấu hình D1 đúng `database_id` trong `workers/database-worker/wrangler.jsonc`, áp dụng migration remote và deploy Worker:

```bash
cd workers/database-worker
npx wrangler d1 migrations apply hanmate-db --remote
npx wrangler secret put API_SECRET
npx wrangler deploy
```

Đặt cùng giá trị secret vào `DATABASE_WORKER_SECRET` của Backend production. Không dùng secret local cho production.
