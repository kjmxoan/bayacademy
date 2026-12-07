---
trigger: model_decision
description: "Áp dụng khi tạo nhánh, commit, mở hoặc cập nhật pull request."
---

# Quy trình Git

- Nhánh: `feat/<ticket>-<mo-ta>`, `fix/...`, `chore/...`, `docs/...`, `infra/...`. Mỗi nhánh một ticket.
- Commit: Conventional Commits, tiếng Anh, có mã ticket: `fix(placement): hide expired items at VN midnight (E3-04)`.
- PR nhỏ (dưới ~400 dòng thay đổi, không tính migration và types sinh tự động).
- Mô tả PR theo mẫu `.github/pull_request_template.md`: Ticket · Thay đổi gì · Tiêu chí AC đã phủ · Ảnh chụp (nếu có UI) · Migration · Rủi ro · Đã chạy lệnh gì.
- `main` được bảo vệ: cần CI xanh; không push thẳng, không force-push, không rewrite lịch sử nhánh người khác.
- Gắn nhãn: `schema` khi có migration, `infra` khi đụng hạ tầng, `breaking` khi đổi hành vi đã nghiệm thu.
