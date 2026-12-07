---
trigger: glob
globs: "src/collections/**, src/globals/**, src/access/**, src/hooks/**, src/migrations/**"
description: "Quy tắc khai báo collection, quyền, hook và migration Payload."
---

# Quy tắc Payload

- Mỗi collection một file trong `src/collections/`, `slug` dạng kebab-case số nhiều (`courses`, `classes`, `placement-items`).
- Bắt buộc khai báo `access` cho read/create/update/delete. Không để mặc định. Dùng hàm trong `src/access/` (`isAdmin`, `isAdminOrConsultant`, `isEditorOrAdmin`, `publishedOnly`).
- Nội dung công khai (courses, posts, pages...) bật `versions: { drafts: true }`. Truy vấn công khai luôn lọc `_status = published`.
- Trường `slug`: unique, tự sinh từ tiêu đề lần đầu, cho sửa; hook `afterChange` tạo bản ghi `redirects` khi slug đổi.
- Quan hệ đa loại (Placement trỏ tới course/post/product...) dùng `relationTo: [...]` polymorphic.
- Logic nghiệp vụ không viết trực tiếp trong hook. Hook chỉ gọi hàm trong `src/domain/`.
- Thao tác cần nhất quán (giữ chỗ, đổi trạng thái phiếu) chạy trong transaction: truyền `req` vào mọi lệnh Local API trong cùng thao tác để dùng chung transaction; khóa dòng lớp học bằng `SELECT ... FOR UPDATE` qua `payload.db.drizzle` trong `src/domain/registration/seat-service.ts`.
- Đổi schema: `pnpm payload migrate:create <ten>`; commit file migration; không sửa migration đã merge.
- Sau khi đổi collection: chạy `pnpm payload generate:types`, commit `payload-types.ts`.
- Trường hiển thị tiếng Việt trong Admin: đặt `label` tiếng Việt, `admin.description` giải thích khi trường khó hiểu.
