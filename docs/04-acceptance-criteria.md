# 04 — Tiêu chí nghiệm thu

Định dạng: **Cho** (bối cảnh) · **Khi** (hành động) · **Thì** (kết quả). Mỗi tiêu chí phải có test tự động mang đúng mã. Cột "Loại test": U = unit, I = integration, E = e2e.

## Epic E3 — Placement & Trang chủ

| Mã | Tiêu chí | Quy tắc | Loại |
| --- | --- | --- | --- |
| AC-PLC-01 | Cho slot `home.hot_trend` manual có 3 item order 2, 1, 3. Khi tải trang chủ. Thì thứ tự hiển thị là 1, 2, 3. | BR-PLC-02 | I |
| AC-PLC-02 | Cho item có `endAt` = 31/12/2026 23:59 giờ VN. Khi thời điểm là 01/01/2027 00:00 giờ VN (= 31/12 17:00 UTC). Thì resolver không trả item đó. | BR-PLC-01 | U |
| AC-PLC-03 | Cho item trỏ tới khóa học đang draft. Khi resolve slot. Thì item bị bỏ qua. | BR-PLC-01 | U |
| AC-PLC-04 | Cho slot không còn item hợp lệ. Khi tải trang chủ. Thì không có thẻ section của slot trong HTML. | BR-PLC-03 | E |
| AC-PLC-05 | Cho một khóa học đặt ở Hot Trend order 1 và ở `home.courses` order 3. Khi tải trang chủ. Thì nó đứng đầu Hot Trend và thứ 3 ở khối khóa học. | BR-PLC-02 | I |
| AC-PLC-06 | Cho `features.store = false` và Hot Trend có 1 sản phẩm. Khi tải trang chủ. Thì sản phẩm không xuất hiện. | BR-PLC-01, BR-FLG-01 | I |
| AC-PLC-07 | Cho biên tập viên sửa tiêu đề khóa học đang ở Hot Trend. Khi lưu. Thì trang chủ hiện tiêu đề mới ở lần tải kế tiếp. | BR-PLC-04 | E |
| AC-PLC-08 | Cho slot mixed limit 4, có 1 item manual. Khi resolve. Thì trả 1 item manual + 3 item auto, không trùng. | BR-PLC-02 | U |

## Epic E2 — Taxonomy & Menu

| Mã | Tiêu chí | Quy tắc | Loại |
| --- | --- | --- | --- |
| AC-TAX-01 | Cho khóa "Flycam cơ bản" gắn term UAV, Flycam, DJI Mini, Newbie. Khi lọc theo từng term. Thì khóa xuất hiện ở cả 4 danh sách và chỉ có 1 bản ghi khóa học. | BR-TAX-01 | I |
| AC-TAX-02 | Cho term "FPV" đổi tên thành "Drone FPV" và đổi cha sang "UAV". Khi truy cập `/courses/fpv-cinematic/`. Thì trang vẫn trả 200, menu và bộ lọc dùng tên mới. | BR-TAX-02 | E |
| AC-TAX-03 | Cho term đang được 1 khóa học dùng. Khi Admin xóa term. Thì hệ thống từ chối và gợi ý ẩn. | BR-TAX-02 | I |
| AC-NAV-01 | Cho menu item trỏ tới khóa học bị chuyển về draft. Khi tải header. Thì mục đó không hiện. | BR-NAV-02 | I |
| AC-NAV-02 | Cho menu item "BAY Store" có featureFlag `store` và flag tắt. Khi tải header. Thì không hiện mục này; bật flag thì hiện. | BR-NAV-01 | I |
| AC-URL-01 | Cho khóa học slug `fpv-co-ban` đổi thành `fpv-ready-to-fly`. Khi truy cập URL cũ. Thì nhận 301 tới URL mới. | BR-URL-02 | E |

## Epic E4 — Trang khóa học & lớp

| Mã | Tiêu chí | Quy tắc | Loại |
| --- | --- | --- | --- |
| AC-CLS-01 | Cho lớp capacity 10 có 8 phiếu HELD/PAID và ngưỡng sắp đủ = 2. Khi tính trạng thái. Thì enrollmentStatus = almost_full, seatsLeft = 2. | BR-CLS-02/03 | U |
| AC-CLS-02 | Cho lớp có registrationDeadline hôm qua (giờ VN). Khi tính trạng thái. Thì closed. | BR-CLS-03 | U |
| AC-CLS-03 | Cho lớp đầy. Khi xem trang khóa học. Thì lớp hiện nhãn "Đã đủ chỗ" và nút "Đăng ký chờ đợt sau", không có nút chọn lớp. | BR-CLS-05 | E |
| AC-CLS-04 | Cho lớp có 1 phiếu HELD. Khi Admin đặt publishStatus = cancelled mà không xác nhận. Thì bị từ chối; khi xác nhận thì phiếu về CONTACTED kèm activity. | BR-CLS-06 | I |
| AC-CRS-01 | Cho khóa có 2 lớp hiển thị giá 9.000.000 và 7.500.000. Khi xem trang. Thì hiện "Từ 7.500.000 ₫". | BR-CRS-01 | U |
| AC-CRS-02 | Cho khóa không có lớp hiển thị và acceptsWaitlist = true. Khi xem trang. Thì hiện "Chưa có lớp phù hợp — Đăng ký sớm" và form chờ chọn sẵn khóa này. | BR-CRS-02 | E |

