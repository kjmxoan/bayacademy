# 03 — Hướng dẫn vận hành

Cập nhật: 22/12/2026

Tài liệu mô tả cách vận hành theo thiết kế. Các phần ghi "(E5)", "(E8)" sẽ được bổ sung ảnh chụp màn hình và thao tác chi tiết khi tính năng đó hoàn thành.

## 1. Vai trò và trách nhiệm

| Vai trò | Số người | Việc hằng ngày | Không được làm |
| --- | --- | --- | --- |
| Quản trị viên | 1 | Xem tất cả phiếu và bảng điều khiển, xử lý trả chỗ, hủy phiếu/khoản thu kèm lý do, hoàn tiền, quyết định mở lớp, quản lý tài khoản | Xóa nhật ký chăm sóc hoặc xóa hẳn khoản thu học phí |
| Tư vấn viên | 1–2 | Xem phiếu của mình và phiếu chưa ai nhận; bấm **Nhận phiếu** trước khi xử lý (gọi khách, cập nhật phiếu, chuyển trạng thái, giữ chỗ, thêm nhật ký, ghi khoản thu) | Xem/sửa phiếu của tư vấn viên khác, xử lý phiếu chưa nhận, gán/bỏ nhận phiếu người khác, trả chỗ, hủy phiếu đã trả tiền, sửa hoặc hủy khoản thu, sửa nội dung web |
| Biên tập viên | 1 | Cập nhật khóa học, lớp, bài viết, video, sắp xếp trang chủ | Xem phiếu đăng ký, lịch sử chăm sóc, khoản thu và thông tin khách |

Mỗi người dùng một tài khoản riêng. Không dùng chung tài khoản, vì mọi thao tác trên phiếu đều ghi tên người làm.

## 2. Quy trình tiếp nhận & xử lý phiếu đăng ký (E5)

**Tiếp nhận phiếu từ website (đã hoạt động — E5-02):**

- Khách bấm **"Đăng ký"** trên lớp còn chỗ (hoặc **"Đăng ký học ngay"**) để gửi thông tin trực tiếp ngay trên trang khóa học mà không cần tạo tài khoản hay thanh toán trước.
- Với lớp đã đủ chỗ, khách bấm **"Đăng ký chờ đợt sau"** để chọn địa điểm, tháng và khung giờ mong muốn.
- **Đăng ký sớm khi khóa chưa có lớp (đã hoạt động — E4-03):** Với khóa không có lớp đã xuất bản sắp khai giảng và đang bật nhận danh sách chờ, trang khóa học tự động thay danh sách lớp bằng khối **"Chưa có lớp phù hợp — Đăng ký sớm"** kèm biểu mẫu chọn sẵn khóa (chỉ hiện các địa điểm học của khóa), gửi về phiếu loại `Đăng ký sớm (early_bird)` trạng thái **Mới tiếp nhận (`NEW`)** dùng chung chống trùng và giới hạn tần suất; nếu khóa tắt nhận danh sách chờ, trang chỉ hiện **"Hiện chưa có lịch khai giảng"** kèm nút Zalo/gọi điện và chặn gửi phiếu đăng ký sớm/chờ ở máy chủ. Trên `/courses/` và trang chủ, các khóa chưa có lớp này hiển thị nhãn **"Đăng ký sớm"** thay cho giá "Từ …".
- Hệ thống tự kiểm tra số điện thoại Việt Nam, bắt buộc xác nhận đồng ý xử lý dữ liệu cá nhân, áp dụng chống spam ẩn và giới hạn tần suất (tối đa 5 lần/10 phút theo IP và 3 phiếu/ngày theo số điện thoại).
- Mỗi lượt gửi hợp lệ tự tạo một phiếu ở trạng thái **Mới tiếp nhận (`NEW`)**, nguồn `Website`, kèm một dòng nhật ký hệ thống **"Khách gửi phiếu"** và mã phiếu dạng `BAY-YYMM-XXXX` (sinh ngẫu nhiên an toàn ở máy chủ, không sửa được). **Gửi biểu mẫu chưa trừ chỗ của lớp**; màn hình thành công thông báo rõ tư vấn viên sẽ gọi xác nhận trong giờ làm việc.
- **Chống gửi trùng (đã hoạt động — E5-03):** Nếu khách gửi lại cùng số điện thoại và khóa học khi phiếu cũ vẫn đang mở (`Mới tiếp nhận`, `Đã liên hệ`, `Đang chờ lớp`, `Đã giữ chỗ`), hệ thống không tạo phiếu mới mà ghi thêm nhật ký `Khách gửi lại biểu mẫu` (kèm lớp, địa điểm, tháng, ghi chú mới) vào phiếu cũ và cập nhật **Hoạt động gần nhất** để phiếu nổi lên đầu danh sách quản trị (danh sách mặc định sắp giảm dần theo `Hoạt động gần nhất`). Khách vẫn thấy đúng màn hình thành công và mã phiếu cũ. Nếu phiếu cũ đã `Hoàn thành` hoặc `Đã hủy`, hệ thống tạo phiếu mới bình thường. Giới hạn 3 lần/ngày/SĐT tính cả các lần gửi lại.

- **Tiếp nhận khách qua điện thoại / Zalo / Facebook — Nhập phiếu thủ công (đã hoạt động — E5-10, BR-REG-10):**
  - Khi khách gọi hotline, nhắn Zalo, nhắn Facebook hoặc đến trực tiếp, Quản trị viên hoặc Tư vấn viên mở màn **Phiếu đăng ký** và bấm nút **"+ Tạo phiếu thủ công"**.
  - Nhập họ tên, số điện thoại (hệ thống tự chuẩn hóa số di động Việt Nam), email/Zalo tùy chọn, chọn **Nguồn tiếp nhận** bắt buộc khác Website (`Gọi điện`, `Zalo`, `Facebook`, `Trực tiếp`, `Khác`), chọn **Khóa học** và **Loại phiếu** (`Đăng ký lớp` kèm lớp còn chỗ, `Chờ đợt sau` hoặc `Đăng ký sớm` kèm địa điểm/tháng/khung giờ mong muốn), ghi chú nếu có.
  - Bắt buộc tick ô xác nhận **"Khách đã đồng ý cho lưu thông tin qua điện thoại/tin nhắn"** (hệ thống tự lưu thời điểm đồng ý ngay khi bấm lưu). Không áp giới hạn tần suất theo IP cho nhân viên nhưng vẫn kiểm tra đầy đủ dữ liệu ở máy chủ.
  - *Chống tạo phiếu trùng:* Nếu khách đã có phiếu đang mở (`Mới tiếp nhận`, `Đã liên hệ`, `Đang chờ lớp`, `Đã giữ chỗ`) cho cùng số điện thoại và khóa học, hệ thống **không tạo phiếu mới** mà báo rõ **"Khách đã có phiếu đang mở: <mã>"** kèm liên kết mở thẳng phiếu cũ để tiếp tục chăm sóc.
  - *Trạng thái & phân công:* Phiếu tạo tay khởi tạo ở trạng thái **Mới tiếp nhận (`NEW`)**, chưa giữ chỗ; nếu Tư vấn viên tạo, phiếu **tự động gán cho chính tư vấn viên đó**; nếu Quản trị viên tạo, có thể chọn người phụ trách hoặc để trống. Hệ thống tự ghi 1 dòng nhật ký `"Nhân viên tạo phiếu thủ công (nguồn: …)"` với tên người tạo.

- **Nhận phiếu, trả phiếu và chuyển phiếu (đã hoạt động — E5-06, BR-REG-07):**
  - *Nguyên tắc bắt buộc — **Phải Nhận phiếu trước khi xử lý**:* Với phiếu chưa ai nhận, tư vấn viên chỉ được **xem** thông tin và bấm **"Nhận phiếu"**; hệ thống chặn sửa thông tin phiếu, chuyển trạng thái (`NOT_ASSIGNED` — *"Hãy bấm Nhận phiếu trước khi xử lý."*), thêm nhật ký chăm sóc và ghi khoản thu trên phiếu chưa ai nhận (tất cả nút chuyển trạng thái chỉ mở sau khi đã nhận phiếu). Quản trị viên giữ nguyên toàn quyền xử lý trực tiếp mọi phiếu.
  - *Lọc nhanh danh sách phiếu:* Ngay phía trên bảng danh sách phiếu đăng ký có thanh lọc nhanh **"Tất cả"**, **"Phiếu của tôi"**, **"Chưa ai nhận"** (và **"Người phụ trách đã nghỉ"** dành riêng cho Quản trị viên để rà soát phiếu thuộc tài khoản đã bị vô hiệu hóa).
  - *Nhận phiếu (`Chưa ai nhận → phụ trách bởi mình`):* Tư vấn viên hoặc Quản trị viên bấm nút **"Nhận phiếu"** ở khu **"Phân công phụ trách"** (cột phải trang chi tiết phiếu). Hệ thống chạy trong transaction khóa dòng phiếu để đảm bảo khi 2 người bấm cùng lúc chỉ đúng 1 người nhận được, người bấm sau nhận thông báo rõ `"Phiếu đã được <tên> nhận"` mà không ghi đè, đồng thời tự ghi 1 nhật ký `Phân công phụ trách` và mở ngay quyền chỉnh sửa, chuyển trạng thái, ghi nhật ký và ghi khoản thu cho người nhận.
  - *Trả phiếu (tư vấn viên tự bỏ nhận):* Tư vấn viên chỉ sửa và xử lý được phiếu của chính mình, không thể gán cho người khác hoặc bỏ nhận phiếu của người khác (bị chặn ở cả phân quyền trường lẫn máy chủ). Khi cần bàn giao lại về hàng chờ chung, tư vấn viên được bấm **"Trả phiếu"** đối với phiếu của chính mình còn ở trạng thái `Mới tiếp nhận`, `Đã liên hệ` hoặc `Đang chờ lớp` (không áp dụng cho phiếu đã `Giữ chỗ`/`Đã thanh toán`), nhập lý do bắt buộc và hệ thống tự ghi nhật ký.
  - *Chuyển phiếu (chỉ Quản trị viên):* Quản trị viên bấm **"Chuyển phiếu"** ở cột phải, chỉ chọn được tài khoản **đang hoạt động (`active = true`)** có vai trò `Tư vấn viên` hoặc `Quản trị viên`, nhập lý do bắt buộc; hệ thống cập nhật phụ trách và ghi 1 nhật ký nêu rõ tên người cũ, tên người mới và lý do. Tài khoản bị vô hiệu hóa không thể nhận phiếu mới và không thể được chọn làm người phụ trách.
