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
TZ=UTC
```

## 3. Chuẩn bị máy chủ (một lần, PR nhãn `infra`)

1. Tạo Lightsail Ubuntu LTS, gói 12 USD, region Singapore. Gắn Static IP (miễn phí khi gắn vào máy đang chạy).
2. Firewall Lightsail: chỉ mở 22, 80, 443. SSH chỉ bằng key, tắt đăng nhập mật khẩu và root.
3. Cài Docker + Compose plugin, `unattended-upgrades`, `fail2ban`. Tạo swap 2 GB.
4. Tạo user `deploy` (nhóm docker), thư mục `/srv/bay` chứa `docker-compose.prod.yml`, `Caddyfile`, `.env` (quyền 600).
5. DNS ở Cloudflare: bản ghi A `@` và `www` → Static IP, bật proxy (mây cam), SSL mode **Full (strict)**. `www` chuyển 301 về domain gốc.
6. Bật Cloudflare: cache tĩnh, Brotli, WAF managed rules mức cơ bản. Tuỳ chọn: Cloudflare Access bảo vệ `/admin`.

## 4. Docker Compose production

| Service | Image | Ghi chú |
| --- | --- | --- |
| caddy | caddy:2 | Reverse proxy, HTTPS, nén; volume `caddy_data` |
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

## 9. Checklist trước ngày ra mắt

- [ ] Đủ AC của E1–E8 xanh trên CI.
- [ ] Đã thử khôi phục backup thành công.
- [ ] Chính sách bảo mật, điều khoản đã đăng; form có ô đồng ý.
- [ ] Thông báo website với Bộ Công Thương (nếu website có chức năng đặt hàng/dịch vụ; xác nhận với tư vấn pháp lý).
- [ ] Google Search Console, sitemap đã gửi; GA4 đã gắn.
- [ ] Tài khoản Admin cá nhân cho từng người, không dùng chung.
- [ ] Redirect từ website cũ (nếu có) đã cấu hình.
