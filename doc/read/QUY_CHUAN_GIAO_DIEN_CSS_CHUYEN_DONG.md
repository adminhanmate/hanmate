# Quy chuẩn giao diện CSS và chuyển động — HanMate

Tài liệu này là chuẩn thiết kế và triển khai giao diện cho website học tiếng Trung HanMate. Hãy đọc trước khi sửa UI/CSS; khi mở rộng trang hoặc thêm component, giữ nguyên hệ thống theme và motion đã định nghĩa bên dưới.

## 1. Thông tin dự án

- **Tên:** HanMate — Cùng nhau học tiếng Trung.
- **Mục tiêu:** Website học tiếng Trung theo lộ trình HSK; hỗ trợ học bài, từ vựng/ngữ pháp, bài thi, tài liệu và theo dõi học tập.
- **Người dùng:** Người học (`USER`), giáo viên (`TEACHER`) và quản trị viên (`ADMIN`).
- **Nền tảng:** Web responsive, ưu tiên desktop nhưng hỗ trợ tablet và điện thoại.
- **Công nghệ UI:** React 19, Vite, React Router, CSS thuần theo component/tính năng, `lucide-react`, `react-i18next` và theme sáng/tối tùy chỉnh.
- **Ngôn ngữ:** Tiếng Việt và tiếng Trung; giao diện có hỗ trợ dịch qua i18next.
- **Phong cách:** Thân thiện, hiện đại, dễ tập trung học; xanh dương làm màu hành động, bề mặt sáng/tối rõ ràng, chuyển động tiết chế.
- **Đối tượng:** Các trang đang có gồm landing, xác thực, dashboard theo vai trò, quản lý/xem khóa học, bài học, tài liệu, bài thi và bảo mật tài khoản.

## 2. Luồng nạp giao diện và nơi đặt CSS

Entrypoint Vite hiện được khai báo tại `frontend/index.html` và nạp `frontend/src/app/main.jsx`. Đây là luồng ứng dụng chính; không nhầm với `frontend/src/main.jsx` và `frontend/src/App.jsx` là scaffold Vite cũ.

- `frontend/src/styles/index.css` nạp CSS nền và CSS dùng chung.
- `frontend/src/styles/base.css` sở hữu token, reset, typography, theme và quy tắc truy cập chung.
- `frontend/src/styles/main.css` sở hữu bố cục/component CSS dùng chung và motion layer.
- CSS riêng trang/tính năng đặt cạnh component, ví dụ `pages/landing/Landing.css`.
- Theme được đặt trên `<html data-theme="light|dark">`; token theme nằm trong `base.css`. Không thêm bảng màu theme độc lập trong từng trang.
- Giữ selector theo phạm vi component. Tránh sửa scaffold CSS không được entrypoint chính sử dụng.

## 3. Nguyên tắc thiết kế

1. Ưu tiên nhiệm vụ học tập và thao tác chính của từng vai trò; phân cấp tiêu đề, nội dung, hành động rõ ràng.
2. Tái sử dụng token màu, radius, khoảng cách và thời lượng chuyển động. Không thêm magic number lặp lại nếu token phù hợp.
3. Giữ nguyên theme sáng/tối và kiểm tra cả hai khi đổi màu, viền, bóng hoặc focus.
4. Chuyển động giúp người dùng nhận ra tương tác/trạng thái; không làm chậm đọc, nhập liệu, điều hướng hay nộp biểu mẫu.
5. Không tạo nút hoặc link giả. Loading, empty, error, success và disabled phải đúng với trạng thái nghiệp vụ hiện có.
6. Nội dung Hán tự cần font fallback hỗ trợ tiếng Trung; nội dung tiếng Việt có dấu phải hiển thị đúng.

## 4. Token giao diện

### Màu sắc và theme

Dùng các token đã có trong `base.css`, bao gồm:

| Token | Ý nghĩa |
|---|---|
| `--background-color` | Nền toàn trang |
| `--body-color`, `--surface`, `--card-color`, `--surface-2` | Bề mặt, thẻ và vùng phụ |
| `--text-color`, `--text-muted`, `--text-subtle` | Nội dung chính và phân cấp phụ |
| `--border-color`, `--border-strong` | Viền thường và viền nhấn |
| `--primary`, `--primary-rgb`, `--primary-strong`, `--primary-soft` | Hành động, focus và vùng nhấn |
| `--success*`, `--danger*`, `--teacher*` | Trạng thái và phân biệt vai trò |
| `--shadow-color` | Bóng thích ứng theo theme |

