# Yêu cầu (đã sửa đổi): Nhân vật 3D HanMate có biểu cảm & hành động khớp ảnh gốc

> Gói gốc: `hanmate-character-package.zip` — 2 nhân vật (Vương Lâm, Lý Mộ Uyển) × 9 trạng thái, hiện chỉ là **ảnh tĩnh + CSS animation**. Tài liệu này viết lại yêu cầu để chuyển nhân vật lên **3D**, đồng thời bảo đảm **hành động/biểu cảm của từng trạng thái trùng với ảnh tham chiếu** trong gói.

---

## 1. Yêu cầu tóm tắt (bản sửa chính — gửi trực tiếp cho AI sinh ảnh/video hoặc đội thực hiện)

### 1.1. Bản tiếng Việt

> Chuyển hai nhân vật trong bộ ảnh `hanmate-character-package` thành phiên bản **3D nửa thực tế (semi-realistic cinematic 3D render, phong cách Unreal/Reallusion)**. **Giữ nguyên tuyệt đối danh tính** so với ảnh gốc: gương mặt, kiểu tóc, trang phục, màu sắc, phụ kiện, phong cách cổ trang tiên hiệp. Với mỗi nhân vật, tạo đủ **9 trạng thái** tương ứng 9 ảnh biểu cảm trong thư mục `expressions/`; mỗi trạng thái phải có **hành động/động tác khớp đúng với tư thế và biểu cảm của ảnh tham chiếu** (ví dụ: trạng thái `waving` phải giơ tay vẫy như ảnh; `thinking` phải đưa tay lên cằm; `speaking` phải khẩu hình nói; `listening` phải nghiêng chú ý lắng nghe). Ảnh gốc được dùng làm khung hình tham chiếu đầu tiên (reference image / first frame); không đổi thiết kế nhân vật giữa các trạng thái. Hậu cảnh giữ tông sương mù núi non xanh nhạt, ánh sáng lạnh mềm, không chữ, không watermark, không biến dạng tay/vải.

### 1.2. Bản tiếng Anh (paste trực tiếp vào công cụ sinh ảnh/video)

> Convert the two characters from the attached `hanmate-character-package` reference images into a **semi-realistic cinematic 3D render style (Unreal Engine 5 / Reallusion quality)**. **Strictly preserve identity** from the reference images: face, hairstyle, outfit, colors, accessories, xianxia (Chinese fantasy) costume design. For each character, produce all **9 states** matching the 9 reference expression images in the `expressions/` folder; each state's pose and acting must **match the corresponding reference image exactly** (e.g., `waving` raises an open palm and waves; `thinking` rests fingers on the chin; `speaking` shows natural lip motion; `listening` tilts the head attentively). Use the original image as the first-frame reference; do not redesign the character between states. Keep the soft cool-blue misty mountain backdrop and gentle cool lighting; no text, no watermark, no distorted hands or fabric.

### 1.3. Phạm vi bắt buộc

| Hạng mục | Yêu cầu |
|---|---|
| Nhân vật | 02: Vương Lâm (`wang-lin`), Lý Mộ Uyển (`li-muwan`) |
| Trạng thái | 09 mỗi nhân vật: `idle, happy, thinking, surprised, sad, encouraging, speaking, listening, waving` |
| Phong cách | 3D nửa thực tế, điện ảnh, giữ tông màu & thiết kế ảnh gốc |
| Khớp ảnh | Tư thế, nét mặt, tay, mắt của mỗi trạng thái bám sát ảnh tham chiếu cùng tên |
| Tính nhất quán | Cùng một nhân vật xuyên suốt 9 trạng thái; không đổi mặt, tóc, đồ |
| Tệp ra | Ảnh 3D tĩnh (nếu cần) + clip hành động ngắn; đặt tên theo mẫu `<character>-<emotion>.mp4` để khớp component React hiện tại |

---

## 2. Hồ sơ thiết kế nhân vật (dùng cho mọi prompt — không được thay đổi)

### 2.1. Vương Lâm — `wang-lin` (tham chiếu: `wang-lin.png`, `expressions/wang-lin-*.png`)

**Dáng mặt & tóc:** nam tiên hiệp trẻ (~20 tuổi), cao gầy; gương mặt góc cạnh, lông mày sắc, mắt hẹp sâu màu nâu đen, da trắng; tóc đen dài buộc nửa trên bằng **mũi tóc bạc có điểm xanh lam**, vài lọn tóc dài tung nhẹ.

**Trang phục:** áo giao lĩnh cổ truyền màu đen nhiều lớp, viền thêu họa tiết mây bạc; ngoại khoác choàng rộng tay áo bằng vải mỏng đen thêu bạc; thắt lưng đen đính **ngọc bội xanh lam + tua tím**; quần ống rộng đen; giày/ủng đen thêu bạc.

