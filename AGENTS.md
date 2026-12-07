# BAY Academy 2.0 — Luật dự án cho AI agent

File này luôn được nạp. Đọc hết trước khi làm bất kỳ việc gì. Chi tiết nằm trong `docs/` và `.agents/rules/`.

## 1. Dự án là gì

Website `bayacademy.com.vn` của BAY Academy: đào tạo bay UAV/Flycam/FPV/Dù lượn, sau này thêm BAY Store (thiết bị DJI) và dịch vụ (giấy phép bay, cung cấp pilot).

**Giai đoạn 1 (đang làm):** Học viện. Khách xem khóa học, chọn lớp hoặc đăng ký chờ, gửi form. Tư vấn viên gọi xác nhận, giữ chỗ, khách chuyển khoản sau. **Không có thanh toán online, không có tài khoản học viên ở giai đoạn 1.** Store đã có cấu trúc dữ liệu nhưng tắt bằng feature flag.

## 2. Nguyên tắc vàng (vi phạm = làm lại)

1. **Không hard-code cấu trúc kinh doanh.** Menu, nhóm khóa học, quan hệ cha/con, nội dung Homepage, nội dung nổi bật, thứ tự hiển thị đều lấy từ CMS. Không được viết tên nhóm, tên khóa, danh sách menu trong code giao diện.
2. **5 lớp tách biệt:** Content (là gì) · Taxonomy (thuộc nhóm nào) · Placement (hiện ở đâu) · Navigation (đi đến bằng cách nào) · Commerce/CRM (ai đăng ký, trả gì). Không trộn lớp này vào lớp khác. Xem `docs/02-domain-model.md`.
3. **Một dữ liệu gốc.** Một khóa học, một lời chia sẻ, một giảng viên chỉ tồn tại 1 bản ghi, xuất hiện nhiều nơi qua Placement/quan hệ.
4. **URL phẳng, không phụ thuộc phân loại:** `/courses/{slug}/`, `/projects/{slug}/`, `/store/{slug}/`, `/service/{slug}/`, `/blog/{slug}/`, `/p/{slug}/`. Đổi slug phải tự tạo redirect 301.
5. **ID bất biến.** Mọi liên kết nội bộ (và LMS sau này) dùng ID, không dùng slug.
6. **Quy tắc nghiệp vụ chỉ nằm ở server.** Giao diện có thể kiểm tra trước cho tiện, nhưng server luôn kiểm tra lại.
7. **Số chỗ lớp học là dữ liệu tài chính.** Mọi thao tác trừ/trả chỗ chạy trong transaction có khóa dòng. Xem BR-REG-05.
8. **Không làm ngoài phạm vi ticket.** Thấy việc khác cần làm thì ghi vào `docs/backlog.md` mục "Đề xuất", không tự làm.

## 3. Stack (đã chốt, không tự đổi)

| Thành phần | Lựa chọn |
| --- | --- |
| Ngôn ngữ | TypeScript `strict` |
| Runtime | Node.js LTS hiện hành |
| Package manager | pnpm |
| Web + Admin | Next.js (App Router) + Payload CMS 3, cùng một ứng dụng |
| Database | PostgreSQL 16+ qua `@payloadcms/db-postgres` |
| Validation | zod (đầu vào form, API) |
| UI | Tailwind CSS, component tự viết theo design token trong `docs/07-design-system.md` |
| Test | Vitest (unit + integration), Playwright (e2e) |
| Hạ tầng | 1 máy AWS Lightsail 2 GB, Docker Compose (app, db, caddy), Cloudflare phía trước |
| CI/CD | GitHub Actions build image → GHCR → deploy qua SSH |

Muốn thêm thư viện mới: phải ghi lý do vào PR, ưu tiên plugin chính thức của Payload. Không thêm Redis, Meilisearch, dịch vụ trả phí ở giai đoạn 1 (ngân sách hạ tầng 12 USD/tháng).

## 4. Cấu trúc thư mục

```
src/
  app/(site)/          # Trang công khai
  app/(payload)/       # Admin + API do Payload sinh
  collections/         # Mỗi collection 1 file, đặt tên số nhiều: Courses.ts
  globals/             # SiteSettings.ts, Navigation.ts
  domain/              # Quy tắc nghiệp vụ thuần (không phụ thuộc Payload/Next)
    registration/      # state machine, seat service, mã phiếu
    placement/         # resolver chọn nội dung cho slot
    class/             # tính trạng thái tuyển sinh/tiến độ
  access/              # Hàm phân quyền dùng chung
  hooks/               # Payload hooks dùng chung
  blocks/              # Block hiển thị cho slot (HotTrend, CourseGrid...)
  components/          # UI dùng chung
  lib/                 # tiện ích (format tiền, ngày giờ VN, vietqr)
tests/
  unit/  integration/  e2e/
docs/                  # Đặc tả. Nguồn sự thật cho nghiệp vụ
```

