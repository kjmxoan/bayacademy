# 07 — Design system

Phong cách: **BAY Legacy Monochrome** (cập nhật ở UI-01 theo giao diện web cũ `bayacademy.com.vn`) — kết hợp nền sáng xám Apple (`#F5F5F7` / `#EAEAEC`) cho khối thông tin với đầu trang, chân trang đen tuyệt đối (`#000000`) và các khối tối (`#171717` / `#151515`) cho Hero, Dự án thực tế và dải số liệu.

Mọi giá trị màu dưới đây khai báo một lần trong `src/lib/design-tokens.ts`, `tailwind.config.ts` và `src/app/(site)/styles.css` theo 2 chế độ (`:root` mặc định cho Light và `[data-theme="dark"]` cho Dark). **Component chỉ đọc token theo theme, tuyệt đối không viết mã màu hex trực tiếp trong component.**

## Phân vùng sáng / tối

| Chế độ | Phạm vi áp dụng |
| --- | --- |
| Light (mặc định) | Trang thông tin: danh sách và chi tiết khóa học, lịch khai giảng, câu chuyện học viên, cảm nhận, bài viết, dịch vụ, trang nội dung tự do, form đăng ký |
| Dark (`data-theme="dark"`) | Đầu trang cố định (`#000000`), menu di động toàn màn hình (`#090909`), Hero / Showreel (`#171717`), khối Dự án thực tế (`ProjectFeatureGrid`), dải số liệu uy tín (`TrustStrip`, `#151515`), chân trang (`#000000`) |

## Bộ token màu 2 chế độ

### Chế độ sáng — Light (mặc định, `:root`)

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--bg` | `#F5F5F7` | Nền trang mặc định |
| `--surface` | `#EAEAEC` | Khối xen kẽ, panel, khung bài viết |
| `--card` | `#FFFFFF` | Thẻ nội dung trên nền sáng |
| `--border` | `#DCDCDE` | Viền thẻ, đường phân cách, viền ô nhập |
| `--border-strong` | `#BEBEC3` | Viền đậm khi tương tác |
| `--text` | `#1C1C1E` | Chữ chính (tiêu đề, đoạn văn) |
| `--muted` | `#626268` | Chữ phụ, chú thích, nhãn phụ |
| `--accent` | `#171717` | Nền nút chính đơn sắc (đen) |
| `--accent-on` | `#FFFFFF` | Chữ trên nút chính |
| `--accent-text` | `#1C1C1E` | Link và chữ nhấn trên nền sáng |
| `--accent-soft` | `#EAEAEC` | Nền trung tính nhạt cho nhãn nổi bật |
| `--success` / `--success-bg` | `#047857` / `#ECFDF5` | Trạng thái tốt, badge "Còn chỗ" |
| `--warning` / `--warning-bg` | `#B45309` / `#FFFBEB` | Cảnh báo, badge "Sắp đủ chỗ" |
| `--danger` / `--danger-bg` | `#B91C1C` / `#FEF2F2` | Lỗi, badge "Đã đủ chỗ" / "Đóng đăng ký" |

### Chế độ tối — Dark (`[data-theme="dark"]`)

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--bg` | `#171717` | Nền khối tối (Hero/Showreel, Dự án thực tế) |
| `--surface` | `#151515` | Khối tối xen kẽ (dải số liệu, closing CTA) |
| `--chrome` | `#000000` | Đầu trang cố định và chân trang đen |
| `--card` | `#1F1F1F` | Thẻ, panel trên khối tối |
| `--border` | `#2E2E30` | Viền thẻ, đường phân cách trên khối tối |
| `--text` | `#FFFFFF` | Chữ chính trên khối tối |
| `--muted` | `#A8A8AE` | Chữ phụ, nhãn phụ trên khối tối |
| `--accent` | `#FFFFFF` | Nền nút chính trên nền tối (trắng) |
| `--accent-on` | `#171717` | Chữ trên nút trắng |
| `--accent-text` | `#FFFFFF` | Link và chữ nhấn trên nền tối |
| `--accent-soft` | `#262629` | Nền trầm trên khối tối |

### Quy tắc màu sắc & độ tương phản
- **Đơn sắc đen/trắng cho hành động chính** (`#171717` / `#FFFFFF`); chỉ dùng màu ngữ nghĩa cho trạng thái lớp học (xanh lá, vàng, đỏ) và nhận diện kênh liên hệ (Zalo, Messenger, mạng xã hội).
- **Mọi cặp chữ/nền đều phải đạt chuẩn WCAG AA** (tối thiểu `4,5:1` cho chữ thường, `3:1` cho chữ lớn / biểu tượng giao diện). Kiểm tra tự động bằng unit test theo **AC-A11Y-01**.
- **Không hard-code mã màu trong component**: component dùng biến CSS/class token (`bg-surface`, `text-text`, v.v.) để tự thích nghi khi đặt trong vùng Light hoặc `data-theme="dark"`.