**Không khí:** điềm đạm, ôn tồn, hơi trầm.

**Prompt identity (EN):**
> Young xianxia man, around 20, tall and slender, sharp jawline, straight dark eyebrows, narrow deep brown eyes, fair skin; long black hair half-up in a silver hair crown with blue accents, loose strands flowing. Multi-layered black cross-collar hanfu robe with silver cloud embroidery, wide flowing sheer black over-sleeves with silver patterns, black waist sash with a blue-jade pendant and purple tassel, wide black trousers, black embroidered boots. Calm, gentle, reserved demeanor. Semi-realistic cinematic 3D render, high-detail fabric and hair, soft cool-blue misty mountain background.

### 2.2. Lý Mộ Uyển — `li-muwan` (tham chiếu: `li-muwan.png`, `expressions/li-muwan-*.png`)

**Dáng mặt & tóc:** nữ trẻ (~18–20 tuổi); gương mặt trái xoan dịu dàng, mắt to đuôi cong, da hơi hồng; có **điểm ngọc lam trên trán**; tóc đen dài búi nửa trên đính **cài hoa trắng-xanh kèm tua ngọc trai bạc**, tai đeo bông tai bạc dài rủ.

**Trang phục:** váy áo tay rộng bằng voan trắng pha xanh lam nhạt, thêu hoa trắng nhỏ; dải lưng xanh đính ngọc, đeo ngọc bội ở thắt lưng; nhiều dải lụa mỏng xanh-trắng bay nhẹ; giày dáng mềm màu xanh nhạt.

**Không khí:** thanh tú, ôn hòa, thân thiện.

**Prompt identity (EN):**
> Young xianxia woman, around 19, delicate oval face, gentle upturned dark eyes, soft fair skin with a small blue jewel mark on the forehead; long black hair in a high half-updo decorated with white-and-blue floral hairpins, pearl tassels and long silver dangling earrings. Flowing white-to-pale-blue sheer hanfu dress with white floral embroidery, blue waist sash with a jade ornament and pendant, translucent white-blue ribbons drifting in the breeze, pale-blue soft shoes. Graceful, gentle, friendly demeanor. Semi-realistic cinematic 3D render, high-detail sheer fabric and hair, soft cool-blue misty mountain background.

---

## 3. Prompt ảnh 3D tĩnh toàn thân (master image prompts)

Mỗi ảnh dùng kèm file gốc làm **reference image** (bảng ảnh / IP-Adapter / image-to-image, trọng số identity cao ~0.75–0.85).

### 3.1. Vương Lâm — ảnh toàn thân trạng thái `idle`

> **[Dòng identity §2.1]** Full-body standing portrait, front three-quarter view, neutral calm idle pose, arms relaxed at sides, weight evenly balanced, robes and hair gently lifted by a soft breeze, soft cool-blue misty mountain backdrop, cinematic 3D render, 8K, sharp detail, balanced composition, character centered, full body visible head to boots.

Negative prompt:
> 2D flat anime, cel shading, photo of real person, modern clothing, jewelry changed, hair cut short, extra fingers, deformed hands, distorted face, blurry, watermark, text, logo, multiple characters, cropped feet.

### 3.2. Lý Mộ Uyển — ảnh toàn thân trạng thái `idle`

> **[Dòng identity §2.2]** Full-body standing portrait, front three-quarter view, gentle idle pose with hands softly folded in front, ribbons and hair drifting lightly in a soft breeze, soft cool-blue misty mountain backdrop, cinematic 3D render, 8K, sharp detail, balanced composition, character centered, full body visible head to shoes.

Negative prompt:
> 2D flat anime, cel shading, modern dress, wrong hair ornaments, extra fingers, deformed hands, distorted face, blurry, watermark, text, logo, multiple characters, cropped feet.

> Nếu cần bộ turnaround (trước / bên / sau) để làm nhân vật dùng lâu dài, thêm: `three-view character turnaround sheet: front view, side view, back view, same costume and hairstyle, neutral T-pose-ish standing reference, plain neutral background, consistent lighting`.

---

## 4. Bộ 9 prompt hành động/biểu cảm (image-to-video) cho từng trạng thái

**Cách dùng:** với mỗi clip, nạp ảnh tham chiếu `<character>-<emotion>.png` làm **first frame**, chèn dòng identity tương ứng (§2.1 hoặc §2.2) ở đầu prompt, rồi dùng prompt hành động bên dưới. Thông số chung: 4–6 giây, 24 fps, máy ảnh tĩnh medium close-up, motion lặp mượt (seamless loop), ánh sáng & hậu cảnh đồng nhất với ảnh gốc.

