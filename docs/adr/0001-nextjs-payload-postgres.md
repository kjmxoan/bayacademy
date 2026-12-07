# ADR-0001 — Next.js + Payload CMS + PostgreSQL trong một ứng dụng

- Trạng thái: Đã chốt · 07/12/2026
- Bối cảnh: Dev chủ yếu bằng AI agent, ngân sách hạ tầng 12 USD/tháng, nghiệp vụ riêng (Class, phiếu đăng ký, Placement) không khớp nền tảng shop có sẵn.
- Quyết định: Một ứng dụng Next.js chứa Payload 3, dữ liệu trên PostgreSQL. Không tách microservice.
- Lý do: Schema khai báo bằng TypeScript nên AI agent đọc/sửa/kiểm tra dễ; có sẵn Admin, phân quyền, drafts, versions; một tiến trình duy nhất vừa máy 2 GB.
- Đánh đổi: Phụ thuộc vào Payload; tính năng thương mại (giỏ hàng, voucher) phải tự viết ở GĐ2. Không chọn WordPress/WooCommerce vì phải viết plugin riêng cho phần lõi và khó giữ nguyên tắc không hard-code.
