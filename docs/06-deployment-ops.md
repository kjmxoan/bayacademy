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
  pr[Pull request] --> ci{CI: lint, typecheck, unit, shellcheck, integration, build, e2e}
  ci -- đỏ --> fix[Sửa trên nhánh]
  ci -- xanh --> review[Chủ dự án duyệt + merge vào main]
  review --> ciMain{CI trên main xanh?}
  ciMain -- có --> build[Build image tag SHA + latest → GHCR]
  build --> approve{Chủ dự án bấm duyệt Environment production}
  approve --> backup[SSH: ghi PREVIOUS, pull SHA, pg_dump pre-deploy]
  backup --> migrate{Chạy migration container one-off}
  migrate -- lỗi --> stop[Dừng ngay, giữ nguyên app đang chạy]
  migrate -- OK --> up[docker compose up -d app với IMAGE_TAG=SHA]
  up --> hc{/api/health 200 và khớp SHA trong 60s?}
  hc -- có --> done[Ghi CURRENT=SHA, dọn image cũ giữ 3 bản]
  hc -- không --> rb[Tự chạy rollback.sh về PREVIOUS và báo lỗi]
```

- Workflow triển khai: `.github/workflows/deploy.yml` (chạy tự động khi workflow **CI** trên nhánh `main` hoàn tất với kết quả `success`, hoặc chạy tay bằng **Run workflow** với mã commit SHA tùy chọn).
- Image được đẩy lên GitHub Container Registry tại `ghcr.io/<owner>/bay-academy:<full-commit-sha>` (kèm tag `latest` chỉ để tham khảo) với build-arg `GIT_SHA`, `BUILD_TIME` và cache layer qua GitHub Actions (`type=gha`). Endpoint `GET /api/health` trả thêm `{ sha, buildTime }` (không lộ thông tin nhạy cảm khác) để đối chiếu đúng phiên bản vừa triển khai.
- **Quy tắc bắt buộc về migration:** mọi migration phải **tương thích ngược ít nhất 1 phiên bản** (ví dụ: thêm cột mới cho phép `NULL` ở bản N, chỉ xóa cột cũ ở bản N+1) để khi cần rollback chỉ việc quay lại image cũ mà không làm lỗi cơ sở dữ liệu.

### Hướng dẫn thiết lập từng bước (dành cho chủ dự án, không cần chuyên sâu kỹ thuật)

#### Bước 1 — Tạo GitHub Environment `production` và bật duyệt thủ công (Required reviewers)

Để không có bản cập nhật nào tự động đẩy lên website thật khi chưa có sự đồng ý của chủ dự án:

1. Mở kho mã nguồn trên GitHub → chọn tab **Settings** (góc trên bên phải).
2. Ở thanh bên trái, chọn **Environments** → bấm nút **New environment**.
3. Nhập chính xác tên môi trường là **`production`** → bấm **Configure environment**.
4. Ở mục **Deployment protection rules**, tick vào **Required reviewers**.
5. Gõ tên tài khoản GitHub của **chủ dự án** (tối đa 6 người duyệt) → bấm **Save protection rules**.
6. *(Khuyến nghị bảo mật)* Ở mục **Deployment branches and tags**, chọn **Selected branches and tags** → bấm **Add deployment branch or tag rule** → gõ `main` → lưu lại. Nhờ vậy chỉ mã nguồn đã hợp nhất vào `main` mới được triển khai lên production.

#### Bước 2 — Tạo 5 Secrets trong Environment `production`

Vẫn ở màn hình **Settings → Environments → `production`**, kéo xuống mục **Environment secrets** → bấm **Add environment secret** để tạo đủ 5 khóa bí mật sau *(đặt trong Environment `production` giúp chỉ lần deploy đã được chủ dự án duyệt mới đọc được khóa; workflow tuyệt đối không in giá trị secret ra log)*:

| Tên Secret | Ý nghĩa | Cách lấy giá trị chính xác |
| --- | --- | --- |
| `SSH_HOST` | Địa chỉ IP tĩnh (Static IP) của máy chủ Lightsail | Vào **AWS Lightsail → Networking → Static IP**, sao chép địa chỉ IPv4 (ví dụ `18.141.x.x`). |
| `SSH_USER` | Tên tài khoản triển khai trên máy chủ | Nhập **`deploy`** (tài khoản không phải root đã tạo ở Mục 3). |
| `SSH_KEY` | Khóa riêng (private key) SSH dùng riêng cho GitHub Actions | Trên máy cá nhân chạy `ssh-keygen -t ed25519 -C "github-deploy-bayacademy" -f ~/.ssh/bay_deploy_ed25519 -N ""`. Dán dòng trong file `.pub` vào `/home/deploy/.ssh/authorized_keys` trên Lightsail. Mở file private key `bay_deploy_ed25519` (có `-----BEGIN OPENSSH PRIVATE KEY-----` đến `-----END OPENSSH PRIVATE KEY-----`) và dán toàn bộ vào secret `SSH_KEY`. |
| `SSH_KNOWN_HOSTS` | Dấu vân tay (host key) cố định của máy chủ Lightsail | Chạy lệnh `ssh-keyscan -t ed25519,rsa <SSH_HOST>` trên máy quản trị. Đối chiếu dấu vân tay bằng `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` trên Lightsail để chắc chắn khớp, sau đó dán kết quả vào `SSH_KNOWN_HOSTS`. Workflow luôn dùng `StrictHostKeyChecking=yes` + `UserKnownHostsFile`, **tuyệt đối không tắt kiểm tra host key (`StrictHostKeyChecking=no`)** để chống giả mạo máy chủ. |
| `GHCR_TOKEN` | Mã token chỉ-đọc để máy chủ Lightsail kéo image từ GHCR | Vào GitHub góc phải trên → ảnh đại diện → **Settings → Developer settings → Personal access tokens → Tokens (classic)** → **Generate new token (classic)**. Đặt tên `bayacademy-lightsail-pull`, đặt thời hạn (ví dụ 90 ngày hoặc 1 năm và đặt lịch nhắc gia hạn), **chỉ tick đúng 1 quyền `read:packages`**, bấm **Generate token** và dán chuỗi `ghp_...` vào `GHCR_TOKEN`. |

#### Bước 3 — Đặt gói Docker image trên GHCR sang chế độ Private (dù repo đang Public)

Ngay cả khi kho mã nguồn là **Public**, gói image production trên GHCR vẫn nên đặt là **Private** để người ngoài không tự tải image production:

1. Sau lần chạy build đầu tiên của workflow **Deploy**, mở trang hồ sơ GitHub của chủ repo (hoặc trang tổ chức) → chọn tab **Packages**.
2. Bấm vào gói **`bay-academy`**.
3. Ở cột phải, bấm **Package settings**.
4. *(Nếu gói chưa nối vào repo)* Ở mục **Manage Actions access**, đảm bảo repo `bayacademy` có quyền **Write** để workflow đẩy image mới.
5. Kéo xuống cuối trang tới mục **Danger Zone** → bấm **Change visibility**.
6. Chọn **Private**, gõ lại tên gói `bay-academy` để xác nhận và lưu. Từ lúc này chỉ máy chủ có `GHCR_TOKEN` quyền `read:packages` mới kéo được image.

#### Bước 4 — Lần triển khai đầu tiên (First Deploy)

1. **Kiểm tra tệp cấu hình trên máy chủ Lightsail (`/srv/bay`):**
   - Đảm bảo thư mục thuộc quyền user `deploy`: `sudo chown -R deploy:deploy /srv/bay`.
   - Đảm bảo đã có `/srv/bay/Caddyfile` và chứng chỉ Cloudflare Origin `/srv/bay/certs/origin.pem` (quyền `644`) + `/srv/bay/certs/origin-key.pem` (quyền `600`).
   - Đảm bảo `/srv/bay/.env` (quyền `600`) đã điền đầy đủ **5 biến bắt buộc khi chạy production** (ứng dụng sẽ tự kiểm tra khi khởi động và **dừng ngay lập tức** nếu thiếu hoặc không đạt chuẩn, chỉ ghi tên biến lỗi chứ không lộ giá trị):
     - `PAYLOAD_SECRET`: chuỗi ngẫu nhiên **≥ 32 ký tự** (tạo nhanh bằng `openssl rand -hex 32`).
     - `DATABASE_URI`: chuỗi kết nối PostgreSQL dạng `postgres://bay:<MAT_KHAU>@db:5432/bay` (trùng với `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`).
     - `NEXT_PUBLIC_SITE_URL`: phải là địa chỉ **HTTPS** hợp lệ (`https://bayacademy.com.vn`).
     - `SITE_ENV`: đặt `production` (để mở lập chỉ mục Google theo Mục 2).
     - `PRIVACY_HASH_SALT`: chuỗi ngẫu nhiên **≥ 32 ký tự** (tạo bằng `openssl rand -hex 32`, giữ cố định sau khi vận hành).
     - *(Tùy chọn)* `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID`: nếu bỏ trống, ứng dụng chỉ ghi 1 dòng cảnh báo nhẹ vào log và vẫn khởi động bình thường.
