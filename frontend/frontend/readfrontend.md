# README FRONTEND - HanMate

> Tài liệu mô tả cấu trúc, chức năng và cách chạy frontend của dự án HanMate sau khi refactor theo kiến trúc Feature-based.

---

## 1. Tổng quan

Frontend của HanMate được xây dựng bằng:

- React 19
- Vite
- React Router
- i18next / react-i18next
- CSS thuần
- Lucide React
- Google OAuth
- Kết nối backend Java Spring Boot thông qua REST API

Kiến trúc chính:

```text
src/
├── app/
├── assets/
├── components/
├── features/
├── layouts/
├── locales/
├── pages/
├── services/
└── styles/
```

Mục tiêu của cách tổ chức này:

1. Dễ tìm code.
2. Tách UI dùng chung khỏi nghiệp vụ.
3. Tách từng chức năng nghiệp vụ thành feature riêng.
4. Dễ mở rộng khi website có thêm chức năng.
5. Hạn chế việc một file chứa quá nhiều logic.
6. Dễ debug khi xảy ra lỗi.

---

# 2. Cấu trúc frontend

```text
frontend/
├── .env
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── vite.config.js
│
└── src/
    ├── app/
    │   ├── App.jsx
    │   ├── main.jsx
    │   ├── i18n.js
    │   └── routing/
    │       ├── RoleRoute.jsx
    │       └── roleHome.js
    │
    ├── assets/
    │   └── ...
    │
    ├── components/
    │   ├── common/
    │   │   ├── LanguageSwitcher.jsx
    │   │   └── ThemeToggle.jsx
    │   │
    │   └── layout/
    │       ├── Header.jsx
    │       ├── Header.css
    │       ├── Main.jsx
    │       ├── Main.css
    │       ├── Footer.jsx
    │       └── Footer.css
    │
    ├── features/
    │   ├── admin/
    │   │   └── admin.api.js
    │   │
    │   ├── auth/
    │   │   ├── AuthContext.jsx
    │   │   ├── auth.api.js
    │   │   ├── components/
    │   │   │   └── GoogleLoginButton.jsx
    │   │   └── pages/
    │   │       ├── LoginPage.jsx
    │   │       ├── RegisterPage.jsx
    │   │       ├── ForgotPasswordPage.jsx
    │   │       └── ResetPasswordPage.jsx
    │   │
    │   ├── courses/
    │   │   ├── courses.api.js
    │   │   └── pages/
    │   │       ├── CourseManagementPage.jsx
    │   │       └── UserCourseDetailPage.jsx
    │   │
    │   ├── exams/
    │   │   ├── exams.api.js
    │   │   └── pages/
    │   │       └── ExamPage.jsx
    │   │
    │   ├── lessons/
    │   │   ├── lessons.api.js
    │   │   └── pages/
    │   │       └── UserLessonReadPage.jsx
    │   │
    │   ├── materials/
    │   │   └── pages/
    │   │       └── AllMaterialsPage.jsx
    │   │
    │   ├── teaching/
    │   │   ├── teaching.api.js
    │   │   ├── students/
    │   │   │   └── students.api.js
    │   │   ├── courses/
    │   │   │   └── courses.api.js
    │   │   └── materials/
    │   │       └── materials.api.js
    │   │
    │   └── theme/
    │       └── ThemeContext.jsx
    │
    ├── layouts/
    │   └── DashboardShell.jsx
    │
    ├── locales/
    │   ├── vi.json
    │   ├── en.json
    │   └── zh.json
    │
    ├── pages/
    │   ├── landing/
    │   │   ├── Landing.jsx
    │   │   └── Landing.css
    │   ├── user/
    │   │   ├── UserPage.jsx
    │   │   └── UserPage.css
    │   ├── teacher/
    │   │   ├── TeacherPage.jsx
    │   │   └── TeacherPage.css
    │   ├── admin/
    │   │   ├── AdminPage.jsx
    │   │   └── AdminPage.css
    │   └── errors/
    │       └── Unauthorized.jsx
    │
    ├── services/
    │   └── api/
    │       ├── client.js
    │       └── response.js
    │
    ├── styles/
    │   ├── base.css
    │   ├── main.css
    │   └── index.css
    │
    └── ARCHITECTURE.md
```

