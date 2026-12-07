# ADR-0002 — Placement lấy vị trí (slot) làm trung tâm

- Trạng thái: Đã chốt · 07/12/2026
- Bối cảnh: Spec ban đầu đặt cờ "Hot Trend", "Trang chủ", "Priority" trên từng nội dung, đồng thời cho section trang chủ chọn nội dung → hai nguồn sự thật, một Priority dùng chung cho mọi vị trí.
- Quyết định: Bảng `slots` (cấu hình vị trí) + `placement-items` (slot, nội dung, order, startAt, endAt). Placement Drawer trên nội dung chỉ là giao diện khác của cùng dữ liệu.
- Hệ quả: Một nội dung có thứ tự khác nhau ở mỗi vị trí; landing page = danh sách slot, không cần page builder.
