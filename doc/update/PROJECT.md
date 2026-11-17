# PROJECT.md — HanMate (Website học tiếng Trung)

> Phiên bản: **1.4** — cập nhật ngày 09/11/2026.  
> Trạng thái: Tài liệu tổng hợp yêu cầu, kiến trúc và tiến độ triển khai đã biết. Các mục **Đã chốt** là yêu cầu chính thức; **Đề xuất kỹ thuật** là cách triển khai cần kiểm tra khi làm; **Chưa quyết định** không được tự suy đoán.  
> Nguyên tắc: không chứa secret thật; không commit file `.env` có giá trị thực tế lên Git.

---

## 1. Tổng quan dự án

### 1.1 Mục tiêu

Xây dựng website học tiếng Trung theo giáo trình HSK, phục vụ ba nhóm người dùng:

- **STUDENT:** học bài, học từ vựng/ngữ pháp, làm bài tập, tra từ và theo dõi tiến độ.
- **TEACHER:** tự tạo và quản lý lớp học, môn học/Topic và nội dung thuộc quyền sở hữu; quản lý học viên trong lớp của mình.
- **ADMIN:** quản trị người dùng, phân quyền và toàn bộ giáo trình/nội dung.

Sản phẩm định hướng thương mại theo mô hình Freemium. Tuy nhiên, giai đoạn 1 chỉ xây dựng nền tảng học tập cốt lõi; chưa triển khai thanh toán và AI.

### 1.2 Phạm vi theo giai đoạn

| Giai đoạn | Phạm vi |
|---|---|
| Giai đoạn 1 — hiện tại | Tài khoản, phân quyền, giáo trình HSK, Topic, Lesson, nội dung, từ vựng, ngữ pháp, quiz, tiến độ, lịch sử học |
| Giai đoạn 2 | Gói thành viên, subscription, thanh toán, quyền lợi theo gói |
| Giai đoạn 3 | AI hỗ trợ học tập, giải thích, luyện tập và cá nhân hóa |

Không xây dựng bảng payment/subscription/AI trong schema giai đoạn 1. Kiến trúc phải cho phép bổ sung module mà không phải viết lại hệ thống.

### 1.3 Công nghệ

| Thành phần | Công nghệ |
|---|---|
| Frontend | ReactJS + Vite |
| Backend | Java 25 LTS + Spring Boot, chạy trên Render |
| Database | Cloudflare D1 (SQLite-compatible), truy cập qua Database Worker |
| API | REST, JSON, `/api/v1` |
| Authentication | Spring Security + JWT |
| Password hashing | BCrypt |
| Database migration | Wrangler D1 migrations, SQL tương thích SQLite |
| Frontend hosting | Cloudflare Pages |
| Backend hosting | Render |
| Media storage | Cloudflare R2, truy cập qua Media Worker |
| Frontend routing | React Router |
| Server state | TanStack Query |
| Client state | Zustand |
| HTTP client | Axios |
| Form | React Hook Form + Zod |
| CSS | Tailwind CSS |
| Container | Docker / Docker Compose |
| DNS/CDN/SSL | Cloudflare |
| File storage | Cloudflare R2 qua Cloudflare Media Worker |

---

## 2. Kiến trúc tổng thể

### 2.1 Kiểu kiến trúc

- Backend: kết hợp **Feature-based + Layer-based**, Spring Boot xử lý nghiệp vụ và phân quyền.
- Frontend: **Feature-based Architecture**, ReactJS + Vite, dùng chung một ứng dụng và phân layout/route theo role.
- Database: Cloudflare D1 (SQLite-compatible), không sử dụng PostgreSQL.
- Database Worker: REST API qua HTTPS, là lớp trung gian để Backend truy cập D1.
- Media Worker: REST API qua HTTPS, xử lý upload/xóa/tạo đường dẫn media trên Cloudflare R2.
- Spring Boot chạy trên Render; Frontend chạy trên Cloudflare Pages.
- Không dùng microservices ở giai đoạn 1.

Lý do: giảm độ phức tạp vận hành, dễ debug và triển khai, phù hợp đội ngũ nhỏ; vẫn có ranh giới module để tách dịch vụ nếu quy mô tương lai yêu cầu.

### 2.2 Sơ đồ logic

```text
Browser
  |
  v
React + Vite (Cloudflare Pages)
  | HTTPS / REST / JSON
  v
Spring Boot (Java 25 LTS, Render)
  |                         \
  | HTTPS + service secret   \ HTTPS + service secret
  v                           v
Database Worker             Media Worker
  |                           |
  v                           v
Cloudflare D1              Cloudflare R2

Cloudflare: DNS / CDN / SSL
```

### 2.3 Backend package đề xuất

```text
src/main/java/<base-package>/
├── config/
├── security/
├── common/
│   ├── exception/
│   ├── response/
│   ├── validation/
│   └── util/
├── auth/
├── user/
├── role/
├── curriculum/
├── topic/
├── lesson/
├── vocabulary/
├── grammar/
├── quiz/
├── progress/
└── history/
```

Mỗi module có thể gồm:

```text
module/
├── controller/
├── service/
├── repository/
├── entity/
├── dto/
└── mapper/
```

Quy tắc:
- Controller nhận request, validate đầu vào, gọi Service.
- Service thực hiện nghiệp vụ và kiểm tra quyền truy cập ở mức tài nguyên.
- Repository chỉ truy cập dữ liệu.
- Entity không trả trực tiếp ra API; dùng DTO.
- Transaction đặt ở Service.
- Không để module này truy cập trực tiếp repository của module khác nếu có thể gọi service/domain interface.
- Dùng global exception handler và response format thống nhất.

### 2.4 Frontend structure đề xuất

```text
src/
├── assets/
├── components/
│   ├── common/
│   ├── layout/
│   └── ui/
├── features/
│   ├── auth/
│   ├── curriculum/
│   ├── vocabulary/
│   ├── grammar/
│   ├── lesson/
│   ├── quiz/
│   └── progress/
├── pages/
│   ├── public/
│   ├── student/
│   ├── teacher/
│   └── admin/
├── services/
├── hooks/
├── stores/
├── routes/
├── utils/
└── types/
```

Nguyên tắc:
- Một ứng dụng frontend, dùng route guard và layout theo role.
- TanStack Query quản lý dữ liệu từ API; Zustand chỉ lưu state phía client cần thiết.
- Không lưu access/refresh token trong localStorage nếu dùng cookie HttpOnly.
- Component dùng chung đặt trong `components`; logic nghiệp vụ đặt trong `features`.
- Responsive desktop/tablet/mobile.

### 2.5 API convention

- Prefix: `/api/v1`.
- JSON request/response.
- Danh sách hỗ trợ `page`, `size`, `sort`, `keyword` và filter phù hợp.
- Dùng `GET`, `POST`, `PUT`, `PATCH`, `DELETE` đúng ngữ nghĩa.
- UUID cho ID nghiệp vụ.
- Dùng DTO request/response.
- Chuẩn hóa validation và lỗi.
- Không trả trường nội bộ như password hash, token hash, đáp án quiz trước khi nộp.

Response thành công đề xuất:

```json
{
  "success": true,
  "message": "OK",
  "data": {},
  "timestamp": "2026-01-01T00:00:00Z"
}
```

Response lỗi đề xuất:

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [
    {
      "field": "email",
      "message": "Email không hợp lệ"
    }
  ],
  "timestamp": "2026-01-01T00:00:00Z"
}
```

HTTP status cần dùng đúng: `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `422` (nếu quy ước dự án sử dụng), `429`, `500`.

---

## 3. Vai trò và phân quyền

### 3.1 Roles

- `ADMIN`
- `TEACHER`
- `STUDENT`

Một tài khoản có thể có nhiều role. Tài khoản đăng ký mới nhận `STUDENT`; người dùng có thể tự thêm `TEACHER` mà không cần ADMIN duyệt và vẫn giữ role `STUDENT`. ADMIN cũng có thể có đồng thời `ADMIN` + `TEACHER`.

### 3.2 Permission Matrix