---

# 3. Thư mục `app`

```text
src/app/
├── App.jsx
├── main.jsx
├── i18n.js
└── routing/
    ├── RoleRoute.jsx
    └── roleHome.js
```

Đây là khu vực khởi động và điều phối toàn bộ ứng dụng.

## `main.jsx`

Đây là entry point của React.

Nhiệm vụ:

- Import CSS toàn cục.
- Khởi tạo i18n.
- Khởi tạo ThemeProvider.
- Render `<App />` vào `#root`.

Luồng:

```text
index.html
    ↓
src/app/main.jsx
    ↓
ThemeProvider
    ↓
App
```

## `App.jsx`

Đây là nơi cấu hình Router và các Provider chính.

Các route chính:

```text
/
 /login
 /register
 /forgot-password
 /reset-password

 /user
 /user/exam
 /user/courses
 /user/courses/:courseId
 /user/courses/:courseId/lessons/:lessonId

 /courses/manage
 /courses/materials

 /teacher
 /admin

 /unauthorized
```

`HomeRedirect` quyết định:

```text
Chưa đăng nhập → Landing
Đã đăng nhập → trang tương ứng role
```

## `i18n.js`

Cấu hình đa ngôn ngữ.

Hiện có:

```text
vi.json → Tiếng Việt
en.json → English
zh.json → 中文
```

## `routing/RoleRoute.jsx`

Bảo vệ route theo quyền.

Ví dụ:

```text
USER
 ↓
/user

TEACHER
 ↓
/teacher

ADMIN
 ↓
/admin
```

Nếu người dùng không có quyền:

```text
→ /unauthorized
```

## `routing/roleHome.js`

Chứa logic xác định trang chính theo role.

Ví dụ:

```text
USER    → /user
TEACHER → /teacher
ADMIN   → /admin
```

---

# 4. `components`

Đây là nơi chứa UI dùng chung.

Không nên đặt logic nghiệp vụ đặc thù của một feature vào đây.

## `components/common`

### `LanguageSwitcher.jsx`

Nút/chức năng đổi:

```text
Tiếng Việt
English
中文
```

### `ThemeToggle.jsx`

Điều khiển:

```text
Light mode
Dark mode
```

---

# 5. `components/layout`

Đây là các thành phần bố cục chung.

## `Header.jsx`

Header dùng chung cho website.

Đã xử lý:

- Logo.
- Navigation.
- Theme toggle.
- Language switcher.
- Trạng thái đăng nhập.
- Hiển thị giao diện khách hoặc user.
- Nút dashboard.
- Logout.
- Header ẩn khi scroll xuống.
- Header hiện lại khi scroll lên.
- Header hiện khi ở đầu trang.

Cơ chế scroll:

```text
Scroll xuống
    ↓
Header ẩn

Scroll lên
    ↓
Header hiện

Ở đầu trang
    ↓
Header hiện
```

## `Header.css`

CSS riêng của Header.

Không đặt CSS Header vào CSS của Landing.

## `Main.jsx`

Component wrapper dùng cho vùng nội dung chính.

## `Main.css`

CSS cho Main.

## `Footer.jsx`

Footer dùng chung.

## `Footer.css`

CSS riêng của Footer.

---

# 6. `features`

Đây là phần quan trọng nhất của kiến trúc.

Mỗi feature đại diện cho một nhóm nghiệp vụ.

Ví dụ:

```text
auth
courses
lessons
exams
materials
teaching
admin
theme
```

Khi website phát triển, có thể thêm:

```text
notifications/
chat/
dictionary/
vocabulary/
speaking/
payment/
statistics/
```

mà không phá cấu trúc hiện tại.

---

# 7. Feature `auth`

```text
features/auth/
├── AuthContext.jsx
├── auth.api.js
├── components/
│   └── GoogleLoginButton.jsx
└── pages/
    ├── LoginPage.jsx
    ├── RegisterPage.jsx
    ├── ForgotPasswordPage.jsx
    └── ResetPasswordPage.jsx
```

