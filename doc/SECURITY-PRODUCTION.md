# Bảo mật production — HanMate

Tài liệu này mô tả các biện pháp bảo mật đã được áp dụng trong code và các
bước **bắt buộc** phải làm ở hạ tầng/secret khi đưa hệ thống lên production.

## Đã áp dụng trong code

### Backend (Spring Boot — bản canonical nằm ở `backend/backend/`)

- **Rate limiting** (`RateLimitFilter`) cho các endpoint nhạy cảm theo
  IP + email (theo cửa sổ 60 giây): login 5 lần/email, OTP request,
  OTP verify, Google login, forgot-password reset, refresh. Vượt giới hạn
  trả `429 RATE_LIMITED` kèm `Retry-After`.
  Lưu ý: bộ đếm nằm **trong RAM của từng instance**. Khi scale nhiều
  instance, phải chuyển giới hạn này sang gateway chung hoặc Redis —
  nếu không kẻ tấn công chỉ bị chặn theo từng instance.
- **Login chống dò tài khoản**: luôn chạy một phép so sánh BCrypt (kể cả
  khi email không tồn tại, dùng dummy hash) và chỉ báo "đã khóa/chưa xác
  minh" **sau khi mật khẩu đúng**, nên timing và mã lỗi không còn tiết lộ
  email nào đã đăng ký.
- **BCrypt cost 12** cho hash mới (hash cũ cost 10 vẫn xác minh được vì
  cost nằm trong chuỗi hash).
- **JWT chặt hơn**: token có thêm `iss`, `aud`, `jti`; parser bắt buộc
  khớp issuer/audience và cho lệch đồng hồ tối đa 60 giây. `JWT_SECRET`
  phải giải mã ra tối thiểu 32 byte, ngược lại backend từ chối khởi động.
  Hệ quả khi deploy: access token cũ bị vô hiệu (15 phút) — người dùng
  sẽ dùng refresh token để lấy token mới, không cần đăng nhập lại.
- **Security headers** mặc định của Spring Security được giữ nguyên
  (nosniff, chống framing, no-referrer, no-store, HSTS khi HTTPS) và bổ
  sung `Permissions-Policy` + CSP `default-src 'none'` cho các response API.
- **Timeout cho Database Worker client** (connect 3s, đọc 15s). Trước đây
  không có timeout — worker treo sẽ giữ thread vô hạn và gây cạn thread.
- **Lỗi không lộ nội bộ**: `GlobalExceptionHandler` chỉ trả message chung;
  chi tiết (payload worker, lỗi cấu hình mail, stack trace) chỉ ghi log.
  `spring.web.error.include-*` đặt `never`.
- **Endpoint test biến mất ở production**: `TestController` bị tắt bởi
  profile `prod` và `/api/v1/test/public` không còn trong danh sách
  public.
- **Profile `prod`** (`application-prod.properties`): bắt buộc
  `AUTH_ALLOWED_ORIGINS`, ép cookie `Secure`, bật
  `server.forward-headers-strategy=framework` để nhận biết HTTPS sau
  proxy. Kích hoạt bằng `SPRING_PROFILES_ACTIVE=prod` (docker-compose
  đã đặt mặc định `prod`).

### Frontend (nginx)

- Security headers cho mọi response: CSP (script bị khóa bằng sha256 hash
  của các khối inline trong `index.html`; xem ghi chú trong
  `frontend/security-headers.conf` khi sửa `index.html`), `nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`
  (microphone=(self) vì tính năng luyện phát âm cần ghi âm),
  HSTS 2 năm, `server_tokens off`.
- Chặn endpoint hạ tầng `/ai/api/gpu` ở lớp frontend (healthcheck của
  container vẫn gọi trực tiếp service AI được).

### AI service (FastAPI)

- `POST /api/health/warmup` trước đây **không cần xác thực** — ai cũng có
  thể ép nạp model tốn GPU. Nay bắt buộc Bearer token role STUDENT/USER
  (giống endpoint warmup speech), frontend đã gửi kèm access token.