Theme tối là nền xanh than, chữ sáng và primary xanh nhạt; theme sáng là nền xanh xám rất nhạt, bề mặt trắng và primary xanh dương. Nếu thêm token mới, định nghĩa giá trị cho cả `[data-theme='light']` và `[data-theme='dark']` khi token có ý nghĩa theo theme.

### Typography và kích thước

- Font nội dung và heading dùng system UI, Segoe UI, Microsoft YaHei UI và Arial làm fallback để tiếng Việt/Hán tự hiển thị ổn định. Heading kế thừa stack này; component admin không khai báo font riêng nếu không có yêu cầu thiết kế.
- `html` đặt cỡ cơ sở 62.5%, các kích thước CSS hiện dùng rem. Duy trì quy ước này khi chỉnh cỡ chữ.
- Nội dung dài cần line-height thoáng, giới hạn độ rộng đọc ở mức hợp lý.
- Dùng token radius hiện có: `--radius-sm`, `--radius-md`, `--radius-lg`.
- Dùng thang spacing theo bội số 4/8px khi thêm layout mới.
- Vùng bấm cảm ứng nên cao/rộng tối thiểu khoảng 44px nếu phù hợp với bố cục.

## 5. Responsive

Thiết kế mobile-first hoặc bảo đảm layout desktop co lại có chủ đích. Kiểm tra ít nhất ở 360px, 768px, 1024px và 1440px.

- Không để trang tràn ngang; nếu bảng cần cuộn ngang, bọc riêng bảng và giữ cách nhận biết vùng cuộn.
- Dashboard/sidebar/header phải giữ được điều hướng trên điện thoại, không che nội dung hoặc nút thao tác.
- Toolbar và nhóm nút được phép xuống dòng; trường nhập không tràn khỏi viewport.
- Kiểm tra nhãn dài, tên người dùng dài, dữ liệu trống, Hán tự, lỗi biểu mẫu và bản dịch dài.
- Dùng breakpoint có chủ đích; tránh thêm breakpoint trùng lặp hoặc chỉ sửa để khớp một kích thước cụ thể.

## 6. Component và trạng thái tương tác

### Nút, link và điều hướng

- Dùng `<button>` cho hành động và `<a>`/Link cho điều hướng.
- Giữ phân biệt primary, secondary/ghost, destructive; icon button phải có tên truy cập.
- Có trạng thái hover (thiết bị có hover), `:focus-visible`, active, disabled và loading khi nghiệp vụ cần.
- Focus ring chung dùng primary; không xóa outline nếu chưa có chỉ báo thay thế tương đương.

### Form

- Trường nhập phải có label nhìn thấy được; placeholder không thay label.
- Lỗi đặt gần trường, liên kết bằng `aria-describedby`/`aria-invalid` nếu component hỗ trợ.
- Focus cần hiển thị bằng outline và/hoặc halo; không đổi kích thước khiến form nhảy.
- Giữ dữ liệu đã nhập khi có lỗi; chỉ hiển thị thành công sau khi hành động hoàn tất.

### Thẻ, bảng và dialog

- Chỉ dùng thẻ khi cần gom nhóm hoặc nhấn nội dung; tránh bọc mọi đoạn trong card.
- Hover thẻ chỉ áp dụng khi phù hợp, không ngụ ý thẻ không tương tác là link.
- Dialog/modal cần đóng hợp lý, tiêu điểm rõ và nội dung không bị cắt ở màn hình thấp.
- Tooltip không phải nơi duy nhất chứa thông tin thiết yếu.

### Trạng thái dữ liệu

- **Loading dữ liệu:** dùng component `DataLoader` và vòng chấm quay `.loader` dùng chung thay cho dòng chữ “Đang tải...”; giữ nhãn dịch trong vùng `.sr-only` với `role="status"`, `aria-live="polite"` và `aria-busy="true"`. Giữ kích thước vùng tải để tránh layout shift. Nút thao tác đang gửi có thể dùng loader nhỏ và nhãn truy cập tương ứng.
- **Empty:** nói rõ hiện chưa có dữ liệu và hướng dẫn bước tiếp theo nếu có.
- **Error:** mô tả dễ hiểu, giữ dữ liệu người dùng và có thử lại khi phù hợp.
- **Success:** xác nhận sau khi server/thao tác trả thành công.
- **Disabled:** ngăn gửi lặp khi đang xử lý; nêu lý do nếu không hiển nhiên.

