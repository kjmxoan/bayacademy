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
BACKUP_S3_ENDPOINT=         # endpoint S3-compatible (Cloudflare R2: https://<account-id>.r2.cloudflarestorage.com)
BACKUP_S3_BUCKET=           # tên bucket lưu backup (ví dụ: bayacademy-backups)
BACKUP_S3_ACCESS_KEY=
BACKUP_S3_SECRET_KEY=
BACKUP_S3_REGION=auto       # auto cho Cloudflare R2; ap-southeast-1 cho Lightsail bucket
BACKUP_AGE_RECIPIENT=       # PUBLIC key của age (age1...); TUYỆT ĐỐI KHÔNG lưu private key trên server
PRIVACY_HASH_SALT=CHANGE_ME_PRIVACY_SALT_32_CHARS  # bắt buộc trên production (>= 32 ký tự ngẫu nhiên, giữ cố định để băm SĐT ẩn danh BR-PRV-02)
GOOGLE_OAUTH_CLIENT_ID=     # tùy chọn (ACC-02): OAuth 2.0 Web Client ID trên Google Cloud Console (chỉ dùng ở server)
GOOGLE_OAUTH_CLIENT_SECRET= # tùy chọn (ACC-02): OAuth 2.0 Web Client Secret (chỉ dùng ở server, không dùng NEXT_PUBLIC_)
TZ=UTC
```

> **Lưu ý SEO (`SITE_ENV`) & Bảo mật ẩn danh (`PRIVACY_HASH_SALT`):**
> - Ứng dụng chỉ cho phép công cụ tìm kiếm thu thập dữ liệu (`Allow: /`, chặn `/admin`, `/api`, `/preview` và khai báo `Sitemap: <site>/sitemap.xml`) khi `SITE_ENV=production` (hoặc biến dự phòng `NEXT_PUBLIC_SITE_ENV=production`). Mọi bản chạy thử cục bộ (`SITE_ENV=local`), staging (`SITE_ENV=staging`), preview (`SITE_ENV=preview`) hoặc bỏ trống đều tự động trả về `Disallow: /` để Google không lập chỉ mục nhầm.
> - `PRIVACY_HASH_SALT` dùng để băm một chiều (HMAC-SHA256) số điện thoại khi Quản trị viên thực hiện ẩn danh dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP (`BR-PRV-02`). Trên môi trường `SITE_ENV=production` biến này là **bắt buộc** (tối thiểu 32 ký tự ngẫu nhiên) và **không được thay đổi tùy tiện** sau khi đã vận hành để đảm bảo tính nhất quán khi đếm/chống trùng.
> - **Đăng nhập học viên bằng Google (`ACC-02`, tùy chọn):**
>   1. Mở **Google Cloud Console → APIs & Services → Credentials → Create Credentials → OAuth client ID** (loại **Web application**).
>   2. Trong mục **Authorized redirect URIs**, khai báo chính xác: `https://bayacademy.com.vn/api/student-auth/google/callback` (khớp `NEXT_PUBLIC_SITE_URL` + `/api/student-auth/google/callback`).
>   3. Thêm hai biến chỉ dùng phía server vào `/srv/bay/.env` (quyền `600`, **không** đặt tiền tố `NEXT_PUBLIC_`):
>      ```
>      GOOGLE_OAUTH_CLIENT_ID=<client-id>.apps.googleusercontent.com
>      GOOGLE_OAUTH_CLIENT_SECRET=<client-secret>
>      ```
>   4. Khởi động lại container ứng dụng (`docker compose -f docker-compose.prod.yml up -d app`), sau đó vào `/admin/globals/site-settings` → tab **Vận hành** để bật cả **Bật tài khoản học viên** và **Cho phép đăng nhập bằng Google**. Khi thiếu 1 trong 2 biến, quản trị sẽ hiện cảnh báo và trang đăng nhập/đăng ký sẽ tự ẩn nút Google.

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
   - Mở trang chủ `https://bayacademy.com.vn/` và trang quản trị `https://bayacademy.com.vn/admin` để tạo tài khoản Quản trị viên đầu tiên và xác nhận hoạt động bình thường.
   - Thực hiện ngay **Bước 3** ở trên để chuyển gói GHCR `bay-academy` sang chế độ **Private**.

#### Bước 5 — Nạp nội dung khởi tạo cho máy chủ mới (chỉ Quản trị viên — OPS-01)

Image production chạy Next.js `standalone` (tối giản, không cài `tsx` nên không chạy được lệnh `pnpm seed` trên máy chủ). Sau khi tạo tài khoản Quản trị viên đầu tiên trên cơ sở dữ liệu trống, Quản trị viên có thể nạp nhanh bộ khung nội dung học viện ngay trên giao diện quản trị để biên tập viên chỉnh sửa thay thế:

