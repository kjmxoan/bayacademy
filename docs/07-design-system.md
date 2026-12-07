# 07 — Design system

Phong cách: Cinematic Dark Mode, điểm nhấn cam hàng không. Mọi giá trị dưới đây khai báo một lần trong `tailwind.config.ts` / CSS variables; component không dùng mã màu trực tiếp.

## Màu

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--bg` | `#0B0D11` | Nền trang |
| `--surface` | `#161922` | Thẻ, panel |
| `--surface-2` | `#1F2330` | Ô nhập, hover |
| `--border` | `#2A2F3D` | Viền |
| `--text` | `#F5F6F8` | Chữ chính |
| `--text-muted` | `#A3A9B8` | Chữ phụ |
| `--accent` | `#FF5520` | Cam: chữ/biểu tượng nhấn trên nền tối, viền nổi bật |
| `--accent-on` | `#0B0D11` | **Chữ trên nền cam** (chữ trắng trên `#FF5520` chỉ đạt ~3,2:1, không đạt AA) |
| `--success` | `#10B981` | Trạng thái tốt, "Còn chỗ" |
| `--warning` | `#F59E0B` | "Sắp đủ chỗ" |
| `--danger` | `#EF4444` | Lỗi, "Đã đủ chỗ" |

Kiểm tra tự động: AC-A11Y-01.

## Chữ
- Font: Be Vietnam Pro (hỗ trợ tiếng Việt tốt), tự host qua `next/font`.
- Thang: 12 · 14 · 16 (body) · 18 · 20 · 24 · 32 · 40 · 56 (hero). Dòng 1,5 cho body.
- Bài viết dài: nền `--surface`, độ rộng tối đa 72 ký tự/dòng.

## Khoảng cách, bo góc, lưới
- Bội số 4px. Bo góc thẻ 12px, nút 10px, chip 999px.
- Lưới 12 cột desktop (max 1200px), 4 cột mobile, lề 16px mobile.

## Component chuẩn
Button (primary cam, secondary viền, ghost) · Badge trạng thái lớp · CourseCard · ClassCard · ProductCard (GĐ2) · PostCard · TestimonialCard · SectionHeader · Carousel vuốt ngang (Hot Trend) · Form field có nhãn, gợi ý, lỗi · Sticky CTA mobile ("Chọn lớp"/"Đăng ký sớm") · Nút nổi Zalo/Fanpage.

## Quy tắc UI
- Mobile trước: thiết kế 375px rồi mới mở rộng.
- Mọi danh sách có trạng thái rỗng, đang tải, lỗi.
- Hero: ảnh poster tải trước, video nhúng không tự phát trên mạng chậm, có `prefers-reduced-motion`.
- Thẻ trong Hot Trend cùng kích thước, có nhãn loại (Khóa học / Bài viết / Thiết bị).
- Ảnh luôn có `alt`. Biểu tượng kèm nhãn chữ hoặc `aria-label`.
