# PROJECT.md — Website học tiếng Trung

> Tài liệu thiết kế tổng thể dự án.  
> Trạng thái: Bản thiết kế nền tảng cho giai đoạn 1; các mục ghi **Cần xác nhận** chưa được xem là quyết định cuối cùng.  
> Nguyên tắc: không chứa secret thật; không commit file `.env` có giá trị thực tế lên Git.

---
**Update** : sẽ được cập nhật tại thư mục doc/update
---

## Trạng thái đồ án AI (cập nhật 12/12/2026)

Bảng chi tiết nằm ở [ai/doc/README.md](ai/doc/README.md). Tóm tắt:

| Hạng mục | Trạng thái |
|---|---|
| Dịch vụ AI FastAPI + MySQL riêng, chat streaming bằng adapter Mô hình B, voice ASR/TTS đúng thanh điệu (+ giọng trình duyệt), RAG từ khóa với 6 tài liệu v2 trong kho tri thức, admin Tài liệu AI (quản lý dữ liệu/chỉ dẫn/câu trả lời huấn luyện/điểm rubric trên trình duyệt) | ✅ Đã làm |
| Dataset v1 + v2 (Tatoeba), pipeline chia tập chống rò rỉ, nhập dữ liệu CSV, rubric v1 | ✅ Đã làm |
| Mô hình A (Transformer từ đầu) và Mô hình B (Qwen + LoRA) đã train, có checkpoint/log; adapter B đang phục vụ thật trong Docker | ✅ Đã làm |
| Hội thoại đóng vai: chào hỏi/mở đầu/mẫu câu quen thuộc trong vai đã sửa; chuẩn hóa tên/xưng hô còn thiếu | 🔄 Đang làm |
| So sánh A/B/baseline: đã chạy và chấm tự động cả 3 trên 17 câu test, nhập điểm tay trên admin đã có công cụ — chờ chấm thực tế; mở rộng tập test 40–60 câu, rà soát pinyin Tatoeba | 🔄 Đang làm |
| RAG embedding, benchmark CER/WER | ⬜ Chưa làm |
| Báo cáo 3 chương + slide bảo vệ | ⬜ Chưa làm |

## 1. Tổng quan dự án

### 1.1 Mục tiêu

Xây dựng website học tiếng Trung theo giáo trình HSK, phục vụ ba nhóm người dùng:

- **STUDENT:** học bài, học từ vựng/ngữ pháp, làm bài tập, tra từ và theo dõi tiến độ.
- **TEACHER:** tạo và quản lý lớp học; quản lý nội dung trong các Topic được phân công; quản lý học viên trong lớp.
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
| Backend | Java + Spring Boot |
| Database | Cloudflare D1 (SQLite-compatible) |
| API | REST, JSON, `/api/v1` |
| Authentication | Spring Security + JWT |
| Password hashing | BCrypt |
| Database migration | Flyway |
| Frontend routing | React Router |
| Server state | TanStack Query |
| Client state | Zustand |
| HTTP client | Axios |
| Form | React Hook Form + Zod |
| CSS | Tailwind CSS |
| Container | Docker / Docker Compose |
| Hosting | Render |
| DNS/CDN/SSL | Cloudflare |
| File storage | Cloudflare R2 hoặc dịch vụ lưu trữ ảnh tương thích, truy cập qua Cloudflare Worker |

---

## 2. Kiến trúc tổng thể

### 2.1 Kiểu kiến trúc

- Backend: **Layered Monolith**, chia module theo nghiệp vụ.
- Frontend: **Feature-based Architecture**, dùng chung một ứng dụng và phân layout/route theo role.
- Database: Cloudflare D1, nền tảng SQL tương thích SQLite.
- Giao tiếp: Frontend gọi REST API qua HTTPS.
- Không dùng microservices ở giai đoạn 1.

Lý do: giảm độ phức tạp vận hành, dễ debug và triển khai, phù hợp đội ngũ nhỏ; vẫn có ranh giới module để tách dịch vụ nếu quy mô tương lai yêu cầu.

### 2.2 Sơ đồ logic