- **Chuyển trạng thái phiếu (đã hoạt động — E5-04):** Trên màn sửa phiếu trong quản trị, khu **"Chuyển trạng thái"** ở cột phải chỉ hiện các nút thao tác hợp lệ theo trạng thái hiện tại và vai trò của người đang đăng nhập. Trạng thái không thể sửa tay trực tiếp; mọi thao tác hợp lệ đều chạy trong transaction, bắt buộc nhập lý do khi hủy phiếu hoặc khi quản trị viên trả chỗ (`Đã giữ chỗ → Đã liên hệ / Đã hủy`), tự cập nhật **Hoạt động gần nhất** và ghi đúng 1 dòng nhật ký `Chuyển trạng thái phiếu` (ai làm, lúc nào, từ trạng thái nào sang trạng thái nào, lý do). Tư vấn viên không thể trả chỗ hay hủy phiếu đang giữ chỗ/đã thanh toán; `Hoàn thành` và `Đã hủy` là trạng thái kết thúc. *(Thao tác Xác nhận thanh toán sẽ mở tiếp ở E5-07.)*
- **Giữ chỗ an toàn, trả chỗ và đổi lớp (đã hoạt động — E5-05):**
  - *Giữ chỗ (`Đã liên hệ → Đã giữ chỗ`):* Tư vấn viên (trên phiếu đã nhận phụ trách) hoặc quản trị viên bấm **"Giữ chỗ lớp học"**, chọn một lớp đang mở và còn chỗ thuộc đúng khóa của phiếu (hiển thị rõ số chỗ còn lại). Hệ thống khóa dòng lớp trước khi khóa phiếu và đếm lại chỗ thực tế (`HELD + PAID`) trong cùng transaction nên không bao giờ giữ quá sức chứa kể cả khi 2 người bấm cùng lúc; tự gán lớp, thời điểm giữ chỗ, học phí phải thu theo giá lớp và làm mới ngay nhãn `"Còn N chỗ"` trên trang chủ, `/courses/` và trang khóa học.
  - *Trả chỗ (`Đã giữ chỗ → Đã liên hệ / Đã hủy`):* Chỉ quản trị viên thực hiện kèm lý do bắt buộc; hệ thống khóa dòng lớp, trả lại chỗ trống, ghi nhật ký có rõ tên lớp được trả chỗ và làm mới ngay số chỗ công khai. Hệ thống không bao giờ tự trả chỗ.
  - *Đổi lớp (`BR-REG-06`):* Chỉ quản trị viên bấm nút **"Đổi lớp"** ngay trong khu **"Chuyển trạng thái"** của phiếu đang giữ chỗ để chuyển sang lớp khác còn chỗ cùng khóa trong đúng 1 transaction (khóa 2 lớp theo thứ tự ID tăng dần, trả chỗ lớp cũ, giữ chỗ lớp mới, tự cập nhật học phí phải thu theo lớp mới và ghi nhật ký rõ lớp cũ → lớp mới). Tư vấn viên không thể đổi lớp và không ai có thể sửa tay trực tiếp trường lớp trên phiếu `Đã giữ chỗ`/`Đã thanh toán`.

```mermaid
stateDiagram-v2
  [*] --> Moi: khách gửi form
  Moi --> DaLienHe: đã gọi
  Moi --> Huy: spam, sai số
  DaLienHe --> ChoLop: chưa có lớp hợp
  DaLienHe --> GiuCho: chọn lớp
  DaLienHe --> Huy: không học
  ChoLop --> DaLienHe: có lớp mới
  GiuCho --> DaThanhToan: đủ tiền
  GiuCho --> DaLienHe: admin trả chỗ
  DaThanhToan --> HoanThanh: lớp kết thúc
  DaThanhToan --> Huy: admin hoàn tiền
```

**Tư vấn viên, mỗi ngày:**

1. **Mở Bảng điều khiển đầu ngày tại `/admin` (đã hoạt động — E5-09, UX-02, UX-10, UX-14, BR-REG-09):**
   - Bảng điều khiển hiển thị gọn theo vai trò: khối **Bắt đầu sử dụng** (chỉ Quản trị viên, có 1 nút duy nhất mở **Cài đặt hệ thống** cùng các bước ra mắt), hàng thẻ **Việc cần làm hôm nay**, khối **Tổng quan 30 ngày** rút gọn (đã bỏ 3 thẻ **Phiếu mới / Phiếu đã thanh toán / Doanh thu đã thu** vì đã có đầy đủ ở `/admin/thong-ke`, giữ **Nhóm chờ đủ ngưỡng**, biểu đồ phiếu mới theo tuần và nút **"Thống kê chi tiết →"** dành cho Quản trị viên), tiếp đến là **1 danh sách thống nhất "Phiếu cần xử lý hôm nay"** và khối **Đủ ngưỡng mở lớp** (ẩn hoàn toàn với Biên tập viên).
   - **Danh sách thống nhất "Phiếu cần xử lý hôm nay" (gộp cảnh báo & phiếu mới):** hiển thị chung các phiếu `Mới tiếp nhận` cùng 4 nhóm nhắc việc quá hạn (có nút lọc nhanh theo từng nhóm ngay trên thẻ, không lộ số điện thoại dạng chữ mà dùng nút **"Gọi ngay"** `tel:`):
     - **Chưa gọi quá hạn:** phiếu `Mới tiếp nhận` đã quá `alertNewHours` giờ (mặc định 24 giờ) chưa chuyển trạng thái.
     - **Giữ chỗ lâu:** phiếu `Đã giữ chỗ` đã quá `alertHeldDays` ngày (mặc định 3 ngày) chưa thanh toán. Hệ thống **chỉ nhắc, không bao giờ tự trả chỗ**.
     - **Đến hẹn gọi lại:** phiếu còn mở có lịch hẹn gọi lại đến hết hôm nay theo giờ Việt Nam (`Asia/Ho_Chi_Minh`).
     - **Cần xử lý hoàn tiền / chuyển lớp:** phiếu `Đã thanh toán` thuộc lớp bị hủy hoặc có đánh dấu cần xử lý.
   - Tư vấn viên chỉ thấy phiếu thuộc phạm vi mình phụ trách và phiếu chưa ai nhận; Quản trị viên thấy toàn bộ và có thể chọn **Lọc theo người phụ trách** ngay trên tiêu đề bảng phiếu.
   - *Đặt lịch hẹn gọi lại:* Ngay trên màn chi tiết phiếu (cột trái, phần Thông tin khách hàng), chọn ngày giờ theo giờ Việt Nam rồi bấm **"Lưu lịch hẹn"** (hoặc **"Xóa hẹn"** khi đã gọi xong).
2. **Tra cứu và lọc phiếu trên màn Danh sách phiếu (đã hoạt động — E5-08):**
   - Dùng thanh lọc nhanh **"Phiếu của tôi"** / **"Chưa ai nhận"** (Quản trị viên có thêm **"Người phụ trách đã nghỉ"**) và các bộ lọc **Trạng thái**, **Khóa học**, **Lớp học**, **Người phụ trách**.
   - Tìm nhanh theo **số điện thoại** (nhập có dấu cách `0912 345 678` hay `+84912345678` hệ thống đều tự chuẩn hóa; SĐT không bao giờ xuất hiện trên thanh địa chỉ URL) hoặc theo **mã phiếu** (`BAY-YYMM-XXXX`).
   - Danh sách luôn sắp xếp phiếu có hoạt động gần nhất lên đầu (giờ Việt Nam), hiển thị sẵn nhãn màu trạng thái và số tiền còn thiếu. Tư vấn viên chỉ thấy phiếu của mình và phiếu chưa ai nhận.
3. **Xử lý phiếu trên màn chi tiết 1 màn hình (đã hoạt động — E5-08):**
   - Bấm vào mã phiếu để mở màn chi tiết gọn (máy tính 2 cột, điện thoại 1 cột):
     - *Cột trái:* Xem nhanh thông tin khách, bấm **Gọi điện** (`tel:`) hoặc **Mở Zalo**, bấm **Copy mã** phiếu, xem khóa/lớp, ghi chú và thao tác **Nhận phiếu / Trả phiếu / Chuyển phiếu**. Nếu cần sửa trực tiếp các trường biểu mẫu, bấm nút **"Chỉnh sửa đầy đủ"** ở góc trên.
     - *Cột phải:* Bấm nút chuyển trạng thái hợp lệ theo vai trò, dùng khu **Thanh toán học phí & VietQR**, và bấm **"Copy nội dung gửi Zalo"** để sao chép sẵn tin nhắn tiếng Việt (gồm khóa học, lớp, ngày khai giảng, số tiền cần chuyển, thông tin tài khoản ngân hàng và nội dung chuyển khoản là mã phiếu — hiện ngay thông báo `"Đã copy"`).
     - *Ghi chú nhanh trên dòng thời gian:* Ngay trên mục **Lịch sử hoạt động** (mới nhất trên cùng theo giờ Việt Nam), chọn loại (`Ghi chú chăm sóc` hoặc `Cuộc gọi tư vấn`), nhập nội dung rồi bấm **"Thêm ghi chú"** để lưu ngay vào lịch sử (tư vấn viên cần bấm **Nhận phiếu** trước khi thêm ghi chú).
4. Với phiếu mới: bấm "Nhận phiếu", gọi khách trong 24 giờ, ghi nội dung cuộc gọi, chuyển sang "Đã liên hệ".
5. Khách chọn lớp: chuyển sang "Giữ chỗ". Gửi khách mã VietQR và nội dung chuyển khoản qua Zalo bằng nút **"Copy nội dung gửi Zalo"**.
6. Khách chưa có lớp phù hợp: chuyển sang "Chờ lớp", ghi địa điểm và tháng mong muốn.
7. **Nhận tiền & đối soát học phí (đã hoạt động — E5-07, BR-REG-08):**
   - *Mã VietQR tự động:* Khi phiếu ở trạng thái `Đã giữ chỗ` và còn thiếu học phí, khu **Thanh toán học phí & VietQR** trên trang chi tiết phiếu tự sinh mã QR chuẩn NAPAS ngay trên máy chủ (không qua dịch vụ ngoài) với số tiền đúng bằng phần còn thiếu và nội dung chuyển khoản là mã phiếu `BAY-YYMM-XXXX` (không chứa tên hay số điện thoại khách). Tư vấn viên có thể bấm **"Sao chép thông tin chuyển khoản"** để gửi khách qua Zalo.
   - *Ghi nhận khoản thu:* Tư vấn viên phụ trách phiếu (đã bấm Nhận phiếu) hoặc Quản trị viên bấm **"+ Ghi khoản thu"** để nhập số tiền VNĐ nguyên dương, phương thức (chuyển khoản ngân hàng hoặc tiền mặt), ngày giờ nhận tiền (giờ Việt Nam), mã giao dịch sao kê, ảnh chứng từ (tùy chọn) và ghi chú. Có thể ghi nhiều đợt (đặt cọc + phần còn lại); tổng đã thu và số còn thiếu tự cập nhật ngay.
   - *Xác nhận Đã thanh toán thủ công:* Hệ thống **không bao giờ tự chuyển** phiếu sang `Đã thanh toán` dù tổng tiền đã ghi đủ. Khi tổng đã thu nhỏ hơn học phí phải thu, nút **"Xác nhận Đã thanh toán"** ở hộp **Chuyển trạng thái phiếu** được vô hiệu hóa kèm dòng gợi ý `"Còn thiếu X ₫"`. Sau khi ghi đủ tiền và đối soát sao kê ngân hàng thực tế, nhân sự tự bấm **"Xác nhận Đã thanh toán"** để hoàn tất.
   - *Hủy khoản thu (chỉ Quản trị viên):* Khoản thu không được xóa để bảo toàn sổ sách; chỉ Quản trị viên được bấm **"Hủy khoản thu"** kèm lý do bắt buộc. Khoản thu đã hủy không còn tính vào tổng đã thu. Nếu hủy khoản thu trên phiếu đã ở trạng thái `Đã thanh toán` làm tổng hợp lệ thấp hơn học phí phải thu, hệ thống **giữ nguyên trạng thái Đã thanh toán** và hiển thị cảnh báo chênh lệch học phí nổi bật để Quản trị viên kiểm tra hoặc ghi bù.
8. Khách hẹn gọi lại: đặt ngày giờ hẹn gọi lại ngay trên màn chi tiết phiếu để hiển thị trong khối **"Đến hẹn gọi lại"** trên Bảng điều khiển.

**Quản trị viên:**

