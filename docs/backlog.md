# Backlog — Giai đoạn 1 (Học viện)

Làm theo thứ tự epic. Trong epic, làm theo thứ tự ticket. Mỗi ticket = 1 nhánh = 1 PR. Ticket chỉ xong khi đạt Definition of Done trong `AGENTS.md`.

| Epic | Mục tiêu | Phụ thuộc |
| --- | --- | --- |
| E0 Nền tảng | Repo, CI, Docker, Payload chạy được | — |
| E1 Content | Collection nội dung + Admin tiếng Việt | E0 |
| E2 Taxonomy & Menu | Phân loại động, menu, redirect | E1 |
| E3 Placement & Trang chủ | Slot, item, block, trang chủ động | E1, E2 |
| E4 Khóa học & Lớp | Trang khóa học, trạng thái lớp | E1 |
| E5 Phiếu & CRM | Form, phiếu, trạng thái, giữ chỗ, thanh toán, Dashboard | E4 |
| E6 Gom lớp chờ | Nhóm chờ, ngưỡng, tạo lớp từ nhóm | E5 |
| E7 SEO & pháp lý | Metadata, schema, sitemap, chính sách | E3, E4 |
| E8 Vận hành | Deploy, backup, giám sát, ra mắt | E0 (song song) |

## E0 — Nền tảng
- E0-01 Khởi tạo Next.js + Payload 3 + PostgreSQL bằng template chính thức, TypeScript strict, pnpm.
- E0-02 ESLint, Prettier, Vitest, Playwright, cấu trúc thư mục theo `AGENTS.md`.
- E0-03 Docker Compose local (db) và production (app, db, caddy); Dockerfile standalone.
- E0-04 GitHub Actions CI: lint → typecheck → unit → integration (Postgres service) → build → e2e.
- E0-05 `users` với roles + hàm `src/access/*` + test ma trận quyền khung.
- E0-06 Global `site-settings` + `src/lib/time.ts`, `money.ts`, `phone.ts` (có test).
- E0-07 `/api/health` (AC-OPS-01).

## E1 — Content
- E1-01 `media` (alt bắt buộc), `locations`, `people`.
- E1-02 `courses` (drafts, SEO plugin, slug).
- E1-03 `classes` + hàm tính 3 trục trạng thái trong `src/domain/class/` (AC-CLS-01, 02).
- E1-04 `posts`, `testimonials`, `services`, `pages`.
- E1-05 Admin tiếng Việt: nhãn, mô tả trường, nhóm menu Admin theo 5 lớp.
- E1-06 Seed dữ liệu mẫu theo cấu trúc khóa học hiện tại.
- E1-07 `projects`, `student-stories` và trường dùng chung `videos[]` (BR-VID-01, BR-STY-01; AC-VID-01, AC-VID-02, AC-STY-01).

## E2 — Taxonomy & Menu
- E2-01 `vocabularies`, `terms` (cây, không xóa khi đang dùng) (AC-TAX-03).
- E2-02 Gắn terms vào courses/posts; trang danh sách lọc theo term + term con (AC-TAX-01, 02).
- E2-03 Global `navigation` header/footer, featureFlag, tự ẩn mục hỏng (AC-NAV-01, 02).
- E2-04 Plugin redirects + hook tạo 301 khi đổi slug (AC-URL-01).

## E3 — Placement & Trang chủ
- E3-01 `slots`, `placement-items` (polymorphic) + seed slot trang chủ.
- E3-02 `resolveSlot()` trong `src/domain/placement/` (AC-PLC-01, 02, 03, 05, 06, 08).
- E3-03 Block: Hero, HotTrend carousel, CourseGrid, ScheduleList, WhyBay, Community.
- E3-04 Trang chủ render theo slot, slot rỗng tự ẩn, revalidate (AC-PLC-04, 07).
- E3-05 Placement Drawer trên trang sửa nội dung (BR-PLC-05).
- E3-06 Header, footer (nền tối), nút nổi Zalo/Fanpage, design token 2 chế độ sáng/tối (Tech-Aviation Hybrid, AC-A11Y-01) và bổ sung nhóm `trustStats` (nhãn + số) vào `site-settings` cho `TrustStrip`.
- E3-07 Block Showreel nền trang chủ (`home.showreel`), Dự án thực tế (`home.projects`), Câu chuyện học viên (`home.student_stories`), trang danh sách & chi tiết `/projects/{slug}/` với façade click-to-play (BR-VID-02; AC-VID-03).

## E4 — Khóa học & Lớp
- E4-01 Trang `/courses/{slug}/`: thông tin, giảng viên, FAQ, testimonial slot.
- E4-02 Danh sách lớp + nhãn trạng thái + giá "Từ" (AC-CLS-03, AC-CRS-01).
- E4-05 Khối Câu chuyện học viên (`course.stories`) và video thực tế trên trang chi tiết khóa học (AC-STY-02).
- E4-06 Trang công khai cho nội dung đang được trang chủ trỏ tới: `/courses/` danh sách có lọc theo term và term con (BR-TAX-03), `/blog/` danh sách và `/blog/{slug}/`, `/p/{slug}/` cho Pages, `/service/{slug}/` cho Services. Mỗi trang có metadata cơ bản, 404 đúng khi không tồn tại hoặc chưa xuất bản, e2e kiểm tra mọi link trên trang chủ không trả 404.

