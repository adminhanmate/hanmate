# HanMate – Kế hoạch triển khai phiên bản 1.0 (MVP)

> Tài liệu ghi lại các nội dung đã thống nhất trong cuộc trao đổi.  
> Phạm vi: tập trung hoàn thành một phiên bản HanMate cơ bản, chạy ổn định trước khi phát triển các chức năng nâng cao.

## 1. Định hướng triển khai

HanMate được phát triển theo từng giai đoạn nhỏ. Ưu tiên hoàn thiện nền tảng và các chức năng học tiếng Trung cốt lõi trước; không triển khai tất cả chức năng cùng lúc.

Các yêu cầu nâng cao đã thống nhất trước đây vẫn được giữ lại làm định hướng cho những giai đoạn sau, không bị loại bỏ chỉ vì chưa nằm trong MVP.

## 2. Phạm vi HanMate phiên bản 1.0 (MVP)

Các chức năng được thống nhất ưu tiên:

1. Đăng ký, đăng nhập và phân quyền.
2. Admin quản lý tài khoản.
3. Teacher tạo và quản lý lớp.
4. Quản lý chương trình HSK.
5. Quản lý từ vựng, ngữ pháp và bài học.
6. Student học bài và làm bài tập.
7. Lưu tiến độ học tập.

## 3. Lộ trình triển khai tổng thể

| Giai đoạn | Nội dung |
|---|---|
| 1. Nền tảng | Hoàn thiện môi trường, Backend, Frontend và Database |
| 2. Tài khoản | Đăng ký, đăng nhập và phân quyền ADMIN, TEACHER, STUDENT |
| 3. Học tiếng Trung | HSK, từ vựng, ngữ pháp và bài học |
| 4. Kiểm tra | Bài tập, bài thi và chấm điểm |
| 5. Lớp học | Giáo viên tạo lớp và quản lý học sinh |
| 6. Hoàn thiện | Tiến độ học tập, thông báo, bảo mật và quản trị |
| 7. Mở rộng | Nhắn tin, giám sát hệ thống, bảo trì nâng cao và các chức năng khác |

Lộ trình trên là thứ tự triển khai tổng thể. Phạm vi MVP ưu tiên các chức năng được liệt kê tại Mục 2.

## 4. Cách thức làm việc

- Chia nhỏ dự án theo module và chức năng.
- Mỗi lần tập trung xử lý một phần, tránh triển khai quá nhiều thứ cùng lúc.
- Hướng dẫn từng bước, gồm vị trí tệp, lệnh cần chạy, nội dung cần kiểm tra và cách xác nhận kết quả.
- Không tự ý sửa đổi code hiện có của người dùng.
- Trước khi đề xuất thay đổi code, cần giải thích mục đích và chờ người dùng đồng ý khi cần thiết.
- Làm đến đâu kiểm tra đến đó; chỉ chuyển sang phần tiếp theo khi phần hiện tại đã đạt yêu cầu.
- Duy trì tài liệu `project.md`, cập nhật các quyết định đã thống nhất và phân biệt rõ nội dung đã chốt với nội dung còn đề xuất hoặc chưa quyết định.

## 5. Bước triển khai tiếp theo

Bắt đầu bằng việc kiểm tra nền tảng hiện có:

1. Backend Spring Boot.
2. Frontend ReactJS.
3. Cloudflare Database Worker.
4. Cloudflare D1.
5. Cấu trúc thư mục và cấu hình chạy dự án.

Sau khi kiểm tra, xác định phần nào đã hoạt động, phần nào còn thiếu và thứ tự hoàn thiện kết nối giữa các thành phần.

**Lưu ý:** Ở bước này chỉ kiểm tra và đánh giá. Không tự ý thay đổi code hoặc cấu hình dự án.

## 6. Nguyên tắc giữ phạm vi

- Ưu tiên một phiên bản cơ bản có thể chạy ổn định.
- Chưa đưa AI, thanh toán và các chức năng giám sát/bảo trì nâng cao vào trọng tâm MVP.
- Các chức năng chưa triển khai được giữ lại trong kế hoạch phát triển các giai đoạn sau.
- Khi phát sinh yêu cầu mới, cần xác định rõ đó là yêu cầu của MVP hay chức năng mở rộng trước khi triển khai.

---

## 7. Trạng thái thống nhất

| Nội dung | Trạng thái |
|---|---|
| Ưu tiên hoàn thành phiên bản HanMate cơ bản trước | Đã thống nhất |
| Phạm vi MVP gồm 7 nhóm chức năng tại Mục 2 | Đã thống nhất |
| Phát triển theo từng bước và kiểm tra sau mỗi bước | Đã thống nhất |
| Kiểm tra nền tảng hiện tại trước khi tiếp tục xây dựng | Đã thống nhất |
| Không tự ý sửa code của người dùng | Nguyên tắc làm việc |
| Bắt đầu kiểm tra cấu trúc và các thành phần hiện có | Bước tiếp theo |

*Tài liệu này ghi lại phạm vi và cách triển khai MVP đã thống nhất; không thay thế tài liệu đặc tả đầy đủ của toàn bộ dự án HanMate.*