## Chữ
- **Menu đầu trang**: `Oswald` (tự host qua `next/font/local` với tập ký tự `latin` và `vietnamese`), in hoa, `letter-spacing: 1px`.
- **Nội dung trang**: `"SF Pro Display", "SF Pro Icons", "Helvetica Neue", Helvetica, Arial, sans-serif`, dòng `1.5`.
- **Tiêu đề chính (`h1` / `.legacy-h1`)**: `clamp(2.8rem, 6vw, 6rem)`, `line-height: 1.04`, `letter-spacing: -0.055em` (thu gọn tại điểm ngắt `1024px` và `520px`).
- **Nhãn nhỏ (eyebrow / `.legacy-eyebrow`)**: `0.72rem`, in hoa, `letter-spacing: 0.17em`, `font-weight: 700`.
- **Bài viết dài**: nền `--surface`, độ rộng tối đa 72 ký tự/dòng.

## Khoảng cách, bo góc, điểm ngắt, lưới
- Bội số 4px. Bo góc nút `3px` (`rounded-btn`), bo góc thẻ `3px` (`rounded-card`), chip `999px`.
- Điểm ngắt chính: `1024px` (chuyển header desktop/mobile & cỡ chữ tiêu đề) và `520px` (di động nhỏ).
- Lưới 12 cột desktop (container tối đa 1200px, riêng đầu trang tối đa 1400px), lề 16px mobile.

## Khung trang & Component chuẩn (UI-01)
- **Đầu trang cố định (`SiteHeader`)**: nền đen `#000000`, cao `72px`, logo trắng cao `46px` (mặc định `/legacy/logo-white.png` khi chưa tải logo riêng), các mục menu động từ CMS `navigation.header` hiển thị bằng `Oswald` in hoa kèm dropdown đen nhiều cấp. Ô tìm kiếm dạng pill tạm ẩn qua cờ `ENABLE_HEADER_SEARCH = false` (bật lại ở UI-05); nút Đăng nhập / Tài khoản (ACC-01) và chuyển ngôn ngữ VN/EN (I18N-01) chưa hiển thị.
- **Menu di động (`MobileNavDrawer`)**: kích hoạt dưới `1024px` bằng nút 3 gạch, mở lớp phủ toàn màn hình nền đen `#090909` qua React Portal, khóa cuộn nền, giữ focus trap bằng bàn phím và đóng bằng nút đóng hoặc phím `Escape`.
- **Chân trang đen (`SiteFooter`)**: nền đen `#000000` kèm đường chỉ đỉnh cam mảnh; khối thương hiệu (logo trắng, tên công ty, dòng `<Tên web> / Get Ready To Fly`, bảng ĐKKD thu gọn trên di động), các cột menu hỗ trợ động từ CMS, khối Liên hệ (địa chỉ, điện thoại định dạng `0919 789 683`, email, Zalo), khối Vị trí (bản đồ Google Maps cao `200px`, tự ẩn nếu trống), dải biểu tượng mạng xã hội màu, logo **Đã thông báo Bộ Công Thương** (chỉ hiện khi cấu hình `moitNoticeUrl` HTTPS hợp lệ, mở tab mới `rel="noopener noreferrer"`) và dòng bản quyền `©`.
- **Nút liên hệ nổi (`FloatingContacts`)**: 2 nút tròn nền trắng cố định góc phải dưới gồm **Messenger** (chỉ hiện khi cấu hình `messengerUrl` hợp lệ từ `https://m.me/...` hoặc `https://www.messenger.com/...`) và **Zalo** (dùng `zaloUrl`). Bỏ nút gọi điện và Facebook nổi.
- **Cơ bản**: Button (đen/trắng đơn sắc bo `3px`, hỗ trợ mũi tên `↗` qua prop `arrow`) · Badge trạng thái lớp thống nhất (Còn chỗ = xanh lá, Sắp đầy = vàng, Đóng đăng ký / Đã đủ chỗ = đỏ, Tạm hoãn / Đăng ký sớm) · Price (định dạng tiền không rơi `₫`) · SectionHeader · Form field có nhãn, gợi ý, lỗi.
- **Thẻ nội dung & Video**: CourseCard · ClassCard · PostCard · TestimonialCard · HorizontalCarousel (Hot Trend) · VideoCard (façade click-to-play theo `BR-VID-02`) · StoryCard · ProjectFeatureGrid (`data-theme="dark"`) · TrustStrip (`data-theme="dark"`).

## Quy tắc UI
- Mobile trước: kiểm thử chuẩn tại `375px` / `390px`, `768px`, `1024px`, `1280px` và `1440px`, không tràn ngang, vùng bấm tối thiểu `44×44px`.
- Mọi danh sách có trạng thái rỗng, đang tải, lỗi.
- Hero / Showreel: ảnh poster tải trước, video nhúng không tự phát trên mạng chậm, tôn trọng `prefers-reduced-motion` (`BR-VID-02`).
- Ảnh luôn có `alt`. Biểu tượng kèm nhãn chữ hoặc `aria-label`.