## 7. Chuẩn chuyển động HanMate

Các token đang dùng trong `base.css`:

| Token | Giá trị | Dùng cho |
|---|---:|---|
| `--motion-fast` | 150ms | Focus, màu và phản hồi điều khiển |
| `--motion-normal` | 220ms | Hover/focus thẻ, nút và điều hướng |
| `--motion-slow` | 320ms | Chuyển đổi lớn nếu trang thực sự cần |
| `--ease-standard` | `cubic-bezier(.2, .75, .25, 1)` | Tương tác thông thường |
| `--ease-enter` | `cubic-bezier(.16, 1, .3, 1)` | Nội dung xuất hiện |

### Hiệu ứng được khuyến nghị

- Nút/link trên thiết bị con trỏ: nâng nhẹ 1–2px khi hover, scale rất nhẹ khi nhấn; không làm đổi layout.
- Điều hướng, theme và ngôn ngữ: chuyển màu/viền mượt, dịch nhẹ tối đa 2px.
- Card có tính tương tác: thay viền/bóng và nâng nhẹ tối đa 4–6px; không phóng lớn gây xô lệch lưới.
- Form và khối tiêu đề: xuất hiện một lần bằng opacity + translate khoảng 8–12px, thời gian khoảng 260–420ms.
- Modal: fade và scale rất nhẹ; thời lượng khoảng 260ms.
- Trạng thái tải dữ liệu và khôi phục phiên dùng chung `.loader`: khung `30×30px` chứa vòng 8 chấm màu xanh ngọc, tâm đặt tuyệt đối bằng pseudo-element, bán kính quỹ đạo `11px`, xoay đủ vòng trong `1s` với `steps(8)` và lặp khi chờ server. Dùng tọa độ pixel trực tiếp cho các `box-shadow` để không phụ thuộc phép nhân trong `calc()`; khung loader là block để nhận `transform` và được căn đúng tâm vùng chứa. Biến thể trong nút là khung `18×18px`, bán kính quỹ đạo `5px`. Nút làm mới thay icon bằng loader ngay tại vị trí icon và giữ nguyên nhãn để trạng thái không làm xô lệch nội dung; dữ liệu đã tải vẫn giữ nguyên trong lúc làm mới. Đây là ngoại lệ có chủ đích cho `prefers-reduced-motion: reduce`: chỉ báo tải vẫn xoay để thể hiện trạng thái đang chờ; các chuyển động khác tiếp tục tuân thủ cài đặt này.
- Landing đã có reveal khi cuộn và hình minh họa trôi nhẹ; không thêm animation nền liên tục khác.
- Chỉ dùng `transform` và `opacity` cho animation; màu/viền/bóng chỉ transition khi cần.
- Chỉ bật nâng card khi `(hover: hover) and (pointer: fine)` để không gây trạng thái hover dính trên cảm ứng.

### Chuyển động biểu đồ theo dữ liệu

- Mỗi vùng biểu đồ gắn class `.chart-motion`. Chỉ thêm `.is-ready` sau khi dữ liệu đã render và chờ hai animation frame để trình duyệt ghi nhận trạng thái đầu; nhờ vậy hiệu ứng chạy lại ổn định mỗi lần mở trang/khối, không chạy lặp vô hạn.
- Donut dùng cùng nhịp với biểu đồ thanh: mỗi cung màu tăng nhẹ từ `0` đến đúng tỷ lệ dữ liệu trong `680ms`, với độ trễ ban đầu `220ms` và giãn cách `100ms` giữa các phân đoạn. Không dùng vệt sáng chạy vòng, bóng phát sáng hoặc quét thêm một vòng riêng.
- Biểu đồ thanh bắt đầu từ `0%` rồi tăng đến chiều dài đúng theo giá trị dữ liệu (`680ms`, trễ tăng `100ms` giữa các thanh). Biểu đồ khác phải đi từ trạng thái trung tính về đúng hình học/tỷ lệ tính từ dữ liệu; không tạo giá trị giả để làm animation.
- HanMate hiện dùng SVG/CSS thuần: áp dụng hiệu ứng cho `.chart-motion .admin-donut`, `.admin-donut-segment` và `.admin-chart-fill`. Donut và thanh dùng cùng thời lượng, easing và nhịp trễ. Nếu một trang dùng Recharts, `.chart-motion .recharts-surface` có thể dùng hiệu ứng fade/translate/scale `560ms`.

