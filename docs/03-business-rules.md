# 03 — Quy tắc nghiệp vụ

Mỗi quy tắc có mã `BR-<MODULE>-<số>`. Code và test tham chiếu mã này. Đổi quy tắc phải đổi tài liệu trước.

## A. Lớp học (CLS)

**BR-CLS-01 — Ba trục trạng thái.** Lớp có 3 trục độc lập:

| Trục | Giá trị | Nguồn |
| --- | --- | --- |
| publishStatus | draft · published · hidden · cancelled | Admin đặt |
| enrollmentStatus | open · almost_full · full · closed | Hệ thống tính |
| progressStatus | upcoming · ongoing · finished | Hệ thống tính từ ngày |

**BR-CLS-02 — Số chỗ.** `seatsTaken` = số phiếu của lớp có status ∈ {HELD, PAID}. `seatsLeft = capacity − seatsTaken`, không bao giờ âm.

**BR-CLS-03 — Tính enrollmentStatus** (theo thứ tự ưu tiên):
1. `closed` nếu `manuallyClosed`, hoặc đã qua `registrationDeadline` (giờ VN), hoặc progressStatus ≠ upcoming, hoặc publishStatus ≠ published.
2. `full` nếu `seatsLeft = 0`.
3. `almost_full` nếu `seatsLeft ≤ SiteSettings.thresholds.almostFullSeats`.
4. `open` trong các trường hợp còn lại.

**BR-CLS-04 — Tính progressStatus** theo ngày giờ VN: trước `startDate` = upcoming; từ `startDate` đến hết `endDate` (hoặc hết `startDate` nếu không có endDate) = ongoing; sau đó = finished. `postponed = true` hiển thị nhãn "Tạm hoãn" và coi như closed.

**BR-CLS-05 — Hiển thị công khai.** Trang khóa học chỉ liệt kê lớp `published` và `upcoming`, sắp theo `startDate` tăng dần. Lớp `full` vẫn hiện với nhãn "Đã đủ chỗ" và nút "Đăng ký chờ đợt sau". Lớp `almost_full` hiện "Còn N chỗ".

**BR-CLS-06 — Hủy lớp.** Không cho đặt `cancelled` khi lớp còn phiếu HELD/PAID, trừ khi Admin xác nhận trong hộp thoại liệt kê các phiếu đó. Khi xác nhận, các phiếu HELD chuyển về CONTACTED kèm activity "Lớp bị hủy"; phiếu PAID giữ nguyên và hiện trong danh sách cảnh báo "Cần xử lý hoàn tiền/chuyển lớp".

## B. Khóa học (CRS)

**BR-CRS-01 — Giá hiển thị.** Có lớp hiển thị được (BR-CLS-05): "Từ {min priceVnd}". Không có: `referencePriceVnd` nếu có, không thì "Liên hệ".

**BR-CRS-02 — Nút đăng ký.** Có ít nhất 1 lớp `open`/`almost_full`: hiện danh sách lớp để chọn. Không có và `acceptsWaitlist = true`: hiện "Chưa có lớp phù hợp — Đăng ký sớm". Không có và `acceptsWaitlist = false`: hiện nút liên hệ Zalo.

## C. Phiếu đăng ký (REG)

**BR-REG-01 — Trường form.**

| Trường | Bắt buộc | Kiểm tra |
| --- | --- | --- |
| Họ tên | Có | 2–80 ký tự |
| SĐT Zalo | Có | Sau chuẩn hóa khớp `^0(3|5|7|8|9)\d{8}$` |
| Email | Không | Định dạng email |
| Khóa học | Có | Course published |
| Lớp | Khi type = class | Lớp thuộc khóa, enrollmentStatus ∈ {open, almost_full} lúc gửi |
| Địa điểm mong muốn | Khi type = waitlist | Thuộc `course.availableLocations` |
| Tháng mong muốn | Không | `YYYY-MM`, không ở quá khứ |
| Khung giờ | Không | weekend · weekday · flexible |
| Ghi chú | Không | ≤ 1000 ký tự |
| Đồng ý xử lý dữ liệu | Có | Lưu `consentAt` |