2. **Kích hoạt lần deploy đầu trên GitHub:**
   - Vào kho mã nguồn → tab **Actions** → chọn workflow **Deploy** ở cột bên trái.
   - Bấm nút **Run workflow** (góc phải) → chọn nhánh **`main`**, để trống ô **`sha`** (mặc định lấy commit mới nhất) → bấm **Run workflow**.
3. **Duyệt triển khai:**
   - Chờ bước **Build & Push Image (GHCR)** hiện dấu tích xanh (~2–4 phút).
   - Bước **Deploy to Production** sẽ chuyển sang trạng thái chờ duyệt (màu vàng). Bấm **Review deployments** → tick chọn **`production`** → bấm **Approve and deploy**.
4. **Kiểm tra sau khi deploy xong:**
   - Mở trình duyệt truy cập `https://bayacademy.com.vn/api/health`: phải trả HTTP `200` với `status: "ok"`, `db: "ok"`, `sha` khớp đúng mã commit vừa chạy và `buildTime` hợp lệ.
   - Mở trang chủ `https://bayacademy.com.vn/` và trang quản trị `https://bayacademy.com.vn/admin` để xác nhận hoạt động bình thường.
   - Thực hiện ngay **Bước 3** ở trên để chuyển gói GHCR `bay-academy` sang chế độ **Private**.