**Thông số chung (EN suffix, dán cuối mỗi prompt):**
> Semi-realistic cinematic 3D render (Unreal Engine 5 quality), soft cool-blue misty mountain lighting matching the reference image, static medium close-up camera, subtle seamless looping motion, high-detail hair and fabric simulation, stable identity, no text, no watermark, no morphing, no extra limbs.

| # | Trạng thái | Ảnh tham chiếu | Hành động bắt buộc khớp ảnh |
|---|---|---|---|
| 1 | `idle` bình thường | `<char>-idle.png` | Thở nhẹ: vai nâng-hạ chậm, tóc/lụa bay theo gió nhẹ, nhìn thẳng, chớp mắt thưa |
| 2 | `happy` vui vẻ | `<char>-happy.png` | Nụ cười mềm nở ra, đầu hơi nghiêng, mắt khép cong, gật nhẹ một cái |
| 3 | `thinking` suy nghĩ | `<char>-thinking.png` | Ngón tay đặt dưới cằm, ánh mắt hạ xuống hơi nghiêng, nghiêng đầu suy nghĩ |
| 4 | `surprised` ngạc nhiên | `<char>-surprised.png` | Mắt mở to, lông mày nhướn lên, môi hơi mở, đầu lùi nhẹ |
| 5 | `sad` buồn | `<char>-sad.png` | Cúi đầu, ánh mắt rủ xuống, mí mắt hạ, vai chùng nhẹ, thở dài khẽ |
| 6 | `encouraging` động viên | `<char>-encouraging.png` | Mỉm cười tin cậy, hơi tiến tới, gật đầu trấn an, lòng bàn tay mở hướng về người xem |
| 7 | `speaking` đang nói | `<char>-speaking.png` | Khẩu hình nói tự nhiên theo vòng lặp, gật đầu nhẹ, lông mày biểu cảm; sau này ghép TTS |
| 8 | `listening` lắng nghe | `<char>-listening.png` | Đầu nghiêng chú ý, mắt hướng về phía người nói, thỉnh thoảng gật nhỏ, chớp mắt |
| 9 | `waving` vẫy tay | `<char>-waving.png` | Tay phải giơ ngang vai, lòng bàn tay mở, vẫy qua lại thân thiện, thân người lắc nhẹ theo nhịp |

### Prompt hành động EN cho từng trạng thái

**1. idle**
> Calm idle breathing loop: shoulders rise and fall slowly, loose hair strands and ribbons drift in a gentle breeze, steady gaze toward the viewer, occasional slow blink, relaxed neutral expression exactly as in the reference image.

**2. happy**
> Soft happy expression: a gentle warm smile spreads across the face, eyes crinkle slightly, head tilts a little to one side, one small affirming nod, warm and friendly tone matching the reference smile.

**3. thinking**
> Thinking pose: fingertips rest gently under the chin, gaze drops and shifts sideways, head tilts slightly in contemplation, small thoughtful micro-movements, matching the hand-on-chin pose in the reference image.

**4. surprised**
> Surprised reaction: eyes widen, eyebrows lift, lips part slightly, head tilts back a fraction, brief stillness then a soft recovery, matching the wide-eyed expression of the reference image.

**5. sad**
> Sad expression: head lowers, gaze falls downward, eyelids droop, shoulders sink slightly, one soft quiet sigh with a faint breath of hair, subdued somber mood matching the reference image.

**6. encouraging**
> Reassuring encouraging gesture: warm confident smile, slight forward lean toward the viewer, small supportive nods, one open palm raised gently in a reassuring "you can do it" gesture, matching the warm expression of the reference image.

**7. speaking**
> Speaking loop: natural lip motion for conversational speech (mouth opens and closes in varied syllable shapes), subtle head nods, lively eyebrow movement, facing the viewer as if talking, mouth shape matching the open-lips state of the reference image; ready for later TTS/lip-sync replacement.

**8. listening**
> Attentive listening: head tilted slightly toward the speaker, focused soft gaze, occasional small nod of understanding, slow blinks, quiet responsive posture matching the attentive expression of the reference image.

**9. waving**
> Friendly wave greeting: right hand raised at shoulder height with open palm, repeated gentle side-to-side waving motion, slight body sway, warm welcoming expression matching the raised open palm in the reference image.

### Lưu ý khớp ảnh (ràng buộc chất lượng)

