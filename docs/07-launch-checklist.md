# 07 — Checklist kiểm tra trước và sau ngày ra mắt

Tài liệu này dùng làm danh sách kiểm soát chính thức trước khi mở website `bayacademy.com.vn` cho khách hàng truy cập. Mỗi hạng mục đều có ô tích và ghi rõ **người phụ trách** (`Chủ dự án` hoặc `Kỹ thuật`).

Công cụ tự động đi kèm:
- **Trong trang quản trị (Admin):** mở `/admin/tinh-trang-he-thong` → khối **Sẵn sàng ra mắt** (tự kiểm tra `SITE_ENV`, dữ liệu mẫu, số tài khoản Admin, Cài đặt hệ thống, trang pháp lý, ảnh OG & favicon).
- **Trên máy chủ (chỉ đọc, không sửa gì):** `/srv/bay/deploy/preflight.sh` (chế độ staging) và `/srv/bay/deploy/preflight.sh --launch` (chế độ ngày ra mắt).
- **Từ bên ngoài (máy cá nhân hoặc GitHub Actions → `Smoke production`):** `bash deploy/smoke.sh https://bayacademy.com.vn --expect-noindex` (trước ra mắt) và `--expect-indexing` (ngay sau khi bật production).

---

## Mốc 1: T-7 ngày (Chuẩn bị pháp lý, nội dung thật & diễn tập hạ tầng)

### Pháp lý & tuân thủ
- [ ] **[Chủ dự án]** Nhờ luật sư rà soát và phê duyệt nội dung trang **Chính sách bảo mật** (`/p/chinh-sach-bao-mat/`) theo Nghị định 13/2023/NĐ-CP, bỏ dòng ghi chú `[Bản mẫu – cần luật sư rà soát trước khi ra mắt]` và xuất bản lại trong mục **Trang tĩnh**.
- [ ] **[Chủ dự án]** Soạn, nhờ luật sư rà soát và xuất bản trang **Điều khoản sử dụng** (`/p/dieu-khoan/`) trong mục **Trang tĩnh**, đồng thời gắn liên kết vào chân trang trong **Menu điều hướng**.
- [ ] **[Chủ dự án]** Chuẩn bị hồ sơ **thông báo website thương mại điện tử với Bộ Công Thương** (`online.gov.vn`) nếu website có đăng ký dịch vụ/thu phí hoặc bật Store về sau; sau khi được duyệt thì gắn **logo "Đã thông báo Bộ Công Thương"** kèm liên kết xác thực vào chân trang.
- [ ] **[Chủ dự án]** Xác nhận tất cả **Câu chuyện học viên** và ảnh/video dự án đã xuất bản đều có sự đồng ý rõ ràng từ học viên/khách hàng (`BR-STY-01`).

### Nội dung thật thay dữ liệu mẫu
- [ ] **[Chủ dự án]** Thay toàn bộ khóa học, lịch khai giảng, giảng viên, địa điểm, dự án thực tế, bài viết và ảnh `[Mẫu]` bằng nội dung thật của BAY Academy; xóa các tài khoản thử `*.test` và phiếu đăng ký mẫu.
- [ ] **[Chủ dự án]** Điền đầy đủ trong **Cài đặt hệ thống**: Tên website, Logo thương hiệu, Mô tả SEO mặc định, **Ảnh chia sẻ mặc định (OG Image 1200×630)**, Hotline, Zalo, Email, địa chỉ, và **Tài khoản nhận chuyển khoản (VietQR)**.
- [ ] **[Chủ dự án]** Tạo ít nhất **2 tài khoản Quản trị viên (Admin)** cá nhân riêng biệt (mật khẩu ≥ 12 ký tự, không dùng chung tài khoản) và kiểm tra quyền từng tài khoản Tư vấn viên, Biên tập viên.
- [ ] **[Chủ dự án]** Mở `/admin/tinh-trang-he-thong` → khối **Sẵn sàng ra mắt** và xác nhận toàn bộ các mục nội dung (trừ `SITE_ENV`) đều đã báo xanh **Hoạt động**.
- [ ] **[Kỹ thuật]** Nhập danh sách chuyển hướng 301 từ website cũ (nếu có) vào **Chuyển hướng URL** và kiểm thử không vòng lặp.