| Chức năng | ADMIN | TEACHER | STUDENT |
|---|---:|---:|---:|
| Xem hồ sơ cá nhân | Có | Có | Có |
| Cập nhật hồ sơ cá nhân | Có | Có | Có |
| Quản lý tất cả user | Có | Không | Không |
| Quản lý role | Có | Không | Không |
| Quản lý HSK level | Có | Không | Không |
| Quản lý môn học/Topic | Tất cả | Môn học do mình tạo/sở hữu | Chỉ xem nội dung được publish |
| Tạo môn học | Có | Có | Không |
| Quản lý Lesson và nội dung | Tất cả | Chỉ nội dung thuộc môn học của mình | Xem |
| Quản lý Vocabulary/Grammar | Tất cả | Chỉ dữ liệu thuộc phạm vi môn học của mình | Tra cứu/xem |
| Tạo/sửa Quiz | Tất cả | Chỉ bài thi do mình sở hữu hoặc thuộc môn học của mình | Không |
| Khóa/mở khóa Quiz | Có | Không | Không |
| Làm Quiz | Không bắt buộc | Không bắt buộc | Có |
| Xem kết quả cá nhân | Có quyền quản trị | Theo chính sách được giao | Của mình |
| Xem tiến độ học | Tất cả | Học viên thuộc phạm vi quản lý nếu được cấp quyền | Của mình |
| Lưu từ yêu thích | Không bắt buộc | Không bắt buộc | Có |

Quy tắc quan trọng:
- Backend phải kiểm tra role **và** quyền trên tài nguyên. Không chỉ ẩn nút ở frontend.
- Teacher chỉ được quản lý lớp học, môn học/Topic, bài học, nội dung và bài thi thuộc quyền sở hữu/phạm vi của mình.
- Teacher không được chỉnh sửa bài học, nội dung hoặc bài thi của Teacher khác.
- Teacher có thể tự thêm role TEACHER; không cần ADMIN duyệt.
- Student chỉ xem nội dung được publish và chỉ xem dữ liệu cá nhân của mình.
- ADMIN có quyền quản trị toàn hệ thống.
- Backend bắt buộc kiểm tra quyền sở hữu tài nguyên ở Service/API; không chỉ ẩn chức năng trên Frontend.

---

## 4. Nghiệp vụ và module chức năng

### 4.1 Authentication

- Đăng ký tài khoản Student.
- Đăng nhập bằng email/mật khẩu hoặc Google OAuth 2.0 / OpenID Connect.
- Đăng nhập / đăng xuất.
- Làm mới access token.
- Quên mật khẩu / đặt lại mật khẩu qua email.
- Đổi mật khẩu.
- Xác minh email bắt buộc trước lần đăng nhập đầu tiên bằng email/mật khẩu.
- Đăng nhập Google liên kết với tài khoản hiện có cùng email đã xác minh hoặc tạo tài khoản mới khi email Google đã được xác minh.
- Tài khoản Google mới nhận mật khẩu tạm qua email; mật khẩu chỉ lưu dạng BCrypt hash và phải đổi ở lần đăng nhập bằng mật khẩu đầu tiên.
- Người dùng có thể tự thêm role TEACHER, không cần ADMIN phê duyệt.
- ADMIN có thể khóa/mở khóa tài khoản STUDENT và TEACHER. Tài khoản LOCKED bị từ chối đăng nhập ngay khi nhấn nút đăng nhập; thông báo phải có lý do khóa và thông tin liên hệ ADMIN.
- Chỉ ADMIN được mở khóa.
- Quản lý phiên đăng nhập và thu hồi refresh token.

### 4.2 User Management

- Xem và cập nhật hồ sơ.
- Đổi tên hiển thị và ảnh đại diện.
- Đổi email qua quy trình xác minh email mới.
- Đổi mật khẩu; yêu cầu xác thực lại hoặc xác minh qua email.
- Người dùng tự xóa tài khoản phải xác nhận bằng OTP gửi về email.
- Tài khoản tự xóa có thời gian khôi phục 15 ngày; hết thời hạn sẽ xóa vĩnh viễn và giải phóng email. Người dùng được tự khôi phục trong thời gian này, không cần ADMIN đồng ý.
- ADMIN xóa tài khoản phải nhập lý do. Người dùng có thể đăng nhập lại trong 15 ngày và xác nhận khôi phục, không cần ADMIN phê duyệt; hết 15 ngày thì xóa vĩnh viễn và giải phóng email.
- Quản lý lời mời kết bạn, danh sách bạn bè, hủy kết bạn và chặn người dùng.
- ADMIN tìm kiếm, xem, tạo/cập nhật, khóa/mở khóa/xóa tài khoản và quản lý role.

### 4.3 HSK Curriculum

Cấu trúc:

```text
HSK Level
  └── Topic
       └── Lesson
            ├── Lesson Content
            ├── Vocabulary mapping
            ├── Grammar mapping
            └── Quiz
```

HSK flexible: Admin tự thêm/sửa level; không hard-code HSK 1–6. Có thể bổ sung cấp độ mới khi chương trình thay đổi.

### 4.4 Vocabulary / Dictionary

- Từ điển độc lập với Lesson.
- Một Vocabulary có thể được liên kết với nhiều Lesson qua `lesson_vocabularies`.
- Thông tin: Hanzi, Pinyin, nghĩa tiếng Việt, từ loại, ví dụ, dịch ví dụ, audio, hình ảnh.
- Tìm kiếm theo Hanzi/Pinyin/nghĩa.
- Student lưu từ yêu thích.
- Không sao chép một từ điển thành nhiều bản ghi chỉ vì xuất hiện trong nhiều Lesson.

### 4.5 Grammar

- Danh sách và chi tiết điểm ngữ pháp.
- Cấu trúc, giải thích, ví dụ, bản dịch.
- Có thể liên kết một Grammar với nhiều Lesson.

### 4.6 Lesson

- Danh sách, chi tiết, tạo/sửa/ẩn/lưu trữ.
- Lesson gồm nhiều Lesson Content.
- Nội dung có thứ tự hiển thị.
- Theo dõi tiến độ từng content và tổng tiến độ lesson.
- Trạng thái nội dung: `DRAFT`, `PUBLISHED`, `ARCHIVED`.

### 4.7 Quiz & Exercise

Các loại câu hỏi dự kiến:
- `SINGLE_CHOICE`
- `MULTIPLE_CHOICE`
- `FILL_BLANK`
- `TRANSLATE`
- `ORDER_WORDS`
- `MATCHING`
- `LISTENING`

Chức năng:
- ADMIN tạo và quản lý toàn bộ quiz, câu hỏi, lựa chọn, điểm và giải thích.
- TEACHER tạo và quản lý quiz thuộc môn học/phạm vi sở hữu của mình; không được sửa quiz của Teacher khác.
- ADMIN có thể khóa/mở khóa bài thi (quiz); quiz bị khóa không cho phép bắt đầu lượt làm mới.
- Student bắt đầu làm, lưu câu trả lời, nộp bài.
- Backend chấm điểm và trả kết quả.
- Lưu lịch sử nhiều lần làm.
- Có thời gian làm và giới hạn số lần làm nếu được cấu hình.

**Bảo mật:** đáp án đúng được lưu trong `questions.answer_config`; không gửi đáp án đúng cho frontend trước khi nộp. Backend tự chấm, không tin điểm do client gửi.

### 4.8 Class Management

TEACHER có thể:
- Tạo, xem, cập nhật, đóng/lưu trữ lớp học do mình sở hữu.
- Tạo mã/lời mời tham gia lớp hoặc thêm học viên theo cơ chế được duyệt.
- Xem danh sách học viên trong lớp.
- Thêm/xóa học viên khỏi lớp theo chính sách.
- Theo dõi tiến độ và kết quả học tập của học viên thuộc lớp mình quản lý.
- Gán nội dung/Topic cho lớp nếu tính năng này được bật.

Admin có thể xem và quản lý tất cả lớp, xử lý tranh chấp và phân quyền.
Student có thể xem lớp của mình, tham gia lớp bằng mã/lời mời và rời lớp theo chính sách.

Quyền xem tiến độ của TEACHER phải giới hạn ở học viên thuộc lớp do TEACHER quản lý; không được suy ra quyền xem toàn bộ học viên chỉ từ role TEACHER.

### 4.9 Learning Progress

- Tiến độ theo Lesson.
- Tiến độ theo Lesson Content.
- Tỷ lệ hoàn thành.
- Lịch sử hoạt động.
- Kết quả Quiz và số lần làm.