## `AuthContext.jsx`

Quản lý trạng thái đăng nhập toàn ứng dụng.

Thông tin chính:

```text
user
accessToken
loading
sessionNotice
```

Nó kiểm tra session khi app khởi động.

Luồng:

```text
App khởi động
    ↓
AuthProvider
    ↓
refresh token
    ↓
lấy user
    ↓
có user?
   ↙     ↘
 Có      Không
 ↓         ↓
Role     Guest
```

## `auth.api.js`

Chứa API liên quan authentication:

```text
login
register
logout
refresh
Google login
```

API base lấy từ:

```env
VITE_API_BASE_URL=/api
```

Không hard-code:

```text
http://localhost:8081
```

trong từng API.

## `GoogleLoginButton.jsx`

Component đăng nhập bằng Google.

## Các Page Auth

```text
LoginPage
RegisterPage
ForgotPasswordPage
ResetPasswordPage
```

Mỗi page phụ trách một màn hình authentication.

---

# 8. Feature `courses`

```text
features/courses/
├── courses.api.js
└── pages/
    ├── CourseManagementPage.jsx
    └── UserCourseDetailPage.jsx
```

## `courses.api.js`

API khóa học phía user.

## `CourseManagementPage.jsx`

Trang quản lý khóa học.

Có thể chứa các chức năng:

```text
Xem khóa học
Tạo khóa học
Sửa khóa học
Xóa khóa học
Quản lý bài học
```

## `UserCourseDetailPage.jsx`

Hiển thị chi tiết khóa học cho user.

---

# 9. Feature `exams`

```text
features/exams/
├── exams.api.js
└── pages/
    └── ExamPage.jsx
```

## `exams.api.js`

API liên quan bài thi.

## `ExamPage.jsx`

Giao diện làm bài thi.

---

# 10. Feature `lessons`

```text
features/lessons/
├── lessons.api.js
└── pages/
    └── UserLessonReadPage.jsx
```

## `lessons.api.js`

API liên quan bài học.

## `UserLessonReadPage.jsx`

Trang đọc/học bài học.

---

# 11. Feature `materials`

```text
features/materials/
└── pages/
    └── AllMaterialsPage.jsx
```

Hiển thị danh sách tài liệu.

Tài liệu có thể phát triển thành:

```text
PDF
Video
DOCX
Audio
Hình ảnh
```

---

# 12. Feature `teaching`

Đây là nhóm chức năng dành cho giáo viên.

```text
features/teaching/
├── teaching.api.js
├── students/
│   └── students.api.js
├── courses/
│   └── courses.api.js
└── materials/
    └── materials.api.js
```

## `students.api.js`

API quản lý học sinh.

## `courses.api.js`

API quản lý khóa học và bài học dành cho teacher.

## `materials.api.js`

API quản lý tài liệu/bài học.

Các hàm tài liệu như:

```text
getLessonMaterialsApi
addLessonMaterialApi
updateLessonMaterialApi
deleteLessonMaterialApi
```

được đặt tại đây.

## `teaching.api.js`

Đóng vai trò aggregator/re-export.

Mục đích:

- Giữ khả năng import API teaching từ một entry.
- Không bắt buộc phải dùng file này khi cần import trực tiếp.

---

# 13. Feature `admin`

```text
features/admin/
└── admin.api.js
```

Chứa API dành cho admin.

Ví dụ các chức năng có thể phát triển:

```text
Quản lý user
Khóa user
Mở khóa user
Quản lý teacher
Quản lý hệ thống
Thống kê
```

---

# 14. Feature `theme`

```text
features/theme/
└── ThemeContext.jsx
```

Quản lý theme toàn website.

Các trạng thái:

```text
Light
Dark
```

Theme được cung cấp thông qua React Context.

---

# 15. `layouts`

```text
src/layouts/
└── DashboardShell.jsx
```

`DashboardShell` là layout dùng cho các khu vực dashboard.

Ví dụ:

```text
┌───────────────────────────────┐
│ Header                        │
├────────────┬──────────────────┤
│ Sidebar    │ Content          │
│            │                  │
│            │                  │
└────────────┴──────────────────┘
```

