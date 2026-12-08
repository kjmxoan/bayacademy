# 05 — Vai trò và phân quyền

Giai đoạn 1 có 3 vai trò Admin. Khách truy cập không đăng nhập. Một người có thể có nhiều vai trò.

| Vai trò | Ai | Mục đích |
| --- | --- | --- |
| `admin` | Chủ dự án, quản lý | Toàn quyền, cấu hình, trả chỗ, sửa khoản thu |
| `consultant` | 1–2 tư vấn viên | Gọi khách, cập nhật phiếu, giữ chỗ, ghi khoản thu |
| `editor` | Người viết nội dung | Khóa học, bài viết, Placement, không thấy phiếu |

## Ma trận quyền

R = xem, C = tạo, U = sửa, D = xóa, — = không có quyền.

| Dữ liệu | admin | consultant | editor | Khách |
| --- | --- | --- | --- | --- |
| courses, posts, projects, student-stories, services, people, testimonials, pages, media | CRUD | R | CRU (D bản nháp) | R (published) |
| classes | CRUD | R | CRU | R (published) |
| locations, vocabularies, terms | CRUD | R | CRU | R (visible) |
| slots, placement-items | CRUD | — | CRUD | gián tiếp qua trang |
| navigation, redirects | CRUD | — | RU | gián tiếp |
| site-settings | RU | R (bank, thresholds) | — | gián tiếp |
| registrations | CRUD | R, U phiếu của mình hoặc chưa ai nhận; C | — | C qua form công khai |
| Chuyển trạng thái phiếu | Mọi chuyển hợp lệ | Theo bảng BR-REG-04 (không trả chỗ) | — | — |
| registration-activities | R, C (append-only, không sửa/xóa) | R, C theo phiếu được phép (không sửa/xóa) | — | — |
| payments | R, C, U (không xóa, chỉ hủy kèm lý do) | R, C theo phiếu được phép | — | — |
| users | CRUD | RU chính mình (họ tên, mật khẩu) | RU chính mình (họ tên, mật khẩu) | — |
| Xuất/xóa dữ liệu cá nhân (BR-PRV-02) | ✓ | — | — | — |

## Quy tắc triển khai quyền

- Hàm quyền đặt trong `src/access/`, tên rõ nghĩa: `isAdmin`, `isAdminOrConsultant`, `canEditRegistration`, `publishedOrStaff`.
- Quyền chuyển trạng thái kiểm tra trong `src/domain/registration/transitions.ts`, không chỉ ở giao diện.
- Activity và payment không xóa được bởi tư vấn viên để giữ dấu vết.
- Mỗi hàng của ma trận có test integration cho trường hợp được phép và không được phép.

## Màn hình Admin theo vai trò

| Màn hình | admin | consultant | editor |
| --- | --- | --- | --- |
| Dashboard: KPI, cảnh báo phiếu, nhóm chờ đủ ngưỡng | ✓ | ✓ (không KPI doanh thu) | Chỉ khối nội dung |
| Phiếu đăng ký (danh sách + chi tiết) | ✓ | ✓ | — |
| Lớp học | ✓ | Xem | ✓ |
| Nội dung, Taxonomy, Placement, Menu | ✓ | — | ✓ |
| Cài đặt | ✓ | — | — |
