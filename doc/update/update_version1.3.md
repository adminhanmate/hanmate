# HanMate --- Tài liệu tổng quan dự án

**Phiên bản:** 1.3\
**Ngày cập nhật:** 07/11/2026\
**Trạng thái:** Tài liệu kiến trúc và yêu cầu đang được hoàn thiện

> Tài liệu này tổng hợp các quyết định đã thống nhất trong quá trình
> trao đổi. Những nội dung chưa được quyết định được đánh dấu riêng,
> không xem là yêu cầu chính thức.

------------------------------------------------------------------------

## 1. Giới thiệu dự án

HanMate là website học tiếng Trung theo chương trình HSK, hướng đến việc
cung cấp môi trường học tập, luyện tập và theo dõi tiến độ cho người
học; đồng thời hỗ trợ giáo viên quản lý lớp và hỗ trợ quản trị viên vận
hành hệ thống.

### 1.1. Mục tiêu

-   Cung cấp nội dung học tiếng Trung theo cấp độ HSK.
-   Hỗ trợ học từ vựng, ngữ pháp, bài học và bài kiểm tra.
-   Theo dõi tiến độ và lịch sử học tập.
-   Cho phép giáo viên tạo và quản lý lớp học.
-   Cho phép quản trị viên quản lý người dùng và trạng thái bài thi.
-   Có khả năng mở rộng thành viên trả phí và trợ lý học tập AI ở các
    giai đoạn sau.

### 1.2. Lộ trình sản phẩm

1.  **Giai đoạn 1:** Các chức năng học tập cốt lõi và quản lý hệ thống.
2.  **Giai đoạn 2:** Thành viên miễn phí/trả phí và thanh toán.
3.  **Giai đoạn 3:** Trợ lý học tập AI.

Thanh toán và AI không thuộc phạm vi triển khai ban đầu.

------------------------------------------------------------------------

## 2. Công nghệ và môi trường

  -----------------------------------------------------------------------
  Thành phần              Công nghệ / nền tảng    Trạng thái
  ----------------------- ----------------------- -----------------------
  Frontend                React 19, Vite 8        Đã khởi tạo

  Backend                 Java 21, Spring Boot    Đã khởi tạo
                          4.1.2                   

  Database                Cloudflare D1           Đã chọn
                          (SQLite-compatible)     

  Database API bridge     Cloudflare Worker       Đã thống nhất hướng
                                                  triển khai

  Media API               Cloudflare Worker       Đã thống nhất hướng
                                                  triển khai

  Media storage           Cloudflare R2           Đã đồng ý lựa chọn

  Backend hosting         Render                  Đã chọn

  Frontend hosting        Cloudflare Pages        Đã chọn

  Local containers        Docker Desktop, Docker  Đã cài và chạy
                          Compose                 

  Source control          Git, GitHub             Đã kết nối
  -----------------------------------------------------------------------

**Lưu ý về D1:** D1 không phải PostgreSQL và không được xem như một máy
chủ PostgreSQL/MySQL có thể kết nối trực tiếp bằng JDBC thông thường.
Backend sẽ giao tiếp với D1 thông qua Database Worker qua REST
API/HTTPS. Vì vậy, không được mặc định thiết kế Repository theo cách
dùng JDBC/JPA trực tiếp tới D1.

### 2.1. Phiên bản và cấu hình đã quan sát trên máy phát triển

-   Java: 21.0.9 LTS.
-   Node.js: 26.0.0.
-   npm: 11.12.1.
-   Git: 2.52.0.windows.1.
-   Docker: 29.9.2.
-   Docker Compose: 5.6.1.
-   Spring Boot: 4.1.2.
-   React: 19.3.1.
-   Vite: 8.3.6.

Các phiên bản này phản ánh trạng thái đã cung cấp tại thời điểm cập
nhật; cần kiểm tra lại khi nâng cấp công cụ.

### 2.2. Cấu hình chạy local hiện tại

  Thành phần     Cổng trong container   Cổng máy Windows
  ------------ ---------------------- ------------------
  Backend                        8080               8081
  Frontend                       5173               5174

-   Frontend local: `http://localhost:5174`
-   Backend local: `http://localhost:8081`
-   `application.properties` hiện chỉ có
    `spring.application.name=backend`; Spring Boot dùng cổng mặc định
    8080.