```css
.chart-motion .recharts-surface,
.chart-motion .chart-surface {
  animation: chart-motion-enter 560ms cubic-bezier(.16, 1, .3, 1) both;
  transform-origin: center;
}

@keyframes chart-motion-enter {
  from { opacity: 0; transform: translateY(8px) scale(.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .chart-motion .recharts-surface,
  .chart-motion .chart-surface {
    animation: none;
  }
}
```

### Reduced motion

- Tôn trọng `prefers-reduced-motion: reduce`; lớp chuyển động dùng chung phải dừng hoặc rút xuống mức gần như tức thời. Riêng biểu đồ quản trị giữ hiệu ứng dữ liệu một lần khi mở trang theo yêu cầu sản phẩm, với thời lượng hữu hạn; không lặp vô hạn.
- Khi tắt animation, CSS phải hiển thị ngay biểu đồ ở trạng thái cuối theo dữ liệu (đặc biệt `stroke-dasharray` của donut và `width` của thanh).
- Nội dung không được phụ thuộc animation mới hiển thị hoặc mới có thể hiểu.
- Tránh parallax, nhấp nháy, chuyển động vô hạn gây xao nhãng, zoom lớn và animation layout (`width`, `height`, `top`, `left`).
- Không dùng transition dài khiến click, chuyển trang hoặc phản hồi form có cảm giác trễ.

## 8. Header, cuộn và khôi phục trang

### Header luôn ở vị trí dễ truy cập

- Header công khai (`.landing-header`) cố định ở mép trên viewport (`position: fixed`) và luôn hiện khi cuộn; không ẩn theo hướng cuộn.
- Header dashboard (`.dashboard-topbar`) và header admin (`.admin-header`) ghim ở đầu viewport bằng `position: sticky; top: 0`, có nền thích hợp và z-index cao hơn nội dung. Trên mobile, thanh điều hướng dashboard đang thay header phải tiếp tục ghim ở đầu.
- Header bảo mật kế thừa hành vi sticky của dashboard. Header trong modal xác thực chỉ sticky trong vùng cuộn của modal.
- Sticky phụ thuộc vào ancestor cuộn. Tránh `overflow-x: hidden` trên `html`, `body` hoặc layout chứa sticky vì nó có thể tạo scroll container mới; dùng `overflow-x: clip` để cắt tràn ngang mà không đổi vùng cuộn dọc.
- Nếu dùng `position: fixed`, phải chừa khoảng tương ứng cho nội dung phía dưới để header không che tiêu đề hoặc điều khiển đầu trang.

### Thanh cuộn ổn định trên mọi route

- Đặt chính sách cuộn tại stylesheet nền toàn cục (`base.css`), không giới hạn theo từng trang:

```css
html {
  overflow-x: clip;
  overflow-y: scroll;
  scrollbar-gutter: stable;
}
```

- Duy trì vùng thanh cuộn dọc để khi route hoặc nội dung đổi chiều cao, vùng hiển thị không co giãn ngang. Các bảng, menu và dialog có thể có vùng cuộn riêng khi cần; không thay đổi chính sách cuộn gốc của trang.

### Giữ đúng nội dung đang xem sau khi tải lại

- Path và query string là nguồn lưu trạng thái điều hướng cần khôi phục; không chỉ giữ tab/trang con trong `useState` nếu người dùng cần quay lại sau reload.
- Admin lưu mục đang chọn bằng `?section=overview|users|courses|preview`; tab người dùng admin lưu thêm `&tab=all|online|offline|user|teacher|locked`. Dashboard người học lưu tab đang xem bằng `?tab=exam` (tab bài học là mặc định, có thể bỏ query).
- Khi thêm tab nội bộ có thể đánh dấu, lọc hoặc mở nội dung con, đưa trạng thái cần khôi phục vào URL hoặc một cơ chế lưu phiên phù hợp. Chuyển mục không được điều hướng về `/` ngoài hành động có chủ ý.
- Sau browser reload, giữ route hiện tại; chỉ `/` mới chạy chuyển hướng trang chủ theo vai trò. URL cần hoạt động khi mở trực tiếp và khi refresh.

