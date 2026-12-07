---
trigger: glob
globs: "Dockerfile, docker-compose*.yml, deploy/**, .github/workflows/**, Caddyfile"
description: "Quy tắc build, CI/CD và triển khai lên Lightsail."
---

# Quy tắc triển khai

Xem đầy đủ: `docs/06-deployment-ops.md`.

- Không build trên máy chủ (2 GB RAM). Image build trên GitHub Actions, đẩy lên GHCR, tag bằng commit SHA và `latest`.
- Dockerfile nhiều tầng, chạy bằng user không phải root, dùng `output: 'standalone'` của Next.js.
- `docker-compose.prod.yml` gồm: `app`, `db` (postgres, volume riêng), `caddy` (HTTPS). Giới hạn bộ nhớ: app 1 GB, db 512 MB.
- Deploy chỉ chạy từ nhánh `main` sau khi CI xanh: SSH → pull image theo SHA → `payload migrate` → `docker compose up -d` → kiểm tra `/api/health` trong 60 giây → lỗi thì tự quay về SHA trước.
- Migration phải tương thích ngược một phiên bản (thêm cột trước, xóa cột ở lần deploy sau).
- Không đổi cấu hình máy chủ (ufw, ssh, cron) trong PR ứng dụng; dùng PR riêng có nhãn `infra`.
