# 02 — Danh sách tính năng

Cập nhật: 08/12/2026

Trạng thái: **Đã xong** = đã có trên nhánh chính và qua kiểm thử · **Đang làm** = đang trong PR · **Kế hoạch** = thuộc Giai đoạn 1, chưa làm · **GĐ2** = để Giai đoạn 2.

Cột "Mã" là mã ticket trong `docs/backlog.md`, dùng để tra cứu với đội phát triển.

## A. Website cho khách truy cập

| Tính năng | Mô tả | Trạng thái | Mã |
| --- | --- | --- | --- |
| Trang chủ cấu hình động | Các khối Hero/Showreel, Đang được quan tâm, Bạn muốn học gì, Lịch khai giảng, Dự án thực tế, Câu chuyện học viên, Vì sao chọn BAY, Cộng đồng theo giao diện sáng – tối kết hợp. Admin bật, tắt, sắp xếp, hẹn giờ hiển thị từng nội dung. Khối trống hoặc tắt tự ẩn; trang chủ tự làm mới ngay khi nội dung thay đổi và định kỳ không quá 5 phút | Đã xong | E3-01 → E3-04 |
| Dải số liệu uy tín | Khối số liệu nổi bật trên nền tối ở trang chủ (ví dụ số học viên, giờ bay, đối tác), quản trị viên tự chỉnh trong cài đặt chung | Đã xong | E3-06 |
| Menu đầu trang và chân trang | Tối đa 2 cấp, admin kéo thả sắp xếp. Mục trỏ tới nội dung chưa xuất bản, mục phân loại bị ẩn hoặc tính năng đang tắt tự biến mất | Đã xong | E2-03, E3-06 |
| Nút nổi Zalo và gọi điện | Luôn hiện ở góc màn hình, số và link lấy từ cài đặt | Đã xong | E3-06 |
| Danh sách khóa học có bộ lọc | Lọc theo nhóm cha (Chứng chỉ UAV, Flycam, FPV, Dù lượn…) và tự động gom toàn bộ nhóm con; hiển thị học phí "Từ …", nhãn trạng thái lớp và bố cục gọn 1 cột trên điện thoại | Đã xong | E2-02, E4-06 |
| Trang chi tiết khóa học | Giới thiệu, đầu ra, đối tượng, lộ trình, giảng viên, câu hỏi thường gặp dạng đóng mở, cảm nhận học viên theo vị trí hiển thị, giá "Từ …" tự tính theo lớp rẻ nhất; tự làm mới khi sửa khóa/lớp/giảng viên và hỗ trợ xem trước bản nháp cho quản trị viên | Đã xong | E4-01 |
| Danh sách lớp trên trang khóa học | Ngày khai giảng (giờ Việt Nam), địa điểm, lịch học, học phí, nhãn Còn chỗ / Còn N chỗ / Đã đủ chỗ / Tạm hoãn tự tính trực tiếp; lớp còn chỗ mở form đăng ký lớp, lớp đầy mở form Đăng ký chờ đợt sau; hiển thị bảng trên máy tính và dạng thẻ gọn trên điện thoại | Đã xong | E4-02 |
| Đăng ký sớm khi chưa có lớp | Khóa chưa có lớp hiển thị (không có lớp đã xuất bản sắp khai giảng) và bật nhận danh sách chờ sẽ thay bảng lớp bằng khối **"Chưa có lớp phù hợp — Đăng ký sớm"** kèm form chọn sẵn khóa (địa điểm thuộc khóa, tháng, khung giờ mong muốn), tạo phiếu loại Đăng ký sớm (`early_bird`) trạng thái Mới tiếp nhận dùng chung chống trùng và giới hạn tần suất; khóa tắt chờ chỉ hiện **"Hiện chưa có lịch khai giảng"** kèm nút Zalo/gọi điện (không hiện form). Thẻ khóa trên `/courses/` và trang chủ hiện nhãn **"Đăng ký sớm"** thay cho giá "Từ …" | Đã xong | E4-03 |
| Form đăng ký học công khai | Biểu mẫu đăng ký lớp và đăng ký chờ đợt sau ngay trên trang khóa học (dạng hộp thoại trên máy tính, ngăn kéo dưới đáy trên điện thoại không bị bàn phím che nút gửi): họ tên, SĐT chuẩn hóa, email/Zalo/ghi chú tùy chọn, ô đồng ý xử lý dữ liệu bắt buộc kèm link chính sách; chống spam ẩn và giới hạn tần suất theo IP/SĐT; màn xác nhận hiện mã phiếu và nêu rõ chưa giữ chỗ cùng nút Zalo/gọi điện | Đã xong | E5-02 |
| Chống gửi phiếu trùng | Khách gửi lại cùng SĐT và khóa học khi phiếu cũ đang mở (`Mới`, `Đã liên hệ`, `Chờ lớp`, `Giữ chỗ`) sẽ không tạo phiếu trùng mà gộp vào phiếu cũ kèm nhật ký gửi lại (không lộ thông tin đã đăng ký, trả đúng mã phiếu cũ), tự đẩy phiếu lên đầu danh sách quản trị theo `Hoạt động gần nhất` và an toàn khi gửi đồng thời | Đã xong | E5-03 |
| Video dự án thực tế | Trang danh sách có lọc theo lĩnh vực và trang chi tiết các job BAY đã làm (cinematic, sự kiện, khảo sát, nông nghiệp…), có ảnh bìa và video chỉ tải trình phát khi người xem bấm phát | Đã xong | E1-07, E3-07 |
| Câu chuyện học viên | Học viên đã học khóa nào, sau đó làm được job gì, kèm video chỉ tải trình phát khi bấm; hiển thị trên trang chủ và tự động hiện đúng câu chuyện đã xuất bản trên trang chi tiết từng khóa học, tự ẩn khối nếu chưa có và tự làm mới khi cập nhật | Đã xong | E1-07, E3-07, E4-05 |
| Video nền trang chủ (showreel) | Clip ngắn tự chạy không tiếng, tự dừng ở ảnh đại diện khi người xem bật giảm chuyển động hoặc tiết kiệm dữ liệu, kèm nút mở xem video đầy đủ | Đã xong | E3-07 |
| Bài viết và tin tức | Trang danh sách có phân trang và trang chi tiết bài viết kiến thức bay, pháp lý UAV, sự kiện; hiển thị nội dung định dạng, hình ảnh, video phát khi bấm và xem trước bản nháp cho quản trị viên | Đã xong | E1-04, E4-06 |
| Trang dịch vụ, trang giới thiệu | Trang dịch vụ (kèm ghi chú chi phí và nút liên hệ tư vấn) cùng trang nội dung độc lập do biên tập viên tạo, hỗ trợ xem trước bản nháp cho quản trị viên và liên kết trực tiếp từ trang chủ | Đã xong | E1-04, E4-06 |
| SEO | Tiêu đề, mô tả, ảnh chia sẻ mạng xã hội cho mọi trang. Dữ liệu cấu trúc cho khóa học, lớp, video. Sitemap tự sinh | Kế hoạch | E7-01, E7-02, E7-05 |
| Đổi đường dẫn không mất SEO | Đường dẫn bị khóa sau khi xuất bản; nếu quản trị viên bắt buộc đổi, hệ thống tự tạo chuyển hướng 301 từ link cũ, chặn đặt trùng link cũ và chặn vòng lặp | Đã xong | E1-02, E2-04 |
| Chính sách bảo mật | Trang chính sách, link từ form đăng ký | Kế hoạch | E7-03 |
| Hiển thị tốt trên điện thoại | Thiết kế cho màn hình điện thoại trước, kiểm tra tốc độ tự động | Kế hoạch | E7-04 |

