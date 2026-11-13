# Frontend structure

```text
src/
├── api/                         # Gọi API theo domain
├── assets/                      # Hình ảnh, tài nguyên tĩnh
├── components/                  # Component dùng chung
│   └── layout/                  # Header / Main / Footer
├── context/                     # Auth, Theme...
├── css/
│   ├── base.css                 # Reset / biến nền tảng
│   └── main.css                 # CSS dùng chung toàn frontend
├── locales/                     # i18n
├── routes/                      # Route + phân quyền
└── pages/
    ├── landing/                 # Landing page + CSS riêng
    ├── auth/                    # Login / Register / Forgot / Reset
    ├── user/                    # Khu vực học viên
    │   ├── courses/             # Chi tiết khóa học
    │   ├── lessons/              # Đọc / học bài
    │   └── exams/               # Bài kiểm tra
    ├── learning/                # Chức năng quản lý nội dung học
    │   ├── courses/             # Giáo viên/Admin quản lý khóa học
    │   └── materials/           # Quản lý tài liệu
    ├── teacher/                 # Khu vực giáo viên
    ├── admin/                   # Khu vực quản trị
    └── errors/                  # Unauthorized và trang lỗi
```

## Quy ước
- Mỗi page lớn có JSX và CSS riêng.
- Chức năng cùng nhóm nằm chung folder, giúp tìm và sửa lỗi nhanh.
- `main.css` chỉ chứa style dùng chung; không dùng cho CSS đặc thù của từng page.
- `Header`, `Main`, `Footer` được tách riêng để tái sử dụng.
- Login ở Landing là modal: click ra ngoài, nút `×`, hoặc phím `Esc` đều đóng modal.