## Epic E5 — Phiếu đăng ký & CRM

| Mã | Tiêu chí | Quy tắc | Loại |
| --- | --- | --- | --- |
| AC-REG-01 | Cho form hợp lệ type=class. Khi gửi. Thì tạo phiếu NEW, có mã `BAY-YYMM-XXXX`, `consentAt` được ghi, số chỗ của lớp **không đổi**. | BR-REG-01/03 | I |
| AC-REG-02 | Cho SĐT `+84 912 345 678`. Khi gửi form. Thì phiếu lưu SĐT `0912345678`. | BR-REG-01 | U |
| AC-REG-03 | Cho chưa tick ô đồng ý. Khi gửi. Thì không tạo phiếu, hiện lỗi tại ô đồng ý. | BR-PRV-01 | E |
| AC-REG-04 | Cho đã có phiếu NEW cùng SĐT + khóa. Khi gửi form lần 2 và lần 3. Thì vẫn chỉ có 1 phiếu, có 2 activity `resubmit`, khách thấy thông báo thành công như lần đầu. | BR-REG-02 | I |
| AC-REG-05 | Cho lớp còn đúng 1 chỗ và 2 phiếu CONTACTED. Khi 2 tư vấn viên giữ chỗ đồng thời. Thì đúng 1 thành công, phiếu kia nhận lỗi `SEAT_UNAVAILABLE`, seatsTaken = capacity. | BR-REG-05 | I |
| AC-REG-06 | Cho tư vấn viên và phiếu HELD. Khi chuyển về CONTACTED hoặc CANCELLED. Thì bị từ chối (403). Admin làm cùng thao tác thì thành công, có activity ghi lý do. | BR-REG-04 | I |
| AC-REG-07 | Cho phiếu HELD đã 10 ngày chưa thanh toán. Khi chạy bất kỳ tác vụ định kỳ nào. Thì phiếu vẫn HELD; nó xuất hiện trong cảnh báo "Giữ chỗ lâu chưa chuyển khoản". | BR-REG-04, BR-REG-09 | I |
| AC-REG-08 | Cho phiếu HELD amountDue 7.500.000, đã ghi khoản thu 5.000.000. Khi chuyển PAID. Thì bị từ chối; ghi thêm 2.500.000 thì cho phép. | BR-REG-08 | I |
| AC-REG-09 | Cho phiếu NEW → PAID trực tiếp. Khi gọi API. Thì lỗi `INVALID_TRANSITION`. | BR-REG-04 | U |
| AC-REG-10 | Cho mọi chuyển trạng thái hợp lệ. Khi thực hiện. Thì có đúng 1 activity `status_change` ghi actor, from, to. | BR-REG-04 | I |
| AC-REG-11 | Cho tư vấn viên A và phiếu do B phụ trách. Khi A xem hoặc sửa phiếu của B. Thì bị từ chối (tư vấn viên chỉ thấy và sửa phiếu của mình hoặc phiếu chưa ai nhận). | BR-REG-07 | I |
| AC-REG-12 | Cho người chưa đăng nhập. Khi gọi `GET /api/registrations`. Thì nhận 401/403, không lộ dữ liệu. | Bảo mật | I |
| AC-REG-13 | Cho phiếu HELD. Khi mở chi tiết phiếu. Thì thấy mã VietQR với số tiền còn thiếu và nội dung = mã phiếu. | BR-REG-08 | E |
| AC-REG-14 | Cho phiếu NEW tạo 25 giờ trước và alertNewHours = 24. Khi mở Dashboard. Thì phiếu nằm trong cảnh báo "Chưa gọi". | BR-REG-09 | I |
| AC-REG-15 | Cho giới hạn 5 lần gửi / 10 phút cho mỗi IP. Khi cùng IP gửi lần thứ 6 trong 10 phút. Thì bị chặn với thông báo thử lại sau, không tạo phiếu. | Bảo mật | I |

## Epic E6 — Gom lớp chờ

