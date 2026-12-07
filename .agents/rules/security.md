---
trigger: always_on
---

# Bảo mật (luôn áp dụng)

- Bí mật chỉ nằm trong biến môi trường. `.env` nằm trong `.gitignore`; `.env.example` liệt kê tên biến, không chứa giá trị thật.
- Mọi đầu vào từ người dùng được validate bằng zod ở server. Không tin dữ liệu từ client (giá, số chỗ, trạng thái).
- Form công khai: honeypot, giới hạn tần suất, ô đồng ý xử lý dữ liệu cá nhân bắt buộc, không trả về thông báo lộ việc SĐT đã tồn tại.
- Admin: bật `maxLoginAttempts` và `lockTime` của Payload auth, mật khẩu tối thiểu 12 ký tự, cookie `secure` + `sameSite`.
- Không ghi SĐT, email đầy đủ vào log. Che bớt: `09xxxxx123`.
- API công khai chỉ trả trường cần thiết; dữ liệu phiếu đăng ký không bao giờ đọc được khi chưa đăng nhập Admin.
- Không thêm endpoint, cron, webhook mới mà không có kiểm tra quyền và test.