- Khi `AI_ENV=production`: tắt `/docs`, `/redoc`, `/openapi.json`.
- Thêm headers `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`,
  `Cache-Control: no-store` cho mọi response.

### Hạ tầng đóng gói

- Backend container chạy **non-root** (uid 10001). Volume upload
  `hanmate-course-files` cũ do container root tạo sẽ không ghi được —
  xử lý ở mục "Triển khai" bên dưới.
- Cổng backend trong docker-compose chỉ bind `127.0.0.1:8081`, lưu lượng
  bên ngoài bắt buộc đi qua nginx (nơi ghi đè `X-Real-IP`), tránh việc
  client tự giả mạo IP với backend.
- File `hanmate-db-backup-before-docker.sql` đã được gỡ khỏi git
  (`git rm --cached`, file vẫn còn ở máy local) và thêm vào `.gitignore`.

## Bắt buộc khi triển khai production

1. **HTTPS là điều kiện tiên quyết.** Toàn bộ cơ chế cookie
   (`Secure`) và HSTS chỉ có ý nghĩa khi có TLS. Đặt TLS ở reverse proxy
   phía trước (Cloudflare Tunnel/Access, Caddy, Traefik...) và chuyển
   hướng toàn bộ HTTP → HTTPS. Đặt `AUTH_ALLOWED_ORIGINS=https://<domain>`
   (đúng origin public, không wildcard).
2. **Xoay (rotate) mọi secret đã từng dùng**, tối thiểu: `JWT_SECRET`,
   `DATABASE_WORKER_SECRET`, `OTP_PEPPER`, mật khẩu Postgres/MySQL,
   Gmail App Password, `CLOUDFLARE_API_TOKEN`. Mỗi secret tạo mới độc
   lập, ví dụ `openssl rand -base64 32`.
3. **Xử lý file backup trong lịch sử git**: file dump DB nằm trong lịch
   sử commit. Nếu repository đã từng được push lên nơi dùng chung/public
   thì phải coi mọi mật khẩu của tài khoản trong dump là đã lộ: ép đặt
   lại mật khẩu (hoặc xóa tài khoản test) và cân nhắc viết lại lịch sử
   bằng `git filter-repo`. Gỡ khỏi working tree hiện tại **không** xóa
   được dữ liệu trong các commit cũ.
4. **Kiểm tra các file SQL tạo user test** trong
   `workers/database-worker/` (`create-test-user.sql`,
   `update-test-password.sql`): nếu chúng chứa mật khẩu/hash dùng trong
   môi trường thật thì phải xóa hoặc đổi ngay.
5. **Sửa quyền volume upload** khi chuyển sang non-root: với volume cũ,
   chạy một container tạm để `chown -R 10001:999 /data/course-files`,
   hoặc xóa volume và tạo lại (mất file bài giảng đã upload).
6. **Giới hạn rate-limit theo instance**: nếu chạy từ 2 replica backend
   trở lên, chuyển sang giới hạn ở tầng gateway/Redis như đã nêu trên.
7. **Không commit `.env`**: `.env` đã nằm trong `.gitignore`; chỉ commit
   `.env.example`. Kiểm tra bằng `git ls-files | grep env` trước khi push.
8. **Sao lưu có mã hóa + kiểm tra khôi phục định kỳ** cho Postgres/D1
   và volume `hanmate-course-files`; file dump thô không bao giờ để
   trong thư mục được version control.

## Mô hình sửa các điểm còn lại (ngoài phạm vi đợt này)

- Bản sao `backend/src/` (bản ngoài) là code cũ không được build bởi
  docker-compose (compose build từ `backend/backend/`). Nên xóa bản
  ngoài để tránh vá nhầm chỗ; các thay đổi ở đợt này chỉ áp dụng cho
  bản canonical `backend/backend/`.
- Chính sách mật khẩu hiện chỉ kiểm độ dài tối thiểu 8 ký tự. Nên bổ
  sung kiểm tra mật khẩu phổ biến (danh sách breach) khi có điều kiện.
- Chưa có cảnh báo/giám sát bất thường (login brute-force phân tán,
  OTP spam) — nên nối log backend và AI vào hệ thống giám sát tối thiểu.
