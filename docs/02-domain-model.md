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
  PROJECT }o--o{ TERM : "phân loại"
  PROJECT }o--o{ COURSE : "liên quan"
  PROJECT }o--o{ PERSON : "phi công/ekip"
  STUDENT_STORY }o--|| COURSE : "đã học"
  STUDENT_STORY }o--o| CLASS : "đợt học"
  STUDENT_STORY }o--o| PERSON : "học viên"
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

`CONTENT_ANY` = một trong: courses, classes, posts, projects, student-stories, services, products, testimonials, people, pages.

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
| videos | array (`videos[]`) | Video giới thiệu/thực hành của khóa học (xem định nghĩa `videos[]` bên dưới) |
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

### Trường dùng chung `videos[]` (GĐ1)
Mảng video nhúng dùng trên `courses`, `projects`, `student-stories` (và tuỳ chọn trên `services`, `posts`). Video dài luôn lưu trên YouTube/Vimeo, không upload trực tiếp lên máy chủ (xem `BR-VID-01`, `BR-VID-02`).

| Trường con | Kiểu | Ghi chú |
| --- | --- | --- |
| provider | select: youtube, vimeo | Mặc định `youtube` |
| url | text, bắt buộc | Link YouTube/Vimeo hợp lệ; server validate và chuẩn hóa |
| videoId | text, tự trích xuất | Mã video trích từ `url` khi lưu |
| title | text, bắt buộc | Tiêu đề video (hiển thị & JSON-LD `VideoObject`) |
| poster | upload → media | Ảnh đại diện/thumbnail (có `alt` tiếng Việt) cho façade click-to-play |
| durationSec | number (int > 0, tuỳ chọn) | Thời lượng giây cho JSON-LD `VideoObject` |
| caption | textarea | Mô tả ngắn video |
| featured | checkbox, mặc định false | Đánh dấu video nổi bật nhất của bản ghi |

### `projects` (GĐ1, drafts) — dự án thực tế
| Trường | Kiểu | Ghi chú |
| --- | --- | --- |
| title | text, bắt buộc | Tên dự án / job thực tế |
| slug | text, unique | URL `/projects/{slug}/`, khóa bất biến sau lần đầu xuất bản |
| summary | textarea | 1–2 câu cho thẻ dự án và mô tả SEO mặc định |
| clientName | text | Tên khách hàng/đối tác (tuỳ chọn) |
| projectDate | date | Thời điểm triển khai dự án (lưu UTC) |
| cover | upload → media, bắt buộc | Ảnh bìa dự án (bắt buộc có `alt` tiếng Việt) |
| videos | array (`videos[]`) | Video sản phẩm/hậu trường dự án (BR-VID-01, BR-VID-02) |
| gallery | array `{image → media, caption}` | Bộ ảnh thực tế dự án |
| body | richText | Bối cảnh, thiết bị bay, thách thức và kết quả |
| terms | relationship → terms, nhiều | Phân loại lĩnh vực (cinematic, sự kiện, khảo sát, nông nghiệp…) |
| relatedCourses | relationship → courses, nhiều | Khóa học liên quan giúp học viên làm được job tương tự |
| crew | relationship → people, nhiều | Phi công / ekip thực hiện |
| seo | group (plugin SEO) | |

### `student-stories` (GĐ1, drafts) — câu chuyện học viên
| Trường | Kiểu | Ghi chú |
| --- | --- | --- |
| title | text, bắt buộc | Tiêu đề câu chuyện |
| studentName | text, bắt buộc | Tên học viên hiển thị |
| student | relationship → people, tuỳ chọn | Hồ sơ cựu học viên (nếu có) |
| avatar | upload → media | Ảnh đại diện học viên (có `alt` tiếng Việt) |
| course | relationship → courses, bắt buộc | Khóa học đã học; dùng để tự hiển thị trong slot `course.stories` |
| class | relationship → classes, tuỳ chọn | Đợt học học viên tham gia |
| outcomeHeadline | text, bắt buộc | Kết quả/job thật đạt được sau khóa học |
| summary | textarea | Tóm tắt ngắn câu chuyện |
| body | richText | Hành trình từ lúc học tới lúc đi làm job thực tế |
| videos | array (`videos[]`) | Video phỏng vấn hoặc sản phẩm thực tế của học viên |
| gallery | array `{image → media, caption}` | Ảnh sản phẩm / hậu trường |
| consentConfirmed | checkbox, mặc định false | **Bắt buộc `true` mới được xuất bản** (BR-STY-01) |
| consentNote | text | Ghi nguồn xác nhận đồng ý của học viên (Zalo/email/văn bản), bắt buộc khi `consentConfirmed = true` |
| publishedAt | date | Thời điểm xuất bản (UTC) |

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
| `vocabularies` | name ("Lĩnh vực", "Đối tượng", "Hình thức", "Tag"), key, appliesTo (multi: courses, posts, projects, products, services), hierarchical (bool), multiple (bool), visible (bool) |
| `terms` | vocabulary, name, slug (unique trong vocabulary), parent → terms, order, visible, description, icon |