-   Docker Compose hiện khai báo hai dịch vụ `backend` và `frontend`.
-   Frontend chạy Vite với `--host 0.0.0.0`.
-   Compose hiện chưa khai báo volume mount. Cần đánh giá và bổ sung cấu
    hình hot reload khi thống nhất, không tự suy đoán rằng code đã tự
    đồng bộ vào container.

------------------------------------------------------------------------

## 3. Vai trò người dùng và quyền hạn

Các vai trò chính:

-   **ADMIN:** Quản trị hệ thống.
-   **TEACHER:** Giáo viên, có thể tạo và quản lý lớp học.
-   **STUDENT:** Học sinh/người học.

Thiết kế phân quyền cần hỗ trợ vai trò và kiểm tra quyền truy cập tài
nguyên cụ thể. Không chỉ dựa vào việc ẩn/hiện giao diện ở Frontend;
Backend phải xác minh quyền đối với từng thao tác và tài nguyên.

Quan hệ người dùng -- vai trò đã được định hướng theo mô hình có thể hỗ
trợ nhiều vai trò cho một người dùng (N:M); cần chốt lại trong thiết kế
schema D1.

### 3.1. Quản lý tài khoản

Các khả năng đã nêu:

-   Đăng ký, đăng nhập và đăng xuất.
-   Đăng nhập Google OAuth.
-   Cập nhật ảnh đại diện, tên hiển thị và email.
-   Xác minh email mới khi thay đổi email.
-   Đổi mật khẩu và khôi phục mật khẩu.
-   Xóa tài khoản.
-   Quản lý bạn bè.
-   ADMIN khóa và mở khóa tài khoản người dùng.

**Bảo mật mật khẩu:** Không gửi mật khẩu dạng văn bản rõ qua email. Với
quy trình tạo/thiết lập mật khẩu, nên sử dụng liên kết hoặc mã dùng một
lần có thời hạn. Với Google OAuth/OIDC, định danh tài khoản nên gắn với
mã định danh ổn định từ nhà cung cấp (ví dụ `sub`), không chỉ dựa vào
email.

### 3.2. Phiên đăng nhập

Định hướng đã thảo luận:

-   Thời hạn phiên tối đa: 7 ngày.
-   Có thể dùng access token thời hạn ngắn và cơ chế refresh token.
-   Việc refresh không được kéo dài giới hạn tuyệt đối 7 ngày.

Thời hạn idle, chính sách thu hồi token và chi tiết lưu trữ token vẫn
cần chốt trong thiết kế bảo mật.

------------------------------------------------------------------------

## 4. Phạm vi chức năng

### 4.1. Chương trình HSK và nội dung học

Cấu trúc nội dung dự kiến:

`HSK → Topic → Lesson → Lesson Content / Exercises`

-   Hỗ trợ cấp độ HSK linh hoạt, không cố định cứng chỉ từ HSK 1 đến HSK
    6.
-   Quản lý chủ đề (Topic), bài học (Lesson) và nội dung bài học.
-   Giáo viên có thể quản lý các chủ đề/bài học được phân công theo
    quyền được cấp.

### 4.2. Từ vựng

-   Từ điển từ vựng dùng chung, độc lập với từng bài học.
-   Bài học tham chiếu đến mục từ trong từ điển thay vì tạo bản sao dữ
    liệu từ vựng.
-   Tra cứu từ vựng.
-   Hiển thị thông tin từ, nghĩa và dữ liệu liên quan.
-   Hỗ trợ phát âm âm thanh.
-   Người học có thể đánh dấu từ vựng yêu thích.

### 4.3. Ngữ pháp

-   Quản lý điểm/ngữ pháp.
-   Nội dung giải thích và ví dụ.
-   Liên kết ngữ pháp với nội dung học phù hợp.

### 4.4. Bài tập và bài kiểm tra

-   Quản lý bài tập, đề kiểm tra, câu hỏi và đáp án.
-   Ghi nhận lượt làm bài và kết quả.
-   Backend chịu trách nhiệm chấm điểm; không tin kết quả tính toán do
    Frontend gửi lên.
-   ADMIN có thể khóa/mở khóa tài khoản bài thi hoặc trạng thái bài thi
    theo phạm vi nghiệp vụ đã nêu.

**Chưa chốt:** Khi bài thi bị khóa trong lúc học sinh đang làm, lượt làm
đang diễn ra sẽ được xử lý thế nào (cho hoàn thành, dừng ngay hay áp
dụng chính sách khác).

### 4.5. Tiến độ học tập