```text
Browser
  |
  v
React + Vite
  | HTTPS / REST / JSON
  v
Spring Boot Application
  |
  +-- Security / Authentication / Authorization
  +-- User & Role
  +-- HSK Curriculum / Topic / Lesson
  +-- Vocabulary / Grammar
  +-- Quiz / Attempt / Scoring
  +-- Learning Progress / History
  |
  v
Cloudflare D1

Static frontend + Backend + Cloudflare D1: Render
DNS / CDN / SSL: Cloudflare
Images / Audio / Video: Object Storage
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

Một user có thể có nhiều role về mặt schema, nhưng giao diện và nghiệp vụ cần xác định rõ role hiện hành nếu user có nhiều role. **Cần xác nhận** có cho phép một tài khoản đồng thời là Teacher và Student hay không.

### 3.2 Permission Matrix

| Chức năng | ADMIN | TEACHER | STUDENT |
|---|---:|---:|---:|
| Xem hồ sơ cá nhân | Có | Có | Có |
| Cập nhật hồ sơ cá nhân | Có | Có | Có |
| Quản lý tất cả user | Có | Không | Không |
| Quản lý role | Có | Không | Không |
| Quản lý HSK level | Có | Không | Không |
| Quản lý Topic | Tất cả | Topic được giao | Chỉ xem nội dung đã publish |
| Phân công Teacher vào Topic | Có | Không | Không |
| Quản lý Lesson | Tất cả | Trong Topic được giao | Không |
| Quản lý Lesson Content | Tất cả | Trong Topic được giao | Xem |
| Quản lý từ điển Vocabulary | Tất cả | Theo quyền nội dung được giao | Tra cứu |
| Gắn Vocabulary vào Lesson | Tất cả | Trong Topic được giao | Không |
| Quản lý Grammar | Tất cả | Theo quyền nội dung được giao | Xem |
| Tạo/sửa Quiz | Tất cả | Trong Topic được giao | Không |
| Làm Quiz | Không bắt buộc | Không bắt buộc | Có |
| Xem kết quả cá nhân | Có quyền quản trị | Theo chính sách được giao | Của mình |
| Xem tiến độ học | Tất cả | Học viên thuộc phạm vi quản lý nếu được cấp quyền | Của mình |
| Lưu từ yêu thích | Không bắt buộc | Không bắt buộc | Có |

Quy tắc quan trọng:
- Backend phải kiểm tra role **và** quyền trên tài nguyên. Không chỉ ẩn nút ở frontend.
- Teacher chỉ thao tác Topic đã được phân công trong `teacher_topics`.
- Student chỉ xem nội dung `PUBLISHED`.
- Teacher không tự cấp quyền hoặc phân công mình vào Topic.
- Admin có quyền quản trị toàn hệ thống.
- Cần quyết định cụ thể Teacher được xem tiến độ của tất cả học viên trong Topic hay chỉ học viên được gán vào lớp/nhóm. Hiện schema chưa có lớp học/ghi danh.

---

## 4. Nghiệp vụ và module chức năng

### 4.1 Authentication

- Đăng ký tài khoản Student.
- Đăng nhập bằng email/mật khẩu hoặc Google OAuth 2.0 / OpenID Connect.
- Đăng nhập / đăng xuất.
- Làm mới access token.
- Quên mật khẩu / đặt lại mật khẩu qua email.
- Đổi mật khẩu.
- Xác minh email (nếu bật).
- Khóa / mở khóa tài khoản người dùng; tài khoản bị khóa không được đăng nhập hoặc tiếp tục sử dụng hệ thống.
- Quản lý phiên đăng nhập và thu hồi refresh token.

### 4.2 User Management

- Xem và cập nhật hồ sơ.
- Đổi tên hiển thị và ảnh đại diện.
- Đổi email qua quy trình xác minh email mới.
- Đổi mật khẩu; yêu cầu xác thực lại hoặc xác minh qua email.
- Yêu cầu xóa tài khoản; xử lý theo chính sách xóa/ẩn danh dữ liệu và bảo toàn lịch sử giao dịch/học tập cần thiết.
- Quản lý lời mời kết bạn, danh sách bạn bè, hủy kết bạn và chặn người dùng.
- Admin tìm kiếm, xem, tạo/cập nhật, khóa/mở khóa tài khoản người dùng.
- Admin gán role.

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
- Teacher/Admin tạo quiz, câu hỏi, lựa chọn, điểm và giải thích.
- Admin có thể khóa/mở khóa bài thi (quiz); quiz bị khóa không cho phép bắt đầu lượt làm mới.
- Student bắt đầu làm, lưu câu trả lời, nộp bài.
- Backend chấm điểm và trả kết quả.
- Lưu lịch sử nhiều lần làm.
- Có thời gian làm và giới hạn số lần làm nếu được cấu hình.

**Bảo mật:** đáp án đúng được lưu trong `questions.answer_config`; không gửi đáp án đúng cho frontend trước khi nộp. Backend tự chấm, không tin điểm do client gửi.

### 4.8 Class Management

Teacher có thể:
- Tạo, xem, cập nhật, đóng/lưu trữ lớp học do mình sở hữu.
- Tạo mã/lời mời tham gia lớp hoặc thêm học viên theo cơ chế được duyệt.
- Xem danh sách học viên trong lớp.
- Thêm/xóa học viên khỏi lớp theo chính sách.
- Theo dõi tiến độ và kết quả học tập của học viên thuộc lớp mình quản lý.
- Gán nội dung/Topic cho lớp nếu tính năng này được bật.

Admin có thể xem và quản lý tất cả lớp, xử lý tranh chấp và phân quyền.
Student có thể xem lớp của mình, tham gia lớp bằng mã/lời mời và rời lớp theo chính sách.

Quyền xem tiến độ của Teacher phải giới hạn ở học viên thuộc lớp do Teacher quản lý; không được suy ra quyền xem toàn bộ học viên chỉ từ việc được phân công Topic.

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

### 5.1 Quy ước chung

- UUID cho PK của bảng nghiệp vụ.
- Bảng N:N dùng composite primary key nếu không cần metadata riêng.
- Timestamp dùng `TIMESTAMPTZ`.
- Status dùng `VARCHAR` + `CHECK`, tránh Cloudflare D1 ENUM để dễ mở rộng.
- Tạo index cho FK và cột thường xuyên tìm kiếm/lọc.
- Dùng Flyway quản lý schema.
- Không hard-delete nội dung đã được học viên sử dụng; ưu tiên `ARCHIVED`.
- Ràng buộc UNIQUE/CHECK/FK đặt ở database và kiểm tra nghiệp vụ ở backend.
- Dùng `ON DELETE RESTRICT` ở quan hệ cần bảo vệ lịch sử.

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
| status | VARCHAR(20) | ACTIVE / INACTIVE / LOCKED |
| email_verified | BOOLEAN | Default false |
| last_login_at | TIMESTAMPTZ | Nullable |
| created_at / updated_at | TIMESTAMPTZ | Audit timestamps |

#### `roles`

`id UUID PK`, `name VARCHAR(30) UNIQUE NOT NULL`, `description TEXT`, `created_at TIMESTAMPTZ`. Seed `ADMIN`, `TEACHER`, `STUDENT`.

#### `user_roles`

`user_id UUID FK`, `role_id UUID FK`, `assigned_at TIMESTAMPTZ`; composite PK `(user_id, role_id)`.

#### `refresh_tokens`

`id UUID PK`, `user_id UUID FK`, `token_hash VARCHAR(255) UNIQUE NOT NULL`, `expires_at TIMESTAMPTZ NOT NULL`, `revoked_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ`. Không lưu token plaintext.

#### `password_reset_tokens`

`id UUID PK`, `user_id UUID FK`, `token_hash VARCHAR(255) UNIQUE NOT NULL`, `expires_at TIMESTAMPTZ NOT NULL`, `used_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ`. Token dùng một lần, có hạn sử dụng.

#### `hsk_levels`

`id UUID PK`, `code VARCHAR(20) UNIQUE NOT NULL`, `name VARCHAR(100) NOT NULL`, `description TEXT`, `display_order INTEGER DEFAULT 1`, `status VARCHAR(20) DEFAULT 'ACTIVE'`, `created_at`, `updated_at`.

#### `topics`

`id UUID PK`, `hsk_level_id UUID FK NOT NULL`, `name VARCHAR(150) NOT NULL`, `description TEXT`, `display_order INTEGER`, `status VARCHAR(20)` với `DRAFT/PUBLISHED/ARCHIVED`, timestamps.

#### `lessons`

`id UUID PK`, `topic_id UUID FK NOT NULL`, `title VARCHAR(200) NOT NULL`, `description TEXT`, `thumbnail_url TEXT`, `display_order INTEGER`, `estimated_minutes INTEGER`, `status VARCHAR(20)` với `DRAFT/PUBLISHED/ARCHIVED`, timestamps. `estimated_minutes > 0` nếu có giá trị.

#### `teacher_topics`

`teacher_id UUID FK users`, `topic_id UUID FK topics`, `assigned_at TIMESTAMPTZ`, `assigned_by UUID FK users`; composite PK `(teacher_id, topic_id)`. Backend phải xác minh người được gán có role Teacher.

#### `lesson_contents`

`id UUID PK`, `lesson_id UUID FK NOT NULL`, `title VARCHAR(200) NOT NULL`, `content_type VARCHAR(20)` (TEXT/IMAGE/AUDIO/VIDEO), `content TEXT`, `display_order INTEGER`, `is_required BOOLEAN DEFAULT true`, timestamps.

#### `vocabularies`

`id UUID PK`, `hanzi VARCHAR(100) NOT NULL`, `pinyin VARCHAR(255) NOT NULL`, `meaning TEXT NOT NULL`, `word_type VARCHAR(50)`, `example TEXT`, `example_translation TEXT`, `audio_url TEXT`, `image_url TEXT`, timestamps. Không đặt UNIQUE trên `hanzi` một cách máy móc vì có thể có từ đồng hình/nhiều nghĩa.

#### `lesson_vocabularies`

`lesson_id UUID FK`, `vocabulary_id UUID FK`, `display_order INTEGER`; composite PK `(lesson_id, vocabulary_id)`.

#### `grammars`

`id UUID PK`, `title VARCHAR(200) NOT NULL`, `structure TEXT`, `explanation TEXT`, `example TEXT`, `example_translation TEXT`, `status VARCHAR(20)`, timestamps.

#### `lesson_grammars`

`lesson_id UUID FK`, `grammar_id UUID FK`; composite PK `(lesson_id, grammar_id)`.

#### `quizzes`

`id UUID PK`, `lesson_id UUID FK NOT NULL`, `title VARCHAR(200) NOT NULL`, `description TEXT`, `time_limit INTEGER` (giây, nullable), `pass_score NUMERIC(5,2) DEFAULT 50`, `max_attempts INTEGER NULL`, `shuffle_questions BOOLEAN DEFAULT false`, `status VARCHAR(20)` (DRAFT/PUBLISHED/ARCHIVED), timestamps. `pass_score` trong [0,100]; time_limit và max_attempts phải dương nếu có.

#### `questions`

`id UUID PK`, `quiz_id UUID FK NOT NULL`, `question_text TEXT NOT NULL`, `question_type VARCHAR(30) NOT NULL`, `media_url TEXT`, `answer_config JSONB NOT NULL`, `explanation TEXT`, `points NUMERIC(6,2) DEFAULT 1`, `display_order INTEGER`, timestamps.

`answer_config` là cấu hình đáp án chuẩn, chỉ backend được đọc khi chấm. Ví dụ:

```json
{
  "correct_option_ids": ["uuid-option-1"],
  "scoring": "ALL_OR_NOTHING"
}
```

Cấu trúc JSON phải được validate theo `question_type`. Không trả `answer_config` trong API lấy câu hỏi cho học viên.

#### `question_options`

`id UUID PK`, `question_id UUID FK NOT NULL`, `option_text TEXT`, `media_url TEXT`, `display_order INTEGER`, `created_at TIMESTAMPTZ`. Không lưu `is_correct`; đáp án đúng nằm trong `questions.answer_config`.

#### `quiz_attempts`

`id UUID PK`, `user_id UUID FK NOT NULL`, `quiz_id UUID FK NOT NULL`, `attempt_number INTEGER NOT NULL`, `score NUMERIC(8,2)`, `total_score NUMERIC(8,2)`, `correct_count INTEGER`, `incorrect_count INTEGER`, `unanswered_count INTEGER`, `status VARCHAR(20)` (IN_PROGRESS/SUBMITTED/EXPIRED), `started_at TIMESTAMPTZ`, `submitted_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ`. UNIQUE `(user_id, quiz_id, attempt_number)`; điểm không âm.

#### `student_answers`

`id UUID PK`, `attempt_id UUID FK NOT NULL`, `question_id UUID FK NOT NULL`, `answer_data JSONB NULL`, `is_correct BOOLEAN NULL`, `earned_points NUMERIC(6,2) DEFAULT 0`, `answered_at TIMESTAMPTZ`, timestamps. UNIQUE `(attempt_id, question_id)`; `earned_points >= 0`.

`answer_data` có thể chứa `selected_option_ids`, `text`, `ordered_words` hoặc `pairs`, tùy loại câu hỏi.

#### `lesson_progress`

`id UUID PK`, `user_id UUID FK NOT NULL`, `lesson_id UUID FK NOT NULL`, `status VARCHAR(20)` (NOT_STARTED/IN_PROGRESS/COMPLETED), `progress_percent NUMERIC(5,2) DEFAULT 0`, `started_at TIMESTAMPTZ`, `completed_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`. UNIQUE `(user_id, lesson_id)`; progress trong [0,100].

#### `content_progress`

`id UUID PK`, `user_id UUID FK NOT NULL`, `lesson_id UUID FK NOT NULL`, `lesson_content_id UUID FK NOT NULL`, `status VARCHAR(20)`, `started_at TIMESTAMPTZ`, `completed_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`. UNIQUE `(user_id, lesson_content_id)`.

Cần bảo đảm `lesson_content_id` thực sự thuộc `lesson_id`, tốt nhất bằng composite unique key và composite FK hoặc kiểm tra trong transaction ở backend.

#### `learning_history`

`id UUID PK`, `user_id UUID FK NOT NULL`, `activity_type VARCHAR(30)` (VOCABULARY/GRAMMAR/LESSON/QUIZ), `reference_id UUID NOT NULL`, `created_at TIMESTAMPTZ`. `reference_id` đa hình nên không có FK thông thường; backend phải kiểm tra tham chiếu.

#### `user_favorite_words`

`user_id UUID FK`, `vocabulary_id UUID FK`, `created_at TIMESTAMPTZ`; composite PK `(user_id, vocabulary_id)`.

#### `classes`

`id UUID PK`, `teacher_id UUID FK users NOT NULL`, `name VARCHAR(150) NOT NULL`, `description TEXT`, `join_code_hash VARCHAR(255) NULL`, `status VARCHAR(20)` (ACTIVE/ARCHIVED), `created_at`, `updated_at`.

Không lưu mã tham gia dạng plaintext nếu mã có tính chất bí mật; lưu hash và chỉ hiển thị mã lúc tạo/đổi mã. Có thể thêm `max_students`, `start_at`, `end_at` khi nghiệp vụ yêu cầu.

#### `class_students`

`class_id UUID FK classes`, `student_id UUID FK users`, `status VARCHAR(20)` (ACTIVE/REMOVED), `joined_at TIMESTAMPTZ`, `removed_at TIMESTAMPTZ NULL`; composite PK hoặc unique phù hợp với chính sách lưu lịch sử tham gia. Nếu cần lưu lịch sử nhiều lần tham gia cùng lớp, dùng `id UUID PK` và index thay vì chỉ composite PK.

Backend phải xác minh người tham gia có role STUDENT và Teacher chỉ quản lý lớp của chính mình.

#### `class_topics` (tùy chọn)

`class_id UUID FK classes`, `topic_id UUID FK topics`, `assigned_at TIMESTAMPTZ`; composite PK `(class_id, topic_id)`. Chỉ thêm nếu lớp cần giới hạn/chọn Topic học; nếu mọi lớp dùng chung toàn bộ nội dung HSK thì có thể bỏ bảng này.

#### `friendships`

Đề xuất lưu quan hệ theo cặp người dùng với `id UUID PK`, `requester_id UUID FK users`, `addressee_id UUID FK users`, `status VARCHAR(20)` (PENDING/ACCEPTED/BLOCKED), `created_at`, `updated_at`, `accepted_at NULL`. Ràng buộc không cho requester và addressee trùng nhau; chuẩn hóa cặp user để tránh tạo hai quan hệ đảo chiều. Cần xác định có hỗ trợ chặn người dùng, lời mời kết bạn và hủy kết bạn hay không.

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

### 5.6 Các điểm database cần chốt trước migration đầu tiên

1. Có cho phép một tài khoản nhiều role hay không.
2. Teacher xem tiến độ học viên theo Topic hay cần thêm lớp/nhóm học viên.
3. Quy tắc Lesson có 0 required content.
4. Chính sách khi user có Quiz Attempt `IN_PROGRESS` mà mở lại quiz: tiếp tục attempt cũ, tự hết hạn hay cho tạo attempt mới.
5. Chính sách xóa/ẩn Vocabulary và Grammar đang được Lesson sử dụng.
6. Có cần versioning nội dung/quiz để bảo toàn tính chính xác của bài đã làm khi Teacher sửa câu hỏi hay không. Khuyến nghị không sửa trực tiếp câu hỏi đã có attempt; dùng version hoặc nhân bản quiz khi cần thay đổi lớn.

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
| POST | `/api/v1/auth/verify-email` | Public + token | Xác minh email |

### 6.2 User

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/users/me` | Authenticated |
| PATCH | `/api/v1/users/me` | Authenticated |
| POST | `/api/v1/users/me/avatar` | Authenticated |
| POST | `/api/v1/users/me/change-password` | Authenticated |
| POST | `/api/v1/users/me/change-email` | Authenticated |
| POST | `/api/v1/users/me/confirm-email-change` | Authenticated + token |
| DELETE | `/api/v1/users/me` | Authenticated + re-authentication |
| GET | `/api/v1/users` | ADMIN |
| GET | `/api/v1/users/{id}` | ADMIN hoặc chính user theo policy |
| POST | `/api/v1/users` | ADMIN |
| PATCH | `/api/v1/users/{id}` | ADMIN |
| PATCH | `/api/v1/users/{id}/status` | ADMIN |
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
| POST | `/api/v1/topics` | ADMIN |
| PUT | `/api/v1/topics/{id}` | ADMIN |
| POST | `/api/v1/topics/{id}/teachers` | ADMIN |
| DELETE | `/api/v1/topics/{id}/teachers/{teacherId}` | ADMIN |