Ví dụ seed: vocabulary "Lĩnh vực" (cây): Chứng chỉ UAV › Hạng A, Hạng B · Flycam › Ready to Fly, Cinematic · FPV › Ready to Fly, Cinematic · Dù lượn › Không động cơ, Paramotor.

## 4. Lớp Placement

| Collection | Trường |
| --- | --- |
| `slots` | key (unique, ví dụ `home.hot_trend`), label, enabled, showBackdropMedia (bool, mặc định true, chỉ áp dụng cho `home.hero` — UI-10), mode (manual, auto, mixed), allowedTypes (multi), limit, autoRule (group: source type, filter theo term/trạng thái, sort), emptyBehavior (hide), title/subtitle hiển thị |
| `placement-items` | slot, content (polymorphic), order (int), enabled (bool, mặc định true), startAt, endAt, note |

Slot mặc định trang chủ (seed): `home.hero`, `home.showreel` (video nền ngắn ≤ 15s, ≤ 3 MB kèm ảnh poster), `home.hot_trend`, `home.courses`, `home.schedule` (lịch khai giảng, auto), `home.projects` (dự án thực tế nổi bật), `home.student_stories` (câu chuyện học viên), `home.why_bay`, `home.community`, `home.store` (ẩn khi tắt Store). Slot trang khóa học: `course.testimonials`, `course.stories` (câu chuyện học viên theo khóa học hiện tại).

## 5. Lớp Navigation

| Thành phần | Trường |
| --- | --- |
| global `navigation` | `bayWorld` (group: `enabled` mặc định `false`, `homeLabel` mặc định `HOMEPOINT` — NAV-01); `header`: mảng menu item; `footer`: các cột menu item |
| menu item | `label`, `linkType` (term, content, page, url), target, `children` (tối đa 2 cấp), `visible`, `featureFlag` (tuỳ chọn, ví dụ `store`); riêng mục cấp 1 của `header` có nhóm thu gọn **Khu vực BAY World**: `zoneCode` (tự chuyển IN HOA, tối đa 24 ký tự, duy nhất, để trống = không phải khu vực), `distanceM` (50–5000 m, bước 50), `headingDeg` (0–359°), `mapLabelSide` (`right` · `left` · `below`, mặc định `right`) |
| `redirects` | from, to, type 301/302 (plugin redirects chính thức) |

## 6. Lớp Commerce / CRM

### `registrations` (GĐ1) — phiếu đăng ký
| Trường | Kiểu | Ghi chú |
| --- | --- | --- |
| code | text unique, chỉ đọc | `BAY-YYMM-XXXX`, tự sinh ở server, dùng làm nội dung chuyển khoản |
| type | select: class, waitlist, early_bird | Đăng ký lớp cụ thể / chờ đợt sau / đăng ký sớm |
| status | select (chỉ đọc trên Admin) | Xem state machine trong `03-business-rules.md`, không sửa trực tiếp từ Admin |
| fullName | text | 2–80 ký tự |
| phone | text | Chuẩn hóa `0xxxxxxxxx` |
| email | email, tuỳ chọn | |
| zalo | text, tuỳ chọn | Số hoặc tài khoản Zalo nếu khác SĐT chính |
| course | relationship → courses, bắt buộc | |
| class | relationship → classes | Trống với phiếu chờ/đăng ký sớm; bắt buộc khi status = HELD/PAID |
| preferredLocation | relationship → locations | Bắt buộc khi type = waitlist (trên form công khai) |
| preferredMonth | text `YYYY-MM` | |
| preferredSlot | select: weekend, weekday, flexible | |
| note | textarea | Ghi chú khách hàng (≤ 1000 ký tự) |
| internalNote | textarea | Ghi chú nội bộ của tư vấn viên/Admin |
| consentConfirmed | checkbox, bắt buộc | Xác nhận khách đồng ý xử lý dữ liệu cá nhân |
| consentAt | date, bắt buộc | Thời điểm khách tick đồng ý (UTC) |
| lastActivityAt | date, bắt buộc, chỉ đọc | Thời điểm tương tác gần nhất (UTC); danh sách Admin mặc định sắp xếp giảm dần theo trường này |
| source | select: web, phone, zalo, facebook, manual, walk_in, other | Nguồn tiếp nhận (nhập tay E5-10 chỉ nhận nguồn khác `web`: phone, zalo, facebook, walk_in, other) |
| utm | group (source, medium, campaign) | |
| assignedTo | relationship → users (role consultant/admin) | |
| student | relationship → students, tùy chọn (ACC-01) | Tự gắn khi học viên đang đăng nhập gửi form đăng ký mới; staff/admin gắn tay trong quản trị; KHÔNG tự ghép phiếu cũ theo SĐT/email chưa xác thực |
| nextFollowUpAt | date | Hẹn gọi lại |
| heldAt, paidAt, cancelledAt | date (chỉ đọc) | Tự điền khi chuyển trạng thái |
| cancelReasonType, cancelReason | select + textarea | Bắt buộc khi CANCELLED |
| amountDueVnd | number | Lấy từ class.priceVnd lúc giữ chỗ, chỉ Admin được điều chỉnh |