## 5. Cách làm việc

1. Mỗi việc bắt đầu từ một ticket trong `docs/backlog.md` (mã `E{epic}-{số}`).
2. Đọc phần liên quan trong `docs/03-business-rules.md` và `docs/04-acceptance-criteria.md`.
3. Tạo nhánh `feat/E5-03-hold-seat` (hoặc `fix/`, `chore/`, `docs/`, `infra/`):
   - Bắt đầu từ `main` nếu ticket không phụ thuộc PR đang mở.
   - Nếu phụ thuộc PR đang mở, tạo nhánh từ nhánh PR đó và ghi rõ trong mô tả PR.
4. **Viết test cho tiêu chí nghiệm thu trước**, chạy thấy đỏ, rồi mới viết code.
5. **Chiến lược chạy kiểm thử:**
   - Trong lúc làm, chỉ chạy test liên quan (`vitest related` hoặc file test cụ thể) để vòng lặp nhanh.
   - Chạy đầy đủ `pnpm lint && pnpm typecheck && pnpm test && pnpm build` (kèm `pnpm test:integration` / `pnpm test:e2e` nếu đụng DB hoặc giao diện/luồng) **một lần** trước khi push.
6. Commit theo Conventional Commits: `feat(registration): hold seat with row lock (E5-03)`.
7. Mở PR vào `main`, điền checklist. Không push thẳng `main`, không force-push.
   - **Push xong báo link PR ngay, không ngồi chờ CI**; chuyển sang ticket kế tiếp theo quy tắc nhánh ở bước 3.
   - **Khi CI đỏ**, ưu tiên quay lại sửa trên nhánh PR đó trước.
8. Đổi schema → tạo migration mới bằng `pnpm payload migrate:create`. **Không sửa migration đã chạy.**

## 6. Định nghĩa "Xong" (Definition of Done)

- [ ] Tất cả tiêu chí nghiệm thu của ticket có test tự động và đều xanh.
- [ ] Lint, typecheck, test không lỗi, không cảnh báo mới.
- [ ] Không có chuỗi nghiệp vụ hard-code (menu, nhóm, tên khóa).
- [ ] Phân quyền được kiểm tra bằng test cho cả vai trò được phép và không được phép.
- [ ] Có migration nếu đổi schema; chạy được trên DB trống và DB có dữ liệu seed.
- [ ] Trang công khai mới có metadata SEO, chạy được trên mobile 375px.
- [ ] Cập nhật `docs/` nếu hành vi khác đặc tả (và nêu rõ trong PR).
- [ ] PR thêm/sửa/bỏ tính năng người dùng thấy, hoặc thay đổi vận hành, phải cập nhật `docs/product/` trong cùng PR theo quy tắc trong `docs/product/README.md` (đổi Trạng thái trong `02-tinh-nang.md`, ghi Lịch sử cập nhật).

## 7. Những điều tuyệt đối không làm

- Không commit bí mật (mật khẩu, khóa AWS, `PAYLOAD_SECRET`). Dùng `.env`, cập nhật `.env.example`.
- Không tắt, bỏ qua, hay sửa test để cho xanh. Test sai thì sửa test kèm giải thích trong PR.
- Không chạy lệnh xóa dữ liệu trên production. Không SSH vào production trừ khi người dùng yêu cầu rõ.
- Không đổi tên trạng thái, mã quy tắc (BR-…), mã tiêu chí (AC-…) khi chưa cập nhật tài liệu.
- Không lưu tiền dạng số thực. Tiền là số nguyên VND.
- Không dùng giờ máy chủ để hiển thị. Lưu UTC, hiển thị và tính lịch theo `Asia/Ho_Chi_Minh`.

## 8. Tài liệu

| File | Nội dung |
| --- | --- |
| `docs/01-architecture.md` | Kiến trúc hệ thống, triển khai, luồng request |
| `docs/02-domain-model.md` | Mô hình dữ liệu, danh sách collection và trường |
| `docs/03-business-rules.md` | Quy tắc nghiệp vụ có mã BR-… |
| `docs/04-acceptance-criteria.md` | Tiêu chí nghiệm thu có mã AC-… |
| `docs/05-roles-permissions.md` | Vai trò và ma trận quyền |
| `docs/06-deployment-ops.md` | Triển khai, sao lưu, giám sát, sự cố |
| `docs/07-design-system.md` | Màu, chữ, khoảng cách, quy tắc UI |
| `docs/backlog.md` | Epic, ticket, thứ tự làm |
| `docs/adr/` | Các quyết định kiến trúc đã chốt |
| `docs/product/` | Tài liệu sản phẩm, danh sách tính năng và hướng dẫn vận hành cho người không làm kỹ thuật |

Khi tài liệu và code mâu thuẫn: tài liệu thắng, trừ khi người dùng nói khác. Khi tài liệu mơ hồ: dừng lại và hỏi người dùng, ghi câu hỏi vào PR.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