- Mỗi ngày: xem cảnh báo giữ chỗ quá 3 ngày chưa trả tiền, quyết định gia hạn hay trả chỗ. Hệ thống không tự trả chỗ.
- **Theo dõi nhóm chờ đủ ngưỡng, tạo lớp từ nhóm và danh sách gọi (đã hoạt động — E6-01 → E6-03):**
  - Ngay dưới 4 khối cảnh báo trên trang đầu quản trị, Quản trị viên và Tư vấn viên thấy khối **"Đủ ngưỡng mở lớp"** (Biên tập viên không thấy; danh sách nhóm chờ chỉ hiển thị số lượng, tuyệt đối không lộ tên hay số điện thoại khách hàng).
  - Hệ thống gom các phiếu ở trạng thái **Đang chờ lớp** theo khóa học, địa điểm mong muốn (phiếu chưa có địa điểm gom riêng vào nhóm **"Chưa chọn địa điểm"** của khóa) và tháng từ hiện tại trở đi theo giờ Việt Nam, đếm theo số điện thoại khác nhau. Phiếu chọn **"Bất kỳ tháng"** được tự động tính vào mọi nhóm tháng của cùng khóa và địa điểm mà không đếm trùng số điện thoại; nếu cùng khóa – địa điểm chỉ có phiếu "Bất kỳ tháng" thì hiển thị 1 nhóm riêng.
  - Các phiếu chờ có **tháng mong muốn đã qua** theo giờ Việt Nam không xuất hiện trong nhóm đủ ngưỡng hay sắp đủ ngưỡng, mà được gom vào dòng nhắc **"Có N phiếu chờ có tháng mong muốn đã qua — nên gọi lại để cập nhật"** kèm nút mở danh sách đã lọc sẵn.
  - Phía dưới có mục **"Sắp đủ ngưỡng"** dạng thẻ có thanh tiến độ `x/ngưỡng` liệt kê tối đa 5 nhóm đã đạt từ 60% ngưỡng trở lên để Quản trị viên nắm trước nhu cầu; nút **"Tạo lớp"** trên nhóm chưa đủ ngưỡng luôn ở trạng thái **vô hiệu hóa** (chỉ bật khi đạt ngưỡng).
  - Bấm **"Xem danh sách"** ở từng nhóm để mở ngay màn Danh sách phiếu đã lọc sẵn theo khóa học, địa điểm, tháng mong muốn và trạng thái Đang chờ lớp (tư vấn viên vẫn chỉ thấy phiếu của mình và phiếu chưa ai nhận).
  - *Tạo lớp từ nhóm (chỉ Quản trị viên — E6-03):* Trên mỗi thẻ nhóm đủ ngưỡng, chỉ Quản trị viên thấy nút **"Tạo lớp"** đang bật (Tư vấn viên không thấy nút này). Bấm **"Tạo lớp"** sẽ mở biểu mẫu tạo lớp học đã điền sẵn khóa học, địa điểm (nếu nhóm có địa điểm) và ngày khai giảng gợi ý là ngày mùng 1 của tháng nhóm (nhóm "Bất kỳ tháng" để trống). Quản trị viên kiểm tra và nhập sức chứa, học phí, lịch học rồi bấm **Lưu bản nháp** (sau khi chốt lịch mới xuất bản); hệ thống tự ghi nguồn gốc tạo từ nhóm chờ (chỉ đọc, không sửa/giả mạo được).
  - *Danh sách gọi tự cập nhật (Quản trị viên và Tư vấn viên — E6-03, UX-02):* Sau khi lưu lớp từ nhóm chờ, trên trang sửa lớp hiển thị đầy đủ danh sách học viên Đang chờ lớp thuộc cùng khóa, địa điểm và tháng (gồm cả phiếu "Bất kỳ tháng"), sắp xếp phiếu cũ nhất trước (mã phiếu, họ tên, số điện thoại, người phụ trách, ngày tạo, nút **Mở phiếu**); trên Bảng điều khiển mục **"Lớp mới mở từ nhóm chờ"** chỉ hiển thị mã phiếu, người phụ trách, ngày tạo và nút mở phiếu/danh sách gọi để không lộ họ tên/SĐT khách. **Hệ thống tuyệt đối không tự giữ chỗ hay tự gán lớp cho học viên nào** — tư vấn viên tự mở phiếu, bấm **Nhận phiếu** (nếu chưa có người phụ trách), gọi khách và chuyển trạng thái theo quy trình chuẩn; ngay khi phiếu rời trạng thái Đang chờ lớp, phiếu tự biến mất khỏi danh sách gọi.
  - *Chỉnh ngưỡng gom lớp (chỉ Quản trị viên):* Đặt ngưỡng mặc định chung tại **Cài đặt hệ thống → Ngưỡng vận hành** (mặc định 5 học viên), hoặc đặt ngưỡng riêng cho từng khóa trong trang sửa **Khóa học** (Biên tập viên không chỉnh được mục này).
- **Ngưỡng cảnh báo trên Bảng điều khiển (chỉ Quản trị viên — E5-09):** Chỉnh số giờ nhắc **Chưa gọi** (`alertNewHours`, mặc định 24) và số ngày nhắc **Giữ chỗ lâu chưa chuyển khoản** (`alertHeldDays`, mặc định 3) tại **Cài đặt hệ thống → Ngưỡng vận hành**.
- **Cấu hình tài khoản nhận chuyển khoản (chỉ Quản trị viên — E5-07):** Vào **Cài đặt hệ thống → Tài khoản nhận chuyển khoản**, nhập đầy đủ **Mã ngân hàng (BIN NAPAS 6 chữ số)**, **Số tài khoản** và **Tên chủ tài khoản** (viết in hoa không dấu). Nếu chưa cấu hình đủ, mã VietQR sẽ tự động ẩn trên phiếu đăng ký và hiển thị cảnh báo nhắc Quản trị viên cấu hình.
- **Trang thống kê tuyển sinh & doanh thu (chỉ Quản trị viên — E5-12):**
  - Mở mục **Báo cáo & Thống kê → Thống kê tuyển sinh** trên thanh điều hướng quản trị (địa chỉ `/admin/thong-ke`). Tư vấn viên và Biên tập viên không thấy mục này và sẽ bị chuyển hướng về `/admin` nếu vào trực tiếp đường dẫn.
  - Chọn khoảng thời gian theo giờ Việt Nam (`Hôm nay`, `7 ngày`, `30 ngày` mặc định, `Tháng này`, `Tháng trước`, hoặc `Tùy chọn` từ ngày – đến ngày tối đa 366 ngày) và chế độ nhóm biểu đồ (`Tự động`, `Theo ngày`, `Theo tuần`, `Theo tháng`).
  - Theo dõi 6 khối báo cáo tổng hợp (tuyệt đối không hiển thị họ tên, SĐT, email hay Zalo khách hàng): **4 thẻ tổng quan** (phiếu mới, phiếu đã thanh toán, tỷ lệ chuyển đổi, doanh thu đã thu — mỗi thẻ có **% tăng/giảm so với kỳ trước**), **Biểu đồ cột phiếu theo thời gian**, **Phễu chuyển đổi lịch sử `NEW → CONTACTED → HELD → PAID`** kèm % so với bước trước, **Doanh thu đã thu theo tháng VN** (chỉ tính khoản thu hợp lệ, loại trừ khoản thu đã hủy), **Phân tích theo khóa học & theo nguồn tiếp nhận**, và **Hiệu suất từng tư vấn viên** (số phiếu được giao, PAID, tỷ lệ chuyển đổi, doanh thu, số phiếu quá hạn gọi lại hiện tại).
  - Bấm nút **"Xuất CSV"** trên từng bảng **Theo khóa học**, **Theo nguồn tiếp nhận** hoặc **Hiệu suất tư vấn viên** để tải file báo cáo tổng hợp (đã gắn mã UTF-8 BOM để mở trực tiếp trong Microsoft Excel không lỗi dấu tiếng Việt).
- **Hủy lớp có xác nhận (đã hoạt động — E4-04, BR-CLS-06):**
  - *Quyền thực hiện:* Chỉ **Quản trị viên** được hủy lớp; hệ thống chặn ở máy chủ mọi thao tác đổi trực tiếp trường trạng thái lớp sang `Đã hủy` khi lớp còn học viên giữ chỗ (`HELD`) hoặc đã thanh toán (`PAID`), đồng thời chặn Tư vấn viên và Biên tập viên hủy lớp.
  - *Quy trình thao tác:* Trên trang sửa lớp trong quản trị, Quản trị viên bấm nút **"Hủy lớp"** ở cột phải để mở hộp thoại xác nhận hiển thị đầy đủ danh sách các phiếu `Đã giữ chỗ` và `Đã thanh toán` bị ảnh hưởng (mã phiếu, họ tên học viên, trạng thái, người phụ trách — không hiển thị số điện thoại), nhập **lý do hủy lớp bắt buộc** rồi bấm **"Xác nhận hủy lớp"**.
  - *Xử lý tự động trong 1 giao dịch an toàn:* Lớp chuyển sang `Đã hủy`, ẩn khỏi lịch khai giảng công khai (trang chủ, `/courses/`, trang khóa học) và ngừng nhận đăng ký mới hoặc giữ chỗ mới; mỗi phiếu `Đã giữ chỗ` tự động chuyển về `Đã liên hệ`, xóa liên kết lớp/thời điểm giữ chỗ và ghi 1 nhật ký `"Lớp bị hủy: <lý do>"` để tư vấn viên gọi chuyển lịch; mỗi phiếu `Đã thanh toán` được giữ nguyên trạng thái `Đã thanh toán` và tự động bật cờ **"Cần xử lý hoàn tiền / chuyển lớp"** (có thể lọc ngay trong danh sách phiếu đăng ký và sẽ hiện trong khối cảnh báo Dashboard ở E5-09). Nếu có sự cố giữa chừng, toàn bộ giao dịch được hoàn tác để không lệch dữ liệu.

### Theo dõi lớp đang đào tạo & chốt hoàn thành khóa (OPS-02)

1. **Theo dõi nhanh từ Bảng điều khiển (`/admin`):**
   - Thẻ **"Lớp đang đào tạo"** hiển thị số lớp đang học trong ngày hiện tại theo giờ Việt Nam; bấm vào mở thẳng Danh sách lớp lọc theo **Đang đào tạo**.
   - Thẻ **"Lớp đã kết thúc chưa chốt"** (hiển thị với Quản trị viên và Tư vấn viên) đếm số lớp đã qua ngày kết thúc nhưng vẫn còn học viên ở trạng thái **Đã thanh toán** chưa chốt hoàn thành; bấm vào mở thẳng danh sách các lớp cần xử lý.
2. **Xem danh sách học viên của từng lớp:**
   - Vào **Khóa học & Lớp → Lớp học**, lọc nhanh theo **Tất cả / Sắp khai giảng / Đang đào tạo / Đã kết thúc / Đã hủy** và xem cột **Học viên** (`số đã thanh toán / sức chứa`, kèm số đang giữ chỗ).
   - Mở một lớp học → ở tab **Thông tin chính**, xem khung **"Học viên của lớp"** gồm mã phiếu, họ tên, SĐT che bớt (`090****111`), trạng thái, ngày thanh toán và số chứng chỉ. Bấm vào bất kỳ dòng nào để mở thẳng phiếu đăng ký. (Biên tập viên không thấy khung này; Tư vấn viên chỉ thấy các phiếu thuộc phạm vi phụ trách.)
3. **Chốt hoàn thành cả lớp (chỉ Quản trị viên):**
   - Nút **"Chốt hoàn thành cả lớp"** chỉ xuất hiện khi lớp có trạng thái tiến độ **Đã kết thúc** (theo ngày Việt Nam) và chưa bị hủy.
   - Bấm nút để mở hộp xác nhận nêu rõ số học viên **Đã thanh toán** sẽ chuyển sang **Hoàn thành khóa học** và số phiếu khác được bỏ qua.
   - Hệ thống khóa chống bấm 2 lần, xử lý tuần tự từng phiếu (phiếu gặp lỗi được báo riêng mà không làm dừng cả lớp), ghi lịch sử chuyển trạng thái cho từng học viên kèm **Nhật ký hệ thống**.
4. **Cấp và quản lý Số chứng chỉ (chỉ Quản trị viên):**
   - Mở phiếu đăng ký của học viên → nhập **Số chứng chỉ** ngay trong mục **Khóa học & Lớp đăng ký** trên trang tổng quan phiếu (hoặc ở cột phải màn **Chỉnh sửa đầy đủ**).
   - Số chứng chỉ là tùy chọn nhưng **không được trùng nhau** giữa các học viên khi đã điền; sau khi lưu sẽ hiển thị ngay trong khung **"Học viên của lớp"**.

### Quản lý Tài khoản học viên & cách bật tính năng (ACC-01)

Tính năng Tài khoản học viên mặc định **tắt** trên môi trường chính thức (`features.accounts = false`). Khi tắt, thanh đầu trang không hiển thị nút **Đăng nhập** và cả 3 địa chỉ `/register/`, `/login/`, `/account/` đều trả trang lỗi 404.