Quy tắc tổng tiến độ đề xuất:
- Chỉ tính các content có `is_required = true`.
- Tỷ lệ = số required content hoàn thành / tổng required content × 100.
- Khi không có required content, cần chốt chính sách: tự hoàn thành khi học viên mở lesson, hoặc dùng trạng thái riêng. **Cần xác nhận.**

---

## 5. Database design

### 5.1 Quy ước chung cho Cloudflare D1

- Cloudflare D1 sử dụng SQLite; không dùng PostgreSQL hoặc kiểu dữ liệu PostgreSQL như `TEXT (ISO-8601)`, `TEXT (JSON)` trong migration.
- ID UUID lưu dưới dạng `TEXT`.
- Timestamp lưu theo ISO-8601 trong `TEXT` (hoặc Unix timestamp nếu toàn hệ thống thống nhất một quy ước).
- Boolean lưu theo `INTEGER` (`0`/`1`). JSON lưu dưới dạng `TEXT` và validate ở Backend.
- Status dùng `TEXT` + `CHECK` để giới hạn giá trị.
- Bảng N:N dùng composite primary key nếu không cần metadata riêng.
- Tạo index cho FK và cột thường xuyên tìm kiếm/lọc.
- Dùng Wrangler D1 migrations; không dùng Flyway JDBC để kết nối trực tiếp D1.
- Không hard-delete nội dung đã được học viên sử dụng; ưu tiên `ARCHIVED`.
- Ràng buộc UNIQUE/CHECK/FK đặt ở D1 và kiểm tra nghiệp vụ ở Backend.
- Dùng `ON DELETE RESTRICT` ở quan hệ cần bảo vệ lịch sử.
- Với tài khoản soft-delete, email vẫn phải được giữ trong thời hạn khôi phục 15 ngày; chỉ giải phóng email sau khi xóa vĩnh viễn.

### 5.2 Danh sách bảng dự kiến (27 bảng)

| # | Bảng | Mục đích |
|---:|---|---|
| 1 | `users` | Tài khoản |
| 2 | `roles` | Danh sách role |
| 3 | `user_roles` | Gán role cho user |
| 4 | `refresh_tokens` | Phiên refresh token |
| 5 | `password_reset_tokens` | Token đặt lại mật khẩu |
| 6 | `hsk_levels` | Cấp độ HSK |
| 7 | `topics` | Chủ đề |
| 8 | `lessons` | Bài học |
| 9 | `teacher_topics` | Phân công Teacher vào Topic |
| 10 | `lesson_contents` | Các phần nội dung trong Lesson |
| 11 | `vocabularies` | Từ điển dùng chung |
| 12 | `lesson_vocabularies` | Liên kết từ với Lesson |
| 13 | `grammars` | Điểm ngữ pháp |
| 14 | `lesson_grammars` | Liên kết Grammar với Lesson |
| 15 | `quizzes` | Bài kiểm tra |
| 16 | `questions` | Câu hỏi |
| 17 | `question_options` | Lựa chọn câu hỏi |
| 18 | `quiz_attempts` | Lần làm bài |
| 19 | `student_answers` | Câu trả lời của học viên |
| 20 | `lesson_progress` | Tiến độ Lesson |
| 21 | `content_progress` | Tiến độ từng Content |
| 22 | `learning_history` | Lịch sử hoạt động |
| 23 | `user_favorite_words` | Từ yêu thích |
| 24 | `classes` | Lớp học do Teacher tạo và quản lý |
| 25 | `class_students` | Học viên tham gia lớp |
| 26 | `class_topics` | Topic được sử dụng trong lớp (nếu bật gán Topic cho lớp) |
| 27 | `friendships` | Quan hệ bạn bè giữa người dùng |

### 5.3 Quan hệ chính

```text
users N:M roles                 (user_roles)
users N:M topics                (teacher_topics)
hsk_levels 1:N topics
topics 1:N lessons
lessons 1:N lesson_contents
lessons N:M vocabularies        (lesson_vocabularies)
lessons N:M grammars            (lesson_grammars)
lessons 1:N quizzes
quizzes 1:N questions
questions 1:N question_options
users 1:N quiz_attempts
quizzes 1:N quiz_attempts
quiz_attempts 1:N student_answers
users 1:N lesson_progress
lessons 1:N lesson_progress
lesson_contents 1:N content_progress
users 1:N content_progress
users N:M vocabularies          (user_favorite_words)
users 1:N refresh_tokens
users 1:N password_reset_tokens
users 1:N learning_history
users 1:N classes                  (teacher/owner)
classes N:M users                 (class_students)
classes N:M topics                (class_topics, tùy chọn)
users N:M users                   (friendships)
```

### 5.4 Data Dictionary

#### `users`

| Cột | Kiểu | Ràng buộc / Ý nghĩa |
|---|---|---|
| id | UUID | PK |
| username | VARCHAR(50) | UNIQUE, NOT NULL |
| email | VARCHAR(255) | UNIQUE, NOT NULL |
| password | VARCHAR(255) | BCrypt hash, NOT NULL |
| full_name | VARCHAR(150) | NOT NULL |
| avatar_url | TEXT | Nullable |
| password_hash | TEXT | BCrypt hash; nullable nếu chỉ đăng nhập Google |
| google_id | TEXT | Google subject (`sub`), nullable |
| avatar_key | TEXT | Khóa media trong R2, nullable |
| status | TEXT | ACTIVE / LOCKED |
| email_verified | INTEGER | 0/1, mặc định 0 |
| locked_at | TEXT | Thời điểm khóa, nullable |
| lock_reason | TEXT | Lý do khóa, nullable |
| deleted_at | TEXT | Thời điểm xóa mềm, nullable |
| created_at / updated_at | TEXT | ISO-8601 timestamps |

#### `roles`

`id TEXT PK (UUID string)`, `name VARCHAR(30) UNIQUE NOT NULL`, `description TEXT`, `created_at TEXT (ISO-8601)`. Seed `ADMIN`, `TEACHER`, `STUDENT`.

#### `user_roles`

`user_id TEXT FK`, `role_id TEXT FK`, `assigned_at TEXT (ISO-8601)`; composite PK `(user_id, role_id)`.

#### `refresh_tokens`

`id TEXT PK (UUID string)`, `user_id TEXT FK`, `token_hash VARCHAR(255) UNIQUE NOT NULL`, `expires_at TEXT (ISO-8601) NOT NULL`, `revoked_at TEXT (ISO-8601) NULL`, `created_at TEXT (ISO-8601)`. Không lưu token plaintext.

#### `password_reset_tokens`

`id TEXT PK (UUID string)`, `user_id TEXT FK`, `token_hash VARCHAR(255) UNIQUE NOT NULL`, `expires_at TEXT (ISO-8601) NOT NULL`, `used_at TEXT (ISO-8601) NULL`, `created_at TEXT (ISO-8601)`. Token dùng một lần, có hạn sử dụng.

#### `hsk_levels`

`id TEXT PK (UUID string)`, `code VARCHAR(20) UNIQUE NOT NULL`, `name VARCHAR(100) NOT NULL`, `description TEXT`, `display_order INTEGER DEFAULT 1`, `status VARCHAR(20) DEFAULT 'ACTIVE'`, `created_at`, `updated_at`.

#### `topics`

`id TEXT PK (UUID string)`, `hsk_level_id UUID FK NOT NULL`, `name VARCHAR(150) NOT NULL`, `description TEXT`, `display_order INTEGER`, `status VARCHAR(20)` với `DRAFT/PUBLISHED/ARCHIVED`, timestamps.

#### `lessons`

`id TEXT PK (UUID string)`, `topic_id UUID FK NOT NULL`, `title VARCHAR(200) NOT NULL`, `description TEXT`, `thumbnail_url TEXT`, `display_order INTEGER`, `estimated_minutes INTEGER`, `status VARCHAR(20)` với `DRAFT/PUBLISHED/ARCHIVED`, timestamps. `estimated_minutes > 0` nếu có giá trị.

#### `teacher_topics` (tùy chọn nếu sau này có phân công)

`teacher_id TEXT FK users`, `topic_id TEXT FK topics`, `assigned_at TEXT (ISO-8601)`, `assigned_by TEXT FK users`; composite PK `(teacher_id, topic_id)`. Cơ chế phân công không thay thế quy tắc hiện tại: TEACHER có thể tự tạo môn học và quản lý tài nguyên do mình sở hữu.