1. Đăng nhập tài khoản **Quản trị viên (Admin)** tại `https://bayacademy.com.vn/admin`.
2. Ở thanh điều hướng bên trái, mục **Hệ thống**, chọn **Nạp nội dung khởi tạo** (`/admin/noi-dung-khoi-tao`). *(Trang và API `POST /api/admin/starter-content` chỉ mở cho Quản trị viên; Tư vấn viên, Biên tập viên và khách chưa đăng nhập bị chặn `401`/`403` và kiểm tra bảo vệ same-origin/CSRF.)*
3. Bấm **Xem trước** (`dryRun`) để xem số lượng bản ghi dự kiến tạo cho từng loại (không ghi vào cơ sở dữ liệu):
   - **Sẽ tạo:** 7 ảnh mẫu PNG lưu trực tiếp vào volume `media`, 3 địa điểm thực hành, 4 giảng viên, 2 bộ danh mục & 16 nhóm phân loại, 8 khóa học, 5 lớp khai giảng (ngày khai giảng tính tương đối từ ngày chạy, luôn ở tương lai), 3 dự án thực tế, 2 câu chuyện học viên, 3 bài viết, 5 trang tĩnh (4 điểm giá trị *Vì sao chọn BAY* + *Chính sách bảo mật*), 12 vị trí hiển thị, 9 mục hiển thị trang chủ (Hero, Showreel, Hot Trend, Vì sao chọn BAY), cùng **Cài đặt hệ thống** và **Menu điều hướng**.
   - **Tuyệt đối không tạo:** tài khoản người dùng (`users`), phiếu đăng ký (`registrations`), nhật ký chăm sóc (`registration-activities`) và khoản thu (`payments`).
4. Bấm **Nạp nội dung khởi tạo** và xác nhận trong hộp thoại. Toàn bộ dữ liệu chạy trong **1 giao dịch duy nhất** (lỗi giữa chừng sẽ tự hoàn tác sạch và xóa ảnh tạm đã ghi), ghi **Nhật ký hệ thống** (`/admin/collections/system-audit-logs`: ai chạy, lúc nào, số bản ghi tạo ra — không ghi bí mật môi trường), và chỉ chạy được khi cơ sở dữ liệu còn trống nội dung (`0` khóa học, `0` lớp học, `0` giảng viên; chạy lại lần hai bị chặn `409 Conflict`).
5. **Bắt buộc trước ngày ra mắt:** Mọi mục khởi tạo đều giữ nhãn **`[Mẫu]`** hoặc **`[Dữ liệu mẫu]`** để khối **Sẵn sàng ra mắt** tại `/admin/tinh-trang-he-thong` tự động phát hiện. Trước khi mở công khai website (`SITE_ENV=production`), biên tập viên và quản trị viên phải **thay thế toàn bộ nội dung `[Mẫu]` / `[Dữ liệu mẫu]` bằng thông tin thật của BAY Academy** (khóa học, lớp học, giảng viên, địa điểm, dự án, câu chuyện học viên, bài viết, thông tin liên hệ/chuyển khoản và rà soát Chính sách bảo mật) cho tới khi mục *Dữ liệu mẫu & thử nghiệm* chuyển sang trạng thái **Đạt (xanh)**.

#### Script triển khai tự động trên máy chủ (`deploy/deploy.sh <sha>`)

Workflow SSH sẽ tự đồng bộ bản mới nhất của các script trong `deploy/` (`deploy.sh`, `rollback.sh`, `backup.sh`, `restore.sh`, `healthwatch.sh`, `preflight.sh`, `logrotate-bay.conf`) và `docker-compose.prod.yml` vào `/srv/bay` rồi chạy `deploy/deploy.sh <sha>` (an toàn khi chạy lại nhiều lần — idempotent):

> **Lưu ý khi thay đổi `Caddyfile`:** Workflow `Deploy` **không** tự ghi đè `/srv/bay/Caddyfile` và không tự khởi động lại Caddy. Mỗi khi `Caddyfile` trong kho mã nguồn có thay đổi (ví dụ bổ sung header bảo mật `Content-Security-Policy: ... sandbox` cho tệp `*.svg`, cập nhật dải IP Cloudflare, hoặc thêm luật chuyển hướng), bắt buộc phải **cập nhật `Caddyfile` mới lên máy chủ `/srv/bay/Caddyfile`** rồi kiểm tra và nạp lại Caddy không gián đoạn:
> ```bash
> scp Caddyfile deploy@<SSH_HOST>:/srv/bay/Caddyfile
> ssh deploy@<SSH_HOST> "docker compose -f /srv/bay/docker-compose.prod.yml exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && docker compose -f /srv/bay/docker-compose.prod.yml exec caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile"
> ```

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
| Lịch | Cron **02:00 giờ VN hằng ngày** (`0 19 * * *` theo UTC) hoặc systemd timer (`Asia/Ho_Chi_Minh`) |
| Nội dung | `pg_dump -Fc` qua container `db` + nén `/app/media` (`media.tar.gz`) + `manifest.json` thành 1 gói `bay-<YYYYMMDD-HHmm>-<sha ngắn>.tar` |
| Mã hóa | **Mã hóa bắt buộc bằng `age` (khóa công khai `age1...`)** trước khi lưu và đẩy ra ngoài máy chủ; **private key tuyệt đối không lưu trên máy chủ** |
| Nơi lưu | Lưu trữ S3-compatible ngoài máy chủ (**Cloudflare R2 gói miễn phí 10 GB** hoặc AWS Lightsail bucket 1 USD/tháng 5 GB), kèm kiểm tra checksum SHA-256 sau upload |
| Chính sách giữ bản | Remote: **14 bản hằng ngày + 4 bản Chủ nhật gần nhất** · Local (`/srv/bay/backups`): **2 bản gần nhất** (không đụng `pre-deploy-*.dump`) |
| Trạng thái & cảnh báo | Ghi JSON trạng thái vào `/srv/bay/state/backup-status.json` (để trang quản trị Tình trạng E8-03 đọc); lỗi tự gửi cảnh báo vào nhóm Telegram nội bộ (không gửi dữ liệu nhạy cảm) |
| Kiểm tra & diễn tập | `deploy/restore.sh` (mặc định khôi phục vào DB tạm `bay_restore_check`) và `deploy/restore-drill.sh` (dựng cục bộ + migrate + kiểm tra `/api/health`); chạy thử **trước ngày ra mắt và mỗi quý** |
| Snapshot Lightsail | Chỉ chụp tay trước thay đổi lớn (0,05 USD/GB/tháng), xóa sau 7 ngày |