-   Theo dõi tiến độ học.
-   Lưu lịch sử học tập.
-   Cung cấp dữ liệu tiến độ cho người học và giáo viên theo quyền truy
    cập.

### 4.6. Lớp học

-   TEACHER có thể tạo lớp.
-   TEACHER có thể quản lý lớp do mình phụ trách.
-   Học sinh có thể tham gia lớp.
-   Giáo viên có thể theo dõi tiến độ học tập của học sinh trong lớp
    theo quyền được cấp.

Các chi tiết như mã tham gia lớp, giới hạn sĩ số, chuyển lớp và phân
công chủ đề vẫn cần chốt.

### 4.7. Bạn bè

Các thao tác đã được đề cập:

-   Gửi lời mời kết bạn.
-   Chấp nhận hoặc từ chối lời mời.
-   Hủy kết bạn.
-   Chặn người dùng.

### 4.8. Hồ sơ cá nhân

Người dùng có thể quản lý thông tin hồ sơ, ảnh đại diện và các thiết lập
tài khoản theo quyền của mình.

------------------------------------------------------------------------

## 5. Kiến trúc tổng thể đã thống nhất

### 5.1. Sơ đồ luồng hệ thống

``` text
Người dùng
    |
    v
Frontend: React + Vite
Cloudflare Pages
    |
    | HTTPS / REST API
    v
Backend: Java Spring Boot
Render
    |
    +-----------------------------+
    |                             |
    | HTTPS / REST API            | HTTPS / REST API
    v                             v
Database Worker                Media Worker
    |                             |
    v                             v
Cloudflare D1                 Cloudflare R2
```

### 5.2. Trách nhiệm từng thành phần

**Frontend -- React/Vite** - Hiển thị giao diện và điều hướng. - Thu
thập dữ liệu người dùng. - Gọi Backend qua API. - Không truy cập trực
tiếp D1. - Không tự quyết định quyền truy cập hoặc kết quả chấm điểm.

**Backend -- Spring Boot** - Xử lý nghiệp vụ chính. - Xác thực và phân
quyền. - Kiểm tra dữ liệu đầu vào. - Kiểm soát quyền truy cập tài
nguyên. - Gọi Database Worker để đọc/ghi dữ liệu D1. - Gọi Media Worker
khi cần xử lý media. - Chuẩn hóa phản hồi và xử lý lỗi API.

**Database Worker** - Cung cấp API trung gian giữa Backend và D1. - Thực
thi các thao tác dữ liệu được cho phép. - Không thay thế tầng nghiệp vụ
của Backend. - Chỉ cho phép Backend hoặc caller đã được xác thực truy
cập theo chính sách bảo mật.

**Media Worker** - Xử lý yêu cầu upload, đọc/phân phối và xóa media theo
chính sách. - Giao tiếp với Cloudflare R2. - Kiểm tra quyền và loại file
phù hợp; không để người dùng tùy ý ghi/xóa tài nguyên của người khác.

**Cloudflare D1** - Lưu dữ liệu nghiệp vụ dạng quan hệ. - Sử dụng kiểu
dữ liệu và cú pháp tương thích SQLite/D1. - Quản lý thay đổi schema bằng
migrations.

**Cloudflare R2** - Lưu file ảnh và media. - Không lưu file nhị phân lớn
trực tiếp trong các bảng D1; D1 lưu metadata hoặc khóa tham chiếu khi
cần.

### 5.3. Nguyên tắc giao tiếp và bảo mật

-   API ứng dụng dùng REST, phiên bản hóa bằng tiền tố `/api/v1`.
-   Backend ↔ Workers giao tiếp qua HTTPS.
-   Cơ chế xác thực riêng giữa Backend và từng Worker phải được thiết
    kế; không để secret trong Frontend hoặc repository công khai.
-   Worker chỉ cung cấp các endpoint và thao tác cần thiết, không trở
    thành API truy cập D1 tùy ý.
-   Backend vẫn là nơi quyết định nghiệp vụ và quyền của người dùng.
-   CORS, giới hạn tần suất, kiểm tra đầu vào và log cần được cấu hình
    phù hợp.
-   Không ghi token, mật khẩu hoặc secret vào log.

------------------------------------------------------------------------

## 6. Kiến trúc mã nguồn Backend

### 6.1. Phương pháp tổ chức

Đã chọn **kết hợp Feature-based và Layer-based**:

-   Chia code theo module nghiệp vụ.
-   Bên trong từng module chia theo lớp kỹ thuật.
-   Thành phần dùng chung đặt trong `common`.
-   Ưu tiên dễ bảo trì và mở rộng lâu dài.