Layout khác với Page.

```text
Layout = khung
Page   = nội dung
```

---

# 16. `pages`

```text
src/pages/
├── landing/
├── user/
├── teacher/
├── admin/
└── errors/
```

Các page này là những màn hình cấp cao của ứng dụng.

## `landing/`

```text
Landing.jsx
Landing.css
```

Trang chủ giới thiệu website.

Đã xây dựng các khu vực như:

```text
Hero
Stats
HSK 1-6
Features
How it works
Progress demo
Quote
CTA
```

Landing cũng có login modal.

---

## `user/`

```text
UserPage.jsx
UserPage.css
```

Trang dashboard chính của USER.

---

## `teacher/`

```text
TeacherPage.jsx
TeacherPage.css
```

Trang dashboard chính của TEACHER.

---

## `admin/`

```text
AdminPage.jsx
AdminPage.css
```

Trang dashboard chính của ADMIN.

---

## `errors/`

### `Unauthorized.jsx`

Hiển thị khi người dùng không có quyền truy cập route.

Ví dụ:

```text
USER cố truy cập /admin
        ↓
RoleRoute
        ↓
Không có quyền
        ↓
/unauthorized
```

---

# 17. `services`

```text
src/services/
└── api/
    ├── client.js
    └── response.js
```

Đây là tầng hạ tầng dùng chung.

## `client.js`

API client dùng chung.

Mục tiêu:

```text
Feature API
    ↓
API Client
    ↓
Backend
```

Không để mỗi feature tự viết lại logic fetch/response giống nhau.

## `response.js`

Xử lý HTTP response dùng chung.

Ví dụ:

```text
2xx → thành công
4xx → lỗi client
5xx → lỗi server
```

`handleResponse` đã được tách khỏi Auth để tránh việc tầng API chung phụ thuộc vào feature Auth.

---

# 18. `styles`

```text
src/styles/
├── base.css
├── main.css
└── index.css
```

## `base.css`

CSS reset và các thiết lập nền tảng.

Ví dụ:

```text
box-sizing
body
html
button
input
a
```

## `main.css`

CSS global/shared.

Chỉ nên đặt những style thực sự dùng chung.

Không nên biến `main.css` thành nơi chứa toàn bộ CSS của website.

## `index.css`

Điểm import CSS:

```css
@import './base.css';
@import './main.css';
```

---

# 19. `locales`

```text
locales/
├── vi.json
├── en.json
└── zh.json
```

Dữ liệu dịch.

Ví dụ:

```json
{
  "auth": {
    "login": "Đăng nhập"
  }
}
```

Không nên hard-code toàn bộ text giao diện nếu text đó cần đa ngôn ngữ.

---

# 20. `assets`

Chứa tài nguyên frontend:

```text
images
icons
fonts
logos
```

Ví dụ:

```text
logo
background
illustration
font
```

---

# 21. Environment `.env`

Frontend sử dụng:

```env
VITE_API_BASE_URL=/api
VITE_GOOGLE_CLIENT_ID=
```

`.env` dùng cho môi trường local.

Không commit `.env` lên GitHub nếu chứa secret hoặc thông tin môi trường riêng.

Commit:

```text
.env.example
```

Không commit:

```text
.env
```

---

# 22. Vite Proxy

Frontend chạy:

```text
http://localhost:5173
```

Backend Spring Boot chạy:

```text
http://localhost:8081
```

Vite proxy chuyển:

```text
/api/*
```

sang backend:

```text
http://localhost:8081
```

Luồng:

```text
Browser
   ↓
localhost:5173/api/auth/login
   ↓
Vite Proxy
   ↓
localhost:8081/api/auth/login
   ↓
Spring Boot
```

Ưu điểm:

- Frontend không phải hard-code port backend.
- Giảm vấn đề CORS khi development.
- Dễ đổi môi trường.

---

# 23. Cách chạy frontend

Mở terminal:

```powershell
cd frontend
```

Cài dependency:

```powershell
npm install
```

Chạy development:

```powershell
npm run dev
```

Sau đó mở:

```text
http://localhost:5173
```

