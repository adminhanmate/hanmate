# HanMate -- Nhật ký triển khai Backend và JWT

> Tài liệu ghi lại các bước đã thực hiện trong quá trình dựng Backend và
> kiểm tra JWT.\
> Phạm vi: trạng thái đã làm đến ngày 07/11/2026. Đây là nhật ký tiến
> độ, không thay thế tài liệu kiến trúc `project.md`.

## 1. Môi trường phát triển

-   Hệ điều hành: Windows, sử dụng PowerShell và VS Code.
-   Thư mục dự án: `D:\project\my-project\DoAn\my_web\hanmate`
-   Java: 21.
-   Backend: Java Spring Boot.
-   Chạy Backend bằng Docker Compose.
-   Backend chạy trong container tại cổng `8080`, ánh xạ ra máy host tại
    cổng `8081`.
-   Frontend chạy tại cổng host `5174`.

Lệnh kiểm tra container:

``` powershell
docker compose ps
```

## 2. Cấu hình Docker và JWT Secret

### 2.1. Tạo JWT Secret

Đã tạo khóa ngẫu nhiên 32 byte và chuyển sang Base64 bằng PowerShell:

``` powershell
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$key = New-Object byte[] 32
$rng.GetBytes($key)
[Convert]::ToBase64String($key)
```

**Lưu ý bảo mật:** Không đưa giá trị JWT Secret vào Git, không gửi
secret trong tin nhắn và không ghi secret trực tiếp vào source code.

### 2.2. Truyền secret vào Backend container

Trong `docker-compose.yml`, service `backend` đã được cấu hình nhận biến
môi trường:

``` yaml
environment:
  JWT_SECRET: ${JWT_SECRET}
```

Tệp `.env` nằm cùng cấp với `docker-compose.yml` và chứa `JWT_SECRET`.
Tệp `.env` đã được đưa vào `.gitignore`.

### 2.3. Cấu hình `application.properties`

Đã thêm:

``` properties
security.jwt.secret=${JWT_SECRET}
security.jwt.access-token-expiration=900000
```

Thời hạn access token hiện tại là `900000` mili giây, tương đương 15
phút.

Để xem log chi tiết Spring Security khi debug, đã thêm:

``` properties
logging.level.org.springframework.security=TRACE
```

VS Code từng cảnh báo `security.jwt.secret` là unknown property. Đây có
thể chỉ là cảnh báo metadata của IDE đối với custom property; cần phân
biệt với lỗi runtime. Backend đã khởi động thành công với cấu hình hiện
tại.

## 3. Các thành phần JWT đã tạo

### 3.1. `JwtService.java`

Vị trí:

``` text
backend/src/main/java/com/example/backend/security/JwtService.java
```

Nhiệm vụ hiện tại:

-   Đọc secret từ `security.jwt.secret`.
-   Giải mã secret Base64 và tạo khóa HMAC.
-   Sinh JWT bằng thuật toán HS256.
-   Đưa username vào claim `sub`.
-   Thiết lập thời điểm phát hành và hết hạn.
-   Đọc username từ token.
-   Kiểm tra chữ ký và thời hạn token.

### 3.2. `JwtAuthenticationFilter.java`

Vị trí:

``` text
backend/src/main/java/com/example/backend/security/JwtAuthenticationFilter.java
```

Luồng xử lý hiện tại:

1.  Đọc header `Authorization`.
2.  Nếu header không có hoặc không bắt đầu bằng `Bearer`, tiếp tục
    filter chain mà không xác thực người dùng.
3.  Nếu có Bearer token, gọi `JwtService` để kiểm tra token.
4.  Nếu token hợp lệ và SecurityContext chưa có authentication, lấy
    username từ token.
5.  Tạo `UsernamePasswordAuthenticationToken` và đặt vào
    `SecurityContextHolder`.
6.  Tiếp tục filter chain.

**Giới hạn hiện tại:** Filter mới xác thực chữ ký và thời hạn JWT. Chưa
tải thông tin người dùng, trạng thái tài khoản hoặc quyền từ D1.
Authentication đang được tạo với danh sách authority rỗng.

### 3.3. `SecurityConfig.java`

Vị trí:

``` text
backend/src/main/java/com/example/backend/config/SecurityConfig.java
```

Các cấu hình đã thực hiện:

-   Tắt CSRF cho API.
-   Dùng `SessionCreationPolicy.STATELESS`.
-   Cho phép truy cập `/api/v1/auth/**`.
-   Cho phép endpoint kiểm tra công khai `/api/v1/test/public`.
-   Cho phép `/error`.
-   Các request còn lại yêu cầu authentication.
-   Tắt HTTP Basic và form login.
-   Đưa `JwtAuthenticationFilter` vào trước
    `UsernamePasswordAuthenticationFilter`.
-   Đã thêm `FilterRegistrationBean` để tắt đăng ký JWT filter trực tiếp
    ở Servlet container; filter vẫn nằm trong Spring Security filter
    chain.

Log khởi động xác nhận filter chain có `JwtAuthenticationFilter` và log
ghi nhận:

``` text
Filter jwtFilterRegistration was not registered (disabled)
```

### 3.4. `UserDetailsConfig.java`

Đã tạo `UserDetailsService` tạm thời. Hàm hiện tại luôn ném
`UsernameNotFoundException` khi được yêu cầu tìm người dùng.

Đây chỉ là cấu hình placeholder trong giai đoạn phát triển, chưa kết nối
D1 và chưa dùng để xác thực tài khoản thật.

## 4. Controller kiểm thử đã tạo

### 4.1. `TestController.java`

