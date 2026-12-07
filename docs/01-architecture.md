# 01 — Kiến trúc hệ thống

Cập nhật: 07/12/2026 · Phạm vi: giai đoạn 1 (Học viện), sẵn sàng mở rộng Store/LMS.

## 1. Bối cảnh hệ thống

```mermaid
flowchart LR
  visitor([Khách truy cập]) -->|xem, gửi form| site
  consultant([Tư vấn viên]) -->|quản lý phiếu| admin
  adm([Admin]) -->|nội dung, cấu hình, phiếu| admin
  editor([Biên tập viên]) -->|bài viết, khóa học| admin

  subgraph app[bayacademy.com.vn — 1 ứng dụng Next.js + Payload]
    site[Website công khai]
    admin[Trang quản trị /admin]
  end

  app --> db[(PostgreSQL)]
  visitor -.->|chuyển khoản VietQR| bank[(Ngân hàng của BAY)]
  site -.->|nút nổi| zalo[Zalo / Fanpage]
  site -.->|nhúng| yt[YouTube / Vimeo]
```

Giai đoạn 1 không có cổng thanh toán, không có email tự động, không có tài khoản học viên. Đối soát chuyển khoản do người làm.

## 2. Kiến trúc logic: 5 lớp

```mermaid
flowchart TB
  subgraph L1[1. CONTENT — là gì?]
    courses[Course] --- classes[Class]
    posts[Post] --- people[Person] --- testimonials[Testimonial]
    services[Service] --- products[Product + Variant]
    locations[Location]
  end
  subgraph L2[2. TAXONOMY — thuộc nhóm nào?]
    vocab[Vocabulary] --> terms[Term cây]
  end
  subgraph L3[3. PLACEMENT — hiện ở đâu?]
    slots[Slot] --> pitems[Placement item]
    pages[Page landing] --> slots
  end
  subgraph L4[4. NAVIGATION — đi đến bằng gì?]
    menu[Menu global] --> mitems[Menu item]
    redirects[Redirect 301]
  end
  subgraph L5[5. COMMERCE / CRM — ai đăng ký, trả gì?]
    reg[Registration] --> act[Activity log]
    reg --> pay[Payment record]
    orders[Order - GĐ2] --- vouchers[Voucher - GĐ2]
  end
  terms -. gắn nhiều-nhiều .-> L1
  pitems -. trỏ polymorphic .-> L1
  mitems -. trỏ tới .-> terms
  mitems -. trỏ tới .-> L1
  reg -. chọn .-> classes
  reg -. chọn .-> courses
```

Quy tắc phụ thuộc: lớp 2–5 trỏ vào lớp 1 bằng ID. Lớp 1 không biết gì về lớp 2–5 (không có trường "hiển thị trang chủ" trên Course; việc đó là của Placement).

## 3. Kiến trúc mã nguồn

```mermaid
flowchart LR
  subgraph next[Next.js App Router]
    pages_site["app/(site) — trang công khai"]
    actions[Server Actions — form]
    pages_admin["app/(payload) — Admin + REST/GraphQL"]
  end
  subgraph payload[Payload CMS]
    cols[collections/ globals/]
    hooks[hooks/ access/]
  end
  domain[domain/ — quy tắc nghiệp vụ thuần]
  blocks[blocks/ — block hiển thị slot]
  pages_site --> blocks --> resolver[domain/placement resolver]
  pages_site --> localapi[Payload Local API]
  actions --> domain
  hooks --> domain
  localapi --> cols
  domain --> localapi
  cols --> pg[(PostgreSQL)]
```

- `domain/` chứa toàn bộ quy tắc BR-… và được test riêng. Payload và Next chỉ là lớp vỏ.
- Trang công khai được cache. Khi Admin lưu nội dung, hook gọi `revalidateTag` để làm mới đúng trang.

## 4. Triển khai

