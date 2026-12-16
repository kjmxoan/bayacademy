# 07 — Design system

Phong cách: **Tech-Aviation Hybrid** — kết hợp nền sáng mặc định cho nội dung thông tin (dễ đọc khóa học, lịch khai giảng, bài viết, biểu mẫu) với các khối tối (`data-theme="dark"`) tạo chiều sâu điện ảnh cho nội dung hình ảnh và điểm nhấn chuyển đổi.

Mọi giá trị màu dưới đây khai báo một lần trong `tailwind.config.ts` / CSS variables theo 2 chế độ (`:root` mặc định cho Light và `[data-theme="dark"]` cho Dark). **Component chỉ đọc token theo theme, tuyệt đối không viết mã màu trực tiếp trong component.**

## Phân vùng sáng / tối

| Chế độ | Phạm vi áp dụng |
| --- | --- |
| Light (mặc định) | Trang thông tin: danh sách và chi tiết khóa học, lịch khai giảng, câu chuyện học viên, cảm nhận, bài viết, dịch vụ, trang nội dung tự do, form đăng ký |
| Dark (`data-theme="dark"`) | Hero / Showreel, khối Dự án thực tế (`ProjectFeatureGrid`), dải số liệu uy tín (`TrustStrip`), dải kêu gọi hành động (CTA band), Footer |

## Bộ token màu 2 chế độ

### Chế độ sáng — Light (mặc định, `:root`)

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--bg` | `#FFFFFF` | Nền trang mặc định |
| `--surface` | `#F6F7F9` | Thẻ, panel, khung bài viết, khối phụ |
| `--border` | `#E3E6EC` | Viền thẻ, đường phân cách, viền ô nhập |
| `--text` | `#0F1B2D` | Chữ chính (tiêu đề, đoạn văn) |
| `--muted` | `#5B6475` | Chữ phụ, chú thích, nhãn phụ |
| `--accent` | `#FF5520` | Nền nút CTA chính duy nhất (màu cam) |
| `--accent-on` | `#0B0D11` | **Chữ trên nút cam** (chữ trắng trên nền `#FF5520` chỉ đạt ~3,2:1, không đạt AA) |
| `--accent-text` | `#C73E0E` | Link và chữ nhấn trên nền sáng |
| `--accent-soft` | `#FFF1EB` | Nền cam nhạt cho badge "Tạm hoãn" (tương phản AA với `--accent-text`) |
| `--success` / `--success-bg` | `#047857` / `#ECFDF5` | Trạng thái tốt, badge "Còn chỗ" |
| `--warning` / `--warning-bg` | `#B45309` / `#FFFBEB` | Cảnh báo, badge "Sắp đủ chỗ" |
| `--danger` / `--danger-bg` | `#B91C1C` / `#FEF2F2` | Lỗi, badge "Đã đủ chỗ" / "Đóng đăng ký" |

### Chế độ tối — Dark (`[data-theme="dark"]`)

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--bg` | `#0E1622` | Nền khối tối (Hero/Showreel, Dự án thực tế, dải số liệu, CTA band, Footer) |
| `--surface` | `#172233` | Thẻ, panel trên khối tối |
| `--border` | `#26344A` | Viền thẻ, đường phân cách trên khối tối |
| `--text` | `#F5F6F8` | Chữ chính trên khối tối |
| `--muted` | `#A3ADBF` | Chữ phụ, nhãn phụ trên khối tối |
| `--accent` | `#FF5520` | Nền nút CTA chính (chữ trên nút vẫn dùng `--accent-on`: `#0B0D11`) |
| `--accent-text` | `#FF8A5C` | Link và chữ nhấn trên nền tối |
| `--accent-soft` | `#2B1B17` | Nền cam trầm cho badge "Tạm hoãn" trên nền tối |

