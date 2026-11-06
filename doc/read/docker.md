# Hướng dẫn thiết lập Docker cho dự án HanMate

Tài liệu này hướng dẫn đóng gói và chạy Backend Spring Boot cùng
Frontend React bằng Docker Compose.

## 1. Cấu trúc thư mục sau khi tạo file

Tại thư mục gốc `hanmate`, tạo các file:

``` text
hanmate/
├── backend/
│   ├── Dockerfile
│   └── .dockerignore
├── frontend/
│   ├── Dockerfile
│   └── .dockerignore
├── docker-compose.yml
├── doc/
└── README.md
```

## 2. Dockerfile cho Backend

Tạo file `backend/Dockerfile`:

``` dockerfile
# Giai đoạn 1: Build ứng dụng Spring Boot
FROM maven:3.9-eclipse-temurin-21 AS build

WORKDIR /app

# Sao chép mã nguồn Backend
COPY . .

# Cấp quyền chạy Maven Wrapper
RUN chmod +x mvnw

# Build file JAR
RUN ./mvnw clean package -DskipTests

# Giai đoạn 2: Chạy ứng dụng
FROM eclipse-temurin:21-jre

WORKDIR /app

# Sao chép file JAR từ giai đoạn build
COPY --from=build /app/target/*.jar app.jar

# Cổng mặc định của Spring Boot
EXPOSE 8080

# Khởi chạy ứng dụng
ENTRYPOINT ["java", "-jar", "app.jar"]
```

### Giải thích

-   `maven:3.9-eclipse-temurin-21`: môi trường Maven và Java 21 để biên
    dịch mã nguồn.
-   `COPY . .`: sao chép mã nguồn Backend vào image.
-   `./mvnw clean package -DskipTests`: biên dịch dự án và tạo file JAR,
    tạm bỏ qua kiểm thử.
-   `eclipse-temurin:21-jre`: image Java Runtime để chạy ứng dụng sau
    khi build.
-   `COPY --from=build`: lấy file JAR từ giai đoạn build sang giai đoạn
    chạy.
-   `EXPOSE 8080`: khai báo cổng ứng dụng Spring Boot trong container.
-   `ENTRYPOINT`: lệnh chạy ứng dụng.

Docker sử dụng **multi-stage build**: giai đoạn đầu biên dịch, giai đoạn
sau chỉ chứa môi trường cần thiết để chạy ứng dụng.

Tạo file `backend/.dockerignore`:

``` text
target/
.git/
.vscode/
.idea/
*.log
```

## 3. Dockerfile cho Frontend

Tạo file `frontend/Dockerfile`:

``` dockerfile
# Sử dụng Node.js 22
FROM node:22-alpine

WORKDIR /app

# Sao chép file quản lý dependencies
COPY package*.json ./

# Cài đặt dependencies theo package-lock.json
RUN npm ci

# Sao chép mã nguồn Frontend
COPY . .

# Cổng Vite
EXPOSE 5173

# Khởi chạy Vite và cho phép truy cập từ bên ngoài container
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
```

Tạo file `frontend/.dockerignore`:

``` text
node_modules/
dist/
.git/
.vscode/
.idea/
*.log
```

### Giải thích

-   `node:22-alpine`: image Node.js 22 có kích thước tương đối gọn.
-   `WORKDIR /app`: đặt thư mục làm việc trong container.
-   `COPY package*.json ./`: sao chép file khai báo dependencies.
-   `npm ci`: cài dependencies theo lockfile, phù hợp với môi trường
    build lặp lại.
-   `COPY . .`: sao chép mã nguồn Frontend.
-   `--host 0.0.0.0`: cho phép truy cập Vite từ máy tính bên ngoài
    container.

## 4. Docker Compose

Tạo file `docker-compose.yml` tại thư mục gốc `hanmate`:

``` yaml
services:
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: hanmate-backend
    ports:
      - "8081:8080"
    restart: unless-stopped

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    container_name: hanmate-frontend
    ports:
      - "5174:5173"
    depends_on:
      - backend
    restart: unless-stopped
```

### Giải thích cấu hình

  -----------------------------------------------------------------------
  Cấu hình                            Ý nghĩa
  ----------------------------------- -----------------------------------
  `services`                          Khai báo các dịch vụ/container của
                                      dự án

  `build.context`                     Thư mục chứa mã nguồn và Dockerfile
                                      để build

  `container_name`                    Đặt tên container

  `ports`                             Ánh xạ cổng máy tính với cổng
                                      container

  `depends_on`                        Quy định thứ tự khởi tạo dịch vụ

  `restart: unless-stopped`           Tự khởi động lại container nếu bị
                                      dừng ngoài ý muốn
  -----------------------------------------------------------------------

### Vì sao sử dụng cổng 8081 và 5174?

Trong môi trường máy tính hiện tại, các container của dự án cũ đã sử
dụng cổng `8888` và `5173`. Vì vậy HanMate sử dụng cổng máy tính khác để
tránh xung đột:

  Dịch vụ      Cổng trên máy tính   Cổng trong container
  ---------- -------------------- ----------------------
  Backend                    8081                   8080
  Frontend                   5174                   5173