1. **Cách bật hoặc tắt tính năng (chỉ Quản trị viên):**
   - Đăng nhập trang quản trị bằng tài khoản **Quản trị viên (Admin)**.
   - Vào menu trái **Cài đặt → Cài đặt hệ thống** (`/admin/globals/site-settings`).
   - Chọn tab **Vận hành** → tìm nhóm **Bật / tắt phân hệ tính năng**.
   - Đánh dấu (bật) hoặc bỏ chọn (tắt) ô **Bật tài khoản học viên** → bấm **Lưu**.
   - Website tự động làm mới ngay lập tức: khi bật, nút **Đăng nhập** xuất hiện ở góc phải đầu trang máy tính và trong menu di động; khách có thể đăng ký tại `/register/`, đăng nhập tại `/login/` và quản lý hồ sơ/khóa học tại `/account/`.
2. **Theo dõi danh sách tài khoản học viên:**
   - Mở nhóm **Học viên & Đăng ký → Tài khoản học viên** (`/admin/collections/students`) để xem họ tên, email, số điện thoại chuẩn hóa, trạng thái xác thực email và ngày tạo.
   - Tài khoản học viên tách biệt hoàn toàn với tài khoản quản trị (`users`) và **không thể đăng nhập vào `/admin`**.
   - Nếu cần tạm khóa đăng nhập của một học viên mà vẫn giữ lịch sử đăng ký, Quản trị viên bỏ chọn **Đang hoạt động** và bấm Lưu. Chỉ Quản trị viên được sửa trạng thái **Đã xác thực email**, **Đang hoạt động** hoặc xóa tài khoản.
3. **Liên kết phiếu đăng ký với tài khoản học viên:**
   - Khi học viên **đang đăng nhập** và gửi biểu mẫu đăng ký khóa học mới trên website, hệ thống tự động gắn phiếu đó vào tài khoản của họ để hiển thị ngay trong mục **Khóa học của tôi** tại `/account/`.
   - **Lưu ý bảo mật (chống xem trộm phiếu cũ):** Hệ thống **tuyệt đối không tự ghép** các phiếu đăng ký cũ chỉ vì người đăng ký nhập cùng SĐT hoặc email. Khi học viên đã đăng ký khóa trước đó và muốn xem phiếu cũ trong tài khoản, Tư vấn viên (đã nhận phiếu) hoặc Quản trị viên xác minh đúng chủ tài khoản qua điện thoại/Zalo rồi mở trang chi tiết phiếu đăng ký → tại khung **Thông tin khách hàng**, chọn đúng tài khoản ở ô **Tài khoản học viên** và bấm **Lưu liên kết**.

### Cài đặt thông báo phiếu mới qua Telegram (E5-11)

Khi bật tính năng này, mỗi lần có **phiếu mới trên website**, **khách gửi lại biểu mẫu**, hoặc **nhân viên tạo phiếu thủ công**, hệ thống sẽ tự động nhắn một tin ngắn gọn vào nhóm Telegram của đội tư vấn (kèm mã phiếu, khóa học, lớp/nguyện vọng, nguồn và nút bấm mở thẳng phiếu trong trang quản trị).

> **Lưu ý bảo mật:** Tin nhắn Telegram **tuyệt đối không chứa** tên, số điện thoại, email, Zalo hay ghi chú của khách hàng. Tư vấn viên bấm vào đường dẫn trong tin nhắn và đăng nhập trang quản trị để xem chi tiết. Nếu chưa cài đặt (để trống), website vẫn hoạt động hoàn toàn bình thường.

**Hướng dẫn thiết lập từng bước (dành cho quản trị viên, không cần biết lập trình):**

1. **Bước 1 — Tạo bot trên Telegram bằng `@BotFather`:**
   - Mở ứng dụng Telegram (trên điện thoại hoặc máy tính), gõ **`@BotFather`** vào ô tìm kiếm và chọn tài khoản có **dấu tích xanh chính chủ** của Telegram.
   - Bấm **Start**, sau đó gửi lệnh `/newbot`.
   - Nhập **tên hiển thị** cho bot (ví dụ: `BAY Academy Tuyển sinh`).
   - Nhập **tên người dùng (username)** cho bot — bắt buộc kết thúc bằng chữ `bot` và không có dấu cách (ví dụ: `bayacademy_tuyensinh_bot`).
2. **Bước 2 — Lấy mã bí mật (Token) của bot:**
   - Ngay khi tạo xong, `@BotFather` sẽ trả về một đoạn mã dạng `123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxx`.
   - Sao chép và lưu cẩn thận đoạn mã này (đây là mã **Token**). **Không chia sẻ công khai mã này**; nếu lỡ lộ, nhắn `/revoke` cho `@BotFather` để cấp mã mới.
3. **Bước 3 — Tạo nhóm Telegram nhận thông báo và thêm bot vào nhóm:**
   - Tạo một nhóm Telegram nội bộ mới (ví dụ: `BAY Academy — Thông báo phiếu mới`) và thêm Quản trị viên cùng các Tư vấn viên vào nhóm.
   - Mở thông tin nhóm → chọn **Thêm thành viên (Add Members)** → tìm đúng username bot vừa tạo ở Bước 1 (ví dụ `@bayacademy_tuyensinh_bot`) và thêm bot vào nhóm.
   - Nhắn thử 1 tin bất kỳ vào nhóm (ví dụ: `Xin chào bot`) để Telegram ghi nhận nhóm vừa tạo.
4. **Bước 4 — Lấy mã nhóm nhận tin (Chat ID):**
   - Mở trình duyệt web bất kỳ (Chrome, Safari, Edge) và dán đường dẫn sau (nhớ thay `<TOKEN>` bằng mã ở Bước 2):
     `https://api.telegram.org/bot<TOKEN>/getUpdates`
   - Trong trang kết quả hiện ra, tìm mục `"chat":{"id":...,"title":"BAY Academy — Thông báo phiếu mới"}` và sao chép dãy số ở phần `"id"` — với nhóm Telegram, mã này luôn có **dấu trừ phía trước** (ví dụ: `-1001234567890` hoặc `-4567890123`).
   - *Mẹo:* Nếu trang kết quả hiện `"result":[]` trống, hãy nhắn thêm 1 tin `/start` trong nhóm Telegram rồi tải lại trang trình duyệt đó.
5. **Bước 5 — Điền vào file cấu hình `.env` trên máy chủ:**
   - Mở file `.env` trong thư mục chạy website (hoặc gửi 2 giá trị này qua kênh bảo mật cho người phụ trách kỹ thuật), điền đúng 2 dòng sau:
     - `TELEGRAM_BOT_TOKEN=` *(dán mã Token ở Bước 2)*
     - `TELEGRAM_CHAT_ID=` *(dán mã nhóm ở Bước 4, giữ nguyên dấu `-`)*
   - Kiểm tra dòng địa chỉ website công khai (`NEXT_PUBLIC_SITE_URL=https://bayacademy.com.vn`) đã đúng tên miền thật để đường dẫn mở phiếu trong tin nhắn bấm vào được ngay.
   - Khởi động lại ứng dụng website để áp dụng cấu hình mới. *(Khi muốn tạm tắt thông báo, chỉ cần xóa trống 2 dòng trên và khởi động lại.)*
6. **Bước 6 — Cách kiểm tra hoạt động:**
   - Vào trang quản trị **Phiếu đăng ký → + Tạo phiếu thủ công** và tạo thử 1 phiếu nháp (hoặc gửi thử 1 biểu mẫu trên website thử nghiệm).
   - Trong vòng vài giây, nhóm Telegram sẽ nhận được tin nhắn thông báo có mã phiếu, tên khóa, nguồn và liên kết **"Mở phiếu trong quản trị"**.
   - Bấm vào liên kết đó để chắc chắn mở đúng trang chi tiết phiếu vừa tạo; kiểm tra lại trong tin nhắn không hề có tên hay số điện thoại khách hàng.
   - Nếu không thấy tin sau 10 giây: kiểm tra lại đã thêm bot vào đúng nhóm chưa, mã `Chat ID` có giữ nguyên dấu `-` chưa, và mã `Token` có bị thừa khoảng trắng ở đầu/cuối không. Lưu ý rằng kể cả khi Telegram gặp sự cố mạng, phiếu đăng ký của khách vẫn luôn được lưu bình thường.

## 3. Cập nhật nội dung

| Việc | Ai | Ở đâu |
| --- | --- | --- |
| Mở và theo dõi lớp học | Biên tập viên hoặc admin | Lớp học (phân trang 25 lớp/trang tại DB, mặc định sắp lớp sắp khai giảng gần nhất lên đầu, lớp đã kết thúc xuống cuối; tìm tên lớp, lọc khóa/địa điểm/tiến độ, có cột **Sĩ số** `đã giữ/sức chứa` và link **"Xem dạng bảng đầy đủ"** khi cần chọn nhiều/xóa hàng loạt) → Tạo mới → chọn khóa, địa điểm, ngày, sức chứa, học phí → Xuất bản |
| Cập nhật trình độ & thời lượng khóa học | Biên tập viên hoặc admin | Khóa học → chọn khóa → điền **Trình độ** (`Cơ bản` / `Trung cấp` / `Nâng cao`) và **Thời lượng** (ví dụ `"3 ngày"`) để hiện trên thẻ học phí và bộ lọc `/courses` |
| Đổi nội dung trang chủ & Số liệu uy tín | Biên tập viên hoặc admin | **Nội dung website → Trang chủ** (`/admin/trang-chu`): bật/tắt, chọn nội dung từng khối theo đúng thứ tự trên web và chọn **Ảnh nền** (tự lọc chỉ hiện ảnh, ẩn logo/favicon). Riêng thẻ **Số liệu uy tín** (ngay sau khối **Đầu trang**) do Quản trị viên cập nhật trực tiếp tại đây (đã ẩn khỏi Cài đặt hệ thống). Các mục nâng cao **Khối hiển thị (nâng cao)**, **Nội dung trong khối (nâng cao)** và **Bộ phân loại** chỉ hiện trong nhóm **Nâng cao** với Quản trị viên (dùng cho khối trang khóa học) |
| Đổi video nền tự chạy Hero trang chủ | Biên tập viên hoặc admin | **Nâng cao → Video nền** (tải MP4 H.264 ≤ 15 MB, ≤ 35 giây, không tiếng) → **Nội dung website → Trang chủ** (`/admin/trang-chu`) → chọn video nền (desktop / mobile) ngay tại khối **Đầu trang** hoặc **Video giới thiệu** |
| Sắp xếp Menu điều hướng | Biên tập viên hoặc admin | **Cài đặt → Menu điều hướng** (`/admin/globals/navigation`): kéo thả dạng cây 2 cấp, xem trước trực tiếp và thêm nhanh nhiều mục; tab **Chế độ nâng cao** (`/form`) chỉ hiển thị với Quản trị viên |
| Đăng video dự án | Biên tập viên | Đăng video lên YouTube BAY trước → Dự án thực tế → Tạo mới → dán link YouTube, chọn ảnh bìa |
| Đăng câu chuyện học viên & trích dẫn ngắn | Biên tập viên | **Câu chuyện học viên** (*Bài dài, có trang riêng* — bắt buộc có xác nhận đồng ý của học viên trước khi xuất bản) và **Trích dẫn ngắn** (*1–2 câu cảm nhận, hiện trong khối trên trang chủ/khóa học*) |
| Đổi hotline, Zalo, Fanpage, tài khoản ngân hàng, cấu hình SEO mặc định | Admin | **Cài đặt → Cài đặt hệ thống** (Zalo, Hotline và Fanpage tự hiện trên thanh liên hệ dưới đáy điện thoại; mục nào để trống tự ẩn; riêng **Số liệu uy tín** đã chuyển sang màn **Trang chủ**). Mục **Nạp nội dung khởi tạo** (`/admin/noi-dung-khoi-tao`) mặc định ẩn khỏi menu và chỉ hiện trong nhóm **Nâng cao** của Quản trị viên khi bật biến môi trường `SHOW_STARTER_CONTENT=true` |