### 6.4 Lesson / Content

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/lessons` | Theo role |
| GET | `/api/v1/lessons/{id}` | Theo quyền tài nguyên |
| POST | `/api/v1/lessons` | ADMIN / Teacher được phân công |
| PUT | `/api/v1/lessons/{id}` | ADMIN / Teacher được phân công |
| PATCH | `/api/v1/lessons/{id}/status` | ADMIN / Teacher theo policy |
| GET | `/api/v1/lessons/{id}/contents` | Student chỉ thấy nội dung published |
| POST | `/api/v1/lessons/{id}/contents` | ADMIN / Teacher được phân công |
| PUT | `/api/v1/lesson-contents/{id}` | ADMIN / Teacher được phân công |
| DELETE | `/api/v1/lesson-contents/{id}` | ADMIN / Teacher theo policy |

### 6.5 Vocabulary / Grammar

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/vocabularies` | Public hoặc authenticated theo policy |
| GET | `/api/v1/vocabularies/{id}` | Public hoặc authenticated |
| POST | `/api/v1/vocabularies` | ADMIN / Teacher theo policy |
| PUT | `/api/v1/vocabularies/{id}` | ADMIN / Teacher theo policy |
| POST | `/api/v1/lessons/{id}/vocabularies` | ADMIN / Teacher được phân công |
| DELETE | `/api/v1/lessons/{id}/vocabularies/{vocabularyId}` | ADMIN / Teacher được phân công |
| GET | `/api/v1/grammars` | Theo policy |
| GET | `/api/v1/grammars/{id}` | Theo policy |
| POST | `/api/v1/grammars` | ADMIN / Teacher theo policy |
| PUT | `/api/v1/grammars/{id}` | ADMIN / Teacher theo policy |
| POST | `/api/v1/lessons/{id}/grammars` | ADMIN / Teacher được phân công |

