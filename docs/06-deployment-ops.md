# 06 — Triển khai và vận hành

Ngân sách hạ tầng: 12 USD/tháng (Lightsail 2 GB RAM, 2 vCPU, 60 GB SSD, 3 TB truyền tải, đã gồm IPv4). Domain: `bayacademy.com.vn`.

## 1. Môi trường

| Môi trường | Ở đâu | Dữ liệu | Dùng để |
| --- | --- | --- | --- |
| local | Máy dev (Docker Compose: db) + `pnpm dev` | Seed mẫu | AI agent phát triển, chạy test |
| ci | GitHub Actions | DB tạm cho test | Lint, test, build image |
| production | Lightsail Singapore | Thật | Người dùng |

Không có staging riêng ở giai đoạn 1. Thay bằng: CI đầy đủ + chạy image production trên máy local (`docker compose -f docker-compose.prod.yml up`) trước các bản lớn.

## 2. Biến môi trường (`.env.example`)

```
NODE_ENV=production
SITE_ENV=production         # production = cho phép crawl + khai báo Sitemap; staging/preview/local/trống = Disallow: / toàn bộ
NEXT_PUBLIC_SITE_URL=https://bayacademy.com.vn
DATABASE_URI=postgres://bay:CHANGE_ME@db:5432/bay
PAYLOAD_SECRET=CHANGE_ME_64_CHARS
POSTGRES_USER=bay
POSTGRES_PASSWORD=CHANGE_ME
POSTGRES_DB=bay
RATE_LIMIT_FORM_PER_10MIN=5
BACKUP_TARGET_URL=          # endpoint lưu trữ ngoài (S3-compatible)
BACKUP_ACCESS_KEY=
BACKUP_SECRET_KEY=
PRIVACY_HASH_SALT=CHANGE_ME_PRIVACY_SALT_32_CHARS  # bắt buộc trên production (>= 32 ký tự ngẫu nhiên, giữ cố định để băm SĐT ẩn danh BR-PRV-02)
TZ=UTC
```

> **Lưu ý SEO (`SITE_ENV`) & Bảo mật ẩn danh (`PRIVACY_HASH_SALT`):**
> - Ứng dụng chỉ cho phép công cụ tìm kiếm thu thập dữ liệu (`Allow: /`, chặn `/admin`, `/api`, `/preview` và khai báo `Sitemap: <site>/sitemap.xml`) khi `SITE_ENV=production` (hoặc biến dự phòng `NEXT_PUBLIC_SITE_ENV=production`). Mọi bản chạy thử cục bộ (`SITE_ENV=local`), staging (`SITE_ENV=staging`), preview (`SITE_ENV=preview`) hoặc bỏ trống đều tự động trả về `Disallow: /` để Google không lập chỉ mục nhầm.
> - `PRIVACY_HASH_SALT` dùng để băm một chiều (HMAC-SHA256) số điện thoại khi Quản trị viên thực hiện ẩn danh dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP (`BR-PRV-02`). Trên môi trường `SITE_ENV=production` biến này là **bắt buộc** (tối thiểu 32 ký tự ngẫu nhiên) và **không được thay đổi tùy tiện** sau khi đã vận hành để đảm bảo tính nhất quán khi đếm/chống trùng.

## 3. Chuẩn bị máy chủ (một lần, PR nhãn `infra`)