### 6.2. Cấu trúc mục tiêu đề xuất

``` text
backend/src/main/java/com/hanmate/
├── auth/
│   ├── controller/
│   ├── service/
│   ├── repository/
│   ├── dto/
│   └── entity/
├── user/
├── curriculum/
├── vocabulary/
├── grammar/
├── lesson/
├── quiz/
├── progress/
├── classroom/
├── friend/
├── notification/
├── admin/
└── common/
    ├── config/
    ├── exception/
    ├── security/
    ├── response/
    └── util/
```

Các module khác có thể áp dụng cấu trúc con tương tự module `auth` khi
có nhu cầu.

**Lưu ý kiến trúc dữ liệu:** Do D1 được truy cập qua Worker API, tên
`repository` biểu thị tầng truy cập dữ liệu về mặt kiến trúc; không mặc
định rằng các lớp này phải kế thừa Spring Data JPA Repository hoặc sử
dụng JDBC. Cần thiết kế adapter/client gọi Worker phù hợp. Không thêm
JPA chỉ để kết nối trực tiếp D1.

### 6.3. Danh sách module dự kiến

  Module           Trách nhiệm
  ---------------- -----------------------------------------------
  `auth`           Đăng ký, đăng nhập, OAuth, token
  `user`           Tài khoản, hồ sơ, vai trò
  `curriculum`     Cấp độ HSK, chương trình, chủ đề
  `vocabulary`     Từ điển và từ vựng
  `grammar`        Nội dung ngữ pháp
  `lesson`         Bài học và nội dung bài học
  `quiz`           Bài tập, đề thi, câu hỏi, lượt làm, chấm điểm
  `progress`       Tiến độ và lịch sử học
  `classroom`      Lớp học, thành viên, quản lý lớp
  `friend`         Quan hệ bạn bè và chặn
  `notification`   Thông báo
  `admin`          Nghiệp vụ quản trị

Đây là ranh giới module đề xuất; có thể điều chỉnh sau khi hoàn thiện
use case và schema.

------------------------------------------------------------------------

## 7. Kiến trúc mã nguồn Frontend

### 7.1. Phương pháp tổ chức

Frontend sử dụng cấu trúc theo tính năng (`features`) kết hợp các thành
phần dùng chung:

-   `features`: giao diện và logic gắn với nghiệp vụ.
-   `components`: thành phần UI dùng lại.
-   `layouts`: bố cục trang.
-   `routes`: định tuyến.
-   `services`: lớp gọi API.
-   `hooks` và `contexts`: logic và trạng thái dùng chung khi cần.

### 7.2. Cấu trúc mục tiêu đề xuất

``` text
frontend/src/
├── assets/
├── components/
│   ├── common/
│   └── ui/
├── layouts/
├── features/
│   ├── auth/
│   ├── user/
│   ├── curriculum/
│   ├── vocabulary/
│   ├── grammar/
│   ├── lesson/
│   ├── quiz/
│   ├── progress/
│   ├── classroom/
│   ├── friend/
│   └── notification/
├── routes/
├── services/
├── hooks/
├── contexts/
├── App.jsx
└── main.jsx
```

Đây là cấu trúc mục tiêu, chưa phải cấu trúc đã được tạo trên máy.

------------------------------------------------------------------------

## 8. API và quy ước phát triển

-   API theo REST.
-   Tiền tố phiên bản: `/api/v1`.
-   Backend xác thực và phân quyền cho mọi endpoint cần bảo vệ.
-   DTO dùng để kiểm soát dữ liệu request/response.
-   Có quy ước lỗi API thống nhất.
-   Có validation dữ liệu đầu vào.
-   Có log phục vụ chẩn đoán nhưng không ghi thông tin bí mật.
-   Có kiểm thử cho nghiệp vụ quan trọng, đặc biệt xác thực, phân quyền,
    chấm điểm và quản lý lớp.

Các endpoint cụ thể cần được lập danh sách sau khi chốt use case và mô
hình dữ liệu; không xem danh sách endpoint chưa rà soát là hợp đồng API
cuối cùng.

------------------------------------------------------------------------

## 9. Cơ sở dữ liệu và migrations

### 9.1. Quyết định đã chốt

-   Sử dụng Cloudflare D1.
-   D1 tương thích SQLite, không dùng PostgreSQL.
-   Backend truy cập D1 qua Database Worker.
-   Schema được quản lý bằng migrations.