### Hướng dẫn thiết lập sao lưu & khôi phục từng bước (cho chủ dự án)

#### Bước 1 — Tạo bucket lưu trữ miễn phí trên Cloudflare R2

Cloudflare R2 miễn phí **10 GB lưu trữ/tháng** và **0 đồng phí tải về** (đủ dùng nhiều năm cho dữ liệu học viện):

1. Đăng nhập **Cloudflare Dashboard** → ở cột trái chọn **R2 Object Storage** (nếu lần đầu dùng, bấm bật R2 và xác nhận phương thức thanh toán — gói Free không trừ tiền trong hạn mức 10 GB).
2. Bấm **Create bucket** → đặt tên `bayacademy-backups` → Location chọn **Asia-Pacific (APAC)** → bấm **Create bucket**.
3. Quay lại trang tổng quan **R2** → bấm **Manage R2 API Tokens** → bấm **Create API token**:
   - **Token name:** `bayacademy-server-backup`
   - **Permissions:** chọn **Object Read & Write**
   - **Specify bucket(s):** chọn **Apply to specific buckets only** → chọn đúng **`bayacademy-backups`** (nguyên tắc quyền tối thiểu).
   - Bấm **Create API Token**.
4. Sao chép và lưu tạm 3 giá trị hiện ra *(chỉ hiện 1 lần)*:
   - **S3 API Endpoint** dạng `https://<account-id>.r2.cloudflarestorage.com` → dùng cho `BACKUP_S3_ENDPOINT`
   - **Access Key ID** → dùng cho `BACKUP_S3_ACCESS_KEY`
   - **Secret Access Key** → dùng cho `BACKUP_S3_SECRET_KEY`
   - *(Nếu dùng AWS Lightsail Object Storage 1 USD/tháng thay cho R2: tạo bucket vùng Singapore `ap-southeast-1`, lấy Access Key/Secret Key và đặt `BACKUP_S3_REGION=ap-southeast-1`.)*

#### Bước 2 — Tạo cặp khóa mã hóa `age` (làm trên máy cá nhân, KHÔNG làm trên máy chủ)

Bản sao lưu chứa họ tên, số điện thoại và lịch sử học viên nên **bắt buộc mã hóa** trước khi đưa ra khỏi máy chủ:

1. Cài công cụ `age` trên **máy tính cá nhân của chủ dự án**:
   - Windows (PowerShell): `winget install FiloSottile.age`
   - macOS: `brew install age`
   - Ubuntu/Debian: `sudo apt update && sudo apt install -y age`
2. Tạo cặp khóa mới:
   ```bash
   age-keygen -o bayacademy-backup-key.txt
   ```
3. Mở file `bayacademy-backup-key.txt` sẽ thấy 2 dòng quan trọng:
   - `# public key: age1...` → **Khóa công khai (Public key)**: chỉ dùng để *khóa* bản sao lưu, không mở được. Dán chuỗi `age1...` này vào biến `BACKUP_AGE_RECIPIENT` trên máy chủ.
   - `AGE-SECRET-KEY-1...` → **Khóa riêng (Private key)**: mở khóa được toàn bộ dữ liệu khách hàng. **TUYỆT ĐỐI KHÔNG đưa lên máy chủ, KHÔNG gửi qua chat/email thường, KHÔNG commit vào Git.**

#### Bước 3 — Nơi cất Private key an toàn (quy tắc tối thiểu 2 nơi độc lập)

> **Cảnh báo quan trọng:** Nếu mất **Private key (`AGE-SECRET-KEY-1...`)**, không ai có thể giải mã bất kỳ bản sao lưu nào — kể cả đội kỹ thuật. Hãy cất giữ cẩn thận ở **ít nhất 2 nơi độc lập**:

1. **Nơi 1 — Trình quản lý mật khẩu (Password Manager):** Lưu toàn bộ nội dung file `bayacademy-backup-key.txt` vào mục **Secure Note** tên `BAY Academy — Backup Private Key (age)` trong Bitwarden / 1Password / KeePassXC của chủ dự án (có bật xác thực 2 lớp).
2. **Nơi 2 — Bản dự phòng ngoại tuyến (USB hoặc giấy cất két):** Chép file vào 1 **USB dự phòng có đặt mật khẩu/mã hóa** (hoặc in mã ra giấy cất trong két sắt văn phòng/nhà riêng).
3. Sau khi đã kiểm tra mở đọc lại được từ cả 2 nơi, **xóa file tạm** `bayacademy-backup-key.txt` khỏi máy tính cá nhân.

#### Bước 4 — Cài công cụ và điền cấu hình trên máy chủ Lightsail

1. SSH vào máy chủ bằng tài khoản có quyền `sudo` và cài 3 công cụ cần thiết:
   ```bash
   sudo apt update && sudo apt install -y age rclone curl
   ```