#### `lesson_contents`

`id TEXT PK (UUID string)`, `lesson_id TEXT FK NOT NULL`, `title VARCHAR(200) NOT NULL`, `content_type VARCHAR(20)` (TEXT/IMAGE/AUDIO/VIDEO), `content TEXT`, `display_order INTEGER`, `is_required INTEGER (0/1) DEFAULT true`, timestamps.

#### `vocabularies`

`id TEXT PK (UUID string)`, `hanzi VARCHAR(100) NOT NULL`, `pinyin VARCHAR(255) NOT NULL`, `meaning TEXT NOT NULL`, `word_type VARCHAR(50)`, `example TEXT`, `example_translation TEXT`, `audio_url TEXT`, `image_url TEXT`, timestamps. Không đặt UNIQUE trên `hanzi` một cách máy móc vì có thể có từ đồng hình/nhiều nghĩa.

#### `lesson_vocabularies`

`lesson_id TEXT FK`, `vocabulary_id TEXT FK`, `display_order INTEGER`; composite PK `(lesson_id, vocabulary_id)`.

#### `grammars`

`id TEXT PK (UUID string)`, `title VARCHAR(200) NOT NULL`, `structure TEXT`, `explanation TEXT`, `example TEXT`, `example_translation TEXT`, `status VARCHAR(20)`, timestamps.

#### `lesson_grammars`

`lesson_id TEXT FK`, `grammar_id TEXT FK`; composite PK `(lesson_id, grammar_id)`.

#### `quizzes`

`id TEXT PK (UUID string)`, `lesson_id TEXT FK NOT NULL`, `title VARCHAR(200) NOT NULL`, `description TEXT`, `time_limit INTEGER` (giây, nullable), `pass_score NUMERIC(5,2) DEFAULT 50`, `max_attempts INTEGER NULL`, `shuffle_questions INTEGER (0/1) DEFAULT false`, `status VARCHAR(20)` (DRAFT/PUBLISHED/ARCHIVED), timestamps. `pass_score` trong [0,100]; time_limit và max_attempts phải dương nếu có.

#### `questions`

`id TEXT PK (UUID string)`, `quiz_id TEXT FK NOT NULL`, `question_text TEXT NOT NULL`, `question_type VARCHAR(30) NOT NULL`, `media_url TEXT`, `answer_config TEXT (JSON) NOT NULL`, `explanation TEXT`, `points NUMERIC(6,2) DEFAULT 1`, `display_order INTEGER`, timestamps.

`answer_config` là cấu hình đáp án chuẩn, chỉ backend được đọc khi chấm. Ví dụ:

```json
{
  "correct_option_ids": ["uuid-option-1"],
  "scoring": "ALL_OR_NOTHING"
}
```

Cấu trúc JSON phải được validate theo `question_type`. Không trả `answer_config` trong API lấy câu hỏi cho học viên.

#### `question_options`

`id TEXT PK (UUID string)`, `question_id TEXT FK NOT NULL`, `option_text TEXT`, `media_url TEXT`, `display_order INTEGER`, `created_at TEXT (ISO-8601)`. Không lưu `is_correct`; đáp án đúng nằm trong `questions.answer_config`.

#### `quiz_attempts`

`id TEXT PK (UUID string)`, `user_id TEXT FK NOT NULL`, `quiz_id TEXT FK NOT NULL`, `attempt_number INTEGER NOT NULL`, `score NUMERIC(8,2)`, `total_score NUMERIC(8,2)`, `correct_count INTEGER`, `incorrect_count INTEGER`, `unanswered_count INTEGER`, `status VARCHAR(20)` (IN_PROGRESS/SUBMITTED/EXPIRED), `started_at TEXT (ISO-8601)`, `submitted_at TEXT (ISO-8601)`, `created_at TEXT (ISO-8601)`. UNIQUE `(user_id, quiz_id, attempt_number)`; điểm không âm.

#### `student_answers`

`id TEXT PK (UUID string)`, `attempt_id TEXT FK NOT NULL`, `question_id TEXT FK NOT NULL`, `answer_data TEXT (JSON) NULL`, `is_correct INTEGER (0/1) NULL`, `earned_points NUMERIC(6,2) DEFAULT 0`, `answered_at TEXT (ISO-8601)`, timestamps. UNIQUE `(attempt_id, question_id)`; `earned_points >= 0`.

`answer_data` có thể chứa `selected_option_ids`, `text`, `ordered_words` hoặc `pairs`, tùy loại câu hỏi.

#### `lesson_progress`

`id TEXT PK (UUID string)`, `user_id TEXT FK NOT NULL`, `lesson_id TEXT FK NOT NULL`, `status VARCHAR(20)` (NOT_STARTED/IN_PROGRESS/COMPLETED), `progress_percent NUMERIC(5,2) DEFAULT 0`, `started_at TEXT (ISO-8601)`, `completed_at TEXT (ISO-8601)`, `updated_at TEXT (ISO-8601)`. UNIQUE `(user_id, lesson_id)`; progress trong [0,100].

#### `content_progress`

`id TEXT PK (UUID string)`, `user_id TEXT FK NOT NULL`, `lesson_id TEXT FK NOT NULL`, `lesson_content_id UUID FK NOT NULL`, `status VARCHAR(20)`, `started_at TEXT (ISO-8601)`, `completed_at TEXT (ISO-8601)`, `updated_at TEXT (ISO-8601)`. UNIQUE `(user_id, lesson_content_id)`.

Cần bảo đảm `lesson_content_id` thực sự thuộc `lesson_id`, tốt nhất bằng composite unique key và composite FK hoặc kiểm tra trong transaction ở backend.

#### `learning_history`

`id TEXT PK (UUID string)`, `user_id TEXT FK NOT NULL`, `activity_type VARCHAR(30)` (VOCABULARY/GRAMMAR/LESSON/QUIZ), `reference_id TEXT NOT NULL`, `created_at TEXT (ISO-8601)`. `reference_id` đa hình nên không có FK thông thường; backend phải kiểm tra tham chiếu.

#### `user_favorite_words`

`user_id TEXT FK`, `vocabulary_id TEXT FK`, `created_at TEXT (ISO-8601)`; composite PK `(user_id, vocabulary_id)`.

#### `classes`

`id TEXT PK (UUID string)`, `teacher_id UUID FK users NOT NULL`, `name VARCHAR(150) NOT NULL`, `description TEXT`, `join_code_hash VARCHAR(255) NULL`, `status VARCHAR(20)` (ACTIVE/ARCHIVED), `created_at`, `updated_at`.

Không lưu mã tham gia dạng plaintext nếu mã có tính chất bí mật; lưu hash và chỉ hiển thị mã lúc tạo/đổi mã. Có thể thêm `max_students`, `start_at`, `end_at` khi nghiệp vụ yêu cầu.

#### `class_students`

`class_id TEXT FK classes`, `student_id TEXT FK users`, `status VARCHAR(20)` (ACTIVE/REMOVED), `joined_at TEXT (ISO-8601)`, `removed_at TEXT (ISO-8601) NULL`; composite PK hoặc unique phù hợp với chính sách lưu lịch sử tham gia. Nếu cần lưu lịch sử nhiều lần tham gia cùng lớp, dùng `id TEXT PK (UUID string)` và index thay vì chỉ composite PK.

Backend phải xác minh người tham gia có role STUDENT và Teacher chỉ quản lý lớp của chính mình.

#### `class_topics` (tùy chọn)

`class_id TEXT FK classes`, `topic_id TEXT FK topics`, `assigned_at TEXT (ISO-8601)`; composite PK `(class_id, topic_id)`. Chỉ thêm nếu lớp cần giới hạn/chọn Topic học; nếu mọi lớp dùng chung toàn bộ nội dung HSK thì có thể bỏ bảng này.

#### `friendships`

Đề xuất lưu quan hệ theo cặp người dùng với `id TEXT PK (UUID string)`, `requester_id UUID FK users`, `addressee_id UUID FK users`, `status VARCHAR(20)` (PENDING/ACCEPTED/BLOCKED), `created_at`, `updated_at`, `accepted_at NULL`. Ràng buộc không cho requester và addressee trùng nhau; chuẩn hóa cặp user để tránh tạo hai quan hệ đảo chiều. Cần xác định có hỗ trợ chặn người dùng, lời mời kết bạn và hủy kết bạn hay không.