Nếu Vite chọn port khác thì dùng URL được terminal hiển thị.

---

# 24. Build production

Chạy:

```powershell
npm run build
```

Vite tạo:

```text
dist/
```

Sau đó có thể preview:

```powershell
npm run preview
```

---

# 25. Chạy toàn bộ hệ thống

Frontend:

```text
frontend
   ↓
npm run dev
   ↓
localhost:5173
```

Backend:

```text
Spring Boot
   ↓
localhost:8081
```

Database:

```text
MySQL
```

Toàn bộ:

```text
Browser
   │
   ▼
React + Vite
localhost:5173
   │
   │ /api
   ▼
Vite Proxy
   │
   ▼
Spring Boot
localhost:8081
   │
   ▼
MySQL
```

---

# 26. Luồng Authentication

Khi mở website:

```text
main.jsx
   ↓
App
   ↓
AuthProvider
   ↓
refresh()
   ↓
/api/auth/refresh
```

Nếu có session:

```text
refresh thành công
       ↓
user được xác định
       ↓
HomeRedirect
       ↓
roleHome
       ↓
/user hoặc /teacher hoặc /admin
```

Nếu chưa đăng nhập:

```text
refresh không có session
       ↓
user = null
       ↓
Landing
```

---

# 27. Luồng đăng nhập

```text
LoginPage
   ↓
loginApi()
   ↓
POST /api/auth/login
   ↓
Spring Boot
   ↓
JWT / Cookie
   ↓
AuthContext cập nhật user
   ↓
roleHome
   ↓
Dashboard
```

---

# 28. Luồng phân quyền

Ví dụ user có:

```text
role = USER
```

Truy cập:

```text
/user
```

→ Cho phép.

Truy cập:

```text
/admin
```

→ Không cho phép.

Kết quả:

```text
/unauthorized
```

Tương tự với:

```text
TEACHER
ADMIN
```

---

# 29. Quy tắc khi phát triển feature mới

Khi thêm một chức năng mới, ưu tiên tạo một feature riêng.

Ví dụ thêm từ điển:

```text
features/
└── dictionary/
    ├── dictionary.api.js
    ├── components/
    │   └── DictionarySearch.jsx
    ├── pages/
    │   └── DictionaryPage.jsx
    ├── hooks/
    │   └── useDictionary.js
    └── utils/
```

Thêm chat:

```text
features/
└── chat/
    ├── chat.api.js
    ├── components/
    ├── pages/
    └── hooks/
```

Không nên làm:

```text
components/
└── Everything.jsx
```

hoặc:

```text
api/
└── all-api.js
```

vì dự án sẽ nhanh chóng khó quản lý.

---

# 30. Quy tắc đặt file

Mỗi feature có thể sử dụng:

```text
feature/
├── components/
├── pages/
├── hooks/
├── api/
├── utils/
└── styles/
```

Chỉ tạo thư mục khi thực sự cần.

Ví dụ feature nhỏ:

```text
features/exams/
├── exams.api.js
└── pages/
    └── ExamPage.jsx
```

Không cần tạo 10 thư mục trống.

---

# 31. Quy tắc CSS

CSS riêng của component/page nên nằm cạnh component:

```text
Header.jsx
Header.css
```

```text
Landing.jsx
Landing.css
```

```text
UserPage.jsx
UserPage.css
```

CSS global chỉ đặt tại:

```text
styles/
```

Không đưa CSS của Header, Landing, Admin... vào `main.css` nếu không cần.

---

# 32. Quy tắc API

API phải thuộc feature tương ứng.

Ví dụ:

```text
Auth API
→ features/auth/auth.api.js

Exam API
→ features/exams/exams.api.js

Course API
→ features/courses/courses.api.js

Lesson API
→ features/lessons/lessons.api.js

Teacher course API
→ features/teaching/courses/courses.api.js

Teacher material API
→ features/teaching/materials/materials.api.js
```

Không gom tất cả vào một file API khổng lồ.

---

# 33. Khi debug lỗi

Nên kiểm tra theo thứ tự:

```text
1. Browser Console
       ↓
2. Network
       ↓
3. API URL
       ↓
4. Vite Proxy
       ↓
5. Spring Boot
       ↓
6. Database
```