2. Mở `/srv/bay/.env` (quyền `600`, thuộc user `deploy`) và điền đủ 6 dòng sau:
   ```bash
   BACKUP_S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
   BACKUP_S3_BUCKET=bayacademy-backups
   BACKUP_S3_ACCESS_KEY=<Access Key ID ở Bước 1>
   BACKUP_S3_SECRET_KEY=<Secret Access Key ở Bước 1>
   BACKUP_S3_REGION=auto
   BACKUP_AGE_RECIPIENT=age1<public-key ở Bước 2>
   ```
   *(Để nhận cảnh báo khi sao lưu lỗi, đảm bảo `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID` cũng đã cấu hình trong `/srv/bay/.env`.)*

#### Bước 5 — Chạy thử sao lưu lần đầu

Chạy bằng tài khoản `deploy` trên máy chủ:

```bash
# 1. Xem trước toàn bộ lệnh sẽ chạy (không tạo file, không upload)
DRY_RUN=1 /srv/bay/deploy/backup.sh

# 2. Chạy sao lưu thật lần đầu
/srv/bay/deploy/backup.sh

# 3. Kiểm tra kết quả trạng thái JSON
cat /srv/bay/state/backup-status.json
```

Xác nhận đủ 3 dấu hiệu thành công:
- `/srv/bay/state/backup-status.json` có `"status": "success"`, `sizeBytes > 0`, `"error": null`.
- `/srv/bay/backups/` có cặp file `bay-<YYYYMMDD-HHmm>-<sha>.tar.age` và `.sha256` (quyền `600`).
- Mở Cloudflare Dashboard → R2 → bucket `bayacademy-backups` → thư mục `backups/` thấy đúng cặp file đó.

#### Bước 6 — Cài lịch sao lưu tự động 02:00 giờ Việt Nam hằng ngày

**Cách A — Dùng `crontab` (đơn giản, khuyên dùng):**

Máy chủ Lightsail chạy giờ chuẩn UTC (`TZ=UTC`), Việt Nam là UTC+7 quanh năm (không đổi giờ mùa hè), nên **02:00 giờ VN = 19:00 UTC (`0 19 * * *`)**. Đăng nhập tài khoản `deploy`, chạy `crontab -e` và thêm dòng sau:

```cron
0 19 * * * /srv/bay/deploy/backup.sh >> /srv/bay/backups/cron.log 2>&1
```

**Cách B — Dùng `systemd` timer (chỉ định trực tiếp múi giờ `Asia/Ho_Chi_Minh`):**

Tạo `/etc/systemd/system/bay-backup.service`:
```ini
[Unit]
Description=BAY Academy encrypted daily backup
After=docker.service

[Service]
Type=oneshot
User=deploy
WorkingDirectory=/srv/bay
ExecStart=/srv/bay/deploy/backup.sh
```

Tạo `/etc/systemd/system/bay-backup.timer`:
```ini
[Unit]
Description=Run BAY Academy daily backup at 02:00 Vietnam time

[Timer]
OnCalendar=*-*-* 02:00:00 Asia/Ho_Chi_Minh
Persistent=true

[Install]
WantedBy=timers.target
```

Bật lịch chạy:
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now bay-backup.timer
systemctl list-timers bay-backup.timer
```

#### Bước 7 — Diễn tập khôi phục định kỳ (trước ngày ra mắt và mỗi quý)

Mỗi quý một lần (và bắt buộc 1 lần trước khi ra mắt chính thức), chạy diễn tập trên **máy tính cá nhân** để chứng minh bản sao lưu và private key đều hoạt động tốt:

1. Tạm lấy file private key `age` từ trình quản lý mật khẩu/USB (ví dụ lưu tạm tại `/tmp/bay-key.txt`, quyền `600`).
2. Đảm bảo đã có `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY`, `BACKUP_S3_SECRET_KEY` trong `.env` cục bộ (hoặc truyền qua môi trường).
3. Chạy **1 lệnh diễn tập toàn trình** (dựng Postgres cục bộ bằng `docker-compose.yml`, giải mã vào DB tạm `bay_restore_drill`, in bảng đối chiếu số liệu, chạy `pnpm payload migrate`, khởi động ứng dụng kiểm tra `/api/health` trả `200`, rồi tự dọn sạch DB tạm):
   ```bash
   deploy/restore-drill.sh latest --key /tmp/bay-key.txt
   ```
   *(Hoặc chỉ kiểm tra nhanh dữ liệu trong DB tạm `bay_restore_check` không chạy app: `deploy/restore.sh latest --target local --key /tmp/bay-key.txt` — hoặc truyền key qua stdin mà không ghi file: `deploy/restore.sh latest --target local --key - < /tmp/bay-key.txt`.)*
4. Đọc bảng báo cáo in ra (số phiếu đăng ký, số lớp học, số khoản thu, thời điểm phiếu mới nhất theo giờ VN) và đối chiếu xem khớp thực tế hay không.
5. **Xóa ngay file private key tạm:** `rm -f /tmp/bay-key.txt`.

## 7. Giám sát

Hệ thống giám sát gồm **3 lớp độc lập** (tổng chi phí 0 USD/tháng): giám sát từ bên ngoài mỗi 5 phút (báo kể cả khi cả máy chủ sập), kịch bản `healthwatch.sh` kiểm tra sâu trong máy chủ mỗi 15 phút, và trang quản trị **Tích hợp & Tình trạng hệ thống** (`/admin/tinh-trang-he-thong`) dành riêng cho Quản trị viên.

### 7.1. Giám sát Uptime từ bên ngoài (miễn phí — UptimeRobot hoặc Better Stack)

Dịch vụ bên ngoài gọi trực tiếp địa chỉ công khai `https://bayacademy.com.vn/api/health` mỗi **5 phút** để báo ngay qua Email/Telegram ngay cả khi máy chủ Lightsail mất nguồn hoặc mất mạng.

