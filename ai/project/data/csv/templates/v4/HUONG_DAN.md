# Hướng dẫn soạn dữ liệu v4 (6 chủ đề × 6 nhóm × 20 mẫu)

Bộ dữ liệu v4 cần **mỗi chủ đề du lịch có đủ 20 mẫu cho mỗi nhóm tác vụ**,
tổng cộng 720 mẫu dùng để huấn luyện, cộng thêm các mẫu kiểm tra phạm vi.
Mỗi nhóm có một file CSV mẫu riêng. Hai dòng đầu của mỗi file là mẫu chủ đề sân bay
đã điền sẵn để tham khảo. Hãy **đọc và duyệt lại** các dòng này: giữ, sửa
hoặc xóa trước khi nhập.

## 1. Hạn mức cần đạt

| Nhóm (file) | Mỗi chủ đề | Ghi chú |
|---|---:|---|
| Hỏi đáp (`01_hoi_dap.csv`) | 20 | Câu hỏi thực tế khi đi du lịch |
| Từ vựng (`02_tu_vung.csv`) | 20 | Mỗi từ một dòng, câu ví dụ phải chứa từ đó |
| Ngữ pháp (`03_ngu_phap.csv`) | 20 | Câu ví dụ phải chứa phần chữ Hán cố định của cấu trúc |
| Sửa câu (`04_sua_cau.csv`) | 20 | Nên có 3–5 câu **vốn đã đúng** để đo việc "sửa nhầm" |
| Hội thoại (`05_hoi_thoai.csv`) | 20 đoạn | Mỗi đoạn 4–12 lượt, người học nói trước, hai bên nói xen kẽ |
| Sinh câu (`06_sinh_cau.csv`) | 20 | Người học yêu cầu đặt câu, AI đặt câu |
| Thiếu căn cứ (`07_kiem_tra_pham_vi.csv`) | 5 kiểm thử + 3 huấn luyện | Câu hỏi về giá, lịch, thông tin cụ thể mà kho dữ liệu không có |
| Ngoài phạm vi (`07_kiem_tra_pham_vi.csv`) | 30 kiểm thử + 10 huấn luyện (tổng, không chia theo chủ đề) | Chủ đề luôn là **Chung** |

Sáu chủ đề là: **Sân bay, Khách sạn, Nhà hàng, Mua sắm, Hỏi đường, Phương tiện**.
Bảng hạn mức trong trang admin (Tài liệu AI → Bộ dữ liệu) tô màu từng ô còn thiếu.

## 2. Giá trị dùng trong các cột

- **Nhóm:** Hỏi đáp, Từ vựng, Ngữ pháp, Sửa câu, Sinh câu, Thiếu căn cứ, Ngoài phạm vi.
  File hội thoại không có cột này.
- **Chủ đề:** Sân bay, Khách sạn, Nhà hàng, Mua sắm, Hỏi đường, Phương tiện, Chung.
- **Từ loại:** Danh từ, Động từ, Tính từ, Phó từ, Lượng từ, Đại từ, Giới từ,
  Liên từ, Trợ từ, Số từ, Cụm từ, Khác.
- **Câu đã đúng:** Có / Không.
- **Loại lỗi:** Không lỗi, Lượng từ, Trật tự từ, Dùng sai từ, Thiếu thành phần,
  Thừa thành phần, Trợ từ, Sai chữ Hán, Sai cấu trúc, Khác.
  Câu đã đúng thì ghi *Không lỗi* và có thể để trống *Câu đã sửa*.
- **Người nói** (hội thoại): Người học / AI.
- **Cách dùng** (file phạm vi): *Chỉ kiểm thử* (luôn nằm trong tập test, không dùng
  để huấn luyện) hoặc *Huấn luyện*. Câu hỏi của hai loại này **phải khác nhau**.

Có thể gõ có dấu hoặc không dấu, hoa hay thường đều được, ví dụ "san bay" vẫn hiểu là Sân bay.

## 3. Quy tắc nội dung

1. Chữ Hán **giản thể**. Pinyin có dấu thanh, viết theo từ (`dēngjīpái`),
   biến điệu đúng cách đọc (`yí ge`, `bú yào`).
2. Có thể **để trống cột Pinyin**: hệ thống sẽ tự sinh và đánh dấu
   "pinyin tự sinh, cần soát". Trang admin hiện số mẫu như vậy, và mỗi mẫu
   phải được người soạn soát lại.
3. Hệ thống cảnh báo khi pinyin nhập tay **khác âm tiết** với chữ Hán. Cảnh báo bỏ qua thanh điệu.
   Chữ đa âm (行, 还, 得…) đôi khi bị báo nhầm.
4. Cột *Câu hỏi của người học* ở các file Từ vựng, Ngữ pháp và Sửa câu có thể để trống.
   Khi đó hệ thống tự điền một câu hỏi chuẩn. Nên tự viết câu hỏi đa dạng thì mô hình học tốt hơn.
5. **Không chép** nội dung có bản quyền (sách giáo trình, website). Câu từ Tatoeba
   phải ghi đúng nguồn `Tatoeba (tatoeba.org)`, link câu gốc và giấy phép `CC BY 2.0 FR`.
   Câu tự soạn ghi nguồn `HanMate project original (team-authored)` và giấy phép
   `project-original-for-thesis`.
6. Không lặp lại câu y hệt nhau. Hệ thống tự loại các mẫu trùng và báo lại.

## 4. Mã mẫu

Theo dạng `chủđề-nhóm-số`, ví dụ `airport-qa-001`, `hotel-vocab-014`,
`restaurant-corr-007`, `shopping-dlg-003`, `directions-gen-020`,
`transport-miss-eval-002`, `oos-eval-017`.

**Nhập lại một dòng có cùng mã sẽ cập nhật mẫu cũ.** Vì vậy cứ sửa file CSV rồi
nhập lại. Nếu dòng mới bị lỗi, mẫu cũ được giữ nguyên.

## 5. Quy trình

1. Mở file mẫu bằng Excel. Khi lưu, chọn **CSV UTF-8 (Comma delimited)**.
2. Admin → Tài liệu AI → **Nhập dữ liệu CSV** → chọn file → Nhập.
3. Xem danh sách lỗi. Mỗi lỗi ghi mã mẫu và lý do; sửa file rồi nhập lại.
4. Mở tab **Bộ dữ liệu** để xem bảng hạn mức và lọc theo chủ đề hoặc nhóm khi soát nội dung.
5. Làm xong chủ đề **Sân bay** (khoảng 130 mẫu) thì gửi giảng viên duyệt trước,
   rồi mới làm 5 chủ đề còn lại.

## 6. Chia tập

Bản v4 chia tập **phân tầng** theo (chủ đề, nhóm). Mỗi ô 20 mẫu được chia thành
14 mẫu train, 3 validation và 3 test. Như vậy tập test có đủ mọi tình huống và mọi tác vụ.
Mẫu *Chỉ kiểm thử* luôn nằm trong tập test.

Khi bộ dữ liệu còn đang được bổ sung, việc thêm mẫu có thể làm vài mẫu chuyển tập.
Vì vậy chỉ huấn luyện và đánh giá chính thức **sau khi đủ hạn mức**. Lúc đó
tập test được cố định và ghi lại bằng `content_sha256` trong manifest.
