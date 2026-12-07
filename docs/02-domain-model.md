# 02 — Mô hình dữ liệu

Mỗi mục dưới đây là một Payload collection (hoặc global). Trường `id`, `createdAt`, `updatedAt` có sẵn, không liệt kê. Ký hiệu: **GĐ1** làm ngay, **GĐ2** tạo collection nhưng có thể để trống/ẩn.

## 1. Sơ đồ quan hệ

```mermaid
erDiagram
  COURSE ||--o{ CLASS : "có nhiều đợt"
  COURSE }o--o{ TERM : "phân loại"
  COURSE }o--o{ PERSON : "giảng viên"
  CLASS }o--|| LOCATION : "tại"
  CLASS }o--o{ PERSON : "giảng viên"
  TESTIMONIAL }o--o| COURSE : "về khóa"
  TESTIMONIAL }o--o| PERSON : "của"
  POST }o--o{ TERM : "phân loại"
  VOCABULARY ||--o{ TERM : "gồm"
  TERM o|--o{ TERM : "cha-con"
  SLOT ||--o{ PLACEMENT_ITEM : "chứa"
  PLACEMENT_ITEM }o--|| CONTENT_ANY : "trỏ polymorphic"
  PAGE ||--o{ SLOT : "xếp các slot"
  MENU_ITEM }o--o| TERM : "trỏ"
  MENU_ITEM }o--o| CONTENT_ANY : "trỏ"
  REGISTRATION }o--|| COURSE : "muốn học"
  REGISTRATION }o--o| CLASS : "giữ chỗ tại"
  REGISTRATION }o--o| LOCATION : "muốn học tại"
  REGISTRATION }o--o| USER : "tư vấn viên phụ trách"
  REGISTRATION ||--o{ ACTIVITY : "lịch sử"
  REGISTRATION ||--o{ PAYMENT : "khoản thu"
  PRODUCT ||--o{ PRODUCT_VARIANT : "biến thể (GĐ2)"
```

`CONTENT_ANY` = một trong: courses, classes, posts, services, products, testimonials, people, pages.

## 2. Lớp Content

### `courses` (GĐ1, drafts)
| Trường | Kiểu | Ghi chú |
| --- | --- | --- |
| title | text, bắt buộc | |
| slug | text, unique | URL `/courses/{slug}/` |
| summary | textarea | 1–2 câu cho thẻ |
| heroImage | upload → media | |
| intro, outcomes, prerequisites, curriculum | richText | Giới thiệu · Đầu ra · Điều kiện đầu vào · Nội dung chương trình |
| audienceNote | richText | Đối tượng |
| learningMode | select: offline, online, hybrid | |
| instructors | relationship → people, nhiều | |
| referencePriceVnd | number (int ≥ 0) | Giá tham khảo khi chưa có lớp |
| faq | array {question, answer} | |
| terms | relationship → terms, nhiều | Taxonomy |
| acceptsWaitlist | checkbox, mặc định true | Cho phép form chờ khi không có lớp |
| waitlistThreshold | number, để trống = dùng SiteSettings | Ngưỡng gom lớp |
| availableLocations | relationship → locations, nhiều | Địa điểm hiện trong form chờ |
| seo | group (plugin SEO) | |

### `classes` (GĐ1)
| Trường | Kiểu | Ghi chú |
| --- | --- | --- |
| course | relationship → courses, bắt buộc | |
| name | text | Tự gợi ý: "{Course} – {Location} – {MM/YYYY}" |
| location | relationship → locations, bắt buộc | |
| startDate | date, bắt buộc | |
| endDate | date | |
| scheduleNote | textarea | "Thứ 7–CN, 8:00–11:30" |
| instructors | relationship → people | |
| capacity | number int > 0, bắt buộc | |
| priceVnd | number int ≥ 0, bắt buộc | Học phí thực tế |
| registrationDeadline | date | Sau mốc này tự Đóng đăng ký |
| publishStatus | select: draft, published, hidden, cancelled | Admin đặt |
| manuallyClosed | checkbox | Admin đóng sớm |
| postponed | checkbox + postponedNote | |
| *seatsTaken* | tính toán, không lưu tay | Xem BR-CLS-02 |
| *enrollmentStatus* | tính toán | open · almost_full · full · closed |
| *progressStatus* | tính toán | upcoming · ongoing · finished |

### Các collection nội dung khác
| Collection | GĐ | Trường chính |
| --- | --- | --- |
| `posts` | 1 | title, slug, excerpt, cover, body (richText), author → people, terms, publishedAt, seo |
| `people` | 1 | name, slug, roleTitle, avatar, bio, kind (instructor, staff, pilot, expert, alumni — nhiều) |
| `testimonials` | 1 | quote, authorName, author → people (tuỳ chọn), course → courses (tuỳ chọn), photo/video URL, rating |
| `locations` | 1 | name, slug, city, address, mapUrl, active |
| `services` | 1 | title, slug, summary, body, priceNote, ctaType (contact, form), seo |
| `pages` | 1 | title, slug (`/p/{slug}/`), slots (danh sách slot theo thứ tự), seo |
| `media` | 1 | upload, alt (bắt buộc), focal point |
| `products` | 2 | title, slug, brand, gallery, specs (json theo 4 nhóm), terms, seo |
| `product-variants` | 2 | product, name, sku, priceVnd, stock, image |