### 5.5 Index và constraint đề xuất

- UNIQUE: username, email, role name, HSK code.
- UNIQUE mapping: `(teacher_id, topic_id)`, `(lesson_id, vocabulary_id)`, `(lesson_id, grammar_id)`.
- UNIQUE progress: `(user_id, lesson_id)`, `(user_id, lesson_content_id)`.
- UNIQUE answers: `(attempt_id, question_id)`.
- UNIQUE attempts: `(user_id, quiz_id, attempt_number)`.
- Index cho tất cả FK thường xuyên join.
- Index tìm kiếm vocabulary trên `hanzi`, `pinyin`; cân nhắc Cloudflare D1 full-text/trigram sau khi đo hiệu năng.
- Check constraint cho status, score, percentage, duration và điểm câu hỏi.
- Không xóa cascade dữ liệu lịch sử học/attempt khi xóa nội dung.

### 5.6 Các điểm database cần chốt trước khi mở rộng schema

1. Quy tắc Lesson có 0 required content.
2. Chính sách khi user có Quiz Attempt `IN_PROGRESS` mà mở lại quiz: tiếp tục attempt cũ, tự hết hạn hay cho tạo attempt mới.
3. Chính sách xóa/ẩn Vocabulary và Grammar đang được Lesson sử dụng.
4. Có cần versioning nội dung/quiz để bảo toàn tính chính xác của bài đã làm khi Teacher sửa câu hỏi hay không.
5. Cách xử lý kỹ thuật (soft-delete hay hard-delete) đối với lớp học/môn học của Teacher khi tài khoản Teacher bị khóa hoặc bị xóa; yêu cầu nghiệp vụ đã chốt là xóa lớp học và môn học của Teacher đó.
6. Cách khôi phục tài khoản do chính người dùng tự xóa: được phép tự khôi phục trong 15 ngày, nhưng thao tác tự động hay yêu cầu bấm xác nhận chưa được chốt riêng.

---

## 6. API Specification dự kiến

Đây là danh sách endpoint định hướng; request/response schema chi tiết sẽ được hoàn thiện khi triển khai từng module.

### 6.1 Authentication

| Method | Endpoint | Quyền | Mục đích |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Public | Đăng ký |
| POST | `/api/v1/auth/login` | Public | Đăng nhập |
| POST | `/api/v1/auth/refresh` | Refresh cookie | Làm mới access token |
| POST | `/api/v1/auth/logout` | Authenticated | Đăng xuất/thu hồi refresh |
| POST | `/api/v1/auth/forgot-password` | Public | Yêu cầu reset |
| POST | `/api/v1/auth/reset-password` | Public + token | Đặt mật khẩu mới |
| POST | `/api/v1/auth/change-password` | Authenticated | Đổi mật khẩu |
| POST | `/api/v1/auth/verify-email` | Public + token | Xác minh email bắt buộc |
| POST | `/api/v1/auth/google` | Public | Đăng nhập Google cho email đã tồn tại |
| POST | `/api/v1/auth/teacher-upgrade` | Authenticated | Tự thêm role TEACHER |
| POST | `/api/v1/auth/account-deletion/request-otp` | Authenticated | Gửi OTP xác nhận tự xóa tài khoản |
| POST | `/api/v1/auth/account-deletion/confirm` | Authenticated + OTP | Xác nhận xóa tài khoản |

### 6.2 User

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/users/me` | Authenticated |
| PATCH | `/api/v1/users/me` | Authenticated |
| POST | `/api/v1/users/me/avatar` | Authenticated |
| POST | `/api/v1/users/me/change-password` | Authenticated |
| POST | `/api/v1/users/me/change-email` | Authenticated |
| POST | `/api/v1/users/me/confirm-email-change` | Authenticated + token |
| DELETE | `/api/v1/users/me` | Authenticated + OTP email |
| POST | `/api/v1/users/me/restore` | Tài khoản đã xóa mềm, trong 15 ngày | Khôi phục tài khoản tự xóa |
| POST | `/api/v1/users/me/restore-admin-deleted` | Tài khoản do ADMIN xóa, trong 15 ngày | Yêu cầu xác nhận khôi phục |
| GET | `/api/v1/users` | ADMIN |
| GET | `/api/v1/users/{id}` | ADMIN hoặc chính user theo policy |
| POST | `/api/v1/users` | ADMIN |
| PATCH | `/api/v1/users/{id}` | ADMIN |
| PATCH | `/api/v1/users/{id}/status` | ADMIN | Khóa/mở khóa; lưu lý do khóa |
| DELETE | `/api/v1/users/{id}` | ADMIN | Xóa mềm, bắt buộc có lý do |
| PUT | `/api/v1/users/{id}/roles` | ADMIN |

### 6.3 HSK / Topic / Teacher assignment

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/hsk-levels` | Public hoặc authenticated theo chính sách |
| GET | `/api/v1/hsk-levels/{id}` | Public hoặc authenticated |
| POST | `/api/v1/hsk-levels` | ADMIN |
| PUT | `/api/v1/hsk-levels/{id}` | ADMIN |
| PATCH | `/api/v1/hsk-levels/{id}/status` | ADMIN |
| GET | `/api/v1/topics` | Theo role và trạng thái publish |
| GET | `/api/v1/topics/{id}` | Theo quyền tài nguyên |
| POST | `/api/v1/topics` | ADMIN / TEACHER | Teacher tạo môn học của mình |
| PUT | `/api/v1/topics/{id}` | ADMIN / Teacher sở hữu |
| POST | `/api/v1/topics/{id}/teachers` | ADMIN (nếu dùng cơ chế phân công) |
| DELETE | `/api/v1/topics/{id}/teachers/{teacherId}` | ADMIN (nếu dùng cơ chế phân công) |

### 6.4 Lesson / Content

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/lessons` | Theo role |
| GET | `/api/v1/lessons/{id}` | Theo quyền tài nguyên |
| POST | `/api/v1/lessons` | ADMIN / Teacher sở hữu môn học |
| PUT | `/api/v1/lessons/{id}` | ADMIN / Teacher sở hữu nội dung |
| PATCH | `/api/v1/lessons/{id}/status` | ADMIN / Teacher sở hữu nội dung |
| GET | `/api/v1/lessons/{id}/contents` | Student chỉ thấy nội dung published |
| POST | `/api/v1/lessons/{id}/contents` | ADMIN / Teacher sở hữu môn học |
| PUT | `/api/v1/lesson-contents/{id}` | ADMIN / Teacher sở hữu nội dung |
| DELETE | `/api/v1/lesson-contents/{id}` | ADMIN / Teacher sở hữu nội dung |

### 6.5 Vocabulary / Grammar

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/vocabularies` | Public hoặc authenticated theo policy |
| GET | `/api/v1/vocabularies/{id}` | Public hoặc authenticated |
| POST | `/api/v1/vocabularies` | ADMIN / Teacher theo policy |
| PUT | `/api/v1/vocabularies/{id}` | ADMIN / Teacher theo policy |
| POST | `/api/v1/lessons/{id}/vocabularies` | ADMIN / Teacher sở hữu môn học |
| DELETE | `/api/v1/lessons/{id}/vocabularies/{vocabularyId}` | ADMIN / Teacher sở hữu môn học |
| GET | `/api/v1/grammars` | Theo policy |
| GET | `/api/v1/grammars/{id}` | Theo policy |
| POST | `/api/v1/grammars` | ADMIN / Teacher theo policy |
| PUT | `/api/v1/grammars/{id}` | ADMIN / Teacher theo policy |
| POST | `/api/v1/lessons/{id}/grammars` | ADMIN / Teacher sở hữu môn học |

