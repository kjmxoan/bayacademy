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
| registrations | CRUD | R phiếu của mình hoặc chưa ai nhận; U phiếu của mình (phải **Nhận phiếu** trước khi sửa/xử lý); C | — | C qua form công khai; học viên đã đăng nhập chỉ R phiếu có `student = chính mình` (ẩn trường nội bộ CRM) |
| Chuyển trạng thái phiếu | Mọi chuyển hợp lệ (kể cả phiếu chưa phân công) | Theo bảng BR-REG-04 trên phiếu của chính mình (phải **Nhận phiếu** trước khi xử lý; không trả chỗ) | — | — |
| registration-activities | R, C (append-only, không sửa/xóa) | R phiếu của mình hoặc chưa ai nhận; C trên phiếu của chính mình (phải **Nhận phiếu** trước khi xử lý; không sửa/xóa) | — | — |
| payments | R, C, U (không xóa, chỉ hủy kèm lý do) | R phiếu của mình hoặc chưa ai nhận; C trên phiếu của chính mình (phải **Nhận phiếu** trước khi xử lý) | — | — |
| users | CRUD | RU chính mình (họ tên, mật khẩu) | RU chính mình (họ tên, mật khẩu) | — |
| students (ACC-01) | CRUD | R tất cả (gắn tay vào phiếu thuộc quyền) | R tất cả | Đăng ký qua `/api/student-auth/register` khi `features.accounts = true`; học viên chỉ R/U hồ sơ chính mình (không tự sửa `emailVerified`, `active`, `authProvider`, `consentAt`, `email`); tuyệt đối không vào `/admin` |
| Xuất/xóa dữ liệu cá nhân (BR-PRV-02) | ✓ | — | — | — |

## Quy tắc triển khai quyền

- Hàm quyền đặt trong `src/access/`, tên rõ nghĩa: `isAdmin`, `isAdminOrConsultant`, `canAccessRegistration`, `canEditRegistration`, `publishedOrStaff`.
- **Phải Nhận phiếu trước khi xử lý (BR-REG-07 / E5-06):** Với phiếu chưa có người phụ trách, tư vấn viên chỉ được xem thông tin và bấm **"Nhận phiếu"**; mọi thao tác sửa thông tin phiếu, chuyển trạng thái, thêm nhật ký hay ghi khoản thu chỉ được phép sau khi phiếu đã thuộc về chính tư vấn viên đó. Quản trị viên giữ nguyên toàn quyền.
- Quyền chuyển trạng thái kiểm tra trong `src/domain/registration/state-machine.ts` và `src/lib/registration-transition.ts`, không chỉ ở giao diện.
- Activity và payment không xóa được bởi tư vấn viên để giữ dấu vết.
- Mỗi hàng của ma trận có test integration cho trường hợp được phép và không được phép.

## Màn hình Admin theo vai trò

| Màn hình | admin | consultant | editor |
| --- | --- | --- | --- |
| Dashboard: KPI, cảnh báo phiếu, nhóm chờ đủ ngưỡng | ✓ | ✓ (không KPI doanh thu) | Chỉ khối nội dung |
| Thống kê tuyển sinh & doanh thu (`/admin/thong-ke`) | ✓ | — | — |
| Phiếu đăng ký (danh sách + chi tiết) | ✓ | ✓ | — |
| Lớp học | ✓ | Xem | ✓ |
| Nội dung, Taxonomy, Placement, Menu | ✓ | — | ✓ |
| Cài đặt | ✓ | — | — |