### Tải lại dữ liệu, giữ khung giao diện

- Khi khởi động ứng dụng, dữ liệu nghiệp vụ phải được lấy lại từ server. API không dùng cache trình duyệt (`Cache-Control: no-store`); không lưu access token hoặc dữ liệu nhạy cảm để dựng màn hình offline.
- Có thể dùng snapshot nhận diện không nhạy cảm trong `sessionStorage` để dựng nhanh khung trang trong lúc refresh cookie được server xác nhận. Snapshot chỉ giúp hiển thị shell; không cấp quyền truy cập API. Các request bảo vệ phải chờ access token mới.
- HTML entry phải được kiểm tra phiên bản mới mỗi lần tải. Bundle JS/CSS có tên fingerprint/hash có thể cache dài hạn với `immutable`, do tên file đổi theo nội dung. Nhờ đó deploy mới nhận bundle mới, còn reload thường dùng lại tài nguyên đã cache.
- Browser reload vẫn khởi động lại document và React; mục tiêu là không tải lại bundle đã cache, không che toàn trang bằng loader khi có snapshot, đồng thời luôn lấy dữ liệu mới từ server.

## 9. Accessibility

- Điều hướng chính dùng được bằng bàn phím; thứ tự Tab hợp lý và focus dễ nhìn.
- Dùng HTML semantic, heading đúng thứ bậc, label cho form và tên truy cập cho icon button.
- Icon trang trí cần được ẩn với trình đọc màn hình; icon mang ý nghĩa cần nhãn thay thế.
- Không truyền đạt trạng thái chỉ bằng màu sắc, âm thanh, vị trí hoặc chuyển động.
- Giữ zoom trình duyệt và nội dung dài không làm mất chức năng.
- Kiểm tra độ tương phản ở cả theme sáng và tối.

## 10. Hiệu năng và bảo trì CSS

- Không thêm dependency chỉ để làm transition/animation nhỏ.
- Tránh selector toàn cục quá rộng, `!important` mới, style inline lặp lại và override khó truy vết.
- Không dùng `will-change` thường trực; chỉ cân nhắc sau khi thấy vấn đề hiệu năng thực tế.
- Không animate thuộc tính gây reflow; tránh blur lớn hoặc bóng nặng trên nhiều phần tử cùng lúc.
- Tách trang theo route bằng `React.lazy`/dynamic import và dùng fallback nhỏ; tải module của route khi mở thay vì parse mọi trang trong entry bundle.
- Tránh gọi API hai lần khi khởi tạo một trang. Debounce chỉ thao tác tìm kiếm có thay đổi thật; polling bỏ qua tab nền và cập nhật dữ liệu âm thầm để không tháo/renders lại toàn bộ bảng.
- Tính trạng thái/đếm dữ liệu một lần cho mỗi phần tử trong render thay vì lặp lại filter/check ở nhiều cột.
- GPU phù hợp với compositing `transform`/`opacity`; không ép mọi card/component thành layer bằng `translateZ(0)` hoặc `will-change`. Fetch, React reconciliation và phép tính dữ liệu vẫn thuộc CPU/server; ưu tiên giảm module ban đầu, request trùng và render vô ích.
- Đặt token chung ở `base.css`, component dùng chung ở `main.css`, style riêng cạnh tính năng.
- Không thêm một hệ token thứ hai khác với token theme trong `base.css`.

## 11. Quy trình thay đổi UI

1. Xác định route, vai trò và component đang sở hữu UI cần sửa.
2. Kiểm tra stylesheet được nạp từ entrypoint `frontend/src/app/main.jsx`; không sửa nhầm scaffold Vite cũ.
3. Dùng token theme hiện có; nếu bổ sung token, cân nhắc cả sáng và tối.
4. Hoàn thiện layout và trạng thái dữ liệu trước khi thêm hiệu ứng.
5. Thêm motion ngắn, dùng `transform`/`opacity`, có reduced-motion fallback.
6. Kiểm tra bàn phím, focus, thiết bị cảm ứng và các viewport ở mục 5.
7. Tóm tắt file đã đổi, hành vi nhìn thấy được và hạng mục còn thiếu; không mô tả nội dung giả như tính năng thật.