**Cấu hình tên website, logo, favicon và ảnh chia sẻ SEO mặc định (chỉ Quản trị viên — E7-01, UX-03):**

- Vào **Cài đặt hệ thống → Cấu hình SEO & Thương hiệu** (chỉ Quản trị viên được chỉnh sửa; Biên tập viên và Tư vấn viên không sửa được nhóm này).
- **Hướng dẫn đổi Logo và Favicon đúng chuẩn:**
  - **Logo thương hiệu (nền sáng):** hiển thị ở thanh đầu trang website công khai (cao 36 px) và trang đăng nhập quản trị. Chuẩn bị tệp **PNG hoặc WebP nền trong suốt** (hoặc **SVG** sạch do Quản trị viên tải lên), kích thước khuyến nghị **ngang 240–400 px × cao 64–96 px**, dung lượng **tối đa 1 MB**, bắt buộc điền **mô tả ảnh (Alt)**. Nếu chưa tải lên, website tự hiển thị biểu tượng cam và tên website mặc định.
  - **Logo nền tối (tùy chọn):** phiên bản chữ sáng dùng cho chân trang nền tối và chế độ giao diện tối. Quy cách giống logo chính (PNG/WebP/SVG nền trong suốt, **tối đa 1 MB**, có mô tả ảnh). Nếu để trống, chân trang tự dùng lại logo chính.
  - **Biểu tượng trang (Favicon):** hiển thị ở tab trình duyệt, biểu tượng lưu ra màn hình chính điện thoại (Apple Touch Icon) và trang quản trị. Chuẩn bị ảnh **hình vuông** định dạng **PNG kích thước tối thiểu 512×512 px** (khuyến nghị đúng 512×512 px nền trong suốt hoặc bo góc) hoặc **SVG hình vuông**, dung lượng **tối đa 1 MB**, bắt buộc có mô tả ảnh. Nếu để trống, hệ thống tự dùng biểu tượng BAY mặc định.
  - **Mô tả SEO mặc định & Ảnh chia sẻ mặc định (1200×630 px):** dùng khi chia sẻ liên kết trang chủ hoặc trang chưa có ảnh riêng lên Facebook/Zalo.
- Ngay khi bấm **Lưu**, logo mới, favicon mới, toàn bộ tiêu đề trang công khai (`<Tên trang> | <Tên web>`), thẻ chia sẻ mạng xã hội, dữ liệu cấu trúc gửi Google và thông báo Telegram tự động cập nhật ngay lập tức mà không cần kỹ thuật viên can thiệp.
- **Thương hiệu quản trị & ảnh đại diện tài khoản:** Trang đăng nhập và thanh điều hướng quản trị luôn hiển thị đúng logo/tên thương hiệu BAY Academy; ảnh đại diện ở góc trên dùng vòng tròn **chữ cái đầu họ tên tiếng Việt** (ví dụ "Nguyễn Văn An" → "NA") với màu nền tự động có độ tương phản cao, không phụ thuộc dịch vụ bên ngoài.
- Với từng khóa học, dự án, bài viết, dịch vụ hoặc trang giới thiệu, Biên tập viên có thể điền riêng tab **Tối ưu tìm kiếm (SEO)**; nếu để trống, hệ thống tự lấy tên trang, tóm tắt và ảnh bìa (hoặc ảnh mặc định trong Cài đặt hệ thống). Các trang bản nháp xem trước, trang quản trị, trang lỗi 404 và trang lọc/phân trang tự động không cho công cụ tìm kiếm lập chỉ mục.
- **Sơ đồ trang (`/sitemap.xml`) và `robots.txt` (E7-02):** Sơ đồ trang tự động cập nhật ngay khi xuất bản/ẩn khóa học, đổi lịch lớp học đã xuất bản, đăng dự án/bài viết/dịch vụ/trang tĩnh hoặc đổi đường dẫn tạo chuyển hướng 301 (không bao giờ đưa bản nháp, đường dẫn cũ hay khu vực quản trị vào sitemap). Khi triển khai website chính thức trên máy chủ thật, cần đặt `SITE_ENV=production` trong `.env` để mở `/robots.txt` cho Google thu thập (chặn `/admin`, `/api`, `/preview` và khai báo `Sitemap: https://bayacademy.com.vn/sitemap.xml`); các bản chạy thử (`SITE_ENV=local` / `staging` / `preview` hoặc để trống) tự động chặn toàn bộ công cụ tìm kiếm.
- **Dữ liệu cấu trúc Video (`VideoObject` — E7-05):** Khi Biên tập viên thêm video YouTube hoặc Vimeo vào Dự án thực tế, Khóa học, Câu chuyện học viên hoặc Bài viết, hãy điền đầy đủ **Tiêu đề video**, mô tả/tóm tắt và **Ảnh đại diện video (Poster)** (bắt buộc với Vimeo; YouTube có ảnh chuẩn dự phòng) để hệ thống tự phát thẻ `VideoObject` chuẩn cho Google. Video thiếu thông tin bắt buộc sẽ tự bỏ qua khỏi JSON-LD để không gây lỗi SEO.

**Quy tắc về video & hướng dẫn xuất/gắn Video nền tự chạy Hero trang chủ (UX-04):**

- Video dự án, khóa học, câu chuyện học viên và bài viết (có tiếng, thời lượng dài) luôn đăng lên **YouTube/Vimeo** rồi dán đường dẫn — không tải trực tiếp vào Thư viện ảnh.
- Riêng **Video nền tự chạy không tiếng cho Hero trang chủ** được tải vào mục riêng **Nội dung → Thư viện video nền** (chỉ nhận định dạng **MP4 chuẩn H.264**, **tối đa 15 MB** và **tối đa 35 giây**; hệ thống tự đọc thời lượng và kích thước ảnh video, tự từ chối tệp vượt ngưỡng hoặc lỗi định dạng).
- **Cách nén và xuất video chuẩn bằng HandBrake (phần mềm miễn phí tại `handbrake.fr`):**
  1. Mở HandBrake → kéo thả đoạn video gốc (đã cắt gọn trong vòng **≤ 35 giây**, khuyến nghị 15–30 giây) vào cửa sổ.
  2. Tab **Summary**: Format chọn **`MP4`**, tick bắt buộc vào **`Web Optimized`** *(bật faststart để trình duyệt phát ngay và máy chủ đọc được thời lượng)*.
  3. Tab **Dimensions**:
     - *Bản máy tính (Desktop):* đặt kích thước **`1280×720`** (tỷ lệ 16:9).
     - *Bản điện thoại (Mobile — tùy chọn, dùng cho màn hình `< 768px`):* đặt **`960×540`** (ngang) hoặc **`540×960`** (dọc).
  4. Tab **Video**:
     - Video Encoder chọn **`H.264 (x264)`**.
     - Framerate (FPS) chọn **`30`** (chọn *Constant Framerate*).
     - Chọn **`Avg Bitrate (kbps)`**: nhập khoảng **`1600`** cho bản máy tính, hoặc khoảng **`900`** cho bản điện thoại *(bật thêm 2-Pass Encoding nếu muốn hình đẹp hơn)*.
  5. Tab **Audio**: bấm nút xóa toàn bộ track âm thanh *(**bỏ âm thanh** hoàn toàn để giảm dung lượng, vì video nền luôn chạy không tiếng)*.
  6. Bấm **Start Encode**. Kết quả tham khảo cho đoạn dài 30 giây: bản máy tính khoảng **~6 MB**, bản điện thoại khoảng **~3,5 MB** (rất nhẹ và tải mượt qua Cloudflare).
- **Cách gắn video nền vào Hero trang chủ:**
  1. Vào **Nội dung → Thư viện video nền → Tạo mới**, tải lên tệp MP4 bản máy tính, điền **Tiêu đề video nền** và **Mô tả ngắn (trình đọc màn hình)** (bắt buộc) → bấm **Lưu** (lặp lại cho bản điện thoại nếu có).
  2. Vào **Hiển thị → Mục hiển thị (Placement Items)**, mở mục đang gắn vào vị trí **`home.showreel`** *(hoặc `home.hero` nếu không dùng mục showreel)*.
  3. Mở khung **"Video nền tự chạy Hero"**: chọn **Video nền Hero (bản máy tính)** (bắt buộc để bật video) và tùy chọn **Video nền Hero cho điện thoại** → bấm **Lưu**.
  4. Trang chủ tự làm mới ngay: ảnh bìa (poster) luôn hiện trước để đảm bảo tốc độ, sau khi trang tải xong video nền mới tự gắn nguồn và chạy mượt không tiếng, tự dừng khi cuộn xuống dưới và tự tắt khi người xem bật giảm chuyển động/tiết kiệm dữ liệu/mạng 2G; nhãn **"Showreel"** và nút **"Xem showreel"** (mở video YouTube/Vimeo có tiếng) vẫn hoạt động nguyên vẹn.
- **Cách tắt video nền (quay về ảnh poster tĩnh):** Mở lại mục hiển thị **`home.showreel`** (hoặc `home.hero`), bấm dấu **×** xóa lựa chọn ở cả **Video nền Hero (bản máy tính)** và **Video nền Hero cho điện thoại** → bấm **Lưu**. Website lập tức quay về hiển thị ảnh bìa tĩnh (poster) như ban đầu.

**Quy tắc về đường dẫn:** sau khi xuất bản, đường dẫn khóa học, dự án, bài viết, giảng viên, địa điểm bị khóa để không mất link đã chia sẻ và thứ hạng Google. Nếu bắt buộc đổi, chỉ quản trị viên được phép bật xác nhận đổi đường dẫn; hệ thống sẽ tự tạo chuyển hướng 301 từ link cũ sang link mới và chặn vòng lặp.

## 4. Hạ tầng và chi phí

| Thành phần | Nhà cung cấp | Chi phí hằng tháng |
| --- | --- | --- |
| Máy chủ 2 GB RAM, 60 GB ổ cứng, 3 TB băng thông | AWS Lightsail, Singapore | 12 USD |
| Ảnh chụp toàn máy chủ hằng ngày | AWS Lightsail | khoảng 1–3 USD |
| Sao lưu cơ sở dữ liệu ra ngoài | Cloudflare R2 hoặc Lightsail bucket | 0–1 USD |
| DNS, HTTPS, chống tấn công | Cloudflare Free | 0 |
| Lưu video | YouTube | 0 |
| Tên miền bayacademy.com.vn | iNET | Phí gia hạn theo năm |
| Mã nguồn, kiểm thử tự động | GitHub | 0 (gói miễn phí) |

Tổng khoảng 13–16 USD mỗi tháng, chưa tính tên miền. Hướng dẫn cài đặt chi tiết: tài liệu "Hướng dẫn cấu hình domain iNET + Cloudflare + AWS Lightsail" và `docs/06-deployment-ops.md`.

## 5. Sao lưu và khôi phục

- **Lịch và phạm vi sao lưu (đã hoạt động — E8-02):** Tự động sao lưu toàn bộ cơ sở dữ liệu và thư viện ảnh lúc **02:00 sáng hằng ngày (giờ Việt Nam)** thành một gói thống nhất.
- **Bảo mật dữ liệu khách hàng:** Mọi bản sao lưu đều được **mã hóa bằng khóa công khai** ngay trên máy chủ trước khi đẩy ra lưu trữ đám mây ngoài máy chủ (Cloudflare R2 gói miễn phí hoặc AWS Lightsail). **Khóa riêng dùng để giải mã tuyệt đối không đặt trên máy chủ** — chủ dự án cất giữ ở tối thiểu **2 nơi độc lập** (trình quản lý mật khẩu có xác thực 2 lớp và USB/bản in cất két sắt).
- **Chính sách lưu giữ & cảnh báo:** Tự kiểm tra toàn vẹn ngay sau khi tải lên; giữ **14 bản hằng ngày + 4 bản Chủ nhật gần nhất** trên đám mây và **2 bản gần nhất** tại máy chủ. Nếu quá trình sao lưu gặp lỗi, hệ thống tự gửi tin cảnh báo ngắn vào nhóm Telegram nội bộ (không chứa dữ liệu khách hàng hay mật khẩu) và ghi nhận trạng thái để theo dõi.
- **Khôi phục an toàn & diễn tập định kỳ:** Công cụ khôi phục mặc định chỉ dựng vào **cơ sở dữ liệu tạm** để kiểm tra và in bảng đối chiếu (số phiếu đăng ký, số lớp học, số khoản thu và thời điểm phiếu mới nhất) mà không ảnh hưởng website đang chạy; chỉ ghi đè dữ liệu thật khi xác nhận trực tiếp tên cơ sở dữ liệu kèm tự sao lưu dự phòng trước khi ghi đè. **Trước ngày ra mắt và mỗi quý**, thực hiện 1 lượt diễn tập khôi phục trên máy tính cá nhân để chắc chắn bản sao lưu và khóa riêng hoạt động bình thường.
- **Ảnh chụp máy chủ:** Có thể chụp tay trước thay đổi lớn trên AWS Lightsail và xóa sau 7 ngày.