- **Kiểm tra dữ liệu trả về của `/api/health`:** Địa chỉ này chỉ trả các trường an toàn (`status`, `db`, `version`, `sha`, `buildTime`, `time` khi hoạt động bình thường — HTTP `200`; hoặc chỉ `{ "status": "error", "db": "error" }` khi lỗi DB — HTTP `503`), kèm header `Cache-Control: no-store`. Tuyệt đối không lộ biến môi trường, chuỗi kết nối cơ sở dữ liệu, mã lỗi nội bộ hay thông tin khách hàng.

#### Cách A — Thiết lập bằng UptimeRobot (gói Free, 50 monitor, chu kỳ 5 phút)

1. Đăng ký tài khoản miễn phí tại `https://uptimerobot.com` (nên dùng email quản trị và bật xác thực 2 lớp).
2. Bấm **+ Add New Monitor** và chọn:
   - **Monitor Type:** `HTTP(s) — Keyword` (nếu muốn kiểm tra cả nội dung phản hồi) hoặc `HTTP(s)`.
   - **Friendly Name:** `BAY Academy — Production Health`
   - **URL (or IP):** `https://bayacademy.com.vn/api/health`
   - **Keyword (nếu chọn Keyword):** `"db":"ok"` (chọn điều kiện *Alert when keyword is NOT present*).
   - **Monitoring Interval:** `5 minutes`.
3. Vào mục **Integrations & API / Alert Contacts**:
   - Thêm Email của chủ dự án và người phụ trách kỹ thuật.
   - *(Khuyên dùng)* Thêm cảnh báo Telegram (dùng webhook/bot hoặc tích hợp Telegram có sẵn của UptimeRobot) vào nhóm vận hành nội bộ.
4. Bấm **Create Monitor** và xác nhận trạng thái chuyển sang **Up (100%)**.

#### Cách B — Thiết lập bằng Better Stack Uptime (gói Free, chu kỳ 3 phút)

1. Đăng ký tài khoản miễn phí tại `https://betterstack.com/uptime`.
2. Chọn **Monitors → Create monitor**:
   - **URL to monitor:** `https://bayacademy.com.vn/api/health`
   - **Alert us when:** `URL doesn't contain keyword` → nhập `"status":"ok"`
   - **Check frequency:** `5 minutes` (hoặc `3 minutes` mặc định của gói Free).
   - **Request timeout:** `15 seconds`.
3. Ở phần **On-call escalation**, bật thông báo qua **Email** (và kết nối thêm **Telegram** hoặc ứng dụng di động Better Stack nếu muốn nhận thông báo đẩy tức thời).
4. Lưu lại và xác nhận trạng thái **Up**.

### 7.2. Giám sát định kỳ trên máy chủ (`deploy/healthwatch.sh`, mỗi 15 phút)

Workflow `Deploy` tự đồng bộ `deploy/healthwatch.sh` và `deploy/logrotate-bay.conf` lên `/srv/bay/deploy/` mỗi lần triển khai.

**6 hạng mục được kiểm tra mỗi 15 phút:**

1. **Sức khỏe ứng dụng (`/api/health`):** gọi trực tiếp qua mạng nội bộ Docker Compose, xác nhận HTTP `200`, `db=ok` và ghi nhận mã `sha` cùng độ trễ.
2. **Trạng thái container (`app`, `db`, `caddy`):** kiểm tra cả 3 container đều `running`/`healthy`, phát hiện số lần tự khởi động lại bất thường (≥ 3 lần cảnh báo `warn`, ≥ 10 lần báo `error`).
3. **Dung lượng ổ đĩa `/srv/bay`:** cảnh báo `warn` khi sử dụng **≥ 85%**, báo lỗi `error` khi **≥ 95%**.
4. **Bộ nhớ RAM & Swap:** cảnh báo khi RAM ≥ 85% (lỗi ≥ 95%) hoặc Swap ≥ 70% (lỗi ≥ 90%). Nếu RAM thường xuyên > 80% hoặc khi bật Store → nâng gói Lightsail 4 GB (24 USD/tháng) bằng snapshot.
5. **Tuổi bản sao lưu thành công gần nhất:** đọc `/srv/bay/state/backup-status.json`; báo lỗi nếu lần chạy gần nhất thất bại, cảnh báo `warn` nếu bản thành công gần nhất đã quá **26 giờ**.
6. **Chứng chỉ SSL Cloudflare Origin:** dùng `openssl` kiểm tra `/srv/bay/certs/origin.pem`; cảnh báo khi còn **≤ 30 ngày**, báo lỗi khi còn **≤ 7 ngày** hoặc thiếu tệp.

**Ghi trạng thái & cảnh báo chống spam:**

