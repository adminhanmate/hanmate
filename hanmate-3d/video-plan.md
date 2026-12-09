# Kế hoạch sinh 18 clip hành động (image-to-video) — HanMate 3D

> Trạng thái: **ảnh first-frame 3D đã sẵn sàng** (`../expressions-3d/`); phần sinh clip bị dừng do gói miễn phí của công cụ video đạt giới hạn, mở lại **05:12, 15/12/2026 (GMT+07)** hoặc nâng gói. File này chứa đủ thông số + prompt để chạy lại ngay, mỗi lượt 2 clip.

## Thông số chung

| Mục | Giá trị |
|---|---|
| Công cụ | image-to-video (Seedance) |
| Model | `seedance_2.0_fast` (mặc định) |
| Tỷ lệ | `1:1` (vuông, khớp ảnh avatar) |
| Thời lượng | `5s` / clip |
| First frame | file ảnh trong `../expressions-3d/<character>-<emotion>.jpg` (18 ảnh) |
| Số lượt | 9 lượt × 2 clip; không đổi nhân vật giữa các clip |

**Ràng buộc chất lượng trong mọi prompt:** giữ nguyên mặt, tóc, phụ kiện, trang phục, hậu cảnh sương mù núi lạnh xanh; camera tĩnh medium close-up; không zoom, không cắt cảnh, không chữ/watermark; động tác lặp mượt.

## Bảng nhanh

| # | Nhân vật | Trạng thái | Nhãn VI | File first-frame |
|---|---|---|---|---|
| 1 | wang-lin | idle | Bình thường | expressions-3d/wang-lin-idle.jpg |
| 2 | wang-lin | happy | Vui vẻ | expressions-3d/wang-lin-happy.jpg |
| 3 | wang-lin | thinking | Suy nghĩ | expressions-3d/wang-lin-thinking.jpg |
| 4 | wang-lin | surprised | Ngạc nhiên | expressions-3d/wang-lin-surprised.jpg |
| 5 | wang-lin | sad | Buồn | expressions-3d/wang-lin-sad.jpg |
| 6 | wang-lin | encouraging | Động viên | expressions-3d/wang-lin-encouraging.jpg |
| 7 | wang-lin | speaking | Đang nói | expressions-3d/wang-lin-speaking.jpg |
| 8 | wang-lin | listening | Lắng nghe | expressions-3d/wang-lin-listening.jpg |
| 9 | wang-lin | waving | Vẫy tay | expressions-3d/wang-lin-waving.jpg |
| 10 | li-muwan | idle | Bình thường | expressions-3d/li-muwan-idle.jpg |
| 11 | li-muwan | happy | Vui vẻ | expressions-3d/li-muwan-happy.jpg |
| 12 | li-muwan | thinking | Suy nghĩ | expressions-3d/li-muwan-thinking.jpg |
| 13 | li-muwan | surprised | Ngạc nhiên | expressions-3d/li-muwan-surprised.jpg |
| 14 | li-muwan | sad | Buồn | expressions-3d/li-muwan-sad.jpg |
| 15 | li-muwan | encouraging | Động viên | expressions-3d/li-muwan-encouraging.jpg |
| 16 | li-muwan | speaking | Đang nói | expressions-3d/li-muwan-speaking.jpg |
| 17 | li-muwan | listening | Lắng nghe | expressions-3d/li-muwan-listening.jpg |
| 18 | li-muwan | waving | Vẫy tay | expressions-3d/li-muwan-waving.jpg |

## Prompt chi tiết từng clip

Phần tiền tố danh tính:
- **Vương Lâm:** `Use Image 1 (the 3D render of a young xianxia man in a black embroidered hanfu, jet-black long half-up hair, silver-blue crown) as the first frame. Keep the exact same face, hairstyle, crown, black embroidered outfit and cool-blue misty mountain background; semi-realistic cinematic 3D render; static medium close-up camera, no zoom, no cut, no text, no watermark. Motion:`
- **Lý Mộ Uyển:** `Use Image 1 (the 3D render of a young xianxia woman, black half-updo with white-blue floral hairpins, pearl tassels, long silver earrings, blue forehead jewel, light blue-white sheer hanfu) as the first frame. Keep the exact same face, hairstyle, hair ornaments, earrings, outfit and cool-blue misty mountain background; semi-realistic cinematic 3D render; static medium close-up camera, no zoom, no cut, no text, no watermark. Motion:`

| Trạng thái | Motion prompt (EN) |
|---|---|
| idle | Calm idle breathing loop: shoulders rise and fall slowly, loose hair strands drift in a gentle breeze, steady calm gaze toward the viewer, occasional slow blink. |
| happy | A gentle warm smile grows naturally, eyes soften and crinkle slightly, head tilts a little to one side, one small affirming nod, cheerful friendly mood. |
| thinking | Fingertips rest gently under the chin, gaze drops and shifts sideways, head tilts slightly in contemplation, quiet thoughtful mood. |
| surprised | Eyes widen, eyebrows lift, lips part slightly, head tilts back a fraction, then a soft recovery; brief surprised reaction. |
| sad | Head lowers gently, gaze falls downward, eyelids droop, shoulders sink slightly, one soft quiet breath, somber quiet mood. |
| encouraging | Warm confident smile, slight forward lean toward the viewer, small supportive nods, open palm raised gently in a reassuring gesture. |
| speaking | Natural conversational lip motion (lips open and close in varied syllable shapes), subtle head nods, lively gentle eyebrows, facing the viewer as if talking; ready for later TTS lip-sync. |
| listening | Head tilted slightly toward the speaker, focused soft gaze, occasional small nod of understanding, slow blinks, attentive posture. |
| waving | Raised open palm at shoulder height waves gently side to side in a repeated friendly greeting, slight body sway, warm welcoming expression; keep the same hand and arm as the reference image. |

## Thứ tự chạy gợi ý (2 clip/lượt)

1. wang-idle + wang-happy
2. wang-thinking + wang-surprised
3. wang-sad + wang-encouraging
4. wang-speaking + wang-listening
5. wang-waving + li-idle
6. li-happy + li-thinking
7. li-surprised + li-sad
8. li-encouraging + li-speaking
9. li-listening + li-waving

Tệp lưu về: `clips/<character>-<emotion>.mp4` (trùng quy ước tên component React: `wang-lin-idle.mp4`, `li-muwan-waving.mp4`, …).