1. Tạo Lightsail Ubuntu LTS, gói 12 USD, region Singapore. Gắn Static IP (miễn phí khi gắn vào máy đang chạy).
2. Firewall Lightsail: chỉ mở 22, 80, 443. SSH chỉ bằng key, tắt đăng nhập mật khẩu và root.
3. Cài Docker + Compose plugin, `unattended-upgrades`, `fail2ban`. Tạo swap 2 GB.
4. Tạo user `deploy` (nhóm docker), thư mục `/srv/bay` chứa `docker-compose.prod.yml`, `Caddyfile`, `.env` (quyền `600`) và thư mục `certs/` chứa chứng chỉ Cloudflare Origin (`origin.pem` quyền `644`, `origin-key.pem` quyền `600` — **tuyệt đối không commit vào Git**, đã chặn trong `.gitignore`).
5. Chứng chỉ SSL và DNS ở Cloudflare:
   - Trong Cloudflare Dashboard → **SSL/TLS → Origin Server → Create Certificate**: tạo Cloudflare Origin Certificate (RSA 2048, hostnames `bayacademy.com.vn` và `*.bayacademy.com.vn`, thời hạn 15 năm), lưu certificate vào `/srv/bay/certs/origin.pem` và private key vào `/srv/bay/certs/origin-key.pem`.
   - DNS: bản ghi A `@` và `www` → Static IP, bật proxy (mây cam), SSL/TLS encryption mode **Full (strict)**. `www` chuyển 301 về domain gốc.
   - Caddy sử dụng trực tiếp chứng chỉ Origin này (không xin ACME/Let's Encrypt), chỉ tin tưởng header `CF-Connecting-IP` từ dải IP chính thức của Cloudflare (`trusted_proxies static` IPv4 + IPv6 trong `Caddyfile`) và truyền `X-Real-IP` xuống `app` để chống giả mạo IP khi rate-limit/ghi log.
6. Bật Cloudflare: cache tĩnh, Brotli, WAF managed rules mức cơ bản. Tuỳ chọn: Cloudflare Access bảo vệ `/admin`.

## 4. Docker Compose production

| Service | Image | Ghi chú |
| --- | --- | --- |
| caddy | caddy:2 | Reverse proxy, HTTPS bằng Cloudflare Origin Certificate (`./certs:/etc/caddy/certs:ro`), nén, `trusted_proxies` Cloudflare (`CF-Connecting-IP`); volume `caddy_data` |
| app | `ghcr.io/<org>/bay-academy:<sha>` | Next.js standalone + Payload; `mem_limit: 1g`; healthcheck `/api/health`; volume `media` |
| db | postgres:16 | `mem_limit: 512m`; volume `pgdata`; không mở cổng ra ngoài |

## 5. Quy trình CI/CD

```mermaid
flowchart LR
  pr[Pull request] --> ci{CI: lint, typecheck, unit, integration, build, e2e}
  ci -- đỏ --> fix[Sửa trên nhánh]
  ci -- xanh --> review[Người dùng duyệt + merge]
  review --> build[Build image tag SHA → GHCR]
  build --> deploy[SSH: pull SHA, migrate, up -d]
  deploy --> hc{/api/health 200 trong 60s?}
  hc -- có --> done[Ghi SHA vào /srv/bay/CURRENT]
  hc -- không --> rb[Quay về SHA trong /srv/bay/PREVIOUS]
```

- Migration chạy trước khi chuyển traffic, phải tương thích ngược 1 phiên bản.
- Lệnh quay lui thủ công: `deploy/rollback.sh <sha>`.
- Secrets GitHub: `SSH_HOST`, `SSH_USER`, `SSH_KEY`, `GHCR_TOKEN`. Không in ra log.

### Tối ưu phút GitHub Actions & kiểm thử hiệu năng Lighthouse CI (E7-04)

Để giữ mức sử dụng GitHub Actions trong giới hạn gói miễn phí mà vẫn đảm bảo chất lượng trước khi lên production, workflow `.github/workflows/ci.yml` áp dụng các quy tắc sau:

| Tình huống | Job chạy | Ghi chú |
| --- | --- | --- |
| Push mới lên PR đang chạy | Tự hủy lượt cũ (`concurrency` + `cancel-in-progress: true`) | Nhánh `main` không bao giờ tự hủy |
| PR trạng thái **Draft** | Chỉ `quality` (format, lint, typecheck, unit) | Bỏ qua `integration`, `build`, `e2e`, `docker`, `lighthouse` |
| PR chỉ sửa `docs/**/*.md` hoặc `*.md` | Chỉ `quality` | Lọc đường dẫn bằng `dorny/paths-filter` |
| PR bình thường (Ready, có sửa code) | `quality`, `integration`, `build`, `e2e` (**chỉ project `desktop`**) | Bỏ project `mobile` và `lighthouse` để tiết kiệm ~45% phút CI; `docker` chỉ chạy khi sửa Dockerfile/package/Caddy/compose |
| PR gắn nhãn **`e2e-full`** | Như PR thường + chạy đủ cả `desktop` và `mobile` | Dùng khi sửa UI/layout di động |
| PR gắn nhãn **`perf`** | Như PR thường + chạy job **`Lighthouse CI (Mobile)`** | Kiểm tra tốc độ trước khi merge các thay đổi lớn về giao diện/ảnh |
| `push` lên `main` hoặc chạy tay (`workflow_dispatch`) | Chạy đầy đủ tất cả job: `desktop + mobile` E2E, `Docker`, và `Lighthouse CI (Mobile)` | Bảo đảm mọi bản hợp nhất lên `main` đều qua kiểm thử toàn diện |

- **Lighthouse CI (`lighthouserc.mjs`, lệnh `pnpm test:lhci`):** chạy trên bản production build (`pnpm build && next start` với `SITE_ENV=production`) cho 3 URL (`/`, `/courses/`, `/courses/chung-chi-uav-hang-a/`), preset **mobile** (mô phỏng 4G chậm, 1 lượt/URL), ngưỡng bắt buộc:
  - Performance ≥ 85 (cảnh báo dưới 90), Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95.
  - LCP ≤ 2.5s, CLS ≤ 0.1, TBT ≤ 300ms.
  - Báo cáo đầy đủ được lưu thành artifact `lighthouse-report` (giữ 7 ngày), không dùng máy chủ LHCI bên ngoài. Job `ci-ok` coi các job bị bỏ qua hợp lệ (`skipped`) là đạt để không chặn PR thường.

## 6. Sao lưu và khôi phục

| Mục | Cách làm |
| --- | --- |
| Lịch | Cron 02:00 giờ VN hằng ngày |
| Nội dung | `pg_dump -Fc` + nén thư mục media |
| Nơi lưu | Lưu trữ S3-compatible ngoài máy chủ (Cloudflare R2 gói miễn phí, hoặc Lightsail bucket 1 USD/tháng 5 GB) |
| Giữ | 14 bản hằng ngày gần nhất |
| Kiểm tra | Script `deploy/restore.sh` dựng lại trên máy local; chạy thử trước ngày ra mắt và mỗi quý |
| Snapshot Lightsail | Chỉ chụp tay trước thay đổi lớn (tính 0,05 USD/GB/tháng), xóa sau 7 ngày |

## 7. Giám sát

- Uptime: dịch vụ ping miễn phí (ví dụ UptimeRobot) gọi `/api/health` mỗi 5 phút, báo về email/Zalo của Admin.
- Log: Docker log driver `json-file` giới hạn 10 MB × 3 file mỗi service.
- Tài nguyên: xem biểu đồ CPU/RAM trên Lightsail hằng tuần. RAM thường xuyên > 80% hoặc khi bật Store → nâng gói 4 GB (24 USD/tháng) bằng snapshot.

## 8. Xử lý sự cố

| Tình huống | Làm gì |
| --- | --- |
| Trang lỗi sau deploy | Chạy `rollback.sh` về SHA trước, mở issue |
| DB hỏng/mất dữ liệu | Dừng app, `restore.sh` bản gần nhất, thông báo tư vấn viên kiểm tra phiếu trong 24 giờ gần nhất |
| Máy chủ hết RAM | Kiểm tra swap, khởi động lại app; nếu lặp lại thì nâng gói |
| Bị spam form | Siết `RATE_LIMIT_FORM_PER_10MIN`, bật Cloudflare challenge cho trang có form |
| Lộ mật khẩu Admin | Đổi mật khẩu, đổi `PAYLOAD_SECRET` (đăng xuất mọi phiên), xem activity log |
| Lỗi SSL 525/526 từ Cloudflare | Kiểm tra `/srv/bay/certs/origin.pem` và `origin-key.pem` (đúng PEM, chưa bị thu hồi/hết hạn), xác nhận Cloudflare SSL mode là **Full (strict)**, chạy `docker compose -f docker-compose.prod.yml exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile` |

## 9. Checklist trước ngày ra mắt

- [ ] Đủ AC của E1–E8 xanh trên CI.
- [ ] Đã thử khôi phục backup thành công.
- [ ] Chính sách bảo mật, điều khoản đã đăng; form có ô đồng ý.
- [ ] Thông báo website với Bộ Công Thương (nếu website có chức năng đặt hàng/dịch vụ; xác nhận với tư vấn pháp lý).
- [ ] Google Search Console, sitemap đã gửi; GA4 đã gắn.
- [ ] Tài khoản Admin cá nhân cho từng người, không dùng chung.
- [ ] Redirect từ website cũ (nếu có) đã cấu hình.