Không cần dừng hoặc xóa container của dự án cũ.

## 5. Kiểm tra và chạy Docker

Mở PowerShell tại thư mục gốc dự án:

``` powershell
cd D:\project\my-project\DoAn\my_web\hanmate
```

### 5.1. Kiểm tra các file Docker

``` powershell
Get-ChildItem -Recurse -File -Include Dockerfile,docker-compose.yml,.dockerignore |
    Select-Object -ExpandProperty FullName
```

Đảm bảo có đủ:

-   `backend\Dockerfile`
-   `backend\.dockerignore`
-   `frontend\Dockerfile`
-   `frontend\.dockerignore`
-   `docker-compose.yml`

### 5.2. Kiểm tra cấu hình Compose

``` powershell
docker compose config
```

Nếu cấu hình hợp lệ, Docker Compose sẽ hiển thị cấu hình đã được xử lý.
Nếu có lỗi, hãy sửa lỗi trước khi build.

### 5.3. Build và khởi chạy

``` powershell
docker compose up -d --build
```

Lần đầu chạy, Docker cần tải các image nền và build ứng dụng nên có thể
mất thời gian.

### 5.4. Kiểm tra trạng thái container

``` powershell
docker compose ps
```

Mong đợi có hai dịch vụ:

-   `hanmate-backend`
-   `hanmate-frontend`

Trạng thái `Up` cho biết container đang chạy. Tuy nhiên, cần xem log và
thử truy cập ứng dụng để xác nhận ứng dụng bên trong cũng khởi động
thành công.

### 5.5. Truy cập ứng dụng

-   Frontend: <http://localhost:5174>
-   Backend: <http://localhost:8081>

Backend hiện chưa có Controller/API nên truy cập `/` có thể trả về HTTP
404. Đây không nhất thiết là lỗi Docker; ứng dụng có thể vẫn khởi động
bình thường.

## 6. Các lệnh Docker thường dùng

  Công việc                                   Lệnh
  ------------------------------------------- -----------------------------------
  Khởi động dịch vụ                           `docker compose up -d`
  Build lại và khởi động                      `docker compose up -d --build`
  Xem trạng thái                              `docker compose ps`
  Xem log tất cả dịch vụ                      `docker compose logs -f`
  Xem log Backend                             `docker compose logs -f backend`
  Xem log Frontend                            `docker compose logs -f frontend`
  Dừng và xóa container/network của Compose   `docker compose down`

`docker compose down` không xóa container thuộc dự án khác. Không sử
dụng `docker system prune` hoặc xóa volume nếu chưa hiểu rõ dữ liệu nào
sẽ bị xóa.

## 7. Kiểm tra khi có lỗi

Nếu container không chạy, xem log:

``` powershell
docker compose ps -a
docker compose logs --tail=100 backend
docker compose logs --tail=100 frontend
```

Nếu muốn build riêng một dịch vụ:

``` powershell
docker compose build backend
docker compose build frontend
```

Sau khi sửa cấu hình hoặc mã nguồn, build lại:

``` powershell
docker compose up -d --build
```

Nếu báo cổng đã được sử dụng, kiểm tra container/process đang chiếm cổng
hoặc đổi cổng bên trái trong `ports`. Ví dụ `"8082:8080"` nghĩa là truy
cập Backend qua cổng 8082 trên máy tính, trong khi ứng dụng vẫn nghe
cổng 8080 trong container.

## 8. Lưu ý về kết nối Frontend và Backend

`depends_on` chỉ quy định thứ tự khởi tạo container, không đảm bảo
Backend đã sẵn sàng nhận request.

Trong cấu hình hiện tại, Frontend chạy Vite ở container riêng. Khi cấu
hình proxy API cho Vite, địa chỉ Backend mà Vite truy cập từ bên trong
mạng Docker phải dùng tên service:

``` text
http://backend:8080
```

Không dùng `localhost:8081` trong cấu hình proxy bên trong container
Frontend, vì `localhost` ở đó chỉ chính container Frontend.

Chưa cấu hình proxy API trong tài liệu này vì cần kiểm tra nội dung
`frontend/vite.config.js` hiện tại trước khi chỉnh sửa.

## 9. Phạm vi hoàn thành của bước Docker

Sau khi hoàn thành các bước trên:

-   Backend Spring Boot được build thành file JAR trong Docker image.
-   Frontend React/Vite được cài dependencies và chạy trong Docker
    container.
-   Docker Compose quản lý hai dịch vụ trong cùng dự án.
-   Có thể khởi động cả hai bằng một lệnh `docker compose up -d`.

**Chưa thực hiện trong bước này:**

-   Tạo hoặc kết nối MySQL.
-   Cấu hình Spring datasource/JPA.
-   Tạo Entity và tự động sinh bảng.
-   Tạo API nghiệp vụ.
-   Cấu hình đăng nhập, JWT hoặc Spring Security.

Nên xác nhận Backend và Frontend chạy ổn định trước, sau đó mới bổ sung
MySQL vào `docker-compose.yml`.