Gửi form **không trừ chỗ**. Chỉ tư vấn viên/Admin trừ chỗ (BR-REG-05).

**BR-REG-02 — Chống trùng.** Nếu đã có phiếu cùng `phone` + `course` với status ∈ {NEW, CONTACTED, WAITING, HELD}: không tạo phiếu mới, thêm activity `resubmit` (kèm dữ liệu mới) vào phiếu cũ, đưa phiếu lên đầu danh sách. Khách luôn thấy cùng một thông báo thành công.

**BR-REG-03 — Mã phiếu.** `BAY-YYMM-XXXX`, XXXX là 4 ký tự chữ hoa + số không gây nhầm (bỏ O, 0, I, 1), unique. Dùng làm nội dung chuyển khoản.

**BR-REG-04 — Máy trạng thái.**

```mermaid
stateDiagram-v2
  [*] --> NEW: khách gửi form / Admin nhập tay
  NEW --> CONTACTED: đã gọi
  NEW --> CANCELLED: spam, sai số
  CONTACTED --> WAITING: chưa có lớp hợp
  CONTACTED --> HELD: chọn lớp, giữ chỗ
  CONTACTED --> CANCELLED: khách không học
  WAITING --> CONTACTED: có lớp mới, gọi lại
  WAITING --> CANCELLED
  HELD --> PAID: đủ tiền
  HELD --> CONTACTED: Admin trả chỗ
  HELD --> CANCELLED: Admin trả chỗ + hủy
  PAID --> COMPLETED: lớp kết thúc
  PAID --> CANCELLED: Admin, hoàn tiền
  COMPLETED --> [*]
  CANCELLED --> [*]
```

| Từ → Đến | Tư vấn viên | Admin | Điều kiện |
| --- | --- | --- | --- |
| NEW → CONTACTED | ✓ | ✓ | Có activity `call` hoặc ghi chú |
| NEW → CANCELLED | ✓ | ✓ | Có lý do |
| CONTACTED → WAITING | ✓ | ✓ | Có preferredLocation |
| CONTACTED → HELD | ✓ | ✓ | BR-REG-05 |
| CONTACTED → CANCELLED | ✓ | ✓ | Có lý do |
| WAITING → CONTACTED / CANCELLED | ✓ | ✓ | |
| HELD → PAID | ✓ | ✓ | Tổng payments ≥ amountDueVnd |
| HELD → CONTACTED / CANCELLED (trả chỗ) | ✗ | ✓ | Có lý do. **Hệ thống không bao giờ tự trả chỗ** |
| PAID → CANCELLED | ✗ | ✓ | Lý do + ghi chú hoàn tiền |
| PAID → COMPLETED | Hệ thống | ✓ | Lớp progressStatus = finished |

Mọi chuyển khác bị từ chối với lỗi `INVALID_TRANSITION`. Mỗi chuyển trạng thái ghi một activity `status_change` (actor, from, to, note).

**BR-REG-05 — Giữ chỗ an toàn.** Chuyển sang HELD chạy trong một transaction: khóa dòng lớp (`SELECT … FOR UPDATE`), đếm lại seatsTaken, chỉ cho phép khi `seatsLeft ≥ 1` và lớp `open`/`almost_full`; gán `class`, `heldAt`, `amountDueVnd = class.priceVnd`. Hết chỗ trả lỗi `SEAT_UNAVAILABLE`.

**BR-REG-06 — Đổi lớp.** Phiếu HELD đổi sang lớp khác = Admin trả chỗ lớp cũ + giữ chỗ lớp mới trong cùng transaction. Tư vấn viên không tự đổi được.

**BR-REG-07 — Phân công.** Phiếu mới chưa có người phụ trách. Tư vấn viên bấm "Nhận phiếu" để tự gán cho mình; Admin gán/đổi người. Tư vấn viên chỉ thấy và sửa phiếu của mình hoặc phiếu chưa ai nhận; Admin thấy tất cả.