#### Script triển khai tự động trên máy chủ (`deploy/deploy.sh <sha>`)

Workflow SSH sẽ tự đồng bộ bản mới nhất của `deploy/deploy.sh`, `deploy/rollback.sh`, `docker-compose.prod.yml` vào `/srv/bay` rồi chạy `deploy/deploy.sh <sha>` (an toàn khi chạy lại nhiều lần — idempotent):

1. Lưu mã SHA đang chạy trong `/srv/bay/CURRENT` sang `/srv/bay/PREVIOUS` (nếu chạy lại đúng SHA hiện tại thì giữ nguyên `PREVIOUS`), đăng nhập GHCR bằng stdin (không lộ token) và kéo image `<sha>`.
2. Sao lưu nhanh cơ sở dữ liệu trước khi migrate bằng `pg_dump -Fc` vào `/srv/bay/backups/pre-deploy-<sha>.dump` (quyền `600`, tự giữ 5 bản gần nhất).
3. Chạy migration trong container one-off của image mới (`node /app/scripts/migrate.mjs`). Nếu migration lỗi → **dừng ngay**, hoàn toàn không đụng tới container `app` đang chạy.
4. Khởi động container `app` mới với `IMAGE_TAG=<sha>` và kiểm tra `/api/health` trả `200` kèm `sha` khớp trong tối đa **60 giây**.
5. Nếu đạt → ghi `CURRENT=<sha>`, dọn các image cũ trên máy chủ (giữ 3 bản gần nhất + bảo vệ `CURRENT`/`PREVIOUS`). Nếu lỗi → in log cuối của `app`, **tự động gọi `deploy/rollback.sh` quay về `PREVIOUS`** và thoát với mã lỗi `1` để báo đỏ trên GitHub Actions.
6. Có thể xem trước mọi lệnh mà không tác động hệ thống bằng `DRY_RUN=1 deploy/deploy.sh <sha>`.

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
| Trang lỗi sau deploy | Nếu healthcheck thất bại, hệ thống tự rollback về `PREVIOUS`. Nếu lỗi phát sinh sau đó, quay lui bằng **GitHub Actions (Cách 1)** hoặc **1 lệnh `/srv/bay/deploy/rollback.sh` (Cách 2)** bên dưới, rồi mở issue |
| Ứng dụng không khởi động được sau khi sửa `.env` | Xem log `docker compose -f /srv/bay/docker-compose.prod.yml logs --tail=50 app`: nếu báo thiếu biến môi trường production (`PAYLOAD_SECRET` ≥ 32 ký tự, `DATABASE_URI`, `NEXT_PUBLIC_SITE_URL` dùng `https://`, `SITE_ENV`, `PRIVACY_HASH_SALT` ≥ 32 ký tự), bổ sung đúng vào `/srv/bay/.env` rồi chạy lại deploy/rollback |
| DB hỏng/mất dữ liệu | Dừng app, khôi phục bản backup gần nhất (`pre-deploy-*.dump` hoặc `restore.sh`), thông báo tư vấn viên kiểm tra phiếu trong 24 giờ gần nhất |
| Máy chủ hết RAM | Kiểm tra swap, khởi động lại app; nếu lặp lại thì nâng gói |
| Bị spam form | Siết `RATE_LIMIT_FORM_PER_10MIN`, bật Cloudflare challenge cho trang có form |
| Lộ mật khẩu Admin | Đổi mật khẩu, đổi `PAYLOAD_SECRET` (đăng xuất mọi phiên), xem activity log |
| Lỗi SSL 525/526 từ Cloudflare | Kiểm tra `/srv/bay/certs/origin.pem` và `origin-key.pem` (đúng PEM, chưa bị thu hồi/hết hạn), xác nhận Cloudflare SSL mode là **Full (strict)**, chạy `docker compose -f docker-compose.prod.yml exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile` |