### 6.6 Quiz

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/quizzes` | Theo role và publish status |
| GET | `/api/v1/quizzes/{id}` | Theo quyền |
| POST | `/api/v1/quizzes` | ADMIN / Teacher được phân công |
| PUT | `/api/v1/quizzes/{id}` | ADMIN / Teacher được phân công |
| POST | `/api/v1/quizzes/{id}/questions` | ADMIN / Teacher được phân công |
| PUT | `/api/v1/questions/{id}` | ADMIN / Teacher được phân công |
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
- Với Teacher, kiểm tra assignment `teacher_topics` trước khi thao tác Lesson thuộc Topic.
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
- Một phiên đăng nhập có thời hạn tối đa 7 ngày kể từ lúc đăng nhập (absolute session lifetime).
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
- Spring Boot không tự đọc file `.env` thông thường. Khi chạy local, Docker Compose hoặc công cụ chạy ứng dụng phải nạp biến môi trường; Render khai báo Environment Variables trong dashboard.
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

# Cloudflare D1
DB_HOST=localhost
DB_PORT=5432
DB_NAME=chinese_learning
DB_USERNAME=postgres
DB_PASSWORD=CHANGE_ME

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

# Cloudflare media storage (configured behind Worker)
MEDIA_STORAGE_PROVIDER=cloudflare
CLOUDFLARE_IMAGES_ACCOUNT_HASH=
CLOUDFLARE_R2_BUCKET=
MEDIA_PUBLIC_BASE_URL=

# Upload limits
MAX_FILE_SIZE=10485760
ALLOWED_IMAGE_TYPES=jpg,jpeg,png,webp
ALLOWED_AUDIO_TYPES=mp3,wav,ogg

# Logging
LOG_LEVEL=INFO
```

