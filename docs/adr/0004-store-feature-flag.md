# ADR-0004 — Store tồn tại sẵn nhưng tắt bằng feature flag

- Trạng thái: Đã chốt · 07/12/2026
- Quyết định: `SiteSettings.features.store` mặc định false. Collection sản phẩm có thể tạo sớm; khi tắt, mọi điểm hiển thị (menu, slot, tìm kiếm, `/store/*`) ẩn hoặc trả 404.
- Lý do: Ra mắt Học viện trước, bật Store không cần đổi cấu trúc.