### 9.2. Nguyên tắc thiết kế

-   Thiết kế theo kiểu dữ liệu, constraint và khả năng của SQLite/D1.
-   Không sử dụng kiểu dữ liệu hoặc cú pháp chỉ có ở PostgreSQL.
-   Xác định khóa chính, khóa ngoại, unique constraint và index theo
    truy vấn thực tế.
-   Lưu thời gian theo một quy ước nhất quán.
-   Có migrations để theo dõi thay đổi schema.
-   Có kế hoạch sao lưu và phục hồi dữ liệu.

### 9.3. Trạng thái

Schema cuối cùng **chưa được chốt**. Một bản thiết kế trước đó có đề cập
khoảng 23 bảng theo hướng PostgreSQL; không được chuyển nguyên trạng
sang D1. Cần rà soát và thiết kế lại theo SQLite/D1, đồng thời xem xét
các bảng phục vụ lớp học, thành viên lớp và quan hệ bạn bè/chặn.

------------------------------------------------------------------------

## 10. Docker và quy trình phát triển

### 10.1. Trạng thái hiện tại

-   Docker Desktop đã cài và Docker Engine hoạt động trên WSL2.
-   Có `backend/Dockerfile`.
-   Có `frontend/Dockerfile`.
-   Có `docker-compose.yml` với hai dịch vụ `backend` và `frontend`.
-   Compose hiện ánh xạ Backend `8081:8080`, Frontend `5174:5173`.
-   Backend image build bằng Maven và chạy bằng Java 21 JRE tại thời điểm phiên bản 1.3.
-   Runtime Backend hiện tại đã được nâng lên Java 25 LTS.
-   Frontend image dùng Node 22 Alpine và chạy Vite dev server.
-   Compose hiện chưa khai báo volume mount.

### 10.2. Quy trình local đã định hướng

-   Viết code bằng VS Code trên Windows.
-   Dùng Docker Compose để chạy và kiểm thử local.
-   Truy cập Frontend tại `http://localhost:5174`.
-   Truy cập Backend tại `http://localhost:8081`.
-   Khi cần dừng: `docker compose down`.
-   Khi cần chạy nền: `docker compose up -d`.
-   Khi cần build lại Backend: `docker compose up -d --build backend`.

Cần xác minh lại lệnh và trạng thái thực tế nếu cấu hình Compose được
thay đổi. Hot reload và volume mount là hạng mục cần hoàn thiện/kiểm
chứng.

### 10.3. Git và triển khai

-   Source code quản lý bằng GitHub.
-   Quy trình cơ bản: `git add .`, `git commit -m "..."`,
    `git push origin main`.
-   Backend triển khai trên Render.
-   Frontend triển khai trên Cloudflare Pages.

Không đưa file `.env`, secret, token hoặc credential lên GitHub.

------------------------------------------------------------------------

## 11. Bảo mật, vận hành và chất lượng

Các yêu cầu/định hướng cần triển khai:

-   Spring Security và cơ chế token phù hợp.
-   Mật khẩu lưu dạng hash an toàn (ví dụ BCrypt), không lưu dạng rõ.
-   RBAC kết hợp kiểm tra quyền trên từng tài nguyên.
-   Xác thực email và quy trình khôi phục mật khẩu an toàn.
-   Bảo vệ giao tiếp Backend--Worker.
-   Validation request và xử lý lỗi tập trung.
-   Chấm điểm bài thi ở Backend.
-   Giới hạn truy cập và kiểm soát upload file.
-   HTTPS cho môi trường production.
-   Logging, monitoring và health check.
-   Sao lưu và phương án khôi phục D1.
-   Kiểm thử nghiệp vụ và kiểm thử phân quyền.

Các cấu hình chi tiết, chính sách retention, rate limit, thời gian lưu
log và quy trình xử lý sự cố cần được xác định trong giai đoạn triển
khai.

------------------------------------------------------------------------

## 12. Những điểm còn chưa quyết định

