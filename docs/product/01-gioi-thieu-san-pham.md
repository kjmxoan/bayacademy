# 01 — Giới thiệu sản phẩm

Cập nhật: 07/12/2026

## Tóm tắt

BAY Academy là website kiêm hệ thống quản lý tuyển sinh cho học viện đào tạo bay: UAV, Flycam, FPV và dù lượn. Website vừa giới thiệu khóa học và năng lực thực tế của học viện, vừa nhận đăng ký học. Phía sau là một trang quản trị để đội tư vấn theo dõi từng khách từ lúc để lại số điện thoại đến lúc chuyển khoản và đi học.

Hệ thống thay thế cách làm thủ công bằng Excel, Zalo và ghi chú rời rạc. Khách không bị bỏ sót, không giữ chỗ trùng, và chủ học viện luôn biết lớp nào sắp đủ, khách nào chưa được gọi.

## Vấn đề hệ thống giải quyết

| Vấn đề khi làm thủ công | Cách hệ thống giải quyết |
| --- | --- |
| Khách để lại số qua nhiều kênh, dễ sót, không biết ai đã gọi | Mọi đăng ký vào một danh sách chung, có người phụ trách, có cảnh báo khi phiếu quá 24 giờ chưa gọi |
| Hai tư vấn viên giữ cùng một chỗ cuối cùng | Giữ chỗ được khóa an toàn: chỗ cuối chỉ một người giữ được |
| Khách muốn học nhưng chưa có lớp phù hợp, sau đó bị quên | Danh sách chờ theo khóa, địa điểm, tháng. Đủ số người thì hệ thống báo để mở lớp |
| Đối soát chuyển khoản mất thời gian | Mỗi phiếu có mã riêng và mã VietQR điền sẵn số tiền, nội dung chuyển khoản |
| Mỗi lần đổi trang chủ, thêm khóa mới phải nhờ lập trình viên | Admin tự bật, tắt, sắp xếp nội dung trang chủ, menu, danh mục khóa học |
| Khách khó tin chất lượng đào tạo qua lời giới thiệu bằng chữ | Video dự án thực tế và câu chuyện học viên đi làm job thật sau khóa học |

## Đối tượng sử dụng

| Ai | Dùng để làm gì |
| --- | --- |
| Khách truy cập | Tìm hiểu khóa học, xem lịch khai giảng, xem video dự án và học viên, đăng ký học hoặc đăng ký chờ |
| Tư vấn viên (1–2 người) | Nhận phiếu, gọi khách, ghi chú, giữ chỗ, ghi nhận chuyển khoản |
| Biên tập viên | Viết và cập nhật khóa học, lớp, bài viết, video, sắp xếp trang chủ |
| Quản trị viên (chủ học viện) | Toàn quyền, cấu hình, theo dõi tổng quan, xử lý trả chỗ, hoàn tiền |

## Luồng chính: từ khách truy cập đến học viên

```mermaid
flowchart LR
  A[Khách xem web] --> B{Có lớp phù hợp?}
  B -- Có --> C[Đăng ký lớp]
  B -- Chưa --> D[Đăng ký chờ]
  C --> E[Tư vấn viên gọi]
  D --> E
  E --> F{Khách chọn lớp?}
  F -- Có --> G[Giữ chỗ]
  F -- Chưa có lớp --> H[Danh sách chờ]
  H -- Đủ người --> I[Mở lớp mới] --> E
  G --> J[Khách chuyển khoản VietQR] --> K[Đã thanh toán] --> L[Đi học] --> M[Hoàn thành]
```

Hệ thống không bao giờ tự hủy phiếu hay tự trả chỗ. Mọi quyết định trả chỗ, hủy, hoàn tiền do quản trị viên thực hiện và được ghi lại.

## Điểm khác biệt

1. **Cấu hình động, không đóng cứng.** Danh mục khóa học, menu, trang chủ đều do admin cấu hình. Thêm nhóm khóa học mới hay đổi bố cục trang chủ không cần sửa code. Hệ thống được thiết kế để dùng 3–5 năm khi cấu trúc sản phẩm thay đổi.
2. **Quản lý tuyển sinh tích hợp sẵn.** Không cần mua thêm CRM. Trạng thái lớp (còn chỗ, sắp đủ, đã đủ) tự tính theo số chỗ đã giữ và ngày khai giảng.
3. **Bằng chứng thực tế.** Video dự án đã triển khai và hành trình học viên đi làm sau khóa học, gắn đúng vào từng khóa học liên quan.
4. **Chi phí vận hành thấp.** Khoảng 13–15 USD mỗi tháng cho máy chủ và sao lưu, không có phí bản quyền phần mềm.
5. **Sẵn sàng mở rộng.** Đã chừa sẵn chỗ cho cửa hàng thiết bị DJI, tài khoản học viên, thanh toán online. Bật bằng công tắc trong cài đặt khi sẵn sàng.

## Phạm vi theo giai đoạn

| Giai đoạn | Nội dung |
| --- | --- |
| Giai đoạn 1 (đang làm) | Website học viện, video dự án và câu chuyện học viên, đăng ký học, danh sách chờ, quản lý phiếu, giữ chỗ, ghi nhận thanh toán chuyển khoản, cảnh báo, SEO, sao lưu |
| Giai đoạn 2 | Tài khoản học viên và trang "Khóa học của tôi", cửa hàng thiết bị BAY Store, thanh toán online, đối soát ngân hàng tự động, gửi tin Zalo tự động, voucher và bán chéo |

## Công nghệ (tóm tắt cho người không làm kỹ thuật)

- Website và trang quản trị là một ứng dụng duy nhất, viết bằng Next.js và Payload CMS, cơ sở dữ liệu PostgreSQL. Đều là phần mềm mã nguồn mở phổ biến, dễ tìm người bảo trì.
- Chạy trên máy chủ AWS Lightsail tại Singapore, qua Cloudflare để tăng tốc và chống tấn công.
- Mã nguồn lưu trên GitHub. Mỗi thay đổi đều qua kiểm thử tự động trước khi đưa lên web.

Chi tiết kỹ thuật: `docs/01-architecture.md`.

## Lịch sử cập nhật

| Ngày | Nội dung |
| --- | --- |
| 07/12/2026 | Tạo tài liệu. Bổ sung video dự án thực tế và câu chuyện học viên vào Giai đoạn 1 |