### `registration-activities` (GĐ1)
Chỉ thêm mới (append-only, không sửa, không xóa): registration, actor → users (rỗng = hệ thống/khách), kind (status_change, call, note, resubmit, assign, payment), fromStatus, toStatus, note, at.

### `payments` (GĐ1)
Không cho phép xóa (chỉ Admin được hủy kèm lý do): registration, amountVnd (int > 0), method (bank_transfer, cash), paidAt, bankRef, receiptImage → media (tùy chọn), recordedBy → users, note, status (recorded, cancelled), cancelledAt, cancelReason (bắt buộc khi cancelled). Tổng payments đang ghi nhận ≥ amountDueVnd thì cho phép chuyển PAID.

### GĐ2: `orders`, `order-lines`, `promotion-rules`, `vouchers`, `entitlements`
Đã mô tả ở tài liệu tư vấn. Không tạo ở GĐ1 trừ khi ticket yêu cầu.

## 7. Global `site-settings`
| Nhóm | Trường |
| --- | --- |
| features | store (bool, false), accounts (bool, false), onlinePayment (bool, false) |
| thresholds | waitlistThresholdDefault (5), almostFullSeats (2), alertNewHours (24), alertHeldDays (3) |
| bank | bankBin, accountNumber, accountName (cho VietQR) |
| contact | hotline, zaloUrl, fanpageUrl, address |
| trustStats | array `{label, value}` (bổ sung ở E3-06) — dải số liệu uy tín cho `TrustStrip`, không hard-code |
| legal | privacyPolicyPage → pages, consentText |

## 8. Người dùng Admin `users`
email, name, roles (multi: admin, consultant, editor), active. Xem `05-roles-permissions.md`.

## 9. Tài khoản học viên `students` (ACC-01)
Auth collection tách biệt hoàn toàn với `users` (`admin.user` vẫn là `users`; học viên không thể vào `/admin`, sử dụng cookie riêng `bay-student-token`, `maxLoginAttempts: 5`, `lockTime: 15 phút`, mật khẩu tối thiểu 8 ký tự). Bật/tắt bằng công tắc `site-settings.features.accounts` (mặc định `false`).

| Trường | Kiểu | Ghi chú |
| --- | --- | --- |
| fullName | text, bắt buộc | 2–80 ký tự |
| email | email unique (Payload auth) | Tự chuẩn hóa chữ thường; học viên không tự đổi trực tiếp |
| phone | text, tùy chọn, index | Chuẩn hóa theo `tryNormalizePhone` (`0xxxxxxxxx`) |
| emailVerified | checkbox, mặc định `false` | Chỉ Quản trị viên sửa (chuẩn bị cho ACC-03) |
| consentAt | date (UTC) | Thời điểm học viên đồng ý Chính sách bảo mật khi đăng ký |
| active | checkbox, mặc định `true` | Chỉ Quản trị viên sửa; tắt sẽ khóa đăng nhập |
| authProvider | select: `password`, `google` | Mặc định `password` (chuẩn bị cho ACC-02); chỉ Quản trị viên sửa |
