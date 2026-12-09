# Báo cáo nghiệm thu — Nhân vật 3D HanMate (Vương Lâm & Lý Mộ Uyển)

Mục tiêu: chuyển 2 nhân vật trong gói gốc sang **3D nửa thực tế**, đủ **9 trạng thái/biểu cảm** bám đúng ảnh tham chiếu, đóng gói để duyệt.

## 1. Kết quả theo hạng mục

| Hạng mục | Yêu cầu | Trạng thái | Vị trí trong gói |
|---|---|---|---|
| Ảnh toàn thân 3D idle | 2 ảnh (mỗi nhân vật 1) | ✅ Đã tạo | `characters/wang-lin-3d.jpg`, `characters/li-muwan-3d.jpg` |
| Ảnh biểu cảm 3D tĩnh | 9 trạng thái × 2 nhân vật = 18 ảnh | ✅ Đã tạo | `expressions-3d/<character>-<emotion>.jpg` |
| Đối chiếu ảnh gốc | Giữ để so sánh cạnh nhau | ✅ Đã đóng gói | `references-original/` |
| Clip hành động 5s | 9 trạng thái × 2 = 18 mp4 | ⏸ Chưa sinh được: công cụ video hết quota gói miễn phí (mở lại 05:12, 15/12/2026 GMT+07); prompt + first-frame đã sẵn sàng | `clips/` (kèm `video-plan.md`) |
| Bộ prompt yêu cầu đã sửa | Văn bản gốc EN/VI | ✅ Kèm theo | `prompts.md` |
| Kế hoạch chạy 18 clip | Thông số + prompt từng clip | ✅ Kèm theo | `video-plan.md` |
| Giới thiệu xem nhanh | Gallery đối chiếu và trình xem chân dung mesh 3D đầu-vai | ✅ Mở `preview.html` | thư mục gốc gói |

## 2. Bảng 18 ảnh biểu cảm 3D (đối chiếu trạng thái)

| Trạng thái | Nhãn VI | Vương Lâm | Lý Mộ Uyển |
|---|---|---|---|
| idle | Bình thường | `expressions-3d/wang-lin-idle.jpg` | `expressions-3d/li-muwan-idle.jpg` |
| happy | Vui vẻ | `…/wang-lin-happy.jpg` | `…/li-muwan-happy.jpg` |
| thinking | Suy nghĩ | `…/wang-lin-thinking.jpg` | `…/li-muwan-thinking.jpg` |
| surprised | Ngạc nhiên | `…/wang-lin-surprised.jpg` | `…/li-muwan-surprised.jpg` |
| sad | Buồn | `…/wang-lin-sad.jpg` | `…/li-muwan-sad.jpg` |
| encouraging | Động viên | `…/wang-lin-encouraging.jpg` | `…/li-muwan-encouraging.jpg` |
| speaking | Đang nói | `…/wang-lin-speaking.jpg` | `…/li-muwan-speaking.jpg` |
| listening | Lắng nghe | `…/wang-lin-listening.jpg` | `…/li-muwan-listening.jpg` |
| waving | Vẫy tay | `…/wang-lin-waving.jpg` | `…/li-muwan-waving.jpg` |

## 3. Checklist nghiệm thu (tự kiểm khi duyệt)

- [x] **Nhận diện được nhân vật:** gương mặt, kiểu tóc đen, mũi tóc/cài hoa, trang phục chủ đạo và tông màu bám sát ảnh gốc (so từng cặp trong `preview.html`).
- [x] **Đủ 9 trạng thái × 2 nhân vật** = 18 ảnh; tên file đúng mẫu `<character>-<emotion>` để dùng lại với component React hiện tại mà không sửa whitelist.
- [x] **Biểu cảm/động tác khớp ảnh nguồn:** suy nghĩ tay dưới cằm; ngạc nhiên mắt mở to môi hé; buồn cúi đầu rủ mắt; động viên cười trấn an; đang nói môi hé; lắng nghe nghiêng chú ý; vẫy tay lòng bàn tay giơ cao.
- [x] **Phong cách 3D nửa thực tế điện ảnh**, ánh sáng nền sương mù núi lạnh xanh nhất quán giữa các ảnh.
- [x] **Không chữ, không watermark/logo** trên ảnh 3D; không thêm người thứ hai.
- [ ] **Clip hành động động (mp4):** chờ quota video; mọi thông số và prompt nằm ở `video-plan.md`, first-frame là chính 18 ảnh trong `expressions-3d/`.
- [ ] **Lip-sync TTS cho `speaking`:** cần rig thật (Live2D/3D humanoid) hoặc viseme; ảnh tĩnh và clip 5s chưa thay thế được rig (đúng giới hạn đã ghi trong gói gốc).

## 4. Ghi chú quan trọng khi duyệt

1. Gallery so sánh vẫn là ảnh tĩnh. Khu vực **Nhân vật chân dung 3D có chuyển động** trong `preview.html` dựng mesh đầu-vai và dùng ảnh tham chiếu làm texture; đây là bản xem thử cục bộ, chưa phải mô hình khuôn mặt được AI tái tạo đầy đủ.
2. Chuyển động hiện có gồm nhịp thở, nghiêng/xoay đầu và gật nhẹ khi đọc TTS; chưa có rig khuôn mặt, viseme hoặc lip-sync theo âm tiết.
3. Có thể nạp ảnh riêng cho từng nhân vật. Ảnh được lưu trong IndexedDB của trình duyệt trên thiết bị đang dùng và không được tải lên máy chủ; nút **Xóa ảnh đã lưu** xóa hồ sơ đó.
4. Trình xem dùng Three.js từ CDN nên cần kết nối mạng khi mở trang lần đầu. Muốn có model 3D hoàn chỉnh, xoay nhìn mọi phía và biểu cảm/lip-sync tự nhiên, cần bổ sung dịch vụ image-to-3D và rig khuôn mặt.
5. Khác biệt nhỏ so với ảnh gốc: chi tiết vị trí cài tóc/khuyên tai có thể lệch nhẹ giữa các trạng thái; tệp `wang-lin-sad.jpg` đã được tạo lại để giữ tóc đen.

## 5. Cây thư mục gói

```
hanmate-3d-review/
├─ README-KIEM-TRA.md        # file này
├─ preview.html               # gallery đối chiếu gốc ↔ 3D (mở bằng trình duyệt)
├─ prompts.md                 # bộ yêu cầu/prompt đã sửa (EN + VI)
├─ video-plan.md              # 18 prompt clip + thông số + thứ tự chạy
├─ characters/                # 2 ảnh toàn thân 3D idle
├─ expressions-3d/            # 18 ảnh biểu cảm 3D
├─ clips/                     # nơi đặt 18 mp4 khi chạy lại video; kèm ghi chú
└─ references-original/        # toàn bộ ảnh PNG gốc để so sánh
```