### 6.6 Quiz

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/quizzes` | Theo role và publish status |
| GET | `/api/v1/quizzes/{id}` | Theo quyền |
| POST | `/api/v1/quizzes` | ADMIN / Teacher sở hữu môn học |
| PUT | `/api/v1/quizzes/{id}` | ADMIN / Teacher sở hữu bài thi |
| POST | `/api/v1/quizzes/{id}/questions` | ADMIN / Teacher sở hữu bài thi |
| PUT | `/api/v1/questions/{id}` | ADMIN / Teacher sở hữu bài thi |
| PATCH | `/api/v1/quizzes/{id}/status` | ADMIN | Khóa/mở khóa bài thi |
| POST | `/api/v1/quizzes/{id}/attempts` | STUDENT |
| GET | `/api/v1/quiz-attempts/{attemptId}` | Chủ attempt / ADMIN theo policy |
| PUT | `/api/v1/quiz-attempts/{attemptId}/answers/{questionId}` | Chủ attempt, trạng thái IN_PROGRESS |
| POST | `/api/v1/quiz-attempts/{attemptId}/submit` | Chủ attempt |
| GET | `/api/v1/quiz-attempts/{attemptId}/result` | Chủ attempt / quyền được cấp |

### 6.7 Classes / Friends

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/classes` | Teacher: lớp của mình; Student: lớp đã tham gia; Admin: tất cả |
| POST | `/api/v1/classes` | TEACHER |
| GET | `/api/v1/classes/{classId}` | Thành viên lớp / Teacher sở hữu / ADMIN |
| PATCH | `/api/v1/classes/{classId}` | Teacher sở hữu / ADMIN |
| PATCH | `/api/v1/classes/{classId}/status` | Teacher sở hữu / ADMIN |
| POST | `/api/v1/classes/{classId}/join` | STUDENT |
| POST | `/api/v1/classes/{classId}/students` | Teacher sở hữu / ADMIN |
| DELETE | `/api/v1/classes/{classId}/students/{studentId}` | Teacher sở hữu / ADMIN; Student chỉ rời lớp của mình |
| GET | `/api/v1/classes/{classId}/progress` | Teacher sở hữu / ADMIN |
| GET | `/api/v1/friends` | Authenticated |
| POST | `/api/v1/friends/requests/{userId}` | Authenticated |
| POST | `/api/v1/friends/requests/{requestId}/accept` | Người nhận lời mời |
| POST | `/api/v1/friends/requests/{requestId}/reject` | Người nhận lời mời |
| DELETE | `/api/v1/friends/{userId}` | Một trong hai người |
| POST | `/api/v1/users/{userId}/block` | Authenticated |

### 6.8 Progress / History / Favorites

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/progress/me` | STUDENT |
| GET | `/api/v1/progress/me/lessons` | STUDENT |
| PUT | `/api/v1/lessons/{lessonId}/progress` | STUDENT |
| PUT | `/api/v1/lesson-contents/{contentId}/progress` | STUDENT |
| GET | `/api/v1/learning-history/me` | STUDENT |
| GET | `/api/v1/users/{userId}/progress` | ADMIN / Teacher theo policy |
| GET | `/api/v1/favorites/vocabularies` | STUDENT |
| POST | `/api/v1/favorites/vocabularies/{vocabularyId}` | STUDENT |
| DELETE | `/api/v1/favorites/vocabularies/{vocabularyId}` | STUDENT |

### 6.9 Quy tắc API

- Mọi API quản trị phải xác thực quyền ở backend.
- Với Teacher, kiểm tra chủ sở hữu của môn học/Topic, Lesson, nội dung và Quiz trước mọi thao tác ghi/sửa/xóa; tuyệt đối không cho sửa tài nguyên của Teacher khác.
- Với Student, dữ liệu trả về chỉ gồm nội dung được phép publish.
- Không nhận `user_id` từ client để xác định chủ sở hữu tiến độ/attempt; lấy user từ security context.
- Không nhận điểm tổng do client gửi.
- Khi submit Quiz, backend tự tính điểm và khóa attempt.
- Cần rate limit login, forgot-password và các endpoint nhạy cảm.
- Cần phân trang cho danh sách có thể lớn.

---

## 7. Quy trình Quiz

1. Student mở quiz đã publish.
2. Backend xác minh quyền, thời hạn và số lần làm.
3. Backend kiểm tra attempt `IN_PROGRESS` cũ theo chính sách đã chọn.
4. Tạo attempt nếu cần.
5. Trả câu hỏi và options, không trả `answer_config`.
6. Student lưu câu trả lời.
7. Khi submit hoặc hết giờ, backend tải đáp án chuẩn và chấm.
8. Cập nhật điểm, số câu đúng/sai/chưa trả lời, trạng thái và thời gian nộp.
9. Trả kết quả theo chính sách hiển thị đáp án/giải thích.
10. Attempt đã nộp không được chỉnh sửa.

Cần xử lý:
- Submit lặp (idempotency).
- Hai request submit đồng thời.
- Hết giờ nhưng client chưa submit.
- Câu hỏi bị sửa sau khi học viên bắt đầu làm.
- Reattempt và giới hạn số lần làm.
- Câu bỏ trống.
- Chấm điểm Multiple Choice theo `ALL_OR_NOTHING` hoặc chính sách khác được cấu hình.

---

## 8. Authentication và Security

### 8.1 JWT

Đề xuất theo yêu cầu phiên đăng nhập tối đa 7 ngày:
- Một phiên đăng nhập có thời hạn tối đa 7 ngày kể từ lúc đăng nhập (absolute session lifetime); đây là yêu cầu đã thống nhất.
- Refresh token không được gia hạn vượt quá thời điểm kết thúc phiên 7 ngày; refresh token rotation không làm kéo dài giới hạn tuyệt đối này.
- Access token có thể ngắn hơn (đề xuất 15 phút) và được làm mới trong thời gian phiên còn hiệu lực.
- Khi hết 7 ngày, người dùng phải đăng nhập lại.
- Có thể cho phép đăng xuất khỏi tất cả thiết bị và thu hồi từng phiên.
- Cần quyết định thêm có giới hạn idle timeout (ví dụ tự hết phiên nếu không hoạt động) hay chỉ dùng absolute lifetime 7 ngày.
- Refresh token lưu hash trong database.
- Refresh token gửi qua cookie `HttpOnly`; production bật `Secure`.
- Cookie `SameSite` và CORS phải cấu hình theo domain frontend/backend thực tế.
- Logout thu hồi refresh token.
- Có cơ chế rotation refresh token; khi refresh thành công, token cũ bị thu hồi và cấp token mới.

Các giá trị thời hạn là mặc định đề xuất, có thể điều chỉnh khi triển khai.

### 8.2 Google Login và quản lý mật khẩu

Luồng khuyến nghị:
1. Frontend chuyển người dùng sang Google OAuth 2.0 / OpenID Connect.
2. Backend xác minh ID token/access token với Google theo chuẩn, kiểm tra issuer, audience, chữ ký, expiry và email verification.
3. Nếu email đã thuộc tài khoản HanMate có email xác minh, liên kết Google subject (`sub`) với tài khoản đó; một Google subject không thể liên kết với nhiều tài khoản.
4. Với tài khoản Google mới hoặc tài khoản Google cũ chưa có mật khẩu, tạo mật khẩu ngẫu nhiên 24 ký tự, gửi tới email đã được Google xác minh và chỉ lưu hash BCrypt.
5. Mật khẩu gửi email là tạm thời. Lần đầu đăng nhập bằng mật khẩu đó phải đặt mật khẩu mới qua token dùng một lần, có hạn 10 phút; đăng nhập Google vẫn hoạt động.

Gửi mật khẩu rõ qua email có rủi ro nếu hộp thư bị truy cập trái phép. Vì vậy mật khẩu khởi tạo phải ngẫu nhiên, chỉ lưu dạng hash và bị buộc đổi ngay trong lần đăng nhập bằng mật khẩu đầu tiên.

Đổi/quên mật khẩu:
- Người dùng đang đăng nhập có thể đổi mật khẩu sau khi xác minh mật khẩu hiện tại hoặc xác thực lại.
- Nếu quên mật khẩu, gửi link đặt lại dùng một lần qua email.
- Sau khi đặt lại mật khẩu bằng token, xóa trạng thái bắt buộc đổi mật khẩu và thu hồi các phiên hiện có.
- Sau khi đổi/reset mật khẩu, đề xuất thu hồi các refresh token/phiên khác và gửi email thông báo.

### 8.3 Password

- BCrypt.
- Không log password hoặc token.
- Không trả password hash qua API.
- Có rate limit login và reset password.
- Thông báo quên mật khẩu không nên tiết lộ email có tồn tại hay không.

### 8.4 Authorization

- Spring Security RBAC.
- Method-level security có thể dùng `@PreAuthorize`.
- Kiểm tra ownership và resource scope trong Service.
- Không tin role hoặc user ID do frontend tự gửi.
- Không chỉ dựa vào route guard frontend.

### 8.5 Các biện pháp bổ sung

- HTTPS production.
- CORS allowlist.
- CSRF policy phù hợp với cách dùng cookie.
- Validate request bằng Jakarta Validation.
- Giới hạn upload và kiểm tra MIME/type thực tế.
- Không cho phép upload file thực thi.
- Không ghi secret hoặc dữ liệu nhạy cảm vào log.
- Backup Cloudflare D1 và kiểm tra khả năng restore.
- Dependency update và quét lỗ hổng định kỳ.

---

## 9. Thiết kế biến môi trường

### 9.1 Nguyên tắc

- `.env` chứa cấu hình theo môi trường và secret.
- `.env.example` chỉ chứa tên biến và giá trị placeholder.
- Không commit `.env` thực tế.
- Không đưa secret vào biến `VITE_`.
- Spring Boot không tự đọc file `.env` thông thường. Khi chạy local, Docker Compose nạp biến môi trường; Render khai báo Environment Variables trong dashboard.
- Vite đọc `.env` và chỉ expose biến có prefix `VITE_`.
- Không dùng giá trị ví dụ làm secret production.

### 9.2 Frontend `.env.example`

```env
VITE_APP_NAME=Chinese Learning
VITE_APP_ENV=development
VITE_APP_URL=http://localhost:5173
VITE_API_BASE_URL=http://localhost:8080/api/v1
```

Chỉ chứa thông tin công khai. Không chứa database password, JWT secret, SMTP password, storage secret hoặc payment/AI API key.

### 9.3 Backend `.env.example`

```env
# Application
APP_NAME=chinese-learning
APP_ENV=development
APP_PORT=8080
APP_BASE_URL=http://localhost:8080

