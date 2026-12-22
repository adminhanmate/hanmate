# Triển khai: Backend trên Render + Frontend trên Cloudflare

Kiến trúc sau khi tách deploy:

```
Browser ──► Cloudflare Worker (frontend, tĩnh) ──fetch──► Render (backend Spring Boot)
                                                            │
                                                            └──► Database Worker (Cloudflare, D1)
```

Frontend và backend nằm ở **hai registrable domain khác nhau**
(`*.workers.dev` ↔ `*.onrender.com`) nên có ba điểm bắt buộc đã được xử lý
trong code: backend đọc cổng từ biến `PORT`, có cấu hình **CORS theo đúng
origin frontend** (kèm credentials), và cookie refresh/device dùng
`SameSite=None; Secure` ở profile `prod` (cookie `Lax` sẽ không được trình
duyệt gửi trong các request POST cross-site, làm hỏng luồng refresh token).

## 1. Backend trên Render

### Cách áp dụng

- **Dịch vụ đã tạo sẵn**: vào Settings của service và điền đúng các mục
  dưới đây, rồi bấm *Manual Deploy → Deploy latest commit*.
- **Hoặc tạo mới từ Blueprint**: file [`render.yaml`](../render.yaml) ở gốc
  repo đã khai báo sẵn; chọn *New → Blueprint* trong dashboard Render.

### Settings bắt buộc

| Mục | Giá trị |
|---|---|
| Runtime | Docker |
| Root Directory | `backend/backend` |
| Dockerfile Path | `./Dockerfile` |
| Health Check Path | `/healthz` |
| Region/Plan | tùy chọn (Free sẽ sleep sau ~15 phút không dùng — lần gọi đầu lạnh ~1 phút) |

> Dự phòng: ở gốc repo cũng đã có [`Dockerfile`](../Dockerfile) + [`.dockerignore`](../.dockerignore) chỉ đóng gói `backend/backend/`. Nếu lỡ để trống *Root Directory* trên Render thì build vẫn chạy được backend, nhưng cấu hình khuyến nghị vẫn là `Root Directory = backend/backend` và `Dockerfile Path = ./Dockerfile`.

Không cần khai báo port: Render cấp biến môi trường `PORT`, ứng dụng đã đọc
`server.port=${PORT:8080}`.

### Biến môi trường (Render → Environment)

| Biến | Giá trị / cách tạo |
|---|---|
| `SPRING_PROFILES_ACTIVE` | `prod` |
| `AUTH_COOKIE_SAME_SITE` | `None` |
| `JWT_SECRET` | base64 giải mã ra ≥ 32 byte: `openssl rand -base64 32` |
| `DATABASE_WORKER_URL` | URL public của Database Worker đã deploy trên Cloudflare, vd `https://database-worker.<subdomain>.workers.dev` |
| `DATABASE_WORKER_SECRET` | khớp tuyệt đối với `API_SECRET` của Database Worker |
| `OTP_PEPPER` | chuỗi ngẫu nhiên ≥ 32 ký tự |
| `AUTH_ALLOWED_ORIGINS` | đúng origin frontend Cloudflare, vd `https://web-java.<subdomain>.workers.dev` (không dấu `/` cuối) |
| `GOOGLE_CLIENT_ID` | cùng giá trị với `VITE_GOOGLE_CLIENT_ID` của frontend |
| `MAIL_HOST` / `MAIL_PORT` | `smtp.gmail.com` / `587` |
| `MAIL_USERNAME` / `MAIL_PASSWORD` | Gmail + App Password (thiếu thì đăng ký/OTP gửi mail thất bại) |

Profile `prod` cũng tự ép `AUTH_COOKIE_SECURE=true` và
`server.forward-headers-strategy=framework` (Render đứng sau TLS edge nên
app nhận biết request HTTPS đúng cách).

### Đọc log khi deploy lỗi (bảng chẩn đoán nhanh)

| Triệu chứng trong log Render | Nguyên nhân | Cách sửa |
|---|---|---|
| `Could not resolve placeholder 'JWT_SECRET'` (hoặc `DATABASE_WORKER_URL`) | Thiếu biến môi trường | Thêm biến ở mục trên; các placeholder này cố ý không có giá trị mặc định |
| `JWT_SECRET must decode to at least 32 bytes` / `Invalid Base64` | Secret không phải base64 ≥ 32 byte | Tạo lại: `openssl rand -base64 32` |
| Deploy "live" nhưng domain trả 502 / port scan thất bại | App không nghe đúng cổng Render cấp | Đã sửa bằng `server.port=${PORT:8080}` — cần deploy lại code mới nhất; kiểm tra Root Directory trỏ đúng `backend/backend` |
| Health check failed dù app đã lên | Health Check Path đang trỏ `/` hoặc `/api/v1/health` | Đặt `/healthz` (endpoint nông, không gọi DB) |
| `OutOfMemoryError` / container bị kill | Plan Free 512MB chật với Spring Boot | Nâng plan, hoặc giảm `-XX:MaxRAMPercentage` trong Dockerfile khi build |
| App lên nhưng login từ web trả 403 `Origin không được phép` | `AUTH_ALLOWED_ORIGINS` chưa khớp origin thật của frontend | So sánh từng ký tự với domain Cloudflare; không thêm dấu `/` cuối |
| Đăng nhập được nhưng bị đăng xuất sau ~15 phút | Refresh cookie không được gửi (Sai SameSite) hoặc refresh lỗi | Kiểm tra `AUTH_COOKIE_SAME_SITE=None`, `SPRING_PROFILES_ACTIVE=prod`; xem cookie trong DevTools có `SameSite=None; Secure` chưa |