### Hướng dẫn quay lui (Rollback) từng bước

> **Nguyên tắc quan trọng về migration:** Mọi migration đều phải tương thích ngược ít nhất 1 phiên bản nên trong đa số tình huống bạn chỉ cần đổi lại image cũ (Cách 1 hoặc Cách 2) là website hoạt động bình thường ngay trong dưới 2 phút. Chỉ khi có migration **không tương thích ngược** mới cần khôi phục bản backup DB `pre-deploy` ở mục 3 bên dưới.

#### Cách 1 — Quay lui nhanh bằng GitHub Actions (không cần SSH, khuyên dùng)

1. Mở kho mã nguồn trên GitHub → chọn tab **Code** → bấm vào **Commits** trên nhánh `main` (hoặc mở tab **Actions → Deploy** và xem lần triển khai xanh gần nhất trước đó).
2. Sao chép **đầy đủ 40 ký tự mã commit SHA** của phiên bản ổn định muốn quay về (bấm biểu tượng Copy full SHA trên GitHub).
3. Vào tab **Actions** → chọn workflow **Deploy** ở cột bên trái.
4. Bấm nút **Run workflow** → dán 40 ký tự SHA cũ vào ô **`sha`** (giữ nguyên `force_rebuild` không tick) → bấm **Run workflow**.
5. Khi bước **Deploy to Production** chờ duyệt, bấm **Review deployments → Approve and deploy**.
6. Workflow sẽ tự nhận ra image của SHA cũ đã có sẵn trên GHCR nên bỏ qua bước build (chỉ mất vài giây), chuyển máy chủ về bản cũ và kiểm tra `/api/health` khớp đúng SHA cũ.