## B. Quản lý nội dung (biên tập viên, quản trị viên)

| Tính năng | Mô tả | Trạng thái | Mã |
| --- | --- | --- | --- |
| Trang quản trị tiếng Việt | Toàn bộ nhãn, hướng dẫn tiếng Việt, menu chia theo nhóm công việc | Đã xong | E1-05 |
| Thư viện ảnh | Bắt buộc mô tả ảnh. Tự tạo 3 cỡ ảnh nhẹ. Chặn file sai định dạng hoặc quá 10 MB | Đã xong | E1-01 |
| Địa điểm học, giảng viên | Quản lý sân bay, cơ sở và hồ sơ giảng viên | Đã xong | E1-01 |
| Khóa học | Soạn nháp, xem trước, xuất bản. Giá tham khảo, SEO tự điền nếu để trống | Đã xong | E1-02 |
| Lớp học | Ngày, địa điểm, sức chứa, học phí, hạn đăng ký, tạm hoãn, đóng đăng ký tay. Trạng thái tự tính theo ngày và số chỗ | Đã xong | E1-03 |
| Bài viết, cảm nhận, dịch vụ, trang | Soạn nháp, xuất bản | Đã xong | E1-04 |
| Dự án thực tế, câu chuyện học viên | Nhúng video YouTube hoặc Vimeo. Câu chuyện học viên chỉ xuất bản được khi đã xác nhận có đồng ý của học viên | Đã xong | E1-07 |
| Dữ liệu mẫu học viện | Tạo sẵn bộ khóa học, địa điểm, giảng viên, lớp học đủ trạng thái, dự án, câu chuyện học viên và bài viết mẫu để thử nghiệm; chạy lại không bị trùng, tự chặn trên môi trường chạy thật | Đã xong | E1-06 |
| Danh mục động | Tự tạo bộ phân loại và cây nhóm – nhóm con cho khóa học, bài viết, dự án, dịch vụ; tự chặn vòng lặp và không cho xóa mục đang được sử dụng (chỉ cho ẩn) | Đã xong | E2-01 |
| Sắp xếp nội dung hiển thị | Chọn nội dung nào hiện ở khối nào (thủ công, tự động hoặc kết hợp), thứ tự, bật/tắt từng mục, từ ngày đến ngày; xem và gán vị trí hiển thị trực tiếp ngay trên trang sửa khóa học, bài viết, dự án, trang giới thiệu và dịch vụ (tài khoản không có quyền chỉnh sửa chỉ xem); tự ẩn khối tắt hoặc rỗng và tự ẩn sản phẩm khi tắt cửa hàng | Đã xong | E3-01, E3-02, E3-05 |
| Hủy lớp có xác nhận | Quản trị viên bấm nút **"Hủy lớp"** trên trang sửa lớp để xem danh sách học viên giữ chỗ và đã thanh toán bị ảnh hưởng (ẩn số điện thoại), nhập lý do bắt buộc và xác nhận trong 1 giao dịch an toàn: lớp chuyển sang `Đã hủy` và ẩn khỏi lịch khai giảng, phiếu giữ chỗ tự trả chỗ về `Đã liên hệ` kèm nhật ký `"Lớp bị hủy: <lý do>"`, phiếu đã thanh toán giữ nguyên và được đánh dấu lọc **"Cần xử lý hoàn tiền / chuyển lớp"**; hệ thống chặn cập nhật trực tiếp sang `Đã hủy` ở máy chủ khi chưa qua xác nhận | Đã xong | E4-04 |