## 2. Frontend trên Cloudflare (Workers)

Repo đã có [`frontend/wrangler.jsonc`](../frontend/wrangler.jsonc)
(static assets, SPA fallback). Trong dashboard Cloudflare → Workers &
Pages → service frontend → Settings → Builds, đặt:

| Mục | Giá trị |
|---|---|
| Root directory | `frontend` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` (mặc định) |

### Biến môi trường build-time (quan trọng nhất)

Các biến `VITE_*` được **nướng vào bundle lúc build**, nên phải đặt trong
mục *Build variables* của Cloudflare và deploy lại sau khi đổi:

| Biến | Giá trị |
|---|---|
| `VITE_API_BASE_URL` | `https://<service>.onrender.com/api` (có hậu tố `/api`) |
| `VITE_GOOGLE_CLIENT_ID` | Client ID của Google OAuth Web |
| `VITE_AI_API_BASE_URL` | Chỉ đặt khi AI service đã deploy công khai; nếu chưa có AI production thì **để trống** — tính năng AI sẽ báo lỗi kết nối nhưng phần còn lại của web vẫn chạy |

> Lưu ý: nếu `VITE_API_BASE_URL=/api` (giá trị cho local) bị sót lên
> production, trình duyệt sẽ gọi `https://<frontend>/api/...` và nhận về
> `index.html` — login sẽ lỗi khó hiểu. Đây là lỗi cấu hình thường gặp nhất
> ở bước này.

### Cloudflare Pages: proxy `/api` cùng domain (bắt buộc cho iPhone)

Khi build trên **Cloudflare Pages** (biến `CF_PAGES=1` do Pages tự đặt),
`vite.config.js` cho bundle gọi `/api` cùng domain, còn
[`frontend/functions/api/[[path]].js`](../frontend/functions/api/[[path]].js)
(Pages Function) chuyển tiếp sang backend trong `VITE_API_BASE_URL`
(hoặc `API_UPSTREAM_URL` nếu đặt). `VITE_API_BASE_URL` vẫn để
`https://<service>.onrender.com/api` — giờ nó là **đích của proxy**.

Lý do: refresh cookie của backend Render là cookie bên thứ ba với domain
frontend; Safari/iOS (mọi trình duyệt trên iPhone) chặn nên **tải lại trang
là bị đăng xuất**. Qua proxy, cookie thuộc chính domain frontend. Proxy cũng
đặt `X-Real-IP` = IP thật của người dùng để rate limit và danh sách thiết bị
đúng. Muốn gọi thẳng backend như cũ: đặt build variable `VITE_API_DIRECT=true`.

### Google OAuth

Trong Google Cloud Console → Client của Web application, thêm
*Authorized JavaScript origins* đúng domain Cloudflare
(`https://web-java.<subdomain>.workers.dev`). Thiếu origin này thì nút
Google đăng nhập báo lỗi `origin_mismatch`.

### Security headers

`frontend/public/_headers` đã khai báo CSP và các header bảo mật cho bản
Cloudflare (Docker dùng `frontend/security-headers.conf`). CSP dùng
`connect-src https://*.onrender.com` để gọi API Render — nếu backend dùng
custom domain riêng thì sửa dòng này cho khớp.

## 3. Kiểm tra sau deploy

1. Mở `https://<backend>.onrender.com/healthz` → `{"status":"UP"}`.
2. Mở frontend → đăng nhập email/mật khẩu: Network tab phải thấy request
   `POST https://<backend>.onrender.com/api/v1/auth/login` trả 200 kèm
   cookie `hanmate_refresh; Secure; SameSite=None`.
3. Đợi/ép access token hết hạn (15 phút) hoặc reload trang: luồng refresh
   phải thành công, không bị đăng xuất.
4. Đăng nhập Google trên đúng origin Cloudflare.

## Giới hạn đã biết

- **AI service chưa có mặt production**: service AI cần GPU; Render bản
  thường không có, nên đợt này chỉ deploy backend + frontend. Các tính năng
  AI sẽ lỗi kết nối cho tới khi AI được deploy riêng.
- **Upload tài liệu khóa học** ghi xuống `/data/course-files` trong
  container Render — không có Persistent Disk thì file mất khi container
  redeploy/restart. Cần gắn disk (plan trả phí) hoặc chuyển sang lưu trữ
  object storage.
- Rate-limit của backend nằm trong RAM từng instance (xem
  `doc/SECURITY-PRODUCTION.md`).