### Hạ tầng, sao lưu & bảo mật
- [ ] **[Kỹ thuật]** Chạy diễn tập khôi phục sao lưu thành công trên máy cá nhân bằng `deploy/restore-drill.sh latest --key <private-key>` (xác minh giải mã `age`, bảng đối chiếu số liệu, `migrate` và `/api/health` trả `200`), rồi xóa ngay tệp private key tạm.
- [ ] **[Chủ dự án]** Xác nhận **Private key `age`** đã được cất an toàn ở tối thiểu **2 nơi độc lập** (trình quản lý mật khẩu có 2FA + USB/bản in cất két sắt) và **không tồn tại trên máy chủ**.
- [ ] **[Kỹ thuật]** Chuyển gói Docker image `bay-academy` trên **GHCR** sang chế độ **Private** (xem `docs/06-deployment-ops.md` mục 5, Bước 3) và xác nhận máy chủ vẫn kéo được image qua `GHCR_TOKEN` quyền `read:packages`.
- [ ] **[Kỹ thuật]** Chạy `/srv/bay/deploy/preflight.sh` (chế độ staging) trên máy chủ Lightsail, kiểm tra thêm SSH bằng `sudo sshd -T | grep -E 'passwordauthentication|permitrootlogin'` (phải đều là `no`) và khắc phục mọi mục **CHƯA ĐẠT**.
- [ ] **[Kỹ thuật]** Cấu hình **giám sát Uptime bên ngoài miễn phí** (UptimeRobot hoặc Better Stack) gọi `https://bayacademy.com.vn/api/health` mỗi **5 phút**, báo về Email và Telegram (xem `docs/06-deployment-ops.md` mục 7.1).

---

## Mốc 2: T-1 ngày (Đóng băng tính năng & kiểm tra tổng thể)

- [ ] **[Kỹ thuật]** Xác nhận CI trên nhánh `main` xanh toàn bộ (Format, Lint, Typecheck, Unit, ShellCheck, Script tests, Integration, Build, E2E desktop + mobile, Docker, Lighthouse CI).
- [ ] **[Chủ dự án]** Vào `/admin/tinh-trang-he-thong`, bấm nút **"Gửi tin thử"** ở thẻ **Telegram Bot** và xác nhận nhóm Telegram nội bộ nhận được tin nhắn kiểm tra trong vòng vài giây.
- [ ] **[Chủ dự án]** Gửi thử 1 phiếu đăng ký trên lớp học thật → xác nhận màn hình xác nhận hiện mã `BAY-YYMM-XXXX`, nhóm Telegram nhận thông báo không lộ SĐT/tên khách, thử mở màn chi tiết phiếu kiểm tra mã VietQR hiển thị đúng số tiền và nội dung chuyển khoản → sau đó hủy/dọn phiếu thử này.
- [ ] **[Kỹ thuật]** Chạy kiểm tra ngoài ở chế độ staging trước khi mở lập chỉ mục:
  ```bash
  bash deploy/smoke.sh https://bayacademy.com.vn --expect-noindex
  ```
  (hoặc chạy GitHub Actions → **Smoke production** với `url=https://bayacademy.com.vn`, `mode=noindex`).
- [ ] **[Kỹ thuật]** Chụp ảnh dự phòng máy chủ (Lightsail Snapshot thủ công) trước ngày ra mắt để có điểm khôi phục nhanh toàn máy.
- [ ] **[Chủ dự án]** Kiểm tra **chỉ còn đúng dữ liệu thật** trên khối **Sẵn sàng ra mắt** tại `/admin/tinh-trang-he-thong` (0 tài khoản `.test`, 0 khóa/giảng viên mẫu, 0 phiếu thử).

---

## Mốc 3: Ngày ra mắt (Go-Live)

- [ ] **[Kỹ thuật]** Đăng nhập SSH tài khoản `deploy` vào Lightsail, sửa `SITE_ENV=production` trong `/srv/bay/.env` (giữ quyền `600`).
- [ ] **[Kỹ thuật]** Khởi động lại container ứng dụng để nạp `SITE_ENV=production`:
  ```bash
  cd /srv/bay
  IMAGE_TAG="$(cat CURRENT)" docker compose -f docker-compose.prod.yml up -d app
  ```
- [ ] **[Kỹ thuật]** Chạy kiểm tra tiền khởi chạy chế độ ra mắt bắt buộc trên máy chủ và xác nhận thoát mã `0` (**KẾT QUẢ: ĐẠT**):
  ```bash
  /srv/bay/deploy/preflight.sh --launch
  ```
- [ ] **[Kỹ thuật]** Chạy kiểm tra nhanh từ bên ngoài ở chế độ cho phép lập chỉ mục và xác nhận 10/10 mục **ĐẠT**:
  ```bash
  bash deploy/smoke.sh https://bayacademy.com.vn --expect-indexing
  ```
  *(Hoặc chạy workflow **Actions → Smoke production → Run workflow** với `url=https://bayacademy.com.vn`, `mode=indexing`.)*
