# Cách tạo dự án Spring Boot trong VS Code

## 1. Khởi tạo dự án

**Bước 1.** Nhấn `Ctrl + Shift + P` để mở Command Palette trong VS Code.

**Bước 2.** Nhập và chọn lệnh:

```text
Spring Initializr: Create a Maven Project
```

**Bước 3.** Thiết lập thông tin dự án:

| Thuộc tính | Giá trị |
|---|---|
| Project | Maven |
| Language | Java |
| Spring Boot | 4.1.2 |
| Group Id | `com.example` |
| Artifact Id | `backend` |
| Name | `backend` |
| Packaging | Jar |
| Java | 21 |
| Package Name | `com.example.backend` |

**Bước 4.** Chọn các Dependencies cần thiết:

- Spring Web
- Spring Data JPA
- MySQL Driver
- Spring Security
- Validation
- Lombok

**Bước 5.** Chọn thư mục lưu dự án `hanmate`.

Đặt tên thư mục dự án là `backend` nếu VS Code yêu cầu.

## 2. Cấu trúc dự án được khởi tạo

Sau khi hoàn tất, Spring Initializr sẽ tự động tạo cấu trúc Spring Boot chuẩn:

```text
backend/
├── .mvn/
├── src/
│   ├── main/
│   │   ├── java/
│   │   │   └── com/example/backend/
│   │   │       └── BackendApplication.java
│   │   └── resources/
│   │       └── application.properties
│   └── test/
│       └── java/
├── .gitignore
├── HELP.md
├── mvnw
├── mvnw.cmd
└── pom.xml
```

## 3. Ý nghĩa các thành phần

| Thành phần | Chức năng |
|---|---|
| `.mvn/` | Chứa cấu hình Maven Wrapper |
| `src/main/java/` | Chứa mã nguồn Java |
| `src/main/resources/` | Chứa cấu hình và tài nguyên |
| `src/test/` | Chứa mã nguồn kiểm thử |
| `pom.xml` | Quản lý thư viện và dependencies |
| `mvnw`, `mvnw.cmd` | Khởi chạy Maven Wrapper trên Linux/macOS và Windows |
| `.gitignore` | Xác định các file không đưa lên Git |
| `HELP.md` | Tài liệu hướng dẫn dự án |

## 4. Khởi chạy Backend

Mở Terminal tại thư mục `backend` và chạy:

**Windows PowerShell:**

```powershell
.\mvnw.cmd spring-boot:run
```

**Linux/macOS:**

```bash
./mvnw spring-boot:run
```

Mặc định, Spring Boot sẽ khởi chạy tại:

```text
http://localhost:8080
```

## 5. Lưu ý sau khi khởi tạo

Spring Initializr chỉ tạo cấu trúc dự án và file khởi chạy cơ bản. Các package nghiệp vụ như `controller`, `service`, `repository`, `entity`, `dto`, `config`, `security` cần được tạo và phát triển tiếp theo kiến trúc của ứng dụng.

Đối với dự án HanMate, có thể tổ chức mã nguồn theo mô hình Layered Architecture để dễ quản lý, mở rộng và bảo trì.

## 6. Kiểm tra Backend 
```
cd backend
.\mvnw.cmd spring-boot:run
```