## C. Quản lý tuyển sinh (tư vấn viên, quản trị viên)

| Tính năng | Mô tả | Trạng thái | Mã |
| --- | --- | --- | --- |
| Dữ liệu phiếu đăng ký, nhật ký & khoản thu + phân quyền | Lưu trữ phiếu đăng ký (thông tin khách chuẩn hóa SĐT, mã phiếu, khóa/lớp, trạng thái chỉ đọc trong quản trị), lịch sử chăm sóc chỉ thêm mới (không sửa/xóa) và khoản thu (không xóa, chỉ quản trị viên hủy kèm lý do). Khách công khai và biên tập viên không xem được; tư vấn viên chỉ thấy và sửa phiếu của mình hoặc chưa ai nhận; quản trị viên thấy tất cả | Đã xong | E5-01 |
| Danh sách và chi tiết phiếu đăng ký | Lọc theo trạng thái, khóa, lớp, người phụ trách; tìm theo số điện thoại hoặc mã phiếu. Trang chi tiết gói gọn trên một màn hình: thông tin khách, mã phiếu, lịch sử trao đổi, nút chuyển trạng thái hợp lệ theo vai trò, mã VietQR và nút sao chép nhanh tin nhắn gửi Zalo | Kế hoạch | E5-08 |
| Mã phiếu | Dạng `BAY-YYMM-XXXX` theo giờ Việt Nam (bỏ ký tự dễ nhầm `O, 0, I, 1`), sinh ngẫu nhiên an toàn ở máy chủ bằng `crypto.randomInt`, duy nhất tuyệt đối, tự thử lại tối đa 5 lần khi trùng và khóa không cho sửa sau khi tạo; dùng làm nội dung chuyển khoản | Đã xong | E5-03 |
| Nhận phiếu, phân công | Nút **"Nhận phiếu"** trên phiếu chưa ai nhận (tư vấn viên và Quản trị viên) chạy trong transaction khóa dòng phiếu chống nhận trùng đồng thời (báo rõ `"Phiếu đã được <tên> nhận"` nếu người khác nhận trước) và ghi nhật ký phân công; áp dụng đồng bộ quy tắc **Phải Nhận phiếu trước khi xử lý** (phiếu chưa ai nhận tư vấn viên chỉ được xem và bấm Nhận phiếu — chặn sửa phiếu, chuyển trạng thái, thêm nhật ký và ghi khoản thu cho đến khi đã nhận), không thể gán cho người khác qua giao diện hay API, được tự **"Trả phiếu"** kèm lý do khi phiếu ở trạng thái `Mới` / `Đã liên hệ` / `Chờ lớp`; Quản trị viên giữ toàn quyền và được **"Chuyển phiếu"** sang tài khoản tư vấn viên/quản trị viên đang hoạt động kèm lý do và nhật ký ghi rõ tên người cũ – người mới; tài khoản đã khóa không nhận được phiếu và danh sách phiếu có bộ lọc nhanh **"Phiếu của tôi"**, **"Chưa ai nhận"** cùng **"Người phụ trách đã nghỉ"** (dành cho Quản trị viên) | Đã xong | E5-06 |
| Trạng thái phiếu | Máy trạng thái chuẩn `Mới → Đã liên hệ → Chờ lớp / Giữ chỗ → Đã thanh toán → Hoàn thành` hoặc `Hủy` (`Hoàn thành` và `Đã hủy` là trạng thái kết thúc). Trên trang sửa phiếu có khu **"Chuyển trạng thái"** chỉ hiển thị các nút hợp lệ theo trạng thái hiện tại và vai trò, bắt buộc nhập lý do khi hủy/trả chỗ, kiểm tra đủ khoản thu khi xác nhận `Đã thanh toán`, tự cập nhật `Hoạt động gần nhất` và ghi đúng 1 dòng nhật ký thay đổi trạng thái | Đã xong | E5-04 |
| Giữ chỗ an toàn | Giữ chỗ lớp học (`Đã liên hệ → Đã giữ chỗ`) bằng giao dịch khóa dòng lớp và đếm lại chỗ thực tế (`HELD + PAID`), không bao giờ giữ quá sức chứa kể cả khi nhiều người bấm cùng lúc; tự gán lớp, học phí phải thu, thời điểm giữ chỗ (tư vấn viên cần bấm Nhận phiếu trước khi giữ chỗ). Chỉ quản trị viên được **Trả chỗ** (có lý do, ghi rõ tên lớp) hoặc **Đổi lớp** trong cùng 1 giao dịch khóa 2 lớp theo thứ tự cố định; hệ thống không bao giờ tự trả chỗ và tự làm mới ngay nhãn `"Còn N chỗ"` trên trang chủ, `/courses/` và trang khóa học | Đã xong | E5-05 |
| Ghi nhận thanh toán, VietQR | Cấu hình **Tài khoản nhận chuyển khoản** (mã BIN NAPAS, số tài khoản, tên chủ tài khoản — chỉ Quản trị viên sửa) trong Cài đặt hệ thống; tự sinh mã VietQR chuẩn EMVCo/NAPAS ngay trên máy chủ (không gọi dịch vụ bên ngoài) trên trang chi tiết phiếu `Đã giữ chỗ` với số tiền bằng phần còn thiếu và nội dung chuyển khoản chỉ là mã phiếu `BAY-YYMM-XXXX` (không chứa tên/SĐT khách), tự ẩn kèm cảnh báo cho Quản trị viên nếu chưa cấu hình. Tư vấn viên phụ trách hoặc Quản trị viên ghi từng khoản thu (số tiền VNĐ nguyên dương, phương thức chuyển khoản/tiền mặt, ngày nhận, mã giao dịch, ảnh chứng từ tùy chọn, ghi chú), xem tổng đã thu/còn thiếu. Mở chuyển `Đã giữ chỗ → Đã thanh toán` trong giao dịch khóa dòng phiếu: chỉ cho phép khi tổng khoản thu hợp lệ ≥ học phí phải thu (thiếu báo rõ `"Còn thiếu X ₫"`), **không tự động chuyển sang Đã thanh toán** mà yêu cầu đối soát thủ công và bấm **"Xác nhận Đã thanh toán"**. Khoản thu bị Quản trị viên hủy (bắt buộc nhập lý do) không tính vào tổng; nếu hủy trên phiếu đã `Đã thanh toán` làm thiếu tiền thì giữ nguyên trạng thái và hiện cảnh báo chênh lệch học phí nổi bật | Đã xong | E5-07 |
| Nhập phiếu tay | Cho khách gọi điện hoặc nhắn Zalo | Kế hoạch | E5-10 |
| Bảng điều khiển và cảnh báo | Phiếu mới quá 24 giờ chưa gọi, giữ chỗ quá 3 ngày chưa trả tiền, lịch gọi lại hôm nay, học viên đã trả tiền nhưng lớp bị hủy | Kế hoạch | E5-09 |
| Gom lớp chờ | Đếm người chờ theo khóa, địa điểm, tháng. Đủ ngưỡng (mặc định 5) thì báo. Bấm "Tạo lớp" là có danh sách người cần gọi | Kế hoạch | E6-01 → E6-03 |