# Cloudflare Database Worker
DATABASE_WORKER_URL=https://your-database-worker.workers.dev
DATABASE_WORKER_SECRET=CHANGE_ME

# Cloudflare Media Worker
MEDIA_WORKER_URL=https://your-media-worker.workers.dev
MEDIA_WORKER_SECRET=CHANGE_ME

# JWT - generate a cryptographically random secret
JWT_SECRET=CHANGE_ME
JWT_ACCESS_TOKEN_EXPIRATION=900000
JWT_REFRESH_TOKEN_EXPIRATION=604800000

# CORS
CORS_ALLOWED_ORIGINS=http://localhost:5173

# SMTP
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=
MAIL_PASSWORD=
MAIL_FROM=

# Media is accessed through Media Worker; R2 credentials stay in Worker
MEDIA_PUBLIC_BASE_URL=

# Upload limits
MAX_FILE_SIZE=10485760
ALLOWED_IMAGE_TYPES=jpg,jpeg,png,webp
ALLOWED_AUDIO_TYPES=mp3,wav,ogg

# Logging
LOG_LEVEL=INFO
```

Ghi chú:
- `JWT_ACCESS_TOKEN_EXPIRATION` và `JWT_REFRESH_TOKEN_EXPIRATION` dùng milliseconds nếu code quy ước như vậy; phải thống nhất đơn vị trong cấu hình.
- `DATABASE_WORKER_*` là biến Backend đang dùng để gọi Database Worker.
- `MEDIA_WORKER_*` là biến dự kiến cần có khi tích hợp Media Worker; chưa ghi nhận là đã cấu hình trong Backend hiện tại.
- `MAIL_*` cần cấu hình khi triển khai xác minh email/OTP/quên mật khẩu.
- Không đưa secret Worker vào Frontend hoặc biến có prefix `VITE_`.

### 9.4 Root `.env.example` / Docker Compose

```env
JWT_SECRET=CHANGE_ME
DATABASE_WORKER_URL=https://your-database-worker.workers.dev
DATABASE_WORKER_SECRET=CHANGE_ME
MEDIA_WORKER_URL=https://your-media-worker.workers.dev
MEDIA_WORKER_SECRET=CHANGE_ME
BACKEND_PORT=8081
FRONTEND_PORT=5174
```

Docker Compose chỉ dùng biến phù hợp cho việc khởi chạy container. Không nên đưa toàn bộ secret vào frontend container.

### 9.5 `.gitignore` đề xuất

```gitignore
# Environment files
.env
.env.*
!.env.example

# Java / Maven / Gradle
target/
build/
.gradle/

# Node
node_modules/
dist/

# IDE
.idea/
.vscode/
*.iml

# Logs
*.log

