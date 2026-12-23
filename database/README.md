# Bản đồ cơ sở dữ liệu và file SQL của HanMate

HanMate dùng **2 cơ sở dữ liệu tách biệt**. File SQL của mỗi CSDL nằm cạnh phần code dùng nó, vì công cụ chạy migration đọc trực tiếp từ đó. Thư mục này chỉ là mục lục.

| CSDL | Dùng cho | File SQL | Ai chạy migration |
|---|---|---|---|
| **Cloudflare D1** `hanmate-db` | Website chính: tài khoản, phiên đăng nhập, khóa học, bài thi | [`workers/database-worker/migrations/`](../workers/database-worker/migrations/) | `wrangler d1 migrations apply` (xem `package.json` và `docker-entrypoint.sh` của worker) |
| **MySQL** `hanmate_ai` | Dịch vụ AI: hội thoại, kho tri thức, cấu hình admin, điểm chấm | [`ai/project/data/sql/`](../ai/project/data/sql/) | Dịch vụ AI tự chạy khi khởi động (`app/core/migrations.py`); lần đầu dùng `scripts/setup_mysql.py` |

## D1: `workers/database-worker/migrations/`

- `0001_…` đến `0010_…` (có 2 file số `0006`): **không đổi tên, không xóa, không sửa file đã chạy**. Wrangler ghi tên từng file vào bảng `d1_migrations` trên D1 thật. Đổi tên file sẽ làm nó chạy lại trên dữ liệu thật.
- Thêm thay đổi mới: tạo file kế tiếp, ví dụ `0011_ten_thay_doi.sql`.
- `create-test-user.sql`, `update-test-password.sql` (cùng thư mục worker): tạo/sửa tài khoản thử nghiệm, chỉ chạy tay ở môi trường local.

## MySQL AI: `ai/project/data/sql/`

- `000_setup_mysql.sql`: tạo database và tài khoản bằng tay trong Workbench (thường dùng `scripts/setup_mysql.py` thay cho file này).
- `001_…` đến `009_…`: tạo bảng. Mọi file đều dùng `CREATE TABLE IF NOT EXISTS`, nên chạy lại nhiều lần vẫn an toàn.
- Thêm bảng mới: tạo file `010_…sql`, dịch vụ AI sẽ tự áp dụng khi khởi động lại.

## Đã dọn

- Thư mục cũ `database/main-app/` (bản sao migration D1 đánh số lệch với bản thật, không được dùng ở đâu) đã được xóa ngày 23/12/2026. Bản thật vẫn ở `workers/database-worker/migrations/`.
- File sao lưu `hanmate-db-backup-before-docker.sql` ở thư mục gốc là bản dump cũ, nằm ngoài git (`.gitignore`).
