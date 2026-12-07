---
trigger: glob
globs: "tests/**, **/*.test.ts, **/*.spec.ts, playwright.config.ts, vitest.config.ts"
description: "Chiến lược và quy tắc viết test."
---

# Quy tắc test

- Mỗi tiêu chí AC-… trong `docs/04-acceptance-criteria.md` có ít nhất một test, tên test bắt đầu bằng mã: `it('AC-REG-05: ...')`.
- Unit (`tests/unit`): hàm thuần trong `src/domain/`, `src/lib/`. Nhanh, không DB.
- Integration (`tests/integration`): chạy Payload Local API với PostgreSQL thật (Docker, DB riêng cho test, reset mỗi file). Dùng cho quyền, hook, transaction, giữ chỗ.
- E2E (`tests/e2e`, Playwright): luồng người dùng chính trên viewport 375px và 1280px.
- Test đồng thời (AC-REG-05): dùng `Promise.all` gọi giữ chỗ song song, khẳng định chỉ đúng số chỗ còn lại thành công.
- Thời gian: dùng fake timers/inject `now`, không phụ thuộc giờ chạy. Có test cho mốc 00:00 giờ Việt Nam.
- Dữ liệu test tạo bằng factory trong `tests/factories/`, không dựa vào seed production.
- Không mock database trong test integration. Không dùng `test.skip`/`only` khi commit.
- CI chạy: lint → typecheck → unit → integration → build → e2e. Một bước đỏ là dừng.