Vị trí:

``` text
backend/src/main/java/com/example/backend/controller/TestController.java
```

Có hai endpoint:

  Method   Endpoint                 Mục đích
  -------- ------------------------ --------------------------
  GET      `/api/v1/test/public`    Kiểm tra API công khai
  GET      `/api/v1/test/private`   Kiểm tra API yêu cầu JWT

Kết quả đã kiểm tra:

-   `/api/v1/test/public` trả về `Public API is working!` khi không có
    JWT.
-   `/api/v1/test/private` trả về `403 Forbidden` khi không gửi JWT.

### 4.2. `AuthController.java`

Vị trí:

``` text
backend/src/main/java/com/example/backend/controller/AuthController.java
```

Đã tạo endpoint kiểm thử:

  Method   Endpoint                    Mục đích
  -------- --------------------------- ---------------------
  POST     `/api/v1/auth/test-login`   Sinh JWT thử nghiệm

Endpoint này sinh token với username cố định `test-user`.

**Cảnh báo:** Đây không phải đăng nhập thật. Endpoint không kiểm tra
email, mật khẩu, tài khoản trong database hay trạng thái khóa. Chỉ sử
dụng trong môi trường phát triển và phải loại bỏ hoặc bảo vệ trước khi
triển khai production.

## 5. Các lệnh đã dùng để kiểm tra

### 5.1. Build và chạy lại Backend

``` powershell
docker compose up -d --build backend
```

### 5.2. Kiểm tra API công khai

``` powershell
Invoke-RestMethod -Uri "http://localhost:8081/api/v1/test/public" -Method Get
```

Kết quả thực tế:

``` text
Public API is working!
```

### 5.3. Kiểm tra API riêng tư khi không có JWT

``` powershell
Invoke-RestMethod -Uri "http://localhost:8081/api/v1/test/private" -Method Get
```

Kết quả thực tế: `403 Forbidden`.

Đây là kết quả phù hợp với cấu hình hiện tại vì request chưa có
authentication hợp lệ.

### 5.4. Sinh JWT thử nghiệm

``` powershell
$response = Invoke-RestMethod -Uri "http://localhost:8081/api/v1/auth/test-login" -Method Post

$token = $response.token
```

Token trả về có cấu trúc JWT gồm ba phần, ký bằng HS256. Không lưu token
thực tế vào tài liệu này vì token là thông tin xác thực.

### 5.5. Gửi JWT để truy cập API riêng tư

``` powershell
Invoke-RestMethod `
  -Uri "http://localhost:8081/api/v1/test/private" `
  -Method Get `
  -Headers @{
      Authorization = "Bearer $token"
  }
```

**Kết quả thực tế:** Request thành công và trả về:

``` text
Private API is working!
```

## 6. Kết quả đã xác nhận

  Hạng mục                                    Trạng thái
  ------------------------------------------- ------------------------
  Docker build Backend                        Đã thành công
  Spring Boot khởi động trong container       Đã thành công
  Spring Security filter chain                Đã hoạt động
  JWT filter được đưa vào filter chain        Đã xác nhận qua log
  API công khai không cần JWT                 Đã kiểm tra thành công
  API riêng tư từ chối request không có JWT   Đã kiểm tra thành công
  Sinh JWT thử nghiệm                         Đã kiểm tra thành công
  JWT hợp lệ truy cập API riêng tư            Đã kiểm tra thành công

## 7. Những phần chưa triển khai

Các mục sau **chưa được thực hiện**, không nên hiểu rằng hệ thống xác
thực đã hoàn thiện:

-   Chưa có bảng `users`, `roles`, `user_roles` trên Cloudflare D1.
-   Chưa có đăng ký tài khoản thật.
-   Chưa có đăng nhập bằng email và mật khẩu.
-   Chưa xác minh mật khẩu bằng BCrypt trong luồng đăng nhập.
-   Chưa kết nối `UserDetailsService` với D1.
-   Chưa tải role ADMIN, TEACHER, STUDENT từ database.
-   Chưa kiểm tra trạng thái ACTIVE/LOCKED của tài khoản khi xác thực.
-   Chưa triển khai refresh token, rotation và quản lý phiên đăng nhập.
-   Chưa triển khai xác minh email, quên mật khẩu hoặc Google OAuth.
-   Chưa triển khai OTP email bắt buộc cho Admin.
-   Chưa triển khai thu hồi JWT theo phiên hoặc khi khóa tài khoản.
-   Chưa xây dựng phân quyền theo role và quyền truy cập tài nguyên.

## 8. Bước tiếp theo dự kiến

Sau khi rà soát tài liệu này, có thể tiếp tục theo thứ tự:

1.  Chốt thiết kế dữ liệu tài khoản và vai trò.
2.  Tạo SQL migration cho Cloudflare D1.
3.  Xây dựng tầng truy cập D1 thông qua Database Worker.
4.  Kết nối Backend với Database Worker.
5.  Xây dựng đăng ký và đăng nhập thật.
6.  Tích hợp BCrypt và tải thông tin người dùng/role.
7.  Hoàn thiện kiểm tra trạng thái tài khoản và phân quyền.
8.  Sau đó mới triển khai các cơ chế nâng cao như refresh token, quản lý
    session và OTP Admin.

------------------------------------------------------------------------

**Nguyên tắc cập nhật:** Khi hoàn thành thêm một bước, cập nhật tài liệu
này với thay đổi thực tế và kết quả kiểm tra. Không đánh dấu một chức
năng là hoàn thành nếu mới chỉ tạo file hoặc chưa kiểm thử.