# OS
.DS_Store
Thumbs.db
```

Kiểm tra quy tắc ignore phù hợp với cách đặt `.env` trong từng thư mục; bảo đảm `.env.example` vẫn được commit.

### 9.6 Environment theo môi trường

| Biến/nhóm | Local | Production |
|---|---|---|
| Database | Cloudflare D1 local hoặc D1 qua Database Worker | Cloudflare D1 qua Database Worker |
| CORS | localhost frontend | Domain frontend thật |
| JWT secret | Secret riêng local | Secret mạnh riêng production |
| Cookie Secure | false nếu HTTP local | true |
| Logging | DEBUG/INFO | INFO/WARN |
| Storage | local có thể dùng | Object Storage |
| SMTP | Có thể mock/dev mailbox | SMTP thật |
| HTTPS | Có thể HTTP local | Bắt buộc HTTPS |

Không dùng chung JWT secret, DB password hoặc SMTP credential giữa local và production.

---

## 10. File cấu hình Spring Boot đề xuất

Cấu hình Spring Boot hiện dùng `application.properties`; Backend không kết nối D1 bằng JDBC. Backend gọi Database Worker qua HTTPS REST API và Bearer secret riêng. Media Worker dùng secret riêng.

Ví dụ cấu hình Backend hiện tại và các biến dự kiến bổ sung khi tích hợp Media Worker (chỉ tên biến, không điền secret thật):

```properties
security.jwt.secret=${JWT_SECRET}
security.jwt.access-token-expiration=900000
database.worker.url=${DATABASE_WORKER_URL}
database.worker.secret=${DATABASE_WORKER_SECRET}
# Dự kiến bổ sung khi tích hợp Media Worker:
# media.worker.url=${MEDIA_WORKER_URL}
# media.worker.secret=${MEDIA_WORKER_SECRET}
```

Không cấu hình PostgreSQL, JDBC URL hoặc Hibernate `ddl-auto=update` cho D1.

---

## 11. Quy định tài khoản và phân quyền đã chốt (09/11/2026)

### 11.1 Khóa tài khoản

- ADMIN có quyền khóa tài khoản `STUDENT` và `TEACHER`.
- Khi tài khoản ở trạng thái `LOCKED`, người dùng bị từ chối đăng nhập ngay tại thao tác đăng nhập.
- Thông báo khóa phải hiển thị lý do do ADMIN nhập và thông tin liên hệ ADMIN.
- Chỉ ADMIN được mở khóa.
- Để bảo đảm tài khoản bị khóa không tiếp tục dùng phiên cũ, Backend phải thu hồi refresh token và kiểm tra trạng thái tài khoản khi xác thực request (hoặc cơ chế tương đương).

### 11.2 Xóa tài khoản và khôi phục

**Người dùng tự xóa**
- Người dùng phải nhập OTP được gửi về email để xác nhận xóa.
- Tài khoản được soft-delete và có 15 ngày để khôi phục.
- Trong 15 ngày, người dùng được tự khôi phục, không cần ADMIN đồng ý.
- Hết 15 ngày, tài khoản bị xóa vĩnh viễn và email được giải phóng.

**ADMIN xóa tài khoản**
- ADMIN bắt buộc nhập lý do xóa.
- Tài khoản được giữ trong 15 ngày để khôi phục.
- Người dùng có thể đăng nhập lại trong thời hạn này; hệ thống hiển thị yêu cầu xác nhận khôi phục. Không cần ADMIN phê duyệt.
- Hết 15 ngày, tài khoản bị xóa vĩnh viễn và email được giải phóng.

**Lưu ý thiết kế:** email phải tiếp tục bị giữ duy nhất trong thời gian soft-delete 15 ngày. Không dùng partial unique index khiến email được giải phóng ngay khi đặt `deleted_at`.

### 11.3 Đăng ký, xác minh email và Google

- Đăng ký bằng email tạo tài khoản `STUDENT`.
- Phải xác minh email trước khi được đăng nhập.
- Google Login xác minh email Google trước khi liên kết `google_id` với tài khoản hiện hữu cùng email; nếu chưa có tài khoản thì tạo tài khoản mới.
- Tài khoản Google mới hoặc tài khoản Google cũ chưa có mật khẩu nhận mật khẩu tạm ngẫu nhiên qua email đã xác minh. Lần đăng nhập bằng mật khẩu đầu tiên bắt buộc đổi mật khẩu qua token dùng một lần, hạn 10 phút.

### 11.4 Nâng cấp TEACHER

- Bất kỳ người dùng đã có tài khoản hợp lệ nào cũng có thể tự thêm role `TEACHER`, không cần ADMIN đồng ý.
- Khi nâng cấp, giữ nguyên role `STUDENT`; tài khoản có thể đồng thời mang cả hai role.
- ADMIN cũng có thể thêm role `TEACHER` cho tài khoản ADMIN; không làm mất role ADMIN.

### 11.5 Quyền sở hữu nội dung và lớp học

- TEACHER có thể tạo và quản lý lớp học của mình.
- TEACHER có thể tạo môn học/Topic và chỉ quản lý môn học do mình sở hữu.
- TEACHER không được chỉnh sửa bài học, nội dung hoặc bài thi của TEACHER khác.
- TEACHER chỉ quản lý lớp học và môn học của mình.
- TEACHER quản lý bài thi theo quyền sở hữu; ADMIN quản lý toàn bộ bài thi.
- ADMIN có quyền quản lý toàn hệ thống.
- Khi tài khoản TEACHER bị khóa hoặc bị xóa, yêu cầu nghiệp vụ đã chốt là xóa các lớp học và môn học của TEACHER đó. Cách thực hiện bằng soft-delete hay hard-delete cần được thiết kế an toàn để không phá hỏng lịch sử học/thi.

### 11.6 Trạng thái tài khoản

| Trạng thái/thuộc tính | Ý nghĩa |
|---|---|
| `ACTIVE` | Tài khoản hoạt động bình thường |
| `LOCKED` | Bị ADMIN khóa; không được đăng nhập hoặc tiếp tục sử dụng phiên cũ |
| `deleted_at IS NOT NULL` | Tài khoản đã xóa mềm, đang trong thời gian khôi phục 15 ngày |
| Xóa vĩnh viễn | Bản ghi tài khoản được purge sau 15 ngày; email được giải phóng |

`LOCKED` và xóa mềm là hai trạng thái/thuộc tính có ý nghĩa khác nhau. Backend phải xác định thứ tự ưu tiên khi một tài khoản vừa bị khóa vừa có yêu cầu khôi phục; chưa có quy tắc nghiệp vụ riêng cho trường hợp kết hợp này.

---

## 12. Hạ tầng Cloudflare và trạng thái triển khai hiện tại

### 12.1 Thành phần đã tạo

- Cloudflare D1 database: `hanmate-db`.
- Database Worker: `hanmate-database-worker`.
- Database Worker URL: `https://hanmate-database-worker.hanmate-d1.workers.dev`.
- Binding D1 trong Worker: `env.DB`.
- Database Worker xác thực request Backend bằng `Authorization: Bearer <API_SECRET>`.
- Worker có endpoint public `GET /api/health`, endpoint authenticated `GET /api/v1/health` và endpoint authenticated `POST /api/v1/users/lookup-by-email`.
- Migration `0001_initial_schema.sql` đã được áp dụng lên D1.
- Migration `0006_google_password_auth.sql` bổ sung cờ bắt buộc đổi mật khẩu; cần áp dụng lên D1 đích trước khi triển khai Worker/backend mới.
- Các bảng đã tạo gồm `users`, `roles`, `user_roles` và các bảng hệ thống D1.
- D1 schema hiện tại của `users` gồm các trường `id`, `email`, `password_hash`, `google_id`, `full_name`, `avatar_key`, `email_verified`, `status`, `locked_at`, `lock_reason`, `created_at`, `updated_at`, `deleted_at`.

### 12.2 Backend đã kết nối thành công

- Backend: Spring Boot 4.1.2, Java 25 LTS.
- Backend chạy bằng Docker Compose trên Windows/PowerShell; không dùng `mvn spring-boot:run` làm workflow chính.
- `DatabaseWorkerConfig` tạo `RestClient` với `DATABASE_WORKER_URL` và `DATABASE_WORKER_SECRET`.
- `DatabaseWorkerClient` gọi `GET /api/v1/health`.
- `GET http://localhost:8081/api/v1/health` đã được kiểm tra với JWT hợp lệ và trả về `success=true`, `database.status=1`.
- Docker Compose đã chạy Backend tại `localhost:8081` và Frontend tại `localhost:5174`.
- Endpoint kiểm tra public `GET http://localhost:8081/api/v1/test/public` đã trả kết quả thành công.

### 12.3 Cấu trúc tích hợp

- Spring Boot ↔ Database Worker: HTTPS REST API, dùng secret riêng.
- Spring Boot ↔ Media Worker: HTTPS REST API, dùng secret riêng.
- Media Worker ↔ Cloudflare R2: thao tác lưu trữ ảnh/media.
- Frontend không truy cập D1 trực tiếp và không được chứa service secret.
- Không ghi secret, JWT hoặc token thật vào tài liệu, source control hay chat.

---

## 13. Lộ trình triển khai đã thống nhất

1. Kết nối CSDL D1 qua Database Worker.
2. Xây dựng Backend.
3. Kiểm tra API.
4. Thiết kế và hoàn thiện Frontend.

Không tự ý đảo thứ tự hoặc chuyển sang làm đăng nhập trước khi hoàn tất bước đang thực hiện và được chủ dự án đồng ý.

---

## 14. Các nội dung còn cần quyết định

Các mục sau chưa được chủ dự án chốt rõ; không tự biến thành yêu cầu chính thức:

1. Cách khôi phục tài khoản do chính người dùng tự xóa: tự động khi đăng nhập hay yêu cầu bấm xác nhận. Đã chốt là được tự khôi phục trong 15 ngày và không cần ADMIN đồng ý.
2. Cách xử lý lớp học/môn học khi TEACHER bị khóa hoặc bị xóa: soft-delete hay hard-delete; yêu cầu nghiệp vụ là xóa các dữ liệu này.
3. Cách xử lý tài khoản vừa `LOCKED` vừa `deleted_at` trong thời gian khôi phục.
4. Nhà cung cấp email/SMTP dùng để gửi OTP, xác minh email, khôi phục và thông báo.
5. Quy tắc Lesson có 0 required content.
6. Chính sách attempt đang `IN_PROGRESS` khi học viên quay lại quiz.
7. Chính sách versioning quiz/câu hỏi sau khi đã có lượt làm.
8. Cơ chế tham gia lớp: mã tham gia, lời mời, hoặc ADMIN/TEACHER thêm trực tiếp; các phương án cụ thể cần chốt khi làm module lớp học.
9. Quy tắc giao diện khi tài khoản đồng thời có nhiều role (ví dụ STUDENT + TEACHER hoặc ADMIN + TEACHER).

---

## 15. Trạng thái tài liệu và nguyên tắc cập nhật

- **Đã chốt:** các quyết định được ghi rõ trong mục 11 và các nội dung kiến trúc đã được xác nhận trong quá trình xây dựng HanMate.
- **Đã triển khai/đã kiểm tra:** chỉ dùng nhãn này cho các hạng mục được ghi nhận tại mục 12.
- **Đề xuất kỹ thuật:** các endpoint, bảng, trường dữ liệu hoặc cách triển khai chưa được code và kiểm thử thực tế.
- **Chưa quyết định:** các nội dung tại mục 14.

Tài liệu này không khẳng định các chức năng tài khoản, OTP, khôi phục, nâng cấp TEACHER, phân quyền theo ownership hoặc quản lý lớp/môn học đã được triển khai. Đây là các yêu cầu/đặc tả cần được thực hiện và kiểm thử ở các bước tiếp theo.

**Tên file:** `PROJECT.md`  
**Phiên bản:** 1.4  
**Dự án:** HanMate — Website học tiếng Trung  
**Cập nhật:** 09/11/2026