## E5 — Phiếu & CRM
- E5-01 `registrations`, `registration-activities`, `payments` + quyền (AC-REG-12).
- E5-02 Form công khai (Server Action, zod, honeypot, rate limit, đồng ý) (AC-REG-01, 02, 03, 15).
- E5-03 Chống trùng + mã phiếu (AC-REG-04).
- E5-04 State machine + activity log (AC-REG-06, 09, 10).
- E4-03 Trạng thái không có lớp → CTA đăng ký sớm (AC-CRS-02) *(phụ thuộc trạng thái phiếu)*.
- E4-04 Hủy lớp có xác nhận (AC-CLS-04) *(phụ thuộc trạng thái phiếu)*.
- E5-05 Giữ chỗ an toàn bằng transaction khóa dòng (AC-REG-05).
- E5-06 Phân công, "Nhận phiếu", quyền sửa theo người phụ trách (AC-REG-11).
  - Nhận phiếu chỉ được gán cho chính mình; tư vấn viên không gán phiếu cho người khác.
- E5-07 Ghi khoản thu, VietQR, điều kiện PAID (AC-REG-08, 13).
- E5-08 Màn danh sách phiếu (lọc trạng thái/khóa/lớp/người phụ trách, tìm theo SĐT/mã) và màn chi tiết phiếu dạng 1 màn hình (custom view Payload): thông tin khách, mã phiếu, lịch sử hoạt động, nút chuyển trạng thái hợp lệ theo vai trò, VietQR + nút copy nội dung gửi Zalo.
- E5-09 Dashboard cảnh báo (AC-REG-07, 14).
- E5-10 Nhập phiếu tay cho khách gọi điện/Zalo (BR-REG-10).
- E5-11 Thông báo phiếu mới qua Telegram bot (tùy chọn thêm email): gửi khi có phiếu mới hoặc khách gửi lại; nội dung chỉ gồm mã phiếu, loại phiếu, khóa, lớp, nguồn và link mở phiếu trong admin; KHÔNG gửi SĐT, email, tên khách. Token bot và chat ID cấu hình qua biến môi trường. Gửi bất đồng bộ, lỗi gửi không làm hỏng việc tạo phiếu.
- E5-12 Trang thống kê cho Admin: số phiếu theo ngày/tuần/tháng, theo khóa, theo nguồn; phễu chuyển đổi NEW → CONTACTED → HELD → PAID; doanh thu đã thu theo tháng; hiệu suất từng tư vấn viên; lọc theo khoảng thời gian (giờ Việt Nam).

## E6 — Gom lớp chờ
- E6-01 Hàm gom nhóm + ngưỡng (AC-WL-02, 03, 05).
- E6-02 Khối "Đủ ngưỡng mở lớp" trên Dashboard (AC-WL-01).
- E6-03 "Tạo lớp từ nhóm" + danh sách gọi (AC-WL-04).

## E7 — SEO & pháp lý
- E7-01 Metadata, OG, JSON-LD Course/Event (AC-SEO-01).
- E7-02 Sitemap, robots (AC-SEO-02, 03).
- E7-03 Trang chính sách bảo mật, xuất/xóa dữ liệu theo SĐT (BR-PRV-02).
- E7-04 Lighthouse CI (AC-PERF-01), kiểm tra mobile (AC-RESP-01).
- E7-05 JSON-LD `VideoObject` cho dự án, câu chuyện học viên và khóa học có video; bổ sung `/projects/{slug}/` vào sitemap (AC-SEO-04).

## E8 — Vận hành
- E8-01 Workflow deploy + rollback (AC-OPS-03).
- E8-02 Script backup/restore (AC-OPS-02).
- E8-03 Giám sát uptime, log rotation.
- E8-04 Checklist ra mắt (`06-deployment-ops.md` mục 9).

## Đề xuất (AI agent ghi vào đây, không tự làm)
- Fix cleanup trong `tests/e2e/manual-registration.spec.ts` (E5-10): dùng khóa seed thay vì tạo khóa `published` mới, hoặc xóa `registration_activities` trước `registrations` để tránh lỗi ràng buộc FK (`registration_activities.registration_id NOT NULL`, `registrations.course_id NOT NULL`) làm rò rỉ khóa E2E trong cùng shard CI.

## Giai đoạn 2 (chưa làm)
Tài khoản học viên + OTP · Khóa học của tôi · Webhook đối soát ngân hàng · Bật Store · Cross-sell, voucher, entitlement · Dịch vụ giấy phép · Zalo ZNS.