Ghi chú:
- `JWT_ACCESS_TOKEN_EXPIRATION` và `JWT_REFRESH_TOKEN_EXPIRATION` ở ví dụ tính bằng milliseconds nếu code quy ước như vậy. Cần thống nhất đơn vị trong cấu hình.
- `STORAGE_*` chỉ cần cấu hình production khi đã chọn nhà cung cấp.
- `MAIL_*` cần cấu hình khi triển khai xác minh email/quên mật khẩu.
- Không bật `STORAGE_PROVIDER=local` trên môi trường production nếu filesystem không bền vững.
- Cần xác nhận tên biến có khớp với placeholder trong `application.yml` khi triển khai.

### 9.4 Root `.env.example` / local Worker configuration

```env
POSTGRES_DB=chinese_learning
POSTGRES_USER=postgres
POSTGRES_PASSWORD=CHANGE_ME
POSTGRES_PORT=5432
BACKEND_PORT=8080
FRONTEND_PORT=5173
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
| Database | Cloudflare D1 local/Docker | Render Cloudflare D1 |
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

Ví dụ cấu hình Spring Boot nếu vẫn giữ Spring Boot làm backend Java. Phần database D1 không thể thay bằng JDBC URL PostgreSQL; phải triển khai adapter/service truy cập D1 phù hợp hoặc chuyển backend sang Cloudflare Workers:

```yaml
spring:
  application:
    name: ${APP_NAME:chinese-learning}
  # Không cấu hình JDBC PostgreSQL cho Cloudflare D1.
  # D1 được truy cập qua Cloudflare Workers binding / API layer.
  # Nếu giữ Spring Boot, cần một service adapter/API trung gian hoặc
  # chuyển backend sang Workers runtime tương thích D1.
  jpa:
    open-in-view: false
  mail:
    host: ${MAIL_HOST:localhost}
    port: ${MAIL_PORT:1025}
    username: ${MAIL_USERNAME:}
    password: ${MAIL_PASSWORD:}