## 12. Checklist hoàn thành

- [ ] Sửa đúng route/component và stylesheet thuộc entrypoint ứng dụng chính.
- [ ] Dùng chung token theme, radius và motion; theme sáng/tối không bị lệch.
- [ ] Giao diện dùng được ở 360px, 768px, 1024px và 1440px.
- [ ] Không có tràn ngang ngoài vùng cuộn có chủ đích; gutter thanh cuộn ổn định khi đổi nội dung.
- [ ] Header công khai, dashboard và admin giữ vị trí khi cuộn; sticky không bị ancestor overflow phá vỡ.
- [ ] Route/tab cần khôi phục được lưu trong URL; refresh giữ đúng nội dung đang xem.
- [ ] API luôn lấy dữ liệu mới; HTML được revalidate và bundle fingerprint có cache dài hạn.
- [ ] Nút, link và form có hover/focus/active/disabled/loading phù hợp.
- [ ] Loading, empty, error và success được thể hiện đúng nghiệp vụ liên quan.
- [ ] Focus bàn phím nhìn rõ; thao tác chính không phụ thuộc hover.
- [ ] Hiệu ứng ngắn, không chặn thao tác và tôn trọng reduced motion.
- [ ] Không thêm chuyển động vô hạn hoặc animation gây layout shift.
- [ ] Nội dung tiếng Việt/Hán tự và theme sáng/tối hiển thị ổn định.
- [ ] Không thêm dependency hoặc override CSS không cần thiết.

## 13. Prompt bắt đầu một hạng mục giao diện

```text
Đọc QUY_CHUAN_GIAO_DIEN_CSS_CHUYEN_DONG.md và kiểm tra entrypoint frontend/src/app/main.jsx trước khi sửa giao diện.

Hạng mục:
- Route/vai trò:
- Mục tiêu người dùng:
- Trạng thái dữ liệu cần có:
- Tham chiếu/điều kiện đặc biệt:

Dùng token và theme hiện có của HanMate. Hoàn thiện responsive, accessibility, trạng thái tương tác và reduced motion. Chỉ thêm hiệu ứng ngắn phục vụ phản hồi hoặc làm rõ thay đổi trạng thái. Cuối cùng nêu file đã sửa và phần còn thiếu.
```

## 14. Header điều hướng cho User và Teacher

- Trang User và Teacher dùng chung một header ngang sticky, tham khảo kích thước, khoảng cách và trạng thái active của header Admin.
- Đưa thương hiệu, menu theo vai trò và liên kết hồ sơ lên header; không giữ sidebar dọc trên desktop.
- Header và nội dung chính căn theo cùng `--main-width`, dùng token theme chung và không tạo thanh cuộn ngang toàn trang.
- Trên màn hình nhỏ, menu chuyển thành hàng cuộn ngang bên trong header; nút hồ sơ vẫn nhìn thấy và thao tác được.
- Giữ nguyên URL/tab, trạng thái active, nhãn dịch và icon của từng mục điều hướng.
- Header nằm sticky ở viewport, không bị cuộn cùng nội dung và không làm mất vị trí thanh cuộn khi điều hướng.
- Header sticky phải bắt đầu sát mép trên viewport; không đặt padding hoặc margin phía trên trong ancestor khiến header trượt vài pixel trước khi dừng.
- Cụm đầu header hiển thị tên tài khoản và avatar, đồng thời dẫn tới trang bảo mật tài khoản; nếu chưa có ảnh thì dùng chữ cái đầu làm fallback, không hiển thị tên sản phẩm thay cho tài khoản hoặc giữ thêm nút bảo mật trùng lặp.
- Ảnh Google là avatar mặc định khi có; người dùng có thể thay ảnh trong Cài đặt tài khoản. Ảnh tải lên cần được crop/thu nhỏ và lưu thành object trong Cloudflare R2; D1 chỉ lưu object key. API trả URL ảnh cùng phiên bản để tránh URL cũ sau khi thay ảnh.
