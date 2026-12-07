---
trigger: glob
globs: "src/**/*.ts, src/**/*.tsx"
description: "Quy chuẩn viết code TypeScript/Next.js/Payload cho BAY Academy."
---

# Quy chuẩn code

## Chung
- TypeScript `strict: true`, `noUncheckedIndexedAccess: true`. Cấm `any`; khi bắt buộc dùng `unknown` rồi thu hẹp kiểu.
- ESLint (next + typescript-eslint) + Prettier. Không tắt rule bằng comment nếu không ghi lý do ngay bên cạnh.
- Tên: biến/hàm `camelCase`, kiểu/component `PascalCase`, hằng `SCREAMING_SNAKE_CASE`, file component `PascalCase.tsx`, file khác `kebab-case.ts`.
- Code, tên biến, comment kỹ thuật viết tiếng Anh. Chữ hiển thị cho người dùng viết tiếng Việt.
- Hàm ngắn, một việc. File quá 300 dòng thì tách.

## Tầng nghiệp vụ `src/domain/`
- Hàm thuần, không import Payload hay Next. Nhận dữ liệu, trả kết quả hoặc lỗi có kiểu.
- Trạng thái, chuyển trạng thái, mã lỗi khai báo một chỗ: `src/domain/<module>/constants.ts`. Không viết chuỗi trạng thái rời rạc ở nơi khác.
- Lỗi nghiệp vụ dùng class `DomainError` có `code` (ví dụ `SEAT_UNAVAILABLE`, `INVALID_TRANSITION`) để giao diện dịch ra câu tiếng Việt.

## Dữ liệu và thời gian
- Tiền: số nguyên VND (`priceVnd: number`), định dạng bằng `formatVnd()` trong `src/lib/money.ts`.
- Ngày giờ: lưu UTC (ISO), tính "hôm nay", "hết hạn", lịch hiển thị theo `Asia/Ho_Chi_Minh` qua `src/lib/time.ts`. Cấm `new Date().getDate()` để so sánh ngày.
- Số điện thoại: chuẩn hóa về dạng `0xxxxxxxxx` trước khi lưu/so sánh (`normalizePhone()`).

## Next.js
- Mặc định Server Component. Chỉ dùng `"use client"` khi cần tương tác.
- Lấy dữ liệu bằng Payload Local API ở server (`getPayload`), không gọi REST nội bộ qua HTTP.
- Trang công khai dùng ISR/cache theo tag; hook `afterChange` của collection gọi `revalidateTag` tương ứng.
- Form công khai dùng Server Action, validate bằng zod ở server, có chống spam (honeypot + giới hạn tần suất theo IP/SĐT).
- Mọi trang có `generateMetadata`. Ảnh dùng `next/image` với kích thước rõ ràng.

## Chống hard-code (kiểm tra khi review)
- Không có mảng menu, danh sách nhóm khóa học, tên khóa học trong component.
- Block trang chủ nhận dữ liệu từ `resolveSlot(slotKey)`; không tự query theo điều kiện cứng.
- Ngưỡng (gom lớp, sắp đủ chỗ, cảnh báo) lấy từ `SiteSettings` hoặc từ bản ghi, có giá trị mặc định trong `SiteSettings`.