## D. Quản trị hệ thống

| Tính năng | Mô tả | Trạng thái | Mã |
| --- | --- | --- | --- |
| Tài khoản và phân quyền | 3 vai trò: quản trị viên, tư vấn viên, biên tập viên. Khóa tài khoản sau 5 lần sai mật khẩu, mật khẩu tối thiểu 12 ký tự | Đã xong | E0-05 |
| Cài đặt chung | Tên web, hotline, email, địa chỉ, mạng xã hội, tài khoản ngân hàng, ngưỡng cảnh báo, công tắc tính năng | Đã xong | E0-06 |
| Công tắc tính năng | Bật hoặc tắt cửa hàng, tài khoản học viên, thanh toán online. Mặc định tắt | Đã xong | E0-06 |
| Xuất hoặc xóa dữ liệu cá nhân | Theo yêu cầu của khách, tra theo số điện thoại. Thao tác được ghi lại | Kế hoạch | E7-03 |
| Kiểm tra sức khỏe hệ thống | Địa chỉ kiểm tra cho công cụ giám sát | Đã xong | E0-07 |
| Triển khai tự động, tự quay lại khi lỗi | Mỗi bản cập nhật tự đưa lên web. Nếu lỗi tự quay về bản trước | Kế hoạch | E8-01 |
| Sao lưu hằng ngày | Sao lưu cơ sở dữ liệu và ảnh, giữ nhiều ngày, có hướng dẫn khôi phục | Kế hoạch | E8-02 |
| Giám sát | Báo khi web ngừng hoạt động | Kế hoạch | E8-03 |
| HTTPS và chống tấn công | Chứng chỉ bảo mật, Cloudflare chặn truy cập xấu | Đã xong | Infra |