```mermaid
flowchart LR
  dev[Máy dev + AI agent] -->|git push, PR| gh[GitHub repo riêng tư]
  gh -->|CI: lint, test, build image| gha[GitHub Actions]
  gha -->|push image| ghcr[GHCR]
  gha -->|SSH deploy khi merge main| ls

  user([Người dùng]) -->|HTTPS| cf[Cloudflare DNS + CDN + WAF]
  cf --> ls

  subgraph ls[AWS Lightsail 2 GB — Singapore]
    caddy[Caddy :443] --> appc[app: Next.js + Payload]
    appc --> dbc[(db: PostgreSQL)]
    appc --> media[/volume: media/]
    cron[cron backup]
  end
  cron -->|pg_dump + media hằng ngày| off[(Lưu trữ ngoài máy chủ)]
  ghcr -->|docker pull| ls
```

Chi tiết vận hành: `06-deployment-ops.md`.

## 5. Luồng request tiêu biểu

### Khách xem trang khóa học

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant CF as Cloudflare
  participant N as Next.js
  participant P as Payload Local API
  participant D as PostgreSQL
  B->>CF: GET /courses/fpv-cinematic/
  CF->>N: (cache miss)
  N->>P: find course theo slug (published)
  P->>D: SELECT
  N->>P: find classes của course (published, upcoming)
  N->>N: tính trạng thái tuyển sinh, số chỗ còn
  N-->>B: HTML (cache theo tag course:{id})
```

### Khách gửi form đăng ký

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant A as Server Action
  participant R as domain/registration
  participant P as Payload
  B->>A: submit form
  A->>A: zod validate, honeypot, rate limit
  A->>R: createOrMergeRegistration(input)
  R->>P: tìm phiếu mở cùng SĐT + khóa
  alt đã có phiếu mở
    R->>P: thêm activity "gửi lại form"
  else chưa có
    R->>P: tạo phiếu status=NEW, mã BAY-YYMM-XXXX
  end
  A-->>B: thông báo thành công (giống nhau cho cả 2 trường hợp)
```

## 6. Thuộc tính phi chức năng

| Hạng mục | Mục tiêu giai đoạn 1 |
| --- | --- |
| Hiệu năng | LCP < 2,5 s trên 4G cho trang chủ và trang khóa học; Lighthouse mobile ≥ 85 |
| Sẵn sàng | ~99,5%/tháng; khôi phục từ backup < 2 giờ |
| Dữ liệu | Mất tối đa 24 giờ dữ liệu (backup hằng ngày) |
| Bảo mật | HTTPS, Cloudflare WAF, giới hạn đăng nhập sai, phân quyền theo vai trò |
| Truy cập | Chữ đạt tương phản WCAG AA; điều hướng được bằng bàn phím |
| SEO | SSR, sitemap, schema.org Course/Event, redirect 301 khi đổi slug |
| Chi phí | Hạ tầng ≤ 12 USD/tháng (chưa tính domain) |
| Pháp lý | Đồng ý xử lý dữ liệu cá nhân theo Luật BVDLCN 91/2025/QH15 |

## 7. Mở rộng sau này (không làm ở GĐ1, nhưng không được chặn)

| Tính năng | Điểm nối đã chuẩn bị |
| --- | --- |
| BAY Store | Collection `products`, `product-variants` tồn tại; `SiteSettings.features.store` = false ẩn toàn bộ |
| Tài khoản học viên | `registrations.phone/email` chuẩn hóa để gộp sau khi xác minh OTP |
| Thanh toán online, webhook ngân hàng | `payments` có `method`, `externalRef`; mã phiếu dùng làm nội dung CK |
| Cross-sell, voucher | `promotion-rules`, `vouchers`, `entitlements` (GĐ2) trỏ vào Term để làm điều kiện |
| LMS | Liên kết bằng `course.id`, `class.id`, không bằng slug |
| Chatbot AI | Đọc dữ liệu công khai qua API chỉ-đọc |