Hướng dẫn thiết lập từng bước (tạo kho lưu trữ miễn phí, tạo và cất khóa, cài lịch chạy, diễn tập khôi phục và xử lý khi mất hoàn toàn máy chủ): xem mục 6 và mục 8 của `docs/06-deployment-ops.md`.

## 6. Cập nhật phần mềm

- Mọi thay đổi đi qua quy trình khép kín: yêu cầu → kiểm thử tự động → gộp vào nhánh chính → hệ thống tự đóng gói bản cài đặt mới → **chủ dự án bấm duyệt trên GitHub** → tự động cập nhật lên máy chủ thật (E8-01).
- Trên GitHub Actions, bản nháp chỉ kiểm tra chất lượng nhanh; yêu cầu thay đổi thường chạy kiểm thử máy tính để tiết kiệm thời gian, còn mọi bản gộp vào nhánh chính luôn chạy đầy đủ kiểm thử máy tính, điện thoại và đo tốc độ tự động.
- Trước khi chuyển sang bản mới, máy chủ tự sao lưu nhanh cơ sở dữ liệu (giữ 5 bản gần nhất), cập nhật cấu trúc dữ liệu riêng trước rồi mới chuyển ứng dụng. Nếu kiểm tra sức khỏe không đạt trong 60 giây, hệ thống **tự động quay về bản ổn định ngay trước đó**.
- Khi cần quay về bản cũ hơn bất kỳ lúc nào, chủ dự án chỉ cần chọn lại mã phiên bản cũ ngay trên giao diện GitHub và bấm duyệt (không cần đăng nhập máy chủ), hoặc kỹ thuật viên chạy đúng 1 lệnh quay lui trên máy chủ. Chi tiết từng bước nằm tại mục 5 và mục 8 của `docs/06-deployment-ops.md`.
- Ứng dụng tự kiểm tra các cấu hình bảo mật bắt buộc ngay lúc khởi động và dừng lại ngay nếu thiếu, tránh chạy website với thiết lập không an toàn (riêng thông báo Telegram là tùy chọn, thiếu chỉ nhắc nhẹ).
- Hệ điều hành máy chủ tự cài bản vá bảo mật. Không sửa mã nguồn trực tiếp trên máy chủ.

### Giám sát hệ thống & trang "Tích hợp & Tình trạng hệ thống" (chỉ Quản trị viên — E8-03)

- **Xem tình trạng nhanh trong quản trị:** Quản trị viên mở nhóm **Nâng cao → Tích hợp & Tình trạng** ở menu trái (hoặc bấm **Tình trạng hệ thống →** ngay trên Bảng điều khiển đầu ngày). Trang này ẩn và chặn truy cập hoàn toàn đối với Tư vấn viên và Biên tập viên.
- **Đọc 4 thẻ tổng quan và cảnh báo đầu trang:** Website, Cơ sở dữ liệu, Sao lưu (lần thành công gần nhất theo giờ Việt Nam, dung lượng, số bản lưu giữ) và Máy chủ (tỷ lệ dùng ổ đĩa, bộ nhớ, số ngày còn lại của chứng chỉ bảo mật). Mục nào chuyển sang nhãn **Cần chú ý (vàng)** hoặc **Lỗi (đỏ)** sẽ tự hiện khung hướng dẫn việc cần làm bằng tiếng Việt ngay đầu trang.
- **Kiểm tra nhanh các kênh tích hợp:**
  - **Thông báo nội bộ (Telegram):** xem trạng thái kết nối và lần gửi gần nhất; bấm nút **"Gửi tin thử"** (tối đa 1 lần mỗi phút, gửi tin nhắn mẫu không chứa thông tin khách hàng) để kiểm tra nhóm Telegram nội bộ có đang nhận tin bình thường hay không.
  - **Thanh toán & Liên hệ:** báo đủ hay thiếu thông tin tài khoản nhận chuyển khoản (tuyệt đối không hiển thị số tài khoản trên trang này) và Hotline/Zalo/Email, có nút mở thẳng trang Cài đặt hệ thống để bổ sung.
  - **Máy chủ & Sao lưu:** báo trạng thái đã thiết lập hay chưa của kho sao lưu đám mây (tuyệt đối không hiển thị khóa bí mật) và thời điểm kiểm tra máy chủ gần nhất (tự báo vàng nếu quá 30 phút chưa cập nhật).
  - **Đề xuất kết nối:** gợi ý kết nối Google Search Console, Google Analytics và Zalo OA kèm đường dẫn hướng dẫn.
- **Cảnh báo chủ động 2 lớp:**
  - *Giám sát bên ngoài (mỗi 5 phút):* dùng dịch vụ kiểm tra miễn phí (UptimeRobot hoặc Better Stack) gọi trang kiểm tra sức khỏe của website để gửi email/Telegram ngay nếu website ngừng phản hồi.
  - *Giám sát trên máy chủ (mỗi 15 phút):* tự kiểm tra dịch vụ nền (cảnh báo dựa trên số lần khởi động lại tăng mới giữa hai lần kiểm tra, không báo giả theo số cộng dồn cũ), ổ đĩa (báo khi từ 85% trở lên), bộ nhớ, độ mới của bản sao lưu (báo khi quá 26 giờ chưa có bản mới) và hạn chứng chỉ bảo mật; tự báo về nhóm Telegram khi có sự cố (chống lặp tin, tối đa 6 giờ/lần) và nhắn **"đã phục hồi"** khi ổn định trở lại. Nhật ký chạy được tự động xoay vòng hằng ngày để không làm đầy ổ đĩa. Chi tiết cài đặt từng bước xem mục 7 của `docs/06-deployment-ops.md`.

### Nạp nội dung khởi tạo trên máy chủ mới (chỉ Quản trị viên — OPS-01)

Khi mới dựng máy chủ thật với cơ sở dữ liệu còn trống (chưa có khóa học, lớp học hay giảng viên nào), Quản trị viên có thể tạo sẵn bộ khung nội dung học viện trong một thao tác thay vì nhập tay từng mục:

1. **Mở trang nạp nội dung:** Đăng nhập bằng tài khoản **Quản trị viên (Admin)**, ở menu trái mở nhóm **Nâng cao** và bấm **Nạp nội dung khởi tạo** (`/admin/noi-dung-khoi-tao`). Tư vấn viên và Biên tập viên không thấy mục này và bị chặn truy cập.
2. **Xem phạm vi trước khi chạy:**
   - Bấm **Xem trước** để kiểm tra số lượng từng loại nội dung sẽ tạo (chưa ghi dữ liệu): ảnh mẫu PNG, địa điểm học, giảng viên, bộ danh mục/phân loại, 8 khóa học, 5 lớp khai giảng trong tương lai, dự án thực tế, câu chuyện học viên, bài viết, trang tĩnh (gồm Chính sách bảo mật), các khối hiển thị trang chủ, Cài đặt chung và Menu.
   - Hệ thống **tuyệt đối không tạo** tài khoản người dùng mới, phiếu đăng ký học, nhật ký chăm sóc hay khoản thu học phí.
3. **Xác nhận nạp một lần duy nhất:** Bấm **Nạp nội dung khởi tạo** rồi bấm **Xác nhận nạp nội dung** trong hộp xác nhận. Nếu có sự cố giữa chừng, hệ thống tự hoàn tác sạch dữ liệu và ảnh tạm. Khi cơ sở dữ liệu đã có nội dung, nút thao tác tự động ẩn và hiện thông báo *"Đã có nội dung, không thể nạp lại"*. Mọi lượt chạy đều được lưu lại trong **Nâng cao → Nhật ký hệ thống** (người chạy, thời điểm giờ Việt Nam, số bản ghi đã tạo).
4. **Chỉnh sửa và thay sạch mục `[Mẫu]` trước ngày ra mắt:** Sau khi nạp xong, mở các liên kết nhanh **Khóa học**, **Trang chủ** và **Cài đặt chung** để kiểm tra bố cục. **Lưu ý quan trọng:** Toàn bộ mục khởi tạo đều gắn nhãn **`[Mẫu]`** hoặc **`[Dữ liệu mẫu]`** — bắt buộc phải thay thế toàn bộ bằng nội dung thật của BAY Academy và kiểm tra mục **Dữ liệu mẫu & thử nghiệm** trong khối **Sẵn sàng ra mắt** (`/admin/tinh-trang-he-thong`) đạt màu xanh trước khi ra mắt chính thức.

### Chuẩn bị và kiểm tra trước ngày ra mắt (chỉ Quản trị viên — E8-04)

- **Theo dõi khối "Sẵn sàng ra mắt" trong trang quản trị:** Ngay trên trang **Tích hợp & Tình trạng hệ thống**, Quản trị viên xem 6 hạng mục tự động kiểm tra trước ngày mở công khai: trạng thái mở công cụ tìm kiếm, còn dữ liệu mẫu/thử nghiệm hay không (chỉ hiển thị số lượng, không hiện thông tin cá nhân), số tài khoản Quản trị viên đang hoạt động (nhắc tạo tối thiểu 2 người để dự phòng), đủ thông tin liên hệ và tài khoản chuyển khoản, đã xuất bản đủ Chính sách bảo mật & Điều khoản, và đã có ảnh chia sẻ cùng biểu tượng trình duyệt.
- **Kiểm tra máy chủ và kiểm tra nhanh từ bên ngoài:** Kỹ thuật viên chạy kiểm tra cấu hình máy chủ ở chế độ chỉ đọc (không hiện bí mật) và chạy kiểm tra nhanh website từ bên ngoài (hoặc bấm chạy tay quy trình **Smoke production** trên GitHub Actions) trước và ngay sau giờ mở công khai để xác nhận chuyển hướng bảo mật, trạng thái chặn/mở lập chỉ mục (`robots.txt`, thẻ `<meta name="robots">`, header `X-Robots-Tag`, sơ đồ trang `/sitemap.xml`), trang khóa học và trang lỗi hoạt động đúng. Các trang công khai chính sử dụng bộ nhớ đệm ngắn hạn 60 giây cho Cloudflare (`s-maxage=60, stale-while-revalidate=300`) và tự làm mới ngay phía máy chủ mỗi khi biên tập viên lưu nội dung; trang quản trị `/admin`, API, chế độ xem trước bản nháp và trang lọc bằng tham số luôn giữ `no-store`.
- **Bám sát danh sách 4 mốc thời gian:** Chủ dự án và kỹ thuật cùng đánh dấu lần lượt theo **4 mốc (7 ngày trước, 1 ngày trước, ngày ra mắt và 1 ngày sau ra mắt)** tại `docs/07-launch-checklist.md` — bao gồm rà soát pháp lý, thông báo Bộ Công Thương, diễn tập khôi phục sao lưu, khai báo Google Search Console, chuyển gói ứng dụng và kho mã nguồn sang chế độ riêng tư sau bàn giao, đổi mật khẩu từng chia sẻ và đặt lịch xoay vòng khóa kéo ứng dụng định kỳ.