Ví dụ nếu thấy:

```text
/undefined/auth/refresh
```

kiểm tra:

```text
.env
VITE_API_BASE_URL
```

Nếu thấy:

```text
/api/auth/refresh 404
```

kiểm tra:

```text
Vite proxy
Spring Boot endpoint
```

Nếu thấy:

```text
401
```

kiểm tra:

```text
JWT
Cookie
Refresh token
Session
```

Nếu thấy:

```text
does not provide an export named ...
```

kiểm tra:

```text
import
export
đường dẫn feature
```

---

# 34. Những thay đổi chính đã thực hiện

Trong quá trình refactor:

### Layout

Đã tách:

```text
Header
Main
Footer
```

thành component riêng.

### Landing

Đưa Landing về:

```text
pages/landing/
```

và tách CSS.

### Authentication

Đưa toàn bộ auth về:

```text
features/auth/
```

### Courses

Tách API và page theo feature.

### Exams

Tách thành feature riêng.

### Lessons

Tách thành feature riêng.

### Teaching

Tách thành:

```text
students
courses
materials
```

### API infrastructure

Tách:

```text
client.js
response.js
```

để API infrastructure không phụ thuộc Auth.

### Routing

Đưa routing/role logic vào:

```text
app/routing/
```

### Theme

Đưa ThemeContext vào:

```text
features/theme/
```

### Dashboard

Đưa DashboardShell vào:

```text
layouts/
```

### Global CSS

Đổi hệ thống CSS global thành:

```text
styles/
├── base.css
├── main.css
└── index.css
```

### Architecture

Thêm:

```text
ARCHITECTURE.md
```

để ghi lại nguyên tắc tổ chức code.

---

# 35. Trạng thái kiến trúc hiện tại

Kiến trúc hiện tại:

```text
                 APP
                  │
        ┌─────────┴─────────┐
        │                   │
      Pages              Features
        │                   │
        │       ┌───────────┼───────────┐
        │       │           │           │
        │      Auth       Courses      Exams
        │                   │
        │                Lessons
        │                   │
        │               Materials
        │                   │
        │                Teaching
        │
     Layouts
        │
   Shared Components
        │
     Services
        │
      API
        │
     Backend
```

Đây là nền tảng phù hợp để tiếp tục phát triển website HanMate.

---

# 36. Định hướng mở rộng

Sau này có thể thêm:

```text
features/
├── vocabulary/
├── dictionary/
├── speaking/
├── listening/
├── pronunciation/
├── chat/
├── notifications/
├── progress/
├── leaderboard/
└── achievements/
```

Mỗi feature tự quản lý:

```text
API
Component
Page
Hook
Utility
```

Điều này giúp dự án lớn lên nhưng vẫn giữ được khả năng quản lý.

---

# 37. Ghi chú quan trọng

Không nên tự ý đổi lại:

```text
src/app/main.jsx
```

thành:

```text
src/main.jsx
```

nếu chưa cập nhật `index.html`.

Entry hiện tại là:

```text
index.html
    ↓
/src/app/main.jsx
```

Không nên xóa `.env.example`.

Không commit `.env`.

Khi đổi backend port, kiểm tra:

```text
vite.config.js
.env
```

Khi đổi API prefix, kiểm tra:

```text
VITE_API_BASE_URL
Vite proxy
Spring Boot @RequestMapping
```

---

## Kết luận

Frontend hiện đã được tổ chức theo Feature-based Architecture.

Nguyên tắc dễ nhớ:

```text
app        → ứng dụng khởi động và routing
components → UI dùng chung
features   → nghiệp vụ
layouts    → khung giao diện
pages      → màn hình cấp cao
services   → hạ tầng/API dùng chung
styles     → CSS global
locales    → ngôn ngữ
assets     → tài nguyên
```

Khi thêm chức năng mới:

```text
Đầu tiên nghĩ:
"Đây là feature nào?"

Sau đó đặt code vào feature đó.
```

Không tiếp tục gom tất cả code vào `components`, `pages` hoặc một file API duy nhất.
