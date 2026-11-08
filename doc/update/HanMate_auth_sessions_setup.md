# HanMate – Triển khai phiên đăng nhập

## Những gì đã bổ sung

### Database Worker
- Tạo phiên đăng nhập và refresh token trong cùng một D1 batch.
- Chỉ lưu SHA-256 hash của refresh token; Worker không nhận token thô.
- Xoay vòng refresh token; token cũ được đánh dấu đã sử dụng.
- Phát hiện refresh token bị dùng lại và thu hồi phiên tương ứng.
- Giới hạn tối đa 3 phiên đang hoạt động cho mỗi tài khoản bằng trigger D1.
- API liệt kê phiên, thu hồi một phiên, đăng xuất thiết bị hiện tại và đăng xuất mọi thiết bị.
- Khi refresh phát hiện tài khoản bị khóa/xóa, thu hồi các phiên của tài khoản.

### Backend
- Login tạo Refresh Token ngẫu nhiên 256-bit, gửi hash sang Worker.
- Refresh Token nằm trong cookie HttpOnly; Access Token trả về JSON.
- Access Token sống 15 phút; Refresh Token trượt 7 ngày.
- JWT có claim `sid` để nhận diện phiên.
- Thêm API refresh, logout, logout-all, xem phiên và thu hồi phiên.
- Không cho API xóa phiên hiện tại; thiết bị hiện tại phải dùng logout.
- Các endpoint trình duyệt kiểm tra Origin chính xác và header `X-Requested-With: HanMate`.
- Chỉ login/refresh/logout là công khai; các API phiên còn lại yêu cầu JWT.

## API Backend

| Method | Endpoint | Mục đích |
|---|---|---|
| POST | `/api/v1/auth/login` | Đăng nhập, nhận Access Token và cookie |
| POST | `/api/v1/auth/refresh` | Xoay vòng Refresh Token |
| POST | `/api/v1/auth/logout` | Đăng xuất thiết bị hiện tại |
| POST | `/api/v1/auth/logout-all` | Đăng xuất mọi thiết bị |
| GET | `/api/v1/auth/sessions` | Liệt kê phiên đăng nhập |
| DELETE | `/api/v1/auth/sessions/{sessionId}` | Thu hồi phiên khác |

Tất cả yêu cầu từ trình duyệt tới các endpoint trên phải gửi:
`X-Requested-With: HanMate`

Các request cần gửi/nhận cookie phải dùng `credentials: "include"`.
Frontend chỉ giữ Access Token trong bộ nhớ, không lưu Refresh Token hoặc Access Token vào localStorage.
Frontend cần gom các request refresh đồng thời thành một request duy nhất (single-flight), vì hai refresh song song dùng cùng cookie có thể kích hoạt cơ chế phát hiện replay và thu hồi phiên.

## Cấu hình môi trường Backend

Local mặc định:
- `AUTH_ALLOWED_ORIGINS=http://localhost:5174`
- `AUTH_COOKIE_SECURE=false`

Production trên Render:
- `AUTH_ALLOWED_ORIGINS=https://<domain-pages-cua-ban>`
- `AUTH_COOKIE_SECURE=true`

`AUTH_ALLOWED_ORIGINS` phải là Origin chính xác, không có dấu `/` ở cuối. Nếu có nhiều Origin, phân cách bằng dấu phẩy.
Không đưa secret vào mã nguồn hoặc gửi secret qua chat.

## Triển khai Database Worker

Từ thư mục `workers/database-worker`:

```powershell
npx wrangler d1 migrations apply hanmate-db --remote
npx wrangler deploy
```

Migration `0003_auth_sessions.sql` sẽ tạo hai bảng phiên/token, các index, unique index và trigger giới hạn 3 thiết bị. Chỉ chạy sau khi xác nhận D1 remote đang có `0001` và `0002`; Wrangler sẽ chỉ áp dụng migration chưa được ghi nhận.

Worker cần secret `API_SECRET` đã cấu hình. Không tạo secret mới nếu secret hiện tại vẫn đang được dùng bởi Backend.

## Triển khai Backend

Từ thư mục gốc dự án:

```powershell
docker compose up -d --build backend
```

Trên Render, cập nhật source Backend và đặt hai biến môi trường production nêu trên. Giữ nguyên các biến hiện tại `JWT_SECRET`, `DATABASE_WORKER_URL`, `DATABASE_WORKER_SECRET`.

## Yêu cầu đối với Pages Functions / proxy

Nếu Frontend gọi Backend thông qua Pages Functions cùng origin, proxy phải chuyển tiếp:
- Request headers: `Authorization`, `Cookie`, `Origin`, `X-Requested-With`, `Content-Type`.
- Response header: `Set-Cookie`.
- Request body và HTTP method.

Không để proxy loại bỏ `Set-Cookie` hoặc thay đổi Origin trước khi Backend kiểm tra.

## Kiểm thử và giới hạn đã biết

- TypeScript của Database Worker đã kiểm tra bằng `tsc --noEmit`: đạt.
- Migration `0001`–`0003` đã chạy thử trên SQLite in-memory: đạt.
- Đã kiểm tra trigger chặn thiết bị thứ 4 và câu lệnh xoay vòng token tạo đúng một token chưa sử dụng.
- Chưa chạy được Maven build trong môi trường tạo gói vì Maven Wrapper cần tải Maven từ Maven Central nhưng kết nối tải xuống thất bại.
- Chưa deploy Worker lên Cloudflare, chưa áp dụng migration lên D1 remote và chưa deploy Backend lên Render.
- Access Token đã phát hành vẫn có thể dùng tối đa 15 phút sau khi logout/thu hồi phiên; đây là trade-off đã thống nhất để tránh truy vấn D1 trên mỗi request.
- Muốn khóa tài khoản thu hồi phiên ngay tại thời điểm admin khóa, luồng API khóa tài khoản cần gọi thêm thao tác thu hồi toàn bộ phiên. Hiện tại Worker tự thu hồi tất cả phiên khi phát hiện tài khoản khóa trong lần refresh tiếp theo.