## 7. Xử lý sự cố thường gặp

| Hiện tượng | Kiểm tra trước | Ai xử lý |
| --- | --- | --- |
| Web không vào được | Trang trạng thái Cloudflare, AWS Lightsail còn chạy không, email/Telegram cảnh báo giám sát | Người phụ trách kỹ thuật |
| Trang Tình trạng hệ thống báo vàng/đỏ (ổ đĩa đầy, sao lưu quá 26 giờ, chứng chỉ sắp hết hạn) | Đọc khung hướng dẫn đầu trang Tình trạng hệ thống; kiểm tra nhật ký giám sát trên máy chủ hoặc báo người phụ trách kỹ thuật xử lý | Quản trị viên / Kỹ thuật |
| Báo lỗi 502 | Ứng dụng bị dừng. Xem nhật ký ứng dụng | Người phụ trách kỹ thuật |
| Không đăng nhập được trang quản trị | Sai mật khẩu 5 lần bị khóa 15 phút. Admin có thể mở khóa | Admin |
| Khách báo đã gửi form nhưng không thấy phiếu | Tìm theo số điện thoại. Có thể khách gửi trùng và phiếu cũ đã được đưa lên đầu | Tư vấn viên |
| Giữ chỗ báo "Hết chỗ" | Lớp đã đủ, có người khác vừa giữ chỗ cuối. Chuyển khách sang lớp khác hoặc danh sách chờ | Tư vấn viên |

## 8. Danh mục tài khoản cần bàn giao

Khi bàn giao cho đối tác hoặc nhân sự mới, chuyển quyền sở hữu các tài khoản sau. Không gửi mật khẩu qua chat; dùng trình quản lý mật khẩu chia sẻ.

| Tài khoản | Dùng để | Ghi chú |
| --- | --- | --- |
| iNET | Quản lý tên miền | Chủ thể tên miền phải đúng tổ chức sở hữu |
| Cloudflare | DNS, HTTPS | Bật xác thực 2 lớp |
| AWS | Máy chủ, sao lưu | Bật xác thực 2 lớp, thẻ thanh toán của tổ chức sở hữu |
| GitHub | Mã nguồn, kiểm thử, triển khai | Chuyển repo sang tổ chức của bên nhận |
| YouTube | Kênh video | Thêm quản trị viên kênh |
| Quản trị viên website | Toàn quyền nội dung và phiếu | Tạo tài khoản mới cho bên nhận, khóa tài khoản cũ |
| File khóa SSH, chứng chỉ, file cấu hình bí mật | Truy cập máy chủ | Tạo mới sau bàn giao |

## 9. Bảo mật và dữ liệu cá nhân

- Thông tin khách (tên, số điện thoại, email) chỉ Quản trị viên và Tư vấn viên phụ trách thấy. Biên tập viên không thấy.
- Khách bắt buộc tick ô đồng ý xử lý dữ liệu kèm liên kết tới **Chính sách bảo mật** (`/p/chinh-sach-bao-mat/`) khi gửi biểu mẫu công khai hoặc khi nhân viên nhập phiếu thủ công; thời điểm đồng ý được lưu lại.
- **Rà soát Chính sách bảo mật trước khi ra mắt:** Trang `/p/chinh-sach-bao-mat/` được tạo sẵn bản mẫu tiếng Việt theo Nghị định 13/2023/NĐ-CP (có dòng nhắc `[Bản mẫu – cần luật sư rà soát trước khi ra mắt]`). Trước khi công bố chính thức, Quản trị viên/Pháp chế vào **Nội dung → Trang tĩnh → Chính sách bảo mật & Bảo vệ dữ liệu cá nhân** để rà soát, bỏ dòng ghi chú bản mẫu và bấm **Xuất bản**; khung hotline/email liên hệ bên dưới trang tự động lấy theo **Cài đặt hệ thống**.
- Ảnh, video và câu chuyện học viên chỉ xuất bản khi có đồng ý của học viên (`BR-STY-01`). Biên tập viên có thể điền thêm trường nội bộ **Số điện thoại học viên (nội bộ)** (tuyệt đối không hiển thị công khai) để hệ thống tự tìm và gỡ về bản nháp nếu học viên yêu cầu rút đồng ý.

### Quy trình xử lý yêu cầu dữ liệu cá nhân của khách (chỉ Quản trị viên — E7-03)

Khi khách hàng liên hệ qua Hotline/Email yêu cầu xem, trích xuất, ẩn danh hóa hoặc xóa dữ liệu cá nhân:

1. **Xác minh danh tính:** Kiểm tra đúng số điện thoại khách hàng đã dùng khi đăng ký (và ghi lại kênh/ngày khách gửi yêu cầu).
2. **Mở công cụ quản trị:** Ở thanh menu bên trái mở nhóm **Nâng cao**, bấm **Yêu cầu dữ liệu cá nhân** (`/admin/du-lieu-ca-nhan`). Công cụ này ẩn và bị chặn hoàn toàn đối với Tư vấn viên và Biên tập viên.
3. **Tra cứu theo SĐT:** Nhập số điện thoại khách (hỗ trợ cả `0912...`, `0912 345 678`, `+84 912...`) và ghi chú lý do tra cứu, rồi bấm **Tra cứu dữ liệu**. Hệ thống chỉ hiển thị số lượng phiếu, nhật ký, khoản thu, câu chuyện học viên và danh sách mã phiếu (không lộ thông tin chi tiết trước khi xuất hay xác nhận).
4. **Xuất bản sao dữ liệu (nếu khách yêu cầu xem/trích xuất):** Bấm **Xuất JSON** hoặc **Xuất CSV (UTF-8 BOM)** (mở chuẩn tiếng Việt trên Excel) để tải tệp về máy qua kết nối bảo mật (không đưa SĐT lên thanh địa chỉ) và gửi lại cho khách.
5. **Xử lý ẩn danh hoặc xóa dữ liệu:**
   - **Ẩn danh hóa (Mặc định — Khuyến nghị):** Thay họ tên thành `"Đã ẩn danh"`, băm một chiều SĐT bằng muối bí mật, xóa email/Zalo/ghi chú và che nội dung nhật ký chứa thông tin cá nhân thành `"[đã xóa]"`, đồng thời chuyển câu chuyện học viên liên quan về **Bản nháp**. Toàn bộ phiếu, trạng thái, khoản thu học phí và sĩ số lớp được giữ nguyên để báo cáo doanh thu/thống kê không bị sai lệch.
   - **Xóa vĩnh viễn:** Chỉ được bật khi số điện thoại đó **chưa có bất kỳ khoản thu học phí nào được ghi nhận**. Nếu đã phát sinh khoản thu, hệ thống tự động khóa nút xóa hẳn (giải thích lý do bắt buộc lưu chứng từ kế toán) và yêu cầu dùng chế độ **Ẩn danh**. Khi xóa phiếu đang ở trạng thái `Đã giữ chỗ`, hệ thống tự động trả lại chỗ trống cho lớp và cập nhật ngay lên website.
6. **Xác nhận 2 bước:** Bấm **Tiếp tục xác nhận…**, rà soát bảng tóm tắt số bản ghi sẽ thay đổi, **gõ lại đúng 4 số cuối của SĐT** và **nhập lý do bắt buộc** (tối thiểu 5 ký tự) rồi bấm xác nhận.
7. **Kiểm tra nhật ký kiểm toán:** Mọi lượt tra cứu, xuất tệp, ẩn danh và xóa đều tự động ghi vào **Nâng cao → Nhật ký dữ liệu cá nhân** (`/admin/collections/privacy-audit-logs`) gồm người làm, thời điểm, loại thao tác, số bản ghi ảnh hưởng, lý do và **SĐT dạng che (`09xx xxx 123`)**. Nhật ký này không ai có thể sửa hay xóa qua giao diện/API.

## Lịch sử cập nhật