### Quy tắc màu sắc & độ tương phản
- **Một màu nhấn duy nhất (cam)** dành cho CTA chính; không pha thêm màu nhấn thứ hai làm nhiễu phân cấp hành động.
- **Không dùng `#FF5520` làm màu chữ trên nền sáng.** Luôn dùng `--accent-text` (`#C73E0E` trên Light, `#FF8A5C` trên Dark) cho link và chữ nhấn.
- **Mọi cặp chữ/nền đều phải đạt chuẩn WCAG AA** (tối thiểu `4,5:1` cho chữ thường, `3:1` cho chữ lớn / biểu tượng giao diện). Kiểm tra tự động bằng unit test theo **AC-A11Y-01**.
- **Không hard-code mã màu trong component**: component dùng biến CSS/class token (`bg-[var(--surface)]`, `text-[var(--text)]`, v.v.) để tự thích nghi khi đặt trong vùng Light hoặc `data-theme="dark"`.

## Chữ
- Font: Be Vietnam Pro (hỗ trợ tiếng Việt tốt), tự host qua `next/font`.
- Thang: 12 · 14 · 16 (body) · 18 · 20 · 24 · 32 · 40 · 56 (hero). Dòng 1,5 cho body.
- Bài viết dài: nền `--surface`, độ rộng tối đa 72 ký tự/dòng.

## Khoảng cách, bo góc, lưới
- Bội số 4px. Bo góc thẻ 12px, nút 10px, chip 999px.
- Lưới 12 cột desktop (max 1200px), 4 cột mobile, lề 16px mobile.

## Component chuẩn
- **Cơ bản**: Button (primary cam `--accent` / `--accent-on`, secondary viền, ghost) · Badge trạng thái lớp thống nhất (Còn chỗ = xanh lá `--success`/`--success-bg`, Sắp đầy = vàng `--warning`/`--warning-bg`, Đóng đăng ký / Đã đủ chỗ = đỏ `--danger`/`--danger-bg`, Tạm hoãn = cam `--accent-text`/`--accent-soft`, Đăng ký sớm = cam viền `border-accent/45 bg-bg text-accent-text`) · Price (định dạng tiền không rơi `₫`) · SectionHeader · Form field có nhãn, gợi ý, lỗi · Sticky CTA mobile ("Chọn lớp"/"Đăng ký sớm") · Nút liên hệ nhanh thu gọn 1 nút tròn trên máy tính / thanh đáy trên di động.
- **Thẻ nội dung**: CourseCard · ClassCard · ProductCard (GĐ2) · PostCard · TestimonialCard · Carousel vuốt ngang (Hot Trend).
- **Video, Dự án & Niềm tin**:
  - **`VideoCard`**: hiển thị ảnh `poster` (từ `media`, có `alt`) + nút phát đạt chuẩn truy cập + nhãn thời lượng (`durationSec`). Áp dụng façade click-to-play (chỉ nạp `<iframe>` YouTube/Vimeo khi người dùng bấm phát theo `BR-VID-02`).
  - **`StoryCard`**: thể hiện hành trình **"khóa đã học → job đã làm"** của học viên (ảnh/tên học viên, nhãn khóa đã học, kết quả/job thực tế đạt được, kèm `VideoCard` hoặc ảnh sản phẩm nếu có).
  - **`ProjectFeatureGrid`**: bố cục nổi bật **1 lớn + 2 nhỏ** (desktop: 1 dự án tiêu điểm lớn + 2 dự án phụ xếp gọn; mobile: xếp dọc dễ thao tác) đặt trên khối `data-theme="dark"`.
  - **`TrustStrip`**: dải số liệu uy tín đặt trên khối `data-theme="dark"`, đọc động danh sách `{nhãn, số}` từ `site-settings.trustStats` (bổ sung ở E3-06), **không hard-code** số liệu trong code giao diện.

## Quy tắc UI
- Mobile trước: thiết kế 375px rồi mới mở rộng.
- Mọi danh sách có trạng thái rỗng, đang tải, lỗi.
- Hero / Showreel: ảnh poster tải trước, video nhúng không tự phát trên mạng chậm, tôn trọng `prefers-reduced-motion` (`BR-VID-02`).
- Thẻ trong Hot Trend cùng kích thước, có nhãn loại (Khóa học / Bài viết / Dự án / Thiết bị).
- Ảnh luôn có `alt`. Biểu tượng kèm nhãn chữ hoặc `aria-label`.