server:
  port: ${APP_PORT:8080}

app:
  base-url: ${APP_BASE_URL:http://localhost:8080}
  cors:
    allowed-origins: ${CORS_ALLOWED_ORIGINS:http://localhost:5173}
  jwt:
    secret: ${JWT_SECRET}
    access-token-expiration: ${JWT_ACCESS_TOKEN_EXPIRATION:900000}
    refresh-token-expiration: ${JWT_REFRESH_TOKEN_EXPIRATION:604800000}

logging:
  level:
    root: ${LOG_LEVEL:INFO}
```

Đây là cấu hình minh họa; cần đồng bộ tên property với class `@ConfigurationProperties` và dependency thực tế. Không dùng `ddl-auto: update` trong production; Flyway quản lý schema, Hibernate dùng `validate`.

---

## 11. File upload và media

Các loại media dự kiến:
- Avatar người dùng.
- Ảnh minh họa từ vựng/bài học.
- Audio phát âm.
- Audio bài nghe.
- Video bài học nếu có.

Đề xuất:
- Database chỉ lưu URL/object key và metadata cần thiết.
- File thực tế lưu ở Object Storage.
- Frontend tải trực tiếp qua URL/CDN hoặc signed URL tùy mức độ riêng tư.
- Backend xác minh quyền trước khi cấp signed URL cho file riêng tư.
- Giới hạn dung lượng, định dạng và kích thước.
- Không tin extension do client gửi; kiểm tra MIME/magic bytes.
- Không lưu file lâu dài trong filesystem container Render.

**Cần xác nhận:** chọn nhà cung cấp Object Storage, ví dụ Cloudflare R2 hoặc dịch vụ tương đương. Chưa gắn chặt vào code.

---

## 12. Logging, monitoring, backup

- Dùng log có cấu trúc nếu phù hợp.
- Mỗi request nên có correlation/request ID.
- Không log password, JWT, refresh token, reset token hoặc thông tin nhạy cảm.
- Ghi log lỗi backend và lỗi tích hợp bên ngoài.
- Theo dõi health endpoint và trạng thái database.
- Thiết lập backup Cloudflare D1; định kỳ thử restore.
- Production không bật debug log quá chi tiết.
- Cân nhắc error tracking/monitoring sau khi có deployment ổn định.

---

## 13. Deployment

### 13.1 Cloudflare deployment

Kiến trúc triển khai được cập nhật theo lựa chọn Cloudflare:
- Frontend: Cloudflare Pages hoặc Cloudflare Workers Static Assets (chọn một khi triển khai).
- Backend/API: Cloudflare Workers nếu backend được thiết kế/chuyển sang runtime tương thích Workers; hoặc giữ Spring Boot trên một nền tảng Java hosting riêng.
- Database: Cloudflare D1.
- Ảnh/media: Cloudflare Images hoặc R2; thao tác upload/đọc/xóa đi qua Cloudflare Worker để kiểm tra quyền, validate file và cấp URL phù hợp.
- DNS/CDN/WAF/SSL: Cloudflare.

**Lưu ý kiến trúc quan trọng:** Spring Boot là ứng dụng Java chạy JVM, không thể deploy trực tiếp như một Cloudflare Worker thông thường. Nếu giữ Spring Boot, cần host backend Java ở Render hoặc nền tảng hỗ trợ JVM; Worker đóng vai trò API gateway/media service hoặc proxy theo thiết kế. Nếu muốn toàn bộ backend chạy trên Cloudflare Workers, cần cân nhắc chuyển backend sang TypeScript/JavaScript hoặc một runtime được Cloudflare hỗ trợ. Không nên ghi rằng Spring Boot chạy trực tiếp trên Worker.

### 13.2 Local development

Có thể chạy frontend Vite, backend Spring Boot (nếu giữ Java) và D1 local qua Wrangler. Với D1 local, dùng Wrangler để tạo/migrate database local; không giả định D1 là PostgreSQL hay dùng PostgreSQL-specific SQL.

### 13.3 Render (chỉ khi giữ Spring Boot)


| Thành phần | Nơi triển khai |
|---|---|
| React + Vite | Render Static Site |
| Spring Boot | Render Web Service |
| Cloudflare D1 | Render Cloudflare D1 |
| DNS | Cloudflare |
| CDN/SSL | Cloudflare và cấu hình SSL phù hợp |
| Media | Cloudflare image/object storage qua Cloudflare Worker |

Cần cấu hình:
- Backend bind đúng port do nền tảng cung cấp nếu Render yêu cầu.
- Database URL/credentials lấy từ environment variables.
- Frontend build bằng `npm run build`, publish thư mục `dist`.
- Cấu hình SPA fallback/rewrite về `index.html`.
- CORS chỉ cho domain frontend.
- HTTPS và cookie Secure.
- Health check backend.
- Migration chạy theo quy trình release/deploy an toàn; tránh nhiều instance đồng thời chạy migration không kiểm soát.

### 13.2 Local development

Có thể chạy:
- Frontend bằng Vite.
- Backend bằng Spring Boot.
- Cloudflare D1 trong Docker.

Hoặc dùng Docker Compose cho cả frontend/backend/database. Chọn cách đơn giản nhất cho workflow phát triển; không bắt buộc container hóa toàn bộ trong từng lần debug.

---

## 14. SEO, UX và khả năng truy cập

- Trang giới thiệu, landing page và trang nội dung public cần metadata/title/description.
- Nội dung học yêu cầu đăng nhập có thể không cần index.
- URL rõ ràng, dễ chia sẻ.
- Responsive.
- Có trạng thái loading, empty, error và success.
- Form có validation và thông báo lỗi rõ ràng.
- Hỗ trợ bàn phím và label cho form.
- Audio có nút phát/dừng, trạng thái tải và fallback nếu không có audio.

React SPA có giới hạn SEO so với SSR; nếu SEO là mục tiêu quan trọng cho nhiều trang nội dung public, cần đánh giá SSR/prerender trong giai đoạn sau.

---

## 15. Kiểm thử và chất lượng

### Backend
- Unit test cho Service và scoring.
- Integration test Repository/API.
- Security test cho role và resource ownership.
- Test các trường hợp token hết hạn/thu hồi.
- Test quiz: đáp án đúng/sai, bỏ trống, timeout, submit lặp, reattempt.
- Test migration trên database sạch và database có dữ liệu.

### Frontend
- Test component và form validation.
- Test route guard.
- Test loading/error/empty states.
- Test luồng đăng nhập, học bài, làm quiz, xem tiến độ.
- Responsive test trên desktop/tablet/mobile.

### Acceptance criteria cơ bản
- Student không xem được nội dung draft/archived.
- Teacher không sửa Topic/Lesson ngoài phạm vi được phân công.
- Student không xem dữ liệu của Student khác.
- API quiz không làm lộ đáp án chuẩn.
- Backend tự chấm điểm.
- Refresh token bị thu hồi không thể dùng lại.
- Một phiên đăng nhập không thể tồn tại quá 7 ngày kể từ thời điểm đăng nhập.
- Đăng nhập Google xác minh danh tính qua OAuth/OIDC. Tài khoản Google mới nhận mật khẩu tạm qua email đã xác minh; mật khẩu chỉ lưu dạng hash và phải đổi ở lần đăng nhập bằng mật khẩu đầu tiên.
- Tiến độ không vượt 100% và được tính nhất quán.
- Dữ liệu lịch sử không bị xóa ngoài ý muốn.

---

## 16. Roadmap triển khai đề xuất

### Giai đoạn 0 — Chuẩn bị nền tảng
1. Tạo repository và cấu trúc frontend/backend.
2. Thiết lập Docker Compose cho Cloudflare D1.
3. Thiết lập Spring Boot, cấu hình profiles và Flyway.
4. Thiết lập React + Vite và routing.
5. Thiết lập `.env.example`, `.gitignore`.
6. Tạo pipeline build/test cơ bản.

### Giai đoạn 1 — Nền tảng và chức năng học tập
1. Database migrations và seed roles.
2. Authentication, refresh token, reset password.
3. User profile và Admin user management.
4. HSK levels, Topics, teacher assignment.
5. Lessons và lesson contents.
6. Vocabulary dictionary và lesson mapping.
7. Grammar và lesson mapping.
8. Quiz authoring và quiz attempts/scoring.
9. Learning progress, history, favorites.
10. UI Student / Teacher / Admin.
11. Kiểm thử quyền truy cập, bảo mật và nghiệp vụ.
12. Deploy staging/production.

### Giai đoạn 2 — Freemium và thanh toán
- Membership plans.
- Subscription và entitlement.
- Payment transaction.
- Webhook, đối soát và xử lý thanh toán idempotent.
- Quy tắc quyền truy cập theo gói.
- Chỉ chọn payment provider sau khi xác định thị trường, pháp nhân và phương thức thanh toán cần hỗ trợ.

### Giai đoạn 3 — AI
- Chọn AI provider.
- Quản lý API key ở backend.
- Quota/usage tracking.
- Giới hạn chi phí và rate limit.
- Bảo vệ dữ liệu người học.
- Thiết kế AI service độc lập trong monolith trước khi cân nhắc tách riêng.

---

### 4.10 Account, profile và social

Áp dụng cho Admin, Teacher và Student:
- Sửa tên hiển thị.
- Thay ảnh đại diện.
- Đổi email bằng xác minh địa chỉ email mới; email mới chỉ có hiệu lực sau khi xác minh.
- Đổi mật khẩu hoặc thiết lập mật khẩu cho tài khoản Google.
- Yêu cầu xóa tài khoản với xác thực lại.
- Quản lý bạn bè: gửi/nhận/chấp nhận/từ chối lời mời, hủy kết bạn và tùy chọn chặn.

Xóa tài khoản cần chính sách rõ ràng:
- Không xóa ngay dữ liệu học tập/quiz đang cần cho báo cáo hoặc nghĩa vụ pháp lý.
- Có thể vô hiệu hóa trước, sau thời gian chờ thì xóa/ẩn danh dữ liệu cá nhân.
- Nội dung do Teacher tạo có thể cần giữ lại và chuyển quyền sở hữu cho Admin hoặc xử lý trước khi xóa Teacher.
- Phải xóa/ẩn danh thông tin cá nhân theo chính sách bảo vệ dữ liệu áp dụng.
- Cần xác định hành vi với lớp do Teacher sở hữu, bạn bè và lời mời đang chờ.

## 17. Các quyết định còn cần xác nhận

Những nội dung dưới đây chưa nên tự suy đoán hoặc hard-code:

1. **Tên miền chính thức** và domain frontend/backend.
2. **Chốt backend runtime:** giữ Spring Boot trên JVM hosting riêng và truy cập D1 qua service/Worker trung gian, hay chuyển backend sang Cloudflare Workers để dùng D1 binding trực tiếp.
3. **Email gửi hệ thống:** Gmail SMTP, dịch vụ email transactional hay lựa chọn khác.
4. **Media storage:** chọn Cloudflare Images hay R2; Worker xử lý upload/download/delete. Cloudflare R2 hay nhà cung cấp khác.
5. **Một user nhiều role:** có cho phép không, và cách chọn role hoạt động.
6. **Teacher và học viên:** Teacher chỉ quản lý nội dung Topic hay cần quản lý lớp/nhóm học viên?
7. **Quiz attempt đang làm dở:** tiếp tục attempt cũ hay tự hết hạn khi quay lại?
8. **Sửa Quiz sau khi có người làm:** khóa chỉnh sửa, versioning hay tạo bản mới?
9. **Nội dung public:** có cho người chưa đăng nhập xem một phần từ điển/giáo trình không?
10. **Email verification:** bắt buộc xác minh email trước khi học hay không?
11. **Ngôn ngữ giao diện:** tiếng Việt בלבד hay dự kiến đa ngôn ngữ?
12. **Âm thanh phát âm:** tự upload audio hay dùng dịch vụ Text-to-Speech?
13. **Quy tắc hoàn thành Lesson:** xử lý thế nào nếu Lesson không có required content?

---

## 18. Nguyên tắc kỹ thuật không được phá vỡ

- Không hard-code secret.
- Không commit `.env` thật.
- Không đưa secret vào frontend.
- Không tin role, user ID, điểm quiz từ client.
- Không trả đáp án quiz trước khi submit.
- Không cho Teacher vượt phạm vi Topic được phân công.
- Không cho Student truy cập dữ liệu người khác.
- Không hard-delete lịch sử học/quiz.
- Không dùng Hibernate auto-update schema production.
- Không lưu media production trên filesystem tạm của container.
- Mọi thay đổi database phải có migration.
- Mọi API cần kiểm tra authentication, authorization và input validation phù hợp.

---

## 19. Ghi chú cập nhật từ chủ dự án

Các cập nhật đã được đưa vào bản thiết kế:
1. Database chuyển từ PostgreSQL sang Cloudflare D1.
2. Media/ảnh được quản lý qua Cloudflare Worker; nhà cung cấp lưu trữ phía sau Worker cần chốt (Cloudflare Images hoặc R2).
3. Teacher có thể tạo và quản lý lớp; có danh sách học viên và theo dõi tiến độ trong phạm vi lớp.
4. Thời hạn tuyệt đối tối đa của một phiên đăng nhập là 7 ngày.
5. Bổ sung quản lý hồ sơ, ảnh, tên, email, mật khẩu, xóa tài khoản và bạn bè cho các role.
6. Bổ sung đăng nhập Google; tài khoản Google mới nhận mật khẩu tạm qua email đã xác minh, chỉ lưu hash và phải đổi ở lần đăng nhập mật khẩu đầu tiên.
7. Bổ sung chức năng khóa/mở khóa tài khoản người dùng và khóa/mở khóa bài thi (quiz).

## 20. Trạng thái tài liệu

Tài liệu này là bản thiết kế tổng thể ban đầu dựa trên các quyết định đã thống nhất trong quá trình phân tích dự án. Các endpoint, cấu trúc bảng và cấu hình là thiết kế đề xuất để làm cơ sở triển khai; trước khi viết migration và code chi tiết cần chốt các mục tại **Mục 17**.

**Tên file:** `PROJECT.md`  
**Phiên bản:** 1.2  
**Phạm vi:** Giai đoạn 1 và định hướng mở rộng giai đoạn 2–3.