#### Cách 2 — Quay lui bằng 1 lệnh trực tiếp trên máy chủ (SSH)

1. Kết nối SSH vào máy chủ Lightsail bằng tài khoản `deploy`:
   ```bash
   ssh deploy@<SSH_HOST>
   ```
2. Chạy đúng **1 lệnh** để quay về ngay phiên bản trước đó (tự đọc từ `/srv/bay/PREVIOUS`):
   ```bash
   /srv/bay/deploy/rollback.sh
   ```
   *(Hoặc nếu muốn quay về một mã SHA cũ hơn bất kỳ:)*
   ```bash
   /srv/bay/deploy/rollback.sh <commit-sha-cu>
   ```
3. Script sẽ chuyển container `app` về image tương ứng (tự kéo từ GHCR nếu bản cũ đã bị dọn khỏi máy chủ), chờ `/api/health` trả `200` và khớp SHA trong tối đa 60 giây, rồi ghi lại `/srv/bay/CURRENT`.
4. Kiểm tra nhanh kết quả:
   ```bash
   cat /srv/bay/CURRENT
   curl -s https://bayacademy.com.vn/api/health
   ```
   *(Có thể chạy thử ở chế độ mô phỏng trước: `DRY_RUN=1 /srv/bay/deploy/rollback.sh`.)*

#### Cách 3 — Khôi phục cơ sở dữ liệu khi migration không tương thích ngược

Nếu bản deploy mới đã chạy một migration **không tương thích ngược** khiến ứng dụng bản cũ không thể đọc dữ liệu sau khi rollback, hãy khôi phục bản sao lưu tự động được tạo ngay trước lúc migrate (`/srv/bay/backups/pre-deploy-<NEW_SHA>.dump`):

```bash
cd /srv/bay

# 1. Xem danh sách các bản sao lưu pre-deploy gần nhất (mới nhất nằm trên cùng)
ls -lht /srv/bay/backups/pre-deploy-*.dump

# 2. Tạm dừng container app để không phát sinh ghi dữ liệu mới trong lúc khôi phục
docker compose -f docker-compose.prod.yml stop app

# 3. Khôi phục cơ sở dữ liệu từ bản dump trước lần deploy bị lỗi (thay <NEW_SHA> bằng SHA của bản lỗi)
docker compose -f docker-compose.prod.yml exec -T db sh -c \
  'pg_restore --clean --if-exists --no-owner --no-privileges -U "${POSTGRES_USER:-bay}" -d "${POSTGRES_DB:-bay}"' \
  < /srv/bay/backups/pre-deploy-<NEW_SHA>.dump

# 4. Quay ứng dụng về bản ổn định trước đó và xác minh /api/health
/srv/bay/deploy/rollback.sh
```

Sau khi khôi phục hoàn tất:
- Kiểm tra lại `https://bayacademy.com.vn/api/health`, trang chủ và trang quản trị `/admin`.
- Thông báo cho đội tư vấn đối chiếu lại các phiếu đăng ký hoặc tin nhắn Telegram phát sinh trong khoảng thời gian giữa lúc deploy lỗi và lúc khôi phục DB.

## 9. Checklist trước ngày ra mắt

- [ ] Đủ AC của E1–E8 xanh trên CI.
- [ ] Đã thử khôi phục backup thành công.
- [ ] Chính sách bảo mật, điều khoản đã đăng; form có ô đồng ý.
- [ ] Thông báo website với Bộ Công Thương (nếu website có chức năng đặt hàng/dịch vụ; xác nhận với tư vấn pháp lý).
- [ ] Google Search Console, sitemap đã gửi; GA4 đã gắn.
- [ ] Tài khoản Admin cá nhân cho từng người, không dùng chung.
- [ ] Redirect từ website cũ (nếu có) đã cấu hình.
