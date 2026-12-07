# ADR-0003 — Đăng ký qua tư vấn viên, chưa thanh toán online

- Trạng thái: Đã chốt · 07/12/2026
- Quyết định: Khách gửi form (không trừ chỗ). Tư vấn viên gọi xác nhận và giữ chỗ; khách chuyển khoản sau bằng VietQR theo mã phiếu; người ghi nhận thanh toán. Giữ chỗ không tự hủy, chỉ Admin trả chỗ. Waitlist và đăng ký lớp gộp thành một collection `registrations`.
- Lý do: Phù hợp cách BAY đang bán (tư vấn trước), giảm phạm vi GĐ1, bỏ được cổng thanh toán và tài khoản học viên.
- Hệ quả: Cần màn CRM nhỏ cho 1–2 tư vấn viên; cảnh báo thay cho tự động hủy; GĐ2 thêm webhook đối soát mà không đổi mô hình.