- Ghi nguyên tử (atomic) tệp `/srv/bay/state/system-status.json` (quyền `644`) để ứng dụng trong container đọc hiển thị trên trang quản trị.
- Tự gửi tin nhắn vào nhóm Telegram nội bộ khi có hạng mục chuyển sang `warn`/`error` và tự nhắn **"đã phục hồi"** khi trở về `ok`. Cùng một lỗi được lưu dấu vết tại `/srv/bay/state/healthwatch-alert-state.json` và **chỉ nhắc lại tối đa 6 giờ/lần** để tránh làm trôi nhóm chat.
- Token Telegram luôn truyền qua `curl --config -` (không hiện trên danh sách tiến trình); nội dung tin nhắn tuyệt đối không chứa dữ liệu khách hàng hay khóa bí mật.

**Cài lịch cron mỗi 15 phút (tài khoản `deploy` trên máy chủ):**

```bash
# 1. Tạo sẵn thư mục nhật ký và trạng thái
mkdir -p /srv/bay/logs /srv/bay/state

# 2. Chạy thử mô phỏng (không gửi Telegram thật, không ghi đè state)
DRY_RUN=1 /srv/bay/deploy/healthwatch.sh

# 3. Chạy thật lần đầu và xem tệp JSON sinh ra
/srv/bay/deploy/healthwatch.sh
cat /srv/bay/state/system-status.json

# 4. Thêm lịch cron chạy mỗi 15 phút (giữ nguyên dòng backup 02:00 VN đã cài ở Mục 6)
crontab -e
```

Thêm dòng sau vào crontab của tài khoản `deploy`:

```cron
*/15 * * * * /srv/bay/deploy/healthwatch.sh >> /srv/bay/logs/healthwatch.log 2>&1
```

### 7.3. Xoay vòng tệp nhật ký (`deploy/logrotate-bay.conf`)

- **Nhật ký container Docker:** dùng driver `json-file` giới hạn **10 MB × 3 file** mỗi service (cấu hình sẵn trong `docker-compose.prod.yml`).
- **Nhật ký cron sao lưu & giám sát:** dùng `deploy/logrotate-bay.conf` xoay vòng hằng ngày cho `/srv/bay/backups/cron.log` và `/srv/bay/logs/healthwatch.log` (giữ 14 ngày nén `gzip`, dùng `copytruncate`, quyền `640 deploy deploy`) để không làm đầy ổ đĩa.

Cài đặt một lần bằng tài khoản có quyền `sudo`:

```bash
sudo cp /srv/bay/deploy/logrotate-bay.conf /etc/logrotate.d/bay-academy
sudo chmod 644 /etc/logrotate.d/bay-academy

# Kiểm tra cấu hình ở chế độ mô phỏng (không lỗi cú pháp)
sudo logrotate -d /etc/logrotate.d/bay-academy
```

### 7.4. Cách đọc trang quản trị "Tích hợp & Tình trạng hệ thống"

Quản trị viên mở mục **Vận hành & Tích hợp → Tình trạng hệ thống** trên thanh menu trái (hoặc bấm liên kết **Tình trạng hệ thống →** ở góc trên Bảng điều khiển `/admin`, đường dẫn `/admin/tinh-trang-he-thong`).

- **Phân quyền nghiêm ngặt:** Chỉ tài khoản **Quản trị viên (Admin)** đang hoạt động mới truy cập được; Tư vấn viên và Biên tập viên bị ẩn menu và bị chặn `403` ở cả trang web lẫn API.
- **Ý nghĩa 4 màu trạng thái:**
  - **Xanh (`Hoạt động`):** Mục đang chạy tốt, không cần thao tác.
  - **Vàng (`Cần chú ý`):** Có dấu hiệu cần kiểm tra sớm (ví dụ ổ đĩa ≥ 85%, sao lưu quá 26 giờ, healthwatch quá 30 phút chưa cập nhật, thiếu 1 trường liên hệ/ngân hàng).
  - **Đỏ (`Lỗi`):** Sự cố cần xử lý ngay (mất kết nối DB, sao lưu gần nhất lỗi, container dừng, chứng chỉ sắp hết hạn).
  - **Xám (`Chưa cấu hình` / `Chưa kết nối`):** Chưa thiết lập biến môi trường hoặc chưa có tệp trạng thái (thường gặp trên môi trường thử nghiệm/máy phát triển — trang luôn hiển thị `"Chưa có dữ liệu"` gọn gàng, không báo lỗi sập trang).
- **Banner đầu trang:** Mỗi khi có ít nhất 1 mục Vàng hoặc Đỏ, đầu trang tự hiện khung cảnh báo liệt kê rõ từng việc cần làm bằng tiếng Việt dễ hiểu.
- **4 thẻ tổng quan:** **Website** (trạng thái, mã phiên bản 7 ký tự, thời gian chạy liên tục), **Cơ sở dữ liệu** (kết nối & độ trễ), **Sao lưu** (lần thành công gần nhất giờ VN, dung lượng, số bản đang giữ trên đám mây/máy chủ), **Máy chủ** (% ổ đĩa, % RAM, số ngày còn lại của chứng chỉ SSL Origin, trạng thái 3 container).
- **4 nhóm tích hợp:**
  1. **Thông báo nội bộ (Telegram Bot):** Xem đã cấu hình và kết quả lần gửi gần nhất; có nút **"Gửi tin thử"** (giới hạn **1 lần/phút**, gửi tin mẫu cố định không chứa dữ liệu khách hàng để kiểm tra kết nối nhóm Telegram).
  2. **Thanh toán & Liên hệ:** Kiểm tra đủ/thiếu trường VietQR (tuyệt đối **không hiển thị số tài khoản**) và Hotline/Zalo/Email trong Cài đặt hệ thống, kèm nút mở thẳng trang chỉnh sửa.
  3. **Máy chủ & Sao lưu:** Hiển thị trạng thái **Đã cấu hình / Chưa cấu hình** của sao lưu R2 (tuyệt đối **không hiện khóa bí mật**) và thời điểm cập nhật gần nhất của Healthwatch (quá 30 phút hiện cảnh báo vàng).
  4. **Đề xuất kết nối:** Google Search Console, Google Analytics 4 và Zalo OA (hiện nhãn `Chưa kết nối` kèm liên kết tài liệu hướng dẫn thiết lập).