| Mã | Tiêu chí | Quy tắc | Loại |
| --- | --- | --- | --- |
| AC-WL-01 | Cho 5 phiếu WAITING khóa FPV Cơ bản, Hà Nội, 2027-01 (5 SĐT khác nhau), ngưỡng 5. Khi mở Dashboard. Thì nhóm hiện trong "Đủ ngưỡng mở lớp". | BR-WL-01/02 | I |
| AC-WL-02 | Cho 4 phiếu tháng 2027-01 và 1 phiếu "Bất kỳ" cùng khóa + địa điểm. Khi tính nhóm. Thì nhóm 2027-01 có 5 thành viên. | BR-WL-02 | U |
| AC-WL-03 | Cho 2 phiếu cùng SĐT trong một nhóm (khác khóa không tính). Khi đếm. Thì tính 1. | BR-WL-01 | U |
| AC-WL-04 | Cho nhóm đủ ngưỡng. Khi Admin bấm "Tạo lớp". Thì form lớp mới điền sẵn khóa, địa điểm, tháng; sau khi lưu, không phiếu nào tự chuyển HELD. | BR-WL-03 | E |
| AC-WL-05 | Cho khóa có waitlistThreshold = 3. Khi có 3 thành viên. Thì nhóm đủ ngưỡng dù mặc định hệ thống là 5. | BR-WL-02 | U |

## Epic E7 — SEO, pháp lý, hiệu năng

| Mã | Tiêu chí | Loại |
| --- | --- | --- |
| AC-SEO-01 | Trang khóa học có title, meta description, OG image, canonical và JSON-LD `Course` hợp lệ (kiểm bằng schema validator trong test). | I |
| AC-SEO-02 | `sitemap.xml` chứa mọi khóa học/bài viết published, không chứa draft. | I |
| AC-SEO-03 | `/admin` bị chặn trong robots.txt. | I |
| AC-SEO-04 | Cho trang dự án `/projects/{slug}/` có video YouTube. Khi kiểm tra HTML. Thì có metadata OG, canonical `/projects/{slug}/` và JSON-LD `VideoObject` hợp lệ (`name`, `description`, `thumbnailUrl`, `embedUrl`). | I |
| AC-PERF-01 | Lighthouse mobile trang chủ và trang khóa học ≥ 85 Performance, ≥ 90 Accessibility trên build production (chạy trong CI). | E |
| AC-A11Y-01 | Nút chính (cam) đạt tương phản ≥ 4,5:1 cho chữ thường. | U |
| AC-RESP-01 | Luồng xem khóa → gửi form hoàn thành được ở viewport 375 × 812. | E |

## Epic E8 — Vận hành

| Mã | Tiêu chí | Loại |
| --- | --- | --- |
| AC-OPS-01 | `GET /api/health` trả 200 kèm trạng thái kết nối DB; trả 503 khi DB ngắt. | I |
| AC-OPS-02 | Script backup tạo file dump + media nén, đẩy ra lưu trữ ngoài, giữ 14 bản gần nhất. Script restore dựng lại được trên máy trống. | Thủ công, có checklist |
| AC-OPS-03 | Deploy lỗi healthcheck thì tự quay về image trước trong ≤ 2 phút. | Thủ công trên staging cục bộ |

## Video, Dự án thực tế & Câu chuyện học viên (E1-07, E3-07, E4-05)

| Mã | Tiêu chí | Quy tắc | Loại |
| --- | --- | --- | --- |
| AC-VID-01 | Cho link YouTube hợp lệ (`youtu.be/…`, `youtube.com/watch?v=…`, `youtube.com/shorts/…`). Khi validate và chuẩn hóa ở server. Thì trích đúng `videoId`; link sai định dạng, giao thức `javascript:` hoặc domain ngoài provider cho phép bị từ chối. | BR-VID-01 | U |
| AC-VID-02 | Cho clip nền `home.showreel` upload trực tiếp > 3 MB, sai định dạng (không phải MP4/WebM) hoặc thiếu ảnh `poster`. Khi lưu. Thì server từ chối. | BR-VID-01 | I |
| AC-VID-03 | Cho trang dự án hoặc trang khóa học có video YouTube. Khi tải trang ban đầu. Thì không có `<iframe>` YouTube trong DOM (chỉ hiện ảnh `poster` và nút phát); khi bấm phát mới nạp `<iframe>` `youtube-nocookie.com`. | BR-VID-02 | E |
| AC-STY-01 | Cho bản ghi `student-stories` có `consentConfirmed = false` hoặc thiếu `consentNote`. Khi xuất bản (`_status = published`). Thì server từ chối (`CONSENT_REQUIRED`), vẫn cho lưu bản nháp (`draft`); khi có đủ xác nhận đồng ý thì xuất bản thành công. | BR-STY-01 | I |
| AC-STY-02 | Cho câu chuyện học viên đã xuất bản gắn với khóa A. Khi xem trang khóa A (slot `course.stories`). Thì hiển thị câu chuyện đó; câu chuyện đang `draft` hoặc gắn khóa B không hiển thị. | BR-STY-01 | I |