- Tay trong ảnh tham chiếu nào (ví dụ `waving` giơ tay phải) thì clip giữ nguyên bên tay đó; không tự đổi tay.
- Biểu cảm lông mày/miệng của trạng thái `sad` vs `happy` không được trộn lẫn; mỗi clip bám đúng một ảnh nguồn.
- `speaking` chỉ cần khẩu hình vòng lặp tự nhiên; khẩu hình chuẩn theo âm tiết (viseme) là bước TTS về sau, không yêu cầu ở vòng ảnh tĩnh.
- Hậu cảnh đồng nhất giữa 9 clip; tránh đổi sân khấu, đổi ánh sáng giữa các trạng thái.

---

## 5. Đồng bộ với hệ thống frontend hiện có

### 5.1. Quy ước tệp

| Loại | Thư mục | Mẫu tên |
|---|---|---|
| Ảnh tĩnh 3D (thay thế ảnh PNG cũ) | `frontend/src/assets/characters/` | `wang-lin-3d.png`, `li-muwan-3d.png` |
| Clip hành động | `frontend/src/assets/characters/clips/` | `wang-lin-idle.mp4`, `li-muwan-waving.mp4`, … (đúng 18 tệp, trùng tên với ảnh PNG hiện tại) |

### 5.2. Dữ liệu backend (giữ whitelist 9 trạng thái, bổ sung gesture/animation)

```json
{
  "text": "太好了！你的中文进步了很多！",
  "emotion": "happy",
  "intensity": 0.8,
  "gesture": "nod",
  "animation": "smile_loop",
  "speaking": false
}
```

- `emotion` chỉ nhận 9 giá trị whitelist; không cho LLM tự đặt tên animation lạ.
- `gesture` / `animation` map sang tệp clip tương ứng; ví dụ `gesture = "wave"` → `clips/<character>-waving.mp4`.
- Khi `speaking = true`, ưu tiên clip `speaking` và ghép audio TTS.

### 5.3. Lộ trình kỹ thuật đề xuất

1. **Vòng 1 — ảnh 3D tĩnh:** sinh ảnh toàn thân + 9 ảnh đầu vai 3D thay thế PNG cũ (dùng §2–§3).
2. **Vòng 2 — clip hành động ngắn:** image-to-video cho 18 trạng thái (dùng §4), loop 4–6 s.
3. **Vòng 3 — rig hoàn chỉnh (tùy chọn):** mô hình humanoid (Unity/VRM) hoặc Live2D có rig, gắn clip/động tác và lip-sync TTS; ảnh tĩnh không thể đồng bộ khẩu hình, nên giai đoạn này cần rig thật.

### 5.4. Checklist nghiệm thu

- [ ] 2 nhân vật nhận ra ngay so với ảnh gốc (mặt, tóc, đồ, màu).
- [ ] Đủ 9 trạng thái × 2 nhân vật, đủ 18 tệp theo đúng quy ước tên.
- [ ] Mỗi trạng thái có hành động khớp ảnh tham chiếu cùng tên (đối chiếu bảng §4).
- [ ] Không chữ, logo, watermark; không tay/dạng người biến dạng.
- [ ] Giữ whitelist 9 trạng thái; component React không phải đổi logic nếu chỉ thay đuôi tệp `.png` → `.mp4`.

---

## Phụ lục A — Văn bản đề xuất thay mục "3. Yêu cầu" trong `docs/HUONG_DAN_TRIEN_KHAI.md`

> **3. Yêu cầu**
> - Dự án frontend React dùng Vite (TypeScript/JavaScript), Node.js 20+.
> - Bộ nhân vật 3D nửa thực tế: 2 nhân vật × 9 trạng thái (`idle, happy, thinking, surprised, sad, encouraging, speaking, listening, waving`), mỗi trạng thái có clip hành động khớp ảnh tham chiếu gốc.
> - Identity nhân vật bám sát ảnh gốc: trang phục, tóc, phụ kiện, tông màu không được đổi giữa các trạng thái.
> - Hợp đồng dữ liệu backend giữ whitelist 9 trạng thái; bổ sung trường `gesture`, `animation` để chọn clip; không nhận tên animation tùy ý từ LLM.
> - Giai đoạn rig thật (Live2D/3D humanoid) cần lip-sync viseme cho trạng thái `speaking`; ảnh tĩnh và CSS hiện tại không thay thế được rig.

## Phụ lục B — Ảnh tham chiếu trong gói (đường dẫn tương đối)

```
documentation/expression-review-sheet.png              # bảng tổng 18 ô biểu cảm
frontend/src/assets/characters/concept-duo-original.png
frontend/src/assets/characters/wang-lin.png
frontend/src/assets/characters/li-muwan.png
frontend/src/assets/characters/expressions/wang-lin-{idle,happy,thinking,surprised,sad,encouraging,speaking,listening,waving}.png
frontend/src/assets/characters/expressions/li-muwan-{idle,happy,thinking,surprised,sad,encouraging,speaking,listening,waving}.png
```