**BR-REG-08 — Thanh toán.** Tư vấn viên/Admin ghi khoản thu (`payments`, kèm ảnh chứng từ nếu có). Trang chi tiết phiếu hiện mã VietQR theo chuẩn NAPAS với số tiền còn thiếu và nội dung = mã phiếu, lấy tài khoản từ `SiteSettings.bank`. Không ai được xóa khoản thu; chỉ Admin được sửa hoặc hủy khoản thu kèm lý do bắt buộc.

**BR-REG-09 — Cảnh báo (chỉ nhắc, không tự động hành động).**
- Phiếu NEW quá `alertNewHours` (mặc định 24) giờ chưa chuyển trạng thái.
- Phiếu HELD quá `alertHeldDays` (mặc định 3) ngày chưa PAID.
- Phiếu có `nextFollowUpAt` ≤ hôm nay.
- Phiếu PAID thuộc lớp bị hủy.

**BR-REG-10 — Nhập tay.** Admin/tư vấn viên tạo phiếu cho khách gọi điện/Zalo với `source` ≠ web; `consentAt` ghi thời điểm khách đồng ý qua điện thoại.

## D. Gom lớp chờ (WL)

**BR-WL-01 — Khóa gom.** Nhóm chờ = (course, preferredLocation, preferredMonth hoặc "Bất kỳ"). Thành viên = phiếu status WAITING, đếm theo SĐT khác nhau.

**BR-WL-02 — Ngưỡng.** Ngưỡng = `course.waitlistThreshold` hoặc `SiteSettings.thresholds.waitlistThresholdDefault`. Khi số thành viên ≥ ngưỡng, nhóm hiện trong khối "Đủ ngưỡng mở lớp" trên Dashboard. Phiếu "Bất kỳ tháng" được tính vào mọi nhóm cùng course + location.

**BR-WL-03 — Tạo lớp từ nhóm.** Nút "Tạo lớp" mở form lớp mới điền sẵn course, location, tháng. Sau khi lưu, Dashboard hiện danh sách thành viên nhóm để tư vấn viên gọi lần lượt (WAITING → CONTACTED → HELD theo BR-REG-04). Không tự động giữ chỗ cho ai.

## E. Placement (PLC)

**BR-PLC-01 — Item hợp lệ** khi: `enabled = true`; nội dung đích đang published; `startAt` trống hoặc ≤ bây giờ; `endAt` trống hoặc > bây giờ (so theo thời điểm tuyệt đối, nhập và hiển thị theo giờ VN); loại nội dung thuộc `slot.allowedTypes`; nếu là product thì `features.store = true`.

**BR-PLC-02 — Chọn nội dung.** manual: các item hợp lệ sắp theo `order` tăng dần, cùng order thì mới hơn trước. auto: chạy `autoRule`. mixed: item manual trước, phần còn lại lấy auto, không trùng. Cắt theo `limit`.

**BR-PLC-03 — Slot rỗng hoặc tắt** thì block không render (không để khung trống).

**BR-PLC-04 — Làm mới cache.** Thêm/sửa/xóa placement item hoặc nội dung đích phải làm mới cache trang chứa slot. Item hết hạn biến mất chậm nhất 5 phút sau `endAt` (revalidate theo thời gian).

**BR-PLC-05 — Placement Drawer.** Trên trang sửa Course, Post, Project, Page, Service có khu "Hiển thị ở đâu" liệt kê và thêm/sửa thứ tự/bật-tắt/gỡ placement item của chính nội dung đó (tôn trọng quyền hiện có: vai trò không được sửa thì chỉ xem; nội dung chưa lưu thì yêu cầu lưu trước). Đây chỉ là giao diện khác trên cùng dữ liệu `placement-items`.

## F. Taxonomy & Navigation (TAX, NAV)