## 3. Lớp Taxonomy

| Collection | Trường |
| --- | --- |
| `vocabularies` | name ("Lĩnh vực", "Đối tượng", "Hình thức", "Tag"), key, appliesTo (multi: courses, posts, products, services), hierarchical (bool), multiple (bool), visible (bool) |
| `terms` | vocabulary, name, slug (unique trong vocabulary), parent → terms, order, visible, description, icon |

Ví dụ seed: vocabulary "Lĩnh vực" (cây): Chứng chỉ UAV › Hạng A, Hạng B · Flycam › Ready to Fly, Cinematic · FPV › Ready to Fly, Cinematic · Dù lượn › Không động cơ, Paramotor.

## 4. Lớp Placement

| Collection | Trường |
| --- | --- |
| `slots` | key (unique, ví dụ `home.hot_trend`), label, enabled, mode (manual, auto, mixed), allowedTypes (multi), limit, autoRule (group: source type, filter theo term/trạng thái, sort), emptyBehavior (hide), title/subtitle hiển thị |
| `placement-items` | slot, content (polymorphic), order (int), startAt, endAt, note |

Slot mặc định trang chủ (seed): `home.hero`, `home.hot_trend`, `home.courses`, `home.schedule` (lịch khai giảng, auto), `home.why_bay`, `home.community`, `home.store` (ẩn khi tắt Store). Slot trang khóa học: `course.testimonials`.

## 5. Lớp Navigation

| Thành phần | Trường |
| --- | --- |
| global `navigation` | header: mảng menu item; footer: các cột menu item |
| menu item | label, linkType (term, content, page, url), target, children (tối đa 2 cấp), visible, featureFlag (tuỳ chọn, ví dụ `store`) |
| `redirects` | from, to, type 301/302 (plugin redirects chính thức) |

## 6. Lớp Commerce / CRM

### `registrations` (GĐ1) — phiếu đăng ký
| Trường | Kiểu | Ghi chú |
| --- | --- | --- |
| code | text unique, chỉ đọc | `BAY-YYMM-XXXX`, dùng làm nội dung chuyển khoản |
| type | select: class, waitlist | Có chọn lớp hay chỉ đăng ký chờ |
| status | select | Xem state machine trong `03-business-rules.md` |
| fullName | text | ≥ 2 ký tự |
| phone | text | Chuẩn hóa `0xxxxxxxxx` |
| email | email, tuỳ chọn | |
| course | relationship → courses, bắt buộc | |
| class | relationship → classes | Bắt buộc khi status = HELD/PAID |
| preferredLocation | relationship → locations | Bắt buộc khi type = waitlist |
| preferredMonth | text `YYYY-MM` | |
| preferredSlot | select: weekend, weekday, flexible | |
| note | textarea | |
| consentAt | date, bắt buộc | Thời điểm khách tick đồng ý |
| source | select: web, phone, zalo, walk_in, other | Admin nhập tay dùng phone/zalo |
| utm | group (source, medium, campaign) | |
| assignedTo | relationship → users (role consultant/admin) | |
| nextFollowUpAt | date | Hẹn gọi lại |
| heldAt, paidAt, cancelledAt | date | Tự điền khi chuyển trạng thái |
| cancelReason | select + text | Bắt buộc khi CANCELLED |
| amountDueVnd | number | Lấy từ class.priceVnd lúc giữ chỗ, có thể sửa (giảm giá) bởi Admin |

### `registration-activities` (GĐ1)
registration, actor → users (rỗng = hệ thống/khách), kind (status_change, call, note, resubmit, assign, payment), fromStatus, toStatus, note, at.

### `payments` (GĐ1)
registration, amountVnd, method (bank_transfer, cash), paidAt, bankRef, recordedBy → users, note. Tổng payments ≥ amountDueVnd thì cho phép chuyển PAID.

### GĐ2: `orders`, `order-lines`, `promotion-rules`, `vouchers`, `entitlements`
Đã mô tả ở tài liệu tư vấn. Không tạo ở GĐ1 trừ khi ticket yêu cầu.

## 7. Global `site-settings`
| Nhóm | Trường |
| --- | --- |
| features | store (bool, false), accounts (bool, false), onlinePayment (bool, false) |
| thresholds | waitlistThresholdDefault (5), almostFullSeats (2), alertNewHours (24), alertHeldDays (3) |
| bank | bankBin, accountNumber, accountName (cho VietQR) |
| contact | hotline, zaloUrl, fanpageUrl, address |
| legal | privacyPolicyPage → pages, consentText |

## 8. Người dùng Admin `users`
email, name, roles (multi: admin, consultant, editor), active. Xem `05-roles-permissions.md`.