Danh sách dưới đây giúp phân biệt rõ việc đã thống nhất và việc còn cần
thảo luận.

  Hạng mục                                               Trạng thái
  ------------------------------------------------------ --------------------------------
  Kiến trúc module kết hợp Feature-based + Layer-based   Đã thống nhất
  D1 thay PostgreSQL                                     Đã thống nhất
  Database Worker làm cầu nối D1                         Đã thống nhất hướng triển khai
  Media Worker                                           Đã thống nhất
  R2 làm nơi lưu media                                   Đã đồng ý
  Backend Spring Boot trên Render                        Đã chọn
  Frontend React/Vite trên Cloudflare Pages              Đã chọn
  REST API qua HTTPS giữa Backend và Worker              Đã thống nhất
  Schema D1 cuối cùng                                    Chưa thiết kế/chốt
  Cơ chế xác thực Backend--Worker chi tiết               Chưa chốt
  Chiến lược access/refresh token chi tiết               Chưa chốt
  Idle timeout                                           Chưa chốt
  Chính sách bài thi đang diễn ra khi bị khóa            Chưa chốt
  Quy tắc mã tham gia và giới hạn sĩ số lớp              Chưa chốt
  Chính sách xóa tài khoản và dữ liệu liên quan          Chưa chốt
  Chính sách quyền giáo viên với Topic/Lesson            Cần đặc tả
  Cấu hình hot reload và volume Docker                   Cần kiểm tra/hoàn thiện
  Bộ thư viện UI, routing và state management Frontend   Chưa chọn
  Thiết kế endpoint API chi tiết                         Chưa chốt
  Chính sách backup/restore D1                           Cần thiết kế

------------------------------------------------------------------------

## 13. Trạng thái mã nguồn thực tế tại ngày cập nhật

Cấu trúc thư mục đã quan sát:

``` text
hanmate/
├── .vscode/
├── backend/
│   ├── .mvn/
│   └── src/
│       └── main/
│           ├── java/com/example/backend/
│           └── resources/
│               └── application.properties
├── doc/
│   ├── phase/
│   └── read/
├── frontend/
│   ├── public/
│   └── src/
│       └── assets/
├── docker-compose.yml
└── README.md
```

Ghi chú:

-   Backend package hiện tại là `com.example.backend`, chưa chuyển sang
    namespace mục tiêu `com.hanmate`.
-   Backend hiện mới có dependencies Spring Boot cơ bản, Spring Boot
    Test và Web MVC; chưa có cấu hình đầy đủ cho Security, validation
    hoặc tích hợp Worker.
-   `application.properties` hiện có `spring.application.name=backend`.
-   Frontend hiện mới khởi tạo React/Vite và thư mục `assets`; chưa có
    các feature nghiệp vụ.
-   Chưa thấy thư mục Workers trong cấu trúc đã gửi.
-   Chưa xác nhận D1 và R2 đã được tạo/cấu hình trên Cloudflare.
-   Cấu trúc mục tiêu trong các phần trên không có nghĩa là các thư mục
    đó đã tồn tại trên máy.

------------------------------------------------------------------------

## 14. Trình tự triển khai đề xuất

1.  Hoàn tất và xác nhận kiến trúc tổng thể, ranh giới module.
2.  Chốt cách giao tiếp và xác thực Backend--Database Worker--Media
    Worker.
3.  Thiết kế schema D1 và migrations.
4.  Thiết lập API client/adapter từ Backend tới Database Worker.
5.  Xây dựng nền tảng xác thực và phân quyền.
6.  Xây dựng các module học tập cốt lõi.
7.  Xây dựng lớp học, bạn bè và quản lý người dùng.
8.  Hoàn thiện kiểm thử, logging, bảo mật và triển khai production.
9.  Sau khi giai đoạn 1 ổn định, xem xét thành viên trả phí và AI.

Mỗi bước cần được thống nhất trước khi triển khai. Không tự động thay
đổi code hoặc cấu trúc hiện tại khi chưa có sự đồng ý.

------------------------------------------------------------------------

## 15. Quy ước cập nhật tài liệu

Khi có quyết định mới:

-   Cập nhật phiên bản và ngày sửa.
-   Ghi rõ nội dung nào đã thay đổi.
-   Phân biệt quyết định đã chốt với đề xuất.
-   Không xóa yêu cầu cũ nếu chưa xác nhận rằng yêu cầu đó bị thay thế.
-   Giữ tài liệu này làm bản tổng quan kiến trúc; các hướng dẫn triển
    khai chi tiết có thể nằm trong tài liệu riêng ở `doc/`.

**Kết luận:** HanMate được định hướng là ứng dụng React/Vite + Spring
Boot, sử dụng Cloudflare D1 thông qua Database Worker và Cloudflare R2
thông qua Media Worker. Mã nguồn được tổ chức theo module nghiệp vụ kết
hợp phân lớp kỹ thuật, ưu tiên bảo trì, bảo mật và mở rộng lâu dài.

