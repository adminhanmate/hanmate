# HanMate Database Worker - bản chuẩn bị kết nối D1

## Phạm vi
- Giữ nguyên binding D1 `DB` và schema hiện tại.
- Giữ API công khai `GET /api/health` để kiểm tra Worker có truy vấn được D1.
- Thêm `GET /api/v1/health`, yêu cầu `Authorization: Bearer <API_SECRET>`.
- Thêm `POST /api/v1/users/lookup-by-email`, yêu cầu `Authorization: Bearer <API_SECRET>`. API trả thông tin tài khoản và roles cho Backend; `password_hash` chỉ được trả qua API nội bộ đã xác thực.
- Không thêm migration và không thay đổi dữ liệu D1.

## Cài đặt
1. Sao lưu file `workers/database-worker/src/index.ts` hiện tại.
2. Thay nội dung file đó bằng `src/index.ts` trong gói này.
3. Giữ nguyên `wrangler.jsonc` và thư mục `migrations` hiện tại của dự án.
4. Trong PowerShell, chuyển vào `workers/database-worker`.
5. Nếu chưa cấu hình secret trên Cloudflare, chạy `npx wrangler secret put API_SECRET` rồi nhập một chuỗi bí mật dài, ngẫu nhiên. Không đưa secret vào mã nguồn hoặc gửi secret cho người khác.
6. Deploy bằng `npx wrangler deploy`.

## Kiểm tra sau deploy
Thay `<WORKER_URL>` bằng URL Worker được Wrangler hiển thị:

```powershell
Invoke-RestMethod -Method Get -Uri "<WORKER_URL>/api/health"
```

Kiểm tra API nội bộ (chỉ chạy trên máy của bạn; không gửi secret trong ảnh/chụp màn hình):

```powershell
$headers = @{ Authorization = "Bearer $env:API_SECRET" }
Invoke-RestMethod -Method Get -Uri "<WORKER_URL>/api/v1/health" -Headers $headers
```

API tra cứu email dành cho Backend:

```powershell
$body = @{ email = "student@example.com" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "<WORKER_URL>/api/v1/users/lookup-by-email" -Headers $headers -ContentType "application/json" -Body $body
```

`API_SECRET` phải được cấu hình đồng nhất ở Cloudflare Worker và biến môi trường của Spring Boot. Không dùng email mẫu nếu chưa có tài khoản tương ứng.

## Lưu ý
- Gói này không chứa `.dev.vars`, `.env`, `.wrangler`, thông tin tài khoản hoặc khóa bí mật.
- Đây mới là Worker API; bước kế tiếp là cấu hình Spring Boot gọi các endpoint trên và kiểm thử xuyên suốt.
- Chưa thực hiện deploy lên tài khoản Cloudflare của bạn.