## 8. Xử lý sự cố

| Tình huống | Làm gì |
| --- | --- |
| Trang lỗi sau deploy | Nếu healthcheck thất bại, hệ thống tự rollback về `PREVIOUS`. Nếu lỗi phát sinh sau đó, quay lui bằng **GitHub Actions (Cách 1)** hoặc **1 lệnh `/srv/bay/deploy/rollback.sh` (Cách 2)** bên dưới, rồi mở issue |
| Ứng dụng không khởi động được sau khi sửa `.env` | Xem log `docker compose -f /srv/bay/docker-compose.prod.yml logs --tail=50 app`: nếu báo thiếu biến môi trường production (`PAYLOAD_SECRET` ≥ 32 ký tự, `DATABASE_URI`, `NEXT_PUBLIC_SITE_URL` dùng `https://`, `SITE_ENV`, `PRIVACY_HASH_SALT` ≥ 32 ký tự), bổ sung đúng vào `/srv/bay/.env` rồi chạy lại deploy/rollback |
| DB hỏng/mất dữ liệu | Dừng app, khôi phục bản backup gần nhất (`pre-deploy-*.dump` hoặc `deploy/restore.sh ... --confirm-overwrite`), thông báo tư vấn viên kiểm tra phiếu trong 24 giờ gần nhất |
| Nhận cảnh báo Telegram "Sao lưu tự động THẤT BẠI" | Xem `/srv/bay/state/backup-status.json` và `/srv/bay/backups/cron.log` để biết bước lỗi (thường do hết hạn R2 API token, hết dung lượng ổ đĩa, hoặc `db` tạm dừng). Sửa nguyên nhân rồi chạy tay `/srv/bay/deploy/backup.sh` xác nhận `"status": "success"` |
| Cảnh báo Healthwatch (ổ đĩa ≥ 85%, RAM cao, container restart, chứng chỉ sắp hết hạn) hoặc quá 30 phút chưa cập nhật | Mở `/admin/tinh-trang-he-thong` xem mục nào đang báo vàng/đỏ; trên máy chủ kiểm tra `/srv/bay/logs/healthwatch.log`, `docker compose -f /srv/bay/docker-compose.prod.yml ps` và `df -h /srv/bay`; chạy tay `/srv/bay/deploy/healthwatch.sh` sau khi khắc phục để xác nhận gửi tin `"đã phục hồi"` |
| Mất hoàn toàn máy chủ Lightsail | Thực hiện quy trình **Khôi phục toàn bộ khi mất máy chủ (Disaster Recovery)** bên dưới bằng bản sao lưu mới nhất trên Cloudflare R2 và private key `age` |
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

### Xử lý khi mất hoàn toàn máy chủ (Disaster Recovery)

Khi máy chủ Lightsail bị hỏng hoàn toàn hoặc mất dữ liệu ổ đĩa, làm theo đúng 7 bước sau để dựng lại website từ bản sao lưu mã hóa trên Cloudflare R2 (thời gian dự kiến 20–30 phút):

1. **Tạo máy chủ Lightsail mới:** Tạo instance Ubuntu LTS mới (Singapore, gói 12 USD) theo **Mục 3** (mở cổng 22/80/443, cài Docker + Compose plugin, tạo swap 2 GB, tạo user `deploy`, cài `sudo apt install -y age rclone curl`).
2. **Trỏ lại địa chỉ IP:** Gắn lại **Static IP** cũ sang máy chủ mới trên AWS Lightsail (hoặc cập nhật bản ghi A `@` và `www` trong Cloudflare DNS sang IP mới), đồng thời cập nhật lại 2 secret `SSH_HOST` và `SSH_KNOWN_HOSTS` trong GitHub Environment `production`.
3. **Khôi phục tệp cấu hình nền trên `/srv/bay`:**
   - Lấy lại `/srv/bay/.env` (quyền `600`, thuộc user `deploy`) từ trình quản lý mật khẩu — **bắt buộc giữ nguyên `PAYLOAD_SECRET` và `PRIVACY_HASH_SALT` cũ** cùng các biến `BACKUP_S3_*` và `BACKUP_AGE_RECIPIENT`.
   - Tạo mới (hoặc khôi phục) chứng chỉ Cloudflare Origin vào `/srv/bay/certs/origin.pem` (`644`) và `origin-key.pem` (`600`).
   - Sao chép `Caddyfile` từ nhánh `main` trên GitHub vào `/srv/bay/Caddyfile`.
4. **Chạy workflow `Deploy` trên GitHub Actions trước:**
   - Mở GitHub → **Actions → Deploy → Run workflow** (để trống ô `sha`) → bấm **Approve and deploy**.
   - Bước này tự đồng bộ `docker-compose.prod.yml` và các script trong `deploy/`, khởi động `db` trống đã chạy migration, bật `app` + `caddy`, tạo sẵn `/srv/bay/state` và ghi mã phiên bản vào `/srv/bay/CURRENT` (bắt buộc có trước khi chạy khôi phục để luôn dùng đúng image theo SHA, không rơi về tag `latest`).