- [ ] **[Chủ dự án]** Mở `/admin/tinh-trang-he-thong` → xác nhận khối **Sẵn sàng ra mắt** đạt **6/6 mục** và cả 4 thẻ tổng quan đều xanh **Hoạt động**.
- [ ] **[Chủ dự án]** Mở website công khai trên điện thoại thật (4G/Wi-Fi): kiểm tra trang chủ, danh sách khóa học, trang chi tiết khóa học, thanh liên hệ nhanh dưới đáy, nút Zalo/gọi điện và chia sẻ thử link trang chủ lên Zalo/Facebook để xác minh ảnh OG hiển thị đẹp.
- [ ] **[Chủ dự án]** Khai báo thuộc tính `https://bayacademy.com.vn` trong **Google Search Console**, xác minh quyền sở hữu qua bản ghi DNS TXT trên Cloudflare và gửi sơ đồ trang `https://bayacademy.com.vn/sitemap.xml`.

---

## Mốc 4: T+1 ngày & Hậu bàn giao (Theo dõi ổn định & siết bảo mật)

### Kiểm tra sau 24 giờ vận hành
- [ ] **[Chủ dự án]** Kiểm tra `/admin/tinh-trang-he-thong`: xác nhận bản sao lưu tự động **02:00 sáng** đầu tiên sau ngày ra mắt đã thành công (thẻ **Sao lưu** xanh, dung lượng > 0), Healthwatch cập nhật đều mỗi 15 phút (thẻ **Máy chủ** xanh, ổ đĩa và RAM ổn định).
- [ ] **[Kỹ thuật]** Kiểm tra biểu đồ CPU/RAM trên AWS Lightsail và log container (`docker compose -f /srv/bay/docker-compose.prod.yml logs --tail=100 app caddy`), xác nhận không có lỗi 5xx hay restart bất thường.
- [ ] **[Chủ dự án]** Kiểm tra **Google Search Console** xem đã nhận `sitemap.xml` không lỗi và không lập chỉ mục nhầm `/admin` hay `/api`; theo dõi cảnh báo UptimeRobot / Better Stack đạt 100% uptime.
- [ ] **[Chủ dự án]** Khi nhận được phê duyệt của **Bộ Công Thương** (nếu đã nộp ở T-7), gắn logo **Đã thông báo Bộ Công Thương** kèm link xác thực vào chân trang.

### Kế hoạch bàn giao & xoay vòng khóa bảo mật
- [ ] **[Chủ dự án]** **Kế hoạch chuyển kho mã nguồn (repo) về Private sau bàn giao:** sau khi hoàn tất nghiệm thu và không còn nhu cầu dùng tính năng public, vào GitHub **Settings → General → Danger Zone → Change repository visibility → Private** (lưu ý gói GitHub Free vẫn hỗ trợ repo private kèm 2.000 phút Actions/tháng; kiểm tra gói GHCR vẫn đang ở trạng thái **Private**).
- [ ] **[Chủ dự án + Kỹ thuật]** **Đổi toàn bộ mật khẩu và khóa đã từng chia sẻ** trong quá trình cài đặt/bàn giao: mật khẩu Admin tạm (nếu có), mật khẩu tài khoản quản trị DNS/Cloudflare/AWS/iNET nếu từng chia sẻ, khóa SSH triển khai của bên thứ ba (xóa khỏi `/home/deploy/.ssh/authorized_keys` và cập nhật lại `SSH_KEY` mới trong GitHub Environment `production`).
- [ ] **[Chủ dự án]** **Lên lịch xoay vòng `GHCR_TOKEN` định kỳ:** ghi ngày hết hạn của `GHCR_TOKEN` (khuyến nghị chu kỳ **90 ngày hoặc 180 ngày**, đặt lịch nhắc trước 14 ngày trên Google Calendar). Khi đến hạn: tạo Personal Access Token mới chỉ có đúng 1 quyền `read:packages` → cập nhật secret `GHCR_TOKEN` trong GitHub Environment `production` → chạy thử 1 lượt deploy hoặc kéo image → thu hồi (revoke) token cũ.
- [ ] **[Kỹ thuật]** Xóa ảnh chụp Lightsail Snapshot thủ công tạo ở T-1 sau 7 ngày vận hành ổn định để tránh tốn phí lưu trữ thừa.