| Ngày | Nội dung |
| --- | --- |
| 07/12/2026 | Tạo tài liệu theo thiết kế Giai đoạn 1 |
| 08/12/2026 | Bổ sung thao tác sao chép nhanh tin nhắn gửi Zalo trên màn hình chi tiết phiếu và mục chỉnh dải số liệu uy tín trong cài đặt hệ thống |
| 08/12/2026 | Bổ sung quy tắc quản trị viên đổi đường dẫn có kiểm soát kèm tự động tạo chuyển hướng 301 |
| 08/12/2026 | Cập nhật phạm vi quyền từng vai trò cho nhóm Đăng ký & CRM: tư vấn viên chỉ thấy và xử lý phiếu của mình hoặc chưa ai nhận, nhật ký chỉ thêm mới và khoản thu không được xóa (chỉ quản trị viên hủy kèm lý do) |
| 08/12/2026 | Bổ sung quy trình tiếp nhận phiếu đăng ký lớp và đăng ký chờ đợt sau từ biểu mẫu công khai trên trang khóa học (E5-02): tự động tạo phiếu Mới tiếp nhận, chưa trừ chỗ, kèm chống spam và giới hạn tần suất |
| 08/12/2026 | Bổ sung quy tắc chống gửi trùng phiếu, tự đẩy phiếu lên đầu danh sách quản trị theo Hoạt động gần nhất và tính lần gửi lại vào giới hạn 3 lần/ngày/SĐT (E5-03) |
| 08/12/2026 | Bổ sung thao tác chuyển trạng thái phiếu ngay trên màn sửa phiếu quản trị theo máy trạng thái phân quyền, bắt buộc nhập lý do khi hủy/trả chỗ và tự ghi nhật ký chuyển trạng thái (E5-04) |
| 08/12/2026 | Bổ sung quy trình hủy lớp có xác nhận học viên bị ảnh hưởng dành riêng cho Quản trị viên (E4-04): chặn hủy trực tiếp ở máy chủ khi còn phiếu giữ chỗ/đã thanh toán, tự động trả chỗ phiếu giữ chỗ về Đã liên hệ kèm nhật ký "Lớp bị hủy", bật cờ lọc "Cần xử lý hoàn tiền / chuyển lớp" cho phiếu đã thanh toán và ẩn lớp đã hủy khỏi website |
| 09/12/2026 | Bổ sung quy trình nhận phiếu chống nhận trùng đồng thời, nguyên tắc bắt buộc **Phải Nhận phiếu trước khi xử lý** đồng bộ trên sửa phiếu/chuyển trạng thái/nhật ký/khoản thu, tự trả phiếu kèm lý do (NEW/CONTACTED/WAITING), Quản trị viên chuyển phiếu sang nhân sự đang hoạt động kèm nhật ký tên người cũ – người mới và thanh lọc nhanh danh sách phiếu quản trị (E5-06) |
| 09/12/2026 | Bổ sung quy trình cấu hình Tài khoản nhận chuyển khoản (chỉ Quản trị viên), sinh mã VietQR chuẩn NAPAS nội bộ trên phiếu giữ chỗ, ghi nhận khoản thu từng đợt kèm chứng từ, đối soát thủ công bấm **Xác nhận Đã thanh toán** (chặn nếu còn thiếu, không tự chuyển) và cảnh báo chênh lệch khi Quản trị viên hủy khoản thu trên phiếu Đã thanh toán (E5-07) |
| 09/12/2026 | Bổ sung hướng dẫn sử dụng màn Danh sách phiếu (tìm theo SĐT nhiều định dạng không đưa lên URL, lọc trạng thái/khóa/lớp/người phụ trách, cột số tiền còn thiếu) và màn Chi tiết phiếu 1 màn hình (bố cục 2 cột máy tính / 1 cột điện thoại, nút gọi điện/mở Zalo, nút **Copy nội dung gửi Zalo** và thêm ghi chú nhanh trên dòng thời gian — E5-08) |
| 09/12/2026 | Bổ sung hướng dẫn sử dụng Bảng điều khiển 4 khối cảnh báo hằng ngày tại `/admin` (Chưa gọi, Giữ chỗ lâu chưa chuyển khoản, Đến hẹn gọi lại theo giờ Việt Nam, Cần xử lý hoàn tiền/chuyển lớp — chỉ nhắc, không tự trả chỗ), lọc theo người phụ trách cho Quản trị viên, chỉnh ngưỡng trong Cài đặt hệ thống và đặt lịch hẹn gọi lại trực tiếp trên màn chi tiết phiếu (E5-09) |
| 09/12/2026 | Bổ sung quy trình nhận khách gọi điện, nhắn Zalo, Facebook hoặc đến trực tiếp bằng nút **"+ Tạo phiếu thủ công"** trên màn Danh sách phiếu (E5-10): bắt buộc chọn nguồn khác Website và tick xác nhận khách đã đồng ý qua điện thoại/tin nhắn, kiểm tra trùng phiếu đang mở hiện mã phiếu cũ kèm đường dẫn mở phiếu, tự gán phụ trách cho tư vấn viên tạo (Quản trị viên chọn được người phụ trách), không giới hạn IP và tự ghi nhật ký người tạo |
| 09/12/2026 | Bổ sung hướng dẫn từng bước thiết lập thông báo phiếu mới qua bot Telegram (`@BotFather`, lấy token, tạo nhóm, thêm bot, lấy Chat ID, điền `.env` và kiểm tra hoạt động — E5-11), nhấn mạnh tin nhắn không gửi thông tin cá nhân của khách |
| 09/12/2026 | Bổ sung hướng dẫn sử dụng Trang thống kê tuyển sinh & doanh thu (`/admin/thong-ke`) dành riêng cho Quản trị viên (E5-12): lọc khoảng thời gian theo giờ Việt Nam, đọc phễu chuyển đổi lịch sử, doanh thu theo tháng, hiệu suất tư vấn viên và xuất báo cáo CSV không chứa thông tin cá nhân khách hàng |
| 09/12/2026 | Bổ sung hướng dẫn theo dõi khối **"Đủ ngưỡng mở lớp"** và dòng tóm tắt **"Sắp đủ ngưỡng"** trên Bảng điều khiển quản trị (E6-01, E6-02), thao tác bấm **"Xem danh sách"** lọc sẵn danh sách phiếu chờ và quyền chỉ Quản trị viên chỉnh ngưỡng gom lớp mặc định hoặc riêng từng khóa |
| 09/12/2026 | Bổ sung hướng dẫn thao tác **"Tạo lớp"** từ nhóm đủ ngưỡng dành riêng cho Quản trị viên (lưu Bản nháp điền sẵn khóa/địa điểm/ngày mùng 1), sử dụng **Danh sách gọi** tự cập nhật trên trang sửa lớp và mục **"Lớp mới mở từ nhóm chờ"** trên Bảng điều khiển, và xử lý dòng nhắc phiếu chờ có tháng mong muốn đã qua theo giờ Việt Nam (E6-03) |
| 09/12/2026 | Bổ sung hướng dẫn cấu hình **Tên website** và nhóm **Cấu hình SEO & Thương hiệu** (Logo thương hiệu, Mô tả SEO mặc định, Ảnh chia sẻ mặc định 1200×630) trong Cài đặt hệ thống dành cho Quản trị viên (E7-01) |
| 09/12/2026 | Bổ sung hướng dẫn điền **Trình độ** và **Thời lượng khóa học** trên trang sửa Khóa học (phục vụ thẻ học phí và bộ lọc `/courses`) cùng ghi chú cấu hình Zalo, Hotline, Fanpage hiển thị trên thanh liên hệ dưới đáy điện thoại (UX-01) |
| 09/12/2026 | Cập nhật hướng dẫn Bảng điều khiển quản trị theo thứ tự **Cảnh báo → 4 thẻ KPI 30 ngày (có % so với 30 ngày trước, tư vấn viên chỉ thấy phạm vi phiếu của mình + chưa ai nhận) → Khối gom lớp dạng thẻ có thanh tiến độ (nút Tạo lớp chỉ bật khi đủ ngưỡng)**, nhấn mạnh thu gọn khối trống và không hiển thị họ tên/SĐT khách trên Bảng điều khiển; bổ sung % so với kỳ trước trên `/admin/thong-ke` và màn Danh sách lớp học sắp xếp sắp khai giảng lên đầu kèm cột **Sĩ số** dạng thanh tiến độ (UX-02) |
| 10/12/2026 | Bổ sung hướng dẫn vận hành `/sitemap.xml`, `/robots.txt` và biến môi trường `SITE_ENV=production` trên máy chủ thật để mở lập chỉ mục Google trong khi tự động chặn toàn bộ trên bản thử nghiệm/staging/local (E7-02) |
| 10/12/2026 | Bổ sung hướng dẫn chi tiết cho Quản trị viên xử lý **Yêu cầu dữ liệu cá nhân** theo Nghị định 13/2023/NĐ-CP tại `/admin/du-lieu-ca-nhan` (tra cứu theo SĐT, xuất JSON/CSV UTF-8 BOM, chọn Ẩn danh mặc định để giữ sổ sách kế toán/doanh thu hoặc Xóa vĩnh viễn khi chưa có khoản thu, xác nhận 2 bước bằng 4 số cuối SĐT + lý do, tự gỡ câu chuyện học viên về bản nháp và kiểm tra Nhật ký dữ liệu cá nhân bất biến — E7-03) |
| 10/12/2026 | Bổ sung hướng dẫn điền đầy đủ thông tin video YouTube/Vimeo để tự sinh dữ liệu cấu trúc `VideoObject` hợp lệ (E7-05) và quy ước sử dụng nhãn PR `e2e-full` / `perf` khi kiểm thử di động và đo tốc độ Lighthouse CI trên GitHub Actions (E7-04) |
| 10/12/2026 | Cập nhật quy trình cập nhật phần mềm tự động có bước chủ dự án bấm duyệt trước khi đưa lên máy chủ thật, tự sao lưu nhanh cơ sở dữ liệu trước khi nâng cấp cấu trúc, tự quay về bản trước nếu kiểm tra sức khỏe thất bại trong 60 giây và hướng dẫn quay lui qua giao diện GitHub hoặc 1 lệnh trên máy chủ (E8-01) |
| 10/12/2026 | Cập nhật quy trình sao lưu mã hóa tự động 02:00 sáng hằng ngày (giờ Việt Nam) ra đám mây ngoài máy chủ, quy tắc cất khóa riêng ở 2 nơi độc lập, lưu giữ 14 ngày + 4 Chủ nhật trên đám mây và 2 bản tại máy chủ, cảnh báo Telegram khi lỗi, diễn tập khôi phục mỗi quý và hướng dẫn xử lý khi mất máy chủ (E8-02) |
| 10/12/2026 | Bổ sung hướng dẫn theo dõi trang quản trị **Tích hợp & Tình trạng hệ thống** dành riêng cho Quản trị viên (4 thẻ tổng quan, cảnh báo việc cần làm, nút gửi tin thử Telegram 1 lần/phút, kiểm tra kết nối không lộ số tài khoản hay khóa bí mật), cơ chế giám sát máy chủ mỗi 15 phút chống lặp cảnh báo và giám sát website từ bên ngoài mỗi 5 phút (E8-03) |
| 10/12/2026 | Bổ sung quy trình kiểm tra trước ngày ra mắt theo 4 mốc thời gian (`docs/07-launch-checklist.md`), khối **Sẵn sàng ra mắt** trên trang Tình trạng hệ thống (chỉ Quản trị viên), công cụ kiểm tra máy chủ chỉ đọc, kiểm tra nhanh website từ bên ngoài và cơ chế đếm số lần khởi động lại tăng mới giữa 2 kỳ kiểm tra máy chủ (E8-04) |
| 14/12/2026 | Bổ sung hướng dẫn đổi Logo nền sáng, Logo nền tối và Favicon (kích thước khuyến nghị 240–400 × 64–96 px cho logo và hình vuông tối thiểu 512×512 px cho favicon, nền trong suốt, tối đa 1 MB) trong Cài đặt hệ thống cùng ghi chú thương hiệu trang quản trị và ảnh đại diện chữ cái đầu không phụ thuộc Gravatar (UX-03) |
| 14/12/2026 | Bổ sung hướng dẫn xuất video nền Hero bằng HandBrake (MP4 H.264, `1280×720` 30 fps ~1600 kbps / mobile `960×540` hoặc `540×960` ~900 kbps, bỏ âm thanh, bật Web Optimized — khoảng 6 MB và 3,5 MB cho 30 giây), cách tải lên **Thư viện video nền**, gắn vào mục hiển thị `home.showreel` và cách tắt quay về ảnh poster tĩnh (UX-04) |
| 15/12/2026 | Bổ sung hướng dẫn **Nạp nội dung khởi tạo** trên máy chủ production trống tại **Nâng cao → Nạp nội dung khởi tạo** (`/admin/noi-dung-khoi-tao`, chỉ Quản trị viên): chế độ Xem trước, xác nhận 1 lần chạy trong giao dịch an toàn, tuyệt đối không tạo người dùng hay phiếu/khoản thu thử nghiệm, ghi Nhật ký hệ thống và nhắc thay thế toàn bộ nhãn `[Mẫu]` / `[Dữ liệu mẫu]` trước ngày ra mắt (OPS-01) |
| 15/12/2026 | Cập nhật hướng dẫn vận hành trang quản trị sau nâng cấp UX-06: menu gom theo 5 nhóm tần suất sử dụng (**Tuyển sinh → Khóa học & Lớp → Nội dung website → Cài đặt → Nâng cao** mặc định thu gọn; ẩn nhóm Nâng cao với Tư vấn viên), Bảng điều khiển đưa **Việc cần làm hôm nay**, hàng nút **Thao tác nhanh** và ô **Bắt đầu sử dụng** (ẩn/hiện được) lên đầu, định dạng tiền `24.000.000 ₫` và ngày giờ `dd/MM/yyyy HH:mm` giờ Việt Nam, nhãn **Bật/Tắt**, ẩn tab API và giao diện nền sáng mặc định |
| 15/12/2026 | Làm gọn biểu mẫu nhập liệu quản trị cho 6 loại nội dung chính (Khóa học, Lớp học, Dự án, Bài viết, Dịch vụ, Trang tĩnh — UX-07): chia 4 tab (**Thông tin chính · Nội dung chi tiết · Hiển thị & SEO · Nâng cao**), đưa Trạng thái xuất bản / Ngày cập nhật / Đường dẫn sang cột phải kèm cảnh báo khi đổi đường dẫn đã xuất bản, gom cặp trường ngắn theo hàng ngang, bổ sung nút **"Xem trên web"** ở đầu biểu mẫu (tự phân biệt trang công khai và bản xem trước nháp, tự ẩn khi chưa lưu) |
| 15/12/2026 | Bổ sung quy trình theo dõi lớp đang đào tạo và chốt hoàn thành khóa (OPS-02): dùng 2 thẻ **"Lớp đang đào tạo"** và **"Lớp đã kết thúc chưa chốt"** trên Bảng điều khiển hoặc bộ lọc tiến độ trên Danh sách lớp học (kèm cột **Học viên** `đã TT/sức chứa` và số giữ chỗ); mở tab **Thông tin chính** của lớp để xem danh sách **Học viên của lớp** (SĐT che dạng `090****111`, bấm dòng mở phiếu) và bấm **"Chốt hoàn thành cả lớp"** (chỉ Quản trị viên, khi lớp đã kết thúc) để chuyển hàng loạt phiếu `Đã thanh toán → Hoàn thành khóa học`, sau đó Quản trị viên có thể nhập **Số chứng chỉ** duy nhất ngay trên màn chi tiết phiếu hoặc cột phải biểu mẫu đầy đủ |
| 22/12/2026 | Bổ sung hướng dẫn bật/tắt tính năng **Tài khoản học viên** (`Cài đặt → Cài đặt hệ thống → tab Vận hành → Bật tài khoản học viên`), quản lý danh sách học viên trong nhóm **Học viên & Đăng ký → Tài khoản học viên** và cách Tư vấn viên/Quản trị viên gắn tay **Tài khoản học viên** trên trang chi tiết phiếu đăng ký sau khi xác minh danh tính (ACC-01) |