**BR-TAX-01** — Một nội dung gắn nhiều term, thuộc nhiều vocabulary. Vocabulary `multiple = false` chỉ cho chọn 1 term.
**BR-TAX-02** — Đổi tên, đổi cha, ẩn term không đổi URL nội dung. Không xóa term đang được dùng; chỉ cho ẩn.
**BR-TAX-03** — Trang danh sách `/courses/?{vocabKey}={termSlug}` lọc theo term và mọi term con.
**BR-NAV-01** — Menu tối đa 2 cấp, sắp bằng kéo thả, ẩn/hiện từng mục. Mục có `featureFlag` chỉ hiện khi flag bật.
**BR-NAV-02** — Mục trỏ tới term/nội dung bị ẩn hoặc chưa publish thì tự ẩn khỏi menu công khai.

## G. URL & SEO

**BR-URL-01** — Mẫu URL: `/courses/{slug}/`, `/projects/{slug}/`, `/blog/{slug}/`, `/service/{slug}/`, `/store/{slug}/` (GĐ2), `/p/{slug}/`, `/team/{slug}/`. Có dấu `/` cuối.
**BR-URL-02** — Đổi slug tạo redirect 301 từ slug cũ. Không cho đặt slug trùng một redirect đang hoạt động.
**BR-SEO-01** — Mọi trang công khai có title, description, ảnh OG, canonical. Trang khóa học có schema.org `Course`; mỗi lớp có `CourseInstance`/`Event` với ngày, địa điểm, giá; trang dự án (`/projects/{slug}/`), câu chuyện học viên và khóa học có video xuất schema.org `VideoObject`.
**BR-SEO-02** — `sitemap.xml` tự sinh từ nội dung published; `robots.txt` chặn `/admin`.

## H. Feature flag (FLG)

**BR-FLG-01** — `features.store = false`: ẩn menu item có flag `store`, slot `home.store`, kết quả tìm kiếm sản phẩm; `/store/*` trả 404. Dữ liệu sản phẩm vẫn sửa được trong Admin.

## I. Dữ liệu cá nhân (PRV)

**BR-PRV-01** — Form có ô đồng ý (chưa tick không gửi được) và link chính sách bảo mật.
**BR-PRV-02** — Admin xuất được dữ liệu của một SĐT và xóa/ẩn danh phiếu theo yêu cầu; thao tác ghi log.

## J. Video, Dự án & Câu chuyện học viên (VID, STY)

**BR-VID-01 — Lưu trữ và kiểm tra nguồn video.** Không tải file video dài lên máy chủ/Admin. Mọi video dài trong `videos[]` phải đăng lên YouTube (hoặc Vimeo), dán link hợp lệ và được server kiểm tra + trích `videoId`; từ chối mọi URL không thuộc provider được phép hoặc dùng giao thức không an toàn. **Ngoại lệ duy nhất:** clip nền trang chủ (`home.showreel`) được phép tải trực tiếp định dạng MP4/WebM, thời lượng tối đa 15 giây, dung lượng tối đa 3 MB và bắt buộc kèm ảnh `poster` (có `alt` tiếng Việt).

**BR-VID-02 — Phát video tối ưu hiệu năng (façade click-to-play).** Không nạp sẵn `<iframe>` YouTube/Vimeo khi mới tải trang để giữ điểm Lighthouse/LCP. Giao diện hiển thị ảnh `poster` và nút phát đạt chuẩn truy cập; chỉ nạp `<iframe>` (dùng `youtube-nocookie.com` với YouTube, `loading="lazy"`) khi người dùng bấm phát. Clip nền `home.showreel` chạy `muted`, `playsInline`, `loop` và tự dừng ở ảnh `poster` khi người dùng bật `prefers-reduced-motion` hoặc mạng chậm.

**BR-STY-01 — Đồng ý xuất bản câu chuyện học viên.** Một bản ghi `student-stories` chỉ được chuyển sang `published` khi `consentConfirmed = true` và có `consentNote` ghi rõ nguồn xác nhận đồng ý của học viên (tin nhắn Zalo, email hoặc văn bản). Khi thiếu xác nhận đồng ý, vẫn lưu được bản nháp (`draft`) nhưng server từ chối xuất bản với lỗi `CONSENT_REQUIRED`. Khi học viên yêu cầu gỡ (liên kết `BR-PRV-02`), Admin chuyển về `draft`/xóa và làm mới cache trang liên quan.