## E. Giai đoạn 2

| Tính năng | Mô tả | Trạng thái |
| --- | --- | --- |
| Tài khoản học viên | Đăng nhập bằng mã OTP, trang "Khóa học của tôi" | GĐ2 |
| BAY Store | Cửa hàng thiết bị DJI. Đã có công tắc bật tắt sẵn | GĐ2 |
| Thanh toán online | Cổng thanh toán | GĐ2 |
| Đối soát ngân hàng tự động | Tự chuyển phiếu sang Đã thanh toán khi nhận tiền | GĐ2 |
| Gửi tin Zalo tự động | Xác nhận đăng ký, nhắc lịch học | GĐ2 |
| Bán chéo, voucher | Mua thiết bị tặng khóa học và ngược lại | GĐ2 |

## Lịch sử cập nhật

| Ngày | Nội dung |
| --- | --- |
| 07/12/2026 | Tạo tài liệu theo backlog. E0, E1-01, E1-02 đã xong. Thêm nhóm tính năng video dự án và câu chuyện học viên |
| 07/12/2026 | Hoàn thành nhóm quản lý nội dung (E1-03 đến E1-07): bổ sung dự án thực tế, câu chuyện học viên có kiểm tra xác nhận đồng ý, nhúng video YouTube/Vimeo và bộ dữ liệu mẫu học viện |
| 08/12/2026 | Cập nhật thiết kế giao diện sáng – tối kết hợp, bổ sung dải số liệu uy tín cấu hình được trong cài đặt và làm rõ màn hình chi tiết phiếu đăng ký gọn trên một màn hình kèm nút sao chép tin nhắn gửi Zalo |
| 08/12/2026 | Hoàn thành danh mục phân loại động dạng cây (E2-01) và hệ thống chuyển hướng đường dẫn 301 tự động kèm chống vòng lặp (E2-04) |
| 08/12/2026 | Hoàn thành cấu hình menu điều hướng tự ẩn mục hỏng/cờ tắt (E2-03), 12 vị trí hiển thị mặc định và bộ chọn nội dung động theo thứ tự và lịch hẹn giờ (E3-01, E3-02) |
| 08/12/2026 | Hoàn thành giao diện khung trang công khai sáng – tối kết hợp, bộ màu chuẩn tương phản, menu đầu trang/chân trang có ngăn kéo di động, dải số liệu uy tín cấu hình trong cài đặt và nút nổi Zalo/gọi điện (E3-06) |
| 08/12/2026 | Hoàn thành trang chủ cấu hình động theo vị trí hiển thị (Hero/Showreel, Đang được quan tâm, Nhóm khóa học, Lịch khai giảng, Dự án thực tế, Câu chuyện học viên, Vì sao chọn BAY, Cộng đồng), tự ẩn khối trống/tắt, tự làm mới nội dung khi cập nhật, cùng trang danh sách và chi tiết Dự án thực tế tối ưu tốc độ phát video (E3-03, E3-04, E3-07) |
| 08/12/2026 | Tinh chỉnh hiển thị trang chủ khớp bản thiết kế chuẩn: hiển thị rõ nhãn loại nội dung trên thẻ Đang được quan tâm và Cộng đồng, bổ sung ảnh đại diện mặc định khi nội dung chưa có ảnh và hình nền Hero dự phòng, mở rộng hiển thị tên khóa học 2 dòng, chuyển khối Vì sao chọn BAY sang 4 điểm giá trị kèm biểu tượng, bố cục Dự án thực tế 1 lớn + 2 nhỏ với 3 dự án mẫu và rút gọn lịch học dễ đọc |
| 08/12/2026 | Hoàn thành khu "Hiển thị ở đâu" ngay trên trang sửa khóa học, bài viết, dự án, trang giới thiệu và dịch vụ (thêm, đổi thứ tự, bật/tắt, gỡ trực tiếp kèm tự làm mới trang chủ và chế độ chỉ xem theo phân quyền — E3-05); đồng thời bổ sung kế hoạch hoàn thiện các trang công khai được liên kết từ trang chủ (E4-06) |
| 08/12/2026 | Hoàn thành trang chi tiết khóa học và danh sách lớp học sắp khai giảng trên cả máy tính lẫn điện thoại: hiển thị đầy đủ nội dung khóa, giảng viên, câu hỏi thường gặp, cảm nhận học viên, giá "Từ …", nhãn trạng thái lớp tự tính, chế độ xem trước bản nháp cho quản trị viên và tối ưu tốc độ chuyển hướng 301 bằng bộ nhớ đệm tự làm mới (E4-01, E4-02) |
| 08/12/2026 | Hoàn thành khối Câu chuyện học viên tự động theo từng khóa học kèm video phát khi bấm và tự làm mới khi chỉnh sửa (E4-05); hoàn thiện toàn bộ các trang công khai được liên kết từ trang chủ gồm Danh sách khóa học lọc theo nhóm cha – nhóm con, Danh sách bài viết có phân trang, Chi tiết bài viết (hình ảnh, nội dung, video), Trang giới thiệu và Trang dịch vụ, kèm chế độ xem trước bản nháp cho quản trị viên (E4-06) |
| 08/12/2026 | Hoàn thành nền tảng dữ liệu và phân quyền quản lý tuyển sinh (E5-01): phiếu đăng ký, nhật ký chăm sóc bất biến (chỉ thêm mới), sổ khoản thu học phí không cho xóa (chỉ quản trị viên hủy kèm lý do), phân quyền bảo vệ dữ liệu khách hàng theo từng vai trò và 5 phiếu mẫu cho môi trường thử nghiệm |
| 08/12/2026 | Hoàn thành biểu mẫu đăng ký lớp và đăng ký chờ đợt sau công khai trên trang khóa học (E5-02): hỗ trợ hộp thoại máy tính và ngăn kéo đáy điện thoại không bị bàn phím che nút gửi, kiểm tra dữ liệu và chuẩn hóa số điện thoại ở máy chủ, chống spam ẩn + giới hạn tần suất theo IP và số điện thoại, tự tạo phiếu trạng thái Mới tiếp nhận kèm nhật ký hệ thống mà chưa trừ chỗ, màn hình xác nhận có mã phiếu và nút Zalo/gọi điện |
| 08/12/2026 | Hoàn thành chống trùng phiếu đăng ký và sinh mã phiếu an toàn (E5-03): tự gộp lần gửi lại cùng SĐT + khóa học vào phiếu đang mở kèm nhật ký gửi lại (an toàn khi gửi đồng thời bằng transaction khóa và chỉ mục duy nhất), đẩy phiếu lên đầu danh sách quản trị theo cột Hoạt động gần nhất, tính cả lần gửi lại vào giới hạn 3 lần/ngày/SĐT, và sinh mã `BAY-YYMM-XXXX` bằng `crypto.randomInt` bất biến ở máy chủ |
| 08/12/2026 | Hoàn thành máy trạng thái phiếu đăng ký và khu "Chuyển trạng thái" ngay trên trang sửa phiếu trong quản trị (E5-04): kiểm tra quyền và luồng chuyển hợp lệ theo vai trò trong transaction, tự ghi đúng 1 nhật ký chuyển trạng thái kèm người thực hiện và lý do bắt buộc, chặn tư vấn viên trả chỗ hoặc hủy phiếu đang giữ chỗ, và khóa sửa trực tiếp trường trạng thái ngoài luồng chuyển chuẩn |
| 08/12/2026 | Hoàn thành luồng Đăng ký sớm cho khóa học chưa có lớp hiển thị (E4-03): tự động thay bảng lớp bằng khối "Chưa có lớp phù hợp — Đăng ký sớm" kèm biểu mẫu chọn sẵn khóa tái sử dụng luồng E5-02/E5-03 (địa điểm thuộc khóa, tháng, khung giờ, chống trùng, chống spam, nút gửi cố định không bị bàn phím che trên điện thoại), hiện "Hiện chưa có lịch khai giảng" kèm nút Zalo/gọi điện khi khóa tắt danh sách chờ, và hiển thị nhãn "Đăng ký sớm" thay cho giá "Từ …" trên danh sách khóa học và trang chủ |
| 08/12/2026 | Hoàn thành giữ chỗ an toàn, trả chỗ và đổi lớp trong transaction khóa dòng (E5-05): mở chuyển `Đã liên hệ → Đã giữ chỗ` với khóa dòng lớp trước khi khóa phiếu để không giữ vượt chỗ kể cả khi bấm đồng thời, tự gán phụ trách khi tư vấn viên giữ chỗ phiếu trống, chặn sửa tay trường lớp trên phiếu `Đã giữ chỗ`/`Đã thanh toán`, bổ sung nút chọn lớp còn chỗ và nút **Đổi lớp** dành riêng cho Quản trị viên trong khu "Chuyển trạng thái", ghi rõ tên lớp khi trả/đổi chỗ và làm mới tức thời số chỗ còn lại trên trang chủ, `/courses/` và trang khóa học |
| 08/12/2026 | Hoàn thành hủy lớp có xác nhận học viên bị ảnh hưởng (E4-04): chặn ở máy chủ mọi thao tác đổi trực tiếp sang `Đã hủy` khi lớp còn phiếu giữ chỗ/đã thanh toán (và chặn vai trò không phải Quản trị viên), bổ sung nút **"Hủy lớp"** kèm hộp thoại danh sách học viên bị ảnh hưởng (không hiện SĐT) và lý do bắt buộc dành riêng cho Quản trị viên, chạy nguyên tử trong 1 transaction khóa dòng lớp (chuyển phiếu giữ chỗ về `Đã liên hệ` kèm nhật ký `"Lớp bị hủy: <lý do>"`, giữ nguyên phiếu đã thanh toán kèm cờ lọc `Cần xử lý hoàn tiền / chuyển lớp`), chặn đăng ký/giữ chỗ mới trên lớp đã hủy và làm mới ngay trang chủ, `/courses/` và trang khóa học |
| 09/12/2026 | Hoàn thành phân công, **"Nhận phiếu"**, **"Trả phiếu"**, **"Chuyển phiếu"** và quyền sửa theo người phụ trách (E5-06): khóa dòng phiếu chống 2 tư vấn viên nhận trùng đồng thời (báo rõ `"Phiếu đã được <tên> nhận"`), siết quyền sửa để tư vấn viên chỉ chỉnh sửa phiếu của mình (phiếu chưa ai nhận chỉ xem và bấm Nhận phiếu), chặn tuyệt đối tư vấn viên gán/bỏ nhận phiếu người khác ở cả field-level access và hook server, cho phép tư vấn viên tự trả phiếu của mình khi còn `Mới`/`Đã liên hệ`/`Chờ lớp` kèm lý do, cho Quản trị viên chuyển phiếu sang nhân sự đang hoạt động có vai trò phù hợp kèm nhật ký tên người cũ – người mới, và bổ sung thanh lọc nhanh **"Phiếu của tôi"**, **"Chưa ai nhận"**, **"Người phụ trách đã nghỉ"** trên danh sách phiếu quản trị |
| 09/12/2026 | Hoàn thành ghi nhận khoản thu học phí, tự sinh mã VietQR nội bộ chuẩn EMVCo/NAPAS và mở xác nhận `Đã giữ chỗ → Đã thanh toán` (E5-07): bổ sung cấu hình **Tài khoản nhận chuyển khoản** chỉ Quản trị viên sửa trong Cài đặt hệ thống (chưa cấu hình sẽ ẩn VietQR kèm cảnh báo cho Quản trị viên), sinh mã VietQR cục bộ trên máy chủ kèm mã kiểm tra CRC chuẩn (số tiền = phần còn thiếu, nội dung chuyển khoản chỉ gồm mã phiếu `BAY-YYMM-XXXX`, không chứa tên hay SĐT khách), khu **"Thanh toán học phí & VietQR"** cho phép ghi khoản thu từng đợt kèm ảnh chứng từ và nút sao chép thông tin chuyển khoản, kiểm tra đủ học phí trong giao dịch khóa dòng phiếu khi bấm **"Xác nhận Đã thanh toán"** (thiếu báo `"Còn thiếu X ₫"`, không tự chuyển trạng thái khi ghi đủ tiền để giữ đối soát thủ công), và hiện cảnh báo chênh lệch học phí khi Quản trị viên hủy khoản thu làm phiếu `Đã thanh toán` bị thiếu tiền mà không tự đổi trạng thái |