5. **Khôi phục dữ liệu + ảnh media từ Cloudflare R2:**
   - Tạm chép private key `age` (từ trình quản lý mật khẩu hoặc USB dự phòng) lên `/tmp/bay-key.txt` (`chmod 600 /tmp/bay-key.txt`).
   - Chạy kiểm tra thử vào DB tạm `bay_restore_check` trước (tùy chọn nhưng khuyên dùng):
     ```bash
     /srv/bay/deploy/restore.sh latest --target server --key /tmp/bay-key.txt --drop-temp-db
     ```
   - Chạy khôi phục chính thức ghi đè vào DB thật và thư mục ảnh `media` *(script sẽ yêu cầu gõ lại chính xác tên DB `bay` để xác nhận, tự tạo bản `pre-restore-*.dump` dự phòng, dừng `app` trong lúc khôi phục, rồi tự khởi động lại `app` với đúng `IMAGE_TAG` trong `/srv/bay/CURRENT` và kiểm tra `/api/health`; nếu xảy ra lỗi giữa chừng script vẫn tự bật lại `app` và in lệnh khôi phục từ bản `pre-restore-*.dump`)*:
     ```bash
     /srv/bay/deploy/restore.sh latest --target server --key /tmp/bay-key.txt --confirm-overwrite
     ```
6. **Xóa ngay private key khỏi máy chủ và cài lại lịch sao lưu & giám sát:**
   ```bash
   rm -f /tmp/bay-key.txt
   ```
   Cài lại lịch cron sao lưu 02:00 giờ VN (Mục 6, Bước 6), lịch cron giám sát mỗi 15 phút `healthwatch.sh` và `logrotate` (Mục 7.2 & 7.3), rồi chạy thử `/srv/bay/deploy/backup.sh` và `/srv/bay/deploy/healthwatch.sh` để xác nhận cả hai hoạt động bình thường.
7. **Xác minh & đối chiếu vận hành:**
   - Kiểm tra `https://bayacademy.com.vn/api/health`, trang chủ, ảnh khóa học và trang quản trị `/admin`.
   - Thông báo đội tư vấn rà soát nhóm Telegram thông báo phiếu mới từ **02:00 sáng cùng ngày** đến thời điểm sự cố để nhập lại (bằng nút *Tạo phiếu thủ công*) những phiếu khách vừa đăng ký sau bản sao lưu gần nhất.

## 9. Checklist trước ngày ra mắt

Checklist đầy đủ theo 4 mốc (**T-7 ngày**, **T-1 ngày**, **Ngày ra mắt**, **T+1 ngày & hậu bàn giao**) kèm phân công rõ **Chủ dự án / Kỹ thuật**, lệnh kiểm tra máy chủ (`deploy/preflight.sh --launch`) và lệnh kiểm tra ngoài (`deploy/smoke.sh` / workflow **Smoke production**) được duy trì tập trung tại:

- 👉 **[docs/07-launch-checklist.md](07-launch-checklist.md)**

Tóm tắt quy trình kiểm tra nhanh trước khi mở công khai:

1. Mở `/admin/tinh-trang-he-thong` → kiểm tra khối **Sẵn sàng ra mắt** đạt 6/6 mục (không còn dữ liệu mẫu/tài khoản `.test`, có ≥ 2 Admin, đủ Site Settings, đã xuất bản Chính sách bảo mật & Điều khoản, có OG Image & Favicon).
2. Trên máy chủ Lightsail (user `deploy`), chạy `/srv/bay/deploy/preflight.sh --launch` và xác nhận thoát mã `0` (**KẾT QUẢ: ĐẠT**, bao gồm xác nhận đã gỡ header `X-Robots-Tag: noindex, nofollow` trên trang công khai).
3. Từ máy cá nhân hoặc GitHub Actions (**Smoke production**), chạy `bash deploy/smoke.sh https://bayacademy.com.vn --expect-indexing` và xác nhận 11/11 mục **ĐẠT** *(trước ngày ra mắt khi `SITE_ENV=staging`, chạy với `--expect-noindex` để xác nhận `/robots.txt` chặn `Disallow: /`, trang công khai trả `X-Robots-Tag: noindex, nofollow` kèm thẻ `<meta name="robots" content="noindex, nofollow">`, và `/sitemap.xml` trả rỗng)*.

> **Ghi chú bộ nhớ đệm (Cache) trang công khai cho Cloudflare:** Các trang công khai chính (`/`, `/courses/`, `/courses/{slug}/`, `/projects/`, `/projects/{slug}/`, `/blog/`, `/blog/{slug}/`, `/p/{slug}/`, `/service/{slug}/`) trả `Cache-Control` cho phép Cloudflare lưu đệm ngắn hạn 60 giây (`s-maxage=60, stale-while-revalidate=300`) và tự làm mới tức thì phía máy chủ khi biên tập viên lưu nội dung (`revalidatePublicCache`). Riêng `/admin`, `/api`, `/preview`, chế độ Xem trước nháp (Draft Mode), trang danh sách có tham số lọc query string (`?linh-vuc=…`, `?page=…`) và mọi phản hồi có `Set-Cookie` luôn giữ `no-store`.
