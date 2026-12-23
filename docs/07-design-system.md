# 07 — Design system

Phong cách: **BAY Return Home** (cập nhật ở UI-01 trên nhánh `feat/UI-01-legacy-shell`) — kết hợp khung tối đen tuyệt đối (`#000000`, đường kẻ `rgba(255,255,255,0.14)`, chữ phụ `#A3A3A3`) với màu nhấn cam kỹ thuật (`#FF4800`, hover `#E04000`, chữ đen `#000000` đạt chuẩn AA) và các khối sáng xen kẽ `#FFFFFF` / `#E9E9E9` (chữ `#111111`).

Mọi giá trị màu dưới đây khai báo một lần trong `src/lib/design-tokens.ts`, `tailwind.config.ts` và `src/app/(site)/styles.css` theo 2 chế độ (`:root` mặc định cho Light và `[data-theme="dark"]` cho Dark). **Component chỉ đọc token theo theme, tuyệt đối không viết mã màu hex trực tiếp trong component.**

## Phân vùng sáng / tối

| Chế độ | Phạm vi áp dụng |
| --- | --- |
| Light (mặc định) | Trang thông tin: danh sách và chi tiết khóa học, lịch khai giảng, câu chuyện học viên, cảm nhận, bài viết, dịch vụ, trang nội dung tự do, form đăng ký (xen kẽ `#FFFFFF` và `#E9E9E9`) |
| Dark (`data-theme="dark"`) | Đầu trang cố định `64px` (trong suốt trên hero tối → `rgba(0,0,0,0.9)` + viền khi cuộn `> 40px`), menu di động toàn màn hình (`#000000`), lớp phủ tìm kiếm toàn màn hình (`#000000`), Hero / Showreel (`#000000`), đầu trang danh sách & tìm kiếm (`/courses/`, `/community/`, `/about/`, `/search/`), đầu trang chi tiết (`/courses/[slug]/`, `/blog/[slug]/`, `/projects/[slug]/`, `/student-stories/[slug]/`), khối Dự án thực tế (`ProjectFeatureGrid`), dải số liệu uy tín (`TrustStrip`, `#0D0D0D`), chân trang (`#000000`) |

## Bộ token màu 2 chế độ

### Chế độ sáng — Light (mặc định, `:root`)

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--bg` | `#FFFFFF` | Nền khối sáng chính |
| `--surface` | `#E9E9E9` | Khối sáng xen kẽ, panel, vùng danh sách |
| `--card` | `#FFFFFF` | Thẻ nội dung trên nền sáng |
| `--border` | `#D4D4D4` | Viền thẻ, đường phân cách |
| `--input-border` | `#BDBDBD` | Viền ô nhập biểu mẫu trên nền sáng (focus viền cam `#FF4800`, lỗi viền đỏ `#B91C1C`) |
| `--border-strong` | `#111111` | Viền đậm, viền nút phụ trên nền sáng |
| `--text` | `#111111` | Chữ chính (tiêu đề, đoạn văn) |
| `--muted` | `#525252` | Chữ phụ, chú thích, nhãn phụ |
| `--accent` | `#FF4800` | Nền nút CTA chính |
| `--accent-hover` | `#E04000` | Nền nút CTA chính khi hover |
| `--accent-on` | `#000000` | **Chữ trên nút cam** (chữ trắng trên `#FF4800` chỉ đạt ~3,40:1, không đạt AA nên tuyệt đối không dùng) |
| `--accent-text` | `#111111` | Link và chữ nhấn trên nền sáng (không dùng chữ cam nhỏ trên nền trắng) |
| `--accent-soft` | `#FFE5DA` | Nền cam nhạt cho badge "Tạm hoãn" (tương phản AA với `--accent-text`) |
| `--success` / `--success-bg` | `#047857` / `#ECFDF5` | Trạng thái tốt, badge "Còn chỗ" |
| `--warning` / `--warning-bg` | `#B45309` / `#FFFBEB` | Cảnh báo, badge "Sắp đủ chỗ" |
| `--danger` / `--danger-bg` | `#B91C1C` / `#FEF2F2` | Lỗi, badge "Đã đủ chỗ" / "Đóng đăng ký" |

### Chế độ tối — Dark (`[data-theme="dark"]`)

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--bg` | `#000000` | Nền khung tối (Hero/Showreel, Dự án thực tế, Footer, Menu di động) |
| `--surface` | `#0D0D0D` | Khối tối xen kẽ (dải số liệu, panel phụ) |
| `--chrome` | `#000000` | Nền đầu trang & chân trang |
| `--card` | `#111111` | Thẻ nội dung trên nền tối |
| `--border` | `rgba(255, 255, 255, 0.14)` | Đường kẻ phân cách trên nền tối |
| `--border-strong` | `rgba(255, 255, 255, 0.5)` | Viền nút ghost/phụ trên nền tối |
| `--text` | `#FFFFFF` | Chữ chính trên nền tối |
| `--muted` | `#A3A3A3` | Chữ phụ, chú thích, nội dung chân trang |
| `--accent` / `--accent-hover` | `#FF4800` / `#E04000` | Nền nút CTA chính (chữ đen `#000000`), gạch chân mục menu đang chọn, focus outline |
| `--accent-on` | `#000000` | Chữ trên nút cam |
| `--accent-text` | `#FF7A45` | Nhãn kỹ thuật / điểm nhấn trên nền tối (đạt AA >= 7:1 trên `#000`) |
| `--accent-soft` | `#29150D` | Nền cam trầm cho badge trên nền tối |

### Quy tắc màu sắc, focus & độ tương phản
- **Không dùng chữ trắng trên `#FF4800`** (3,40:1 < 4,5:1); nút chính luôn dùng chữ đen `#000000` (6,18:1, hover `#E04000` đạt 4,90:1).
- **Không dùng chữ cam nhỏ trên nền sáng/trắng**; mọi chữ nhấn nhỏ trên nền sáng dùng `#111111`.
- **Focus keyboard**: `outline: 2px solid #FF4800; outline-offset: 2px;` áp dụng thống nhất toàn trang.
- **Mọi cặp chữ/nền đều đạt chuẩn WCAG AA** (`>= 4,5:1`) và được kiểm tra tự động trong `tests/unit/design-tokens-a11y.test.ts` (**AC-A11Y-01**).
- **Không hard-code mã màu hex trong component** (`src/components/**/*.tsx`, `src/blocks/**/*.tsx`).

## Chữ (`next/font/google`, tự host, subset `latin` + `vietnamese`, `display: swap`, `preload: false`)
- **Tiêu đề (`h1`–`h3`)**: `Chakra Petch` (weights `600`, `700`), `h1` = `clamp(40px, 5.6vw, 78px)`, `h2` = `clamp(30px, 4vw, 48px)`, `line-height: 1.05`.
- **Nội dung & Menu**: `Be Vietnam Pro` (weights `400`, `700` — bỏ weight trung gian `500`/`600` để giảm số tệp woff2 và reflow khi font swap), dòng `1.5`.
- **Nhãn kỹ thuật & số liệu nhỏ**: `JetBrains Mono` (weight `500` duy nhất, giảm dung lượng woff2 so với bản variable toàn dải `100`–`800`).
- **Bài viết dài**: độ rộng tối đa 72 ký tự/dòng.

## Khoảng cách, bo góc, lưới
- Bội số 4px. Bo góc nút `2px` (`rounded-btn`), bo góc thẻ `2px` (`rounded-card`), chip `999px`.
- Nút chính: cao tối thiểu `48px`, đậm `600`, bo `2px`. Nút phụ/ghost trên nền tối: nền trong suốt, viền `rgba(255,255,255,0.5)`, chữ trắng. Trên nền sáng: viền đen `#111111` (hover nền đen chữ trắng).
- Lưới 12 cột desktop (container tối đa `1200px`, riêng đầu trang tối đa `1400px`), lề `16px` mobile.

## Khung trang & Component chuẩn (UI-01, UI-02, UI-03, UI-04 & UI-05)
- **Đầu trang cố định (`SiteHeader`)**: cao `64px`; trong suốt ở đầu trang có hero tối và chuyển sang `rgba(0,0,0,0.9)` kèm đường kẻ đáy `rgba(255,255,255,0.14)` khi cuộn quá `40px` (tôn trọng `prefers-reduced-motion`). Trang không có hero tối luôn ở trạng thái đặc. Logo trắng cao `40px` (mặc định `/legacy/logo-white.png`), mục menu chữ thường `15px` trọng lượng `500` đọc động từ CMS `navigation.header`, mục đang chọn có gạch dưới `2px` màu `#FF4800`, dropdown con nền `#000000` có viền đường kẻ. Ô tìm kiếm dạng pill trên desktop và nút kính lúp trên mobile đã bật (`ENABLE_HEADER_SEARCH = true`, UI-05) mở lớp phủ tìm kiếm toàn màn hình nền đen (`SearchOverlay`). Khi bật tài khoản học viên (`features.accounts = true`, ACC-01 & UI-11), nút tài khoản dùng khung cố định chống CLS (`152×40px` từ `700px`, `44×44px` dưới `700px`): chưa đăng nhập hiển thị icon người nét mảnh (`strokeWidth 1.8`, cùng cỡ với icon bản đồ) trước chữ `"Đăng nhập"` (`aria-label="Đăng nhập"`); đã đăng nhập thay bằng vòng tròn `28px` chữ cái đầu tên học viên (nền `#FF4800`, chữ trắng) kèm tên rút gọn (`aria-label="Tài khoản của <tên>"`); dưới `700px` ẩn chữ/mũi tên và giữ vùng bấm `44×44px` không chồng nút bản đồ và nút menu. Chuyển ngôn ngữ VN/EN (I18N-01) chưa hiển thị.
- **Menu di động (`MobileNavDrawer`)**: kích hoạt dưới `1024px`, mở toàn màn hình nền `#000000` qua React Portal, khóa cuộn nền, giữ focus trap bàn phím và đóng bằng nút đóng hoặc `Escape`.
- **Trang chủ BAY Return Home (UI-02)**:
  - **Hero (`HeroBlock` + `HeroFpvHorizon` + `HeroFpvHud`)**: cao `100svh` (tối thiểu `600px`), `data-theme="dark"` để đầu trang trong suốt; khối nhãn/tiêu đề/mô tả/2 nút đặt ở **góc trái dưới** (`Container`, cách đáy `66–72px` desktop, nằm ở nửa dưới trên mobile `< 768px`) để vùng trời và chân trời phía trên hoàn toàn thoáng cho lớp nền tương tác **"FPV Horizon"** (UI-09): đường chân trời đặt tại `44%` chiều cao hero, bầu trời chuyển sắc `#000000` → `#2A0C00` → `#4A1600` → dải sáng cam cháy rực quanh chân trời, 3 lớp núi silhouette nâu đen rõ khối (lớp xa sáng hơn lớp gần, parallax riêng), lưới phối cảnh 3D đỏ-cam nét `1px` dày sáng ở gần chân trời và mờ dần về phía người xem kèm các đường ngang sáng tạo nhịp; lớp tối mờ chỉ tập trung ở góc trái dưới phía sau chữ giữ đạt chuẩn AA (không phủ tối vùng trời/chân trời); hiển thị sẵn nền tĩnh CSS + SVG đồng nhất độ sáng không CLS và không nhảy sáng khi tải trì hoãn Canvas 2D thuần sau `requestIdleCallback` (DPR ≤ 2, tạm dừng khi ra khỏi viewport hoặc ẩn tab, tự động trôi nhẹ trên thiết bị cảm ứng không dùng cảm biến xoay, vẽ 1 khung tĩnh khi `prefers-reduced-motion: reduce`). Ảnh poster (nếu có) dùng độ mờ `≤ 0.25` (`0.15`) để không lẫn với núi; video nền khi phát giữ nguyên `opacity: 1` cùng nút `"Xem showreel"`. Khi quản trị viên tắt công tắc **"Hiện ảnh/video nền ở Hero"** (`slots.showBackdropMedia = false` trên `home.hero`, UI-10), Hero bỏ qua hoàn toàn lớp ảnh poster và video nền (không render `<img>` hay `<video>`) và chỉ hiển thị `HeroFpvHorizon` với `hasBackdropMedia={false}` ở đầy đủ độ sáng. Lớp trang trí màn hình camera FPV (`HeroFpvHud`, `aria-hidden="true"`, thuần HTML/CSS không dùng `<canvas>`) dùng `JetBrains Mono 13px` có bóng chữ gồm góc trên trái (`HOMEPOINT` + `ALT`/`HDG` cập nhật mượt qua DOM ref theo góc nhìn), góc trên phải (`GPS 18` + biểu tượng pin), tâm ngắm drone `#FF4800` dạng vạch ngang + chữ V nhỏ bám điểm tụ giữa chân trời (tự ẩn ở `< 768px` nếu chạm khối chữ), và 2 góc dưới (`REC` + đồng hồ đếm giờ, nhãn showreel) cách gọn bên dưới khối nút (ẩn khi màn hình `< 700px`; tắt nhấp nháy và dừng đồng hồ khi `prefers-reduced-motion: reduce`).
  - **Nhịp nền xen kẽ tự động (`assignHomepageSectionThemes`)**: dải số liệu uy tín (`TrustStrip`, `data-theme="dark"`) gắn gọn ở đáy khối Hero tối; toàn bộ các khối `<section>` trang chủ tính nền động theo danh sách khối đang bật (không cố định theo vị trí) sao cho **không có 2 khối liền kề cùng nhóm tối (`#000000` / `#0A0A0A`) hoặc cùng nhóm sáng (`#E9E9E9`)**, kể cả khi quản trị viên tắt bất kỳ khối nào. Khối Câu chuyện học viên hỗ trợ nền sáng (thẻ trắng, viền `#D4D4D4`, nhãn và chữ đen `#111111`, không chữ cam nhỏ trên nền trắng).
  - **Hệ thẻ & nhãn kỹ thuật**: tiêu đề khối `h2` `Chakra Petch` bên trái kèm liên kết `Xem tất cả →` bên phải (nếu khối có liên kết); thẻ trên nền tối có nền `#0A0A0A`, viền `rgba(255,255,255,0.14)`, hover viền `#FF4800`; thẻ trên nền sáng có nền `#FFFFFF`, viền `#D4D4D4`, hover viền `#111111`; nhãn nhỏ dùng `JetBrains Mono 13px` màu cam sáng đạt AA (`#FF7A45`) trên nền tối và đen `#111111` trên nền sáng.
  - **Khối Khóa học & Lịch khai giảng**: Khóa học (`CourseGridBlock`, FIX-05) tự cân số cột theo số nhóm ở `≥ 1024px` (`1` nhóm = `1` cột giới hạn `max-w-2xl`, `2` = `2` cột, `3` = `3` cột, `4` = `2×2`, `≥ 5` = `3` cột; `768–1023px` = `2` cột; `< 768px` = `1` cột), các thẻ cùng hàng cao bằng nhau, dòng `"Từ … ₫ / Xem chi tiết →"` luôn dính đáy thẻ và tên khóa con giữ `line-clamp-2` gọn gàng; Lịch khai giảng dùng bảng ngữ nghĩa trên desktop (`Khóa`, `Ngày mở`, `Hình thức`, `Trạng thái`, nút hành động) — cột `Hình thức` cho phép xuống dòng để hiển thị đầy đủ chuỗi giờ học (không cắt chữ bằng dấu `...`), và chuyển sang danh sách thẻ xếp dọc dưới `1024px` không cuộn ngang, nhãn trạng thái dạng pill (còn ít chỗ: nền `#FF4800` chữ `#000000`; đang tuyển: viền; đã đầy/đóng: nền xám).
  - **Dải kêu gọi cuối trang (`ClosingCtaBand`)**: nằm cuối trang chủ với tiêu đề mặc định `"Sẵn sàng cất cánh?"` và nút chính cam `#FF4800` chữ đen `#000000` tới `/courses/` (nhận dữ liệu ghi đè từ CMS nếu có); tự đổi nền tối `#0A0A0A` hoặc sáng `#E9E9E9` theo nhịp xen kẽ với khối ngay trước nó.
- **Trang danh sách dùng chung (UI-03 — `ListingPage` / `ListingFilterForm` / `ListingCard`)**: áp dụng thống nhất cho `/courses/`, `/community/` và `/about/`:
  - **Đầu trang tối (`data-theme="dark"`, `#000000`)**: cho phép đầu trang cố định `64px` ở trạng thái trong suốt khi ở đỉnh trang; gồm đường dẫn phân cấp, nhãn `JetBrains Mono` màu cam sáng đạt AA (`#FF7A45`), tiêu đề `h1` `Chakra Petch` và mô tả ngắn.
  - **Thanh lọc trên nền sáng (`#E9E9E9`)**: biểu mẫu `GET` giữ `?q=` và `?term=` trên URL khi tải lại/chia sẻ link, gồm ô Tìm kiếm (tìm phía máy chủ không phân biệt dấu tiếng Việt), ô Phân loại dạng `select` (ẩn trên `/about/`), nút `"Tìm kiếm"` cam `#FF4800` chữ đen `#000000` cao tối thiểu `48px` và nút `"Xóa lọc"` hiện khi có bộ lọc đang bật.
  - **Lưới thẻ & phân trang**: lưới 3 cột desktop / 2 cột tablet / 1 cột mobile dùng kiểu thẻ sáng đồng bộ UI-02 (`#FFFFFF`, viền `#D4D4D4`, hover `#111111`, nhãn mono đen); trạng thái rỗng kèm thông điệp và nút xóa lọc; phân trang `"← Trước"` / `"Trang x/y"` / `"Tiếp →"` dùng `?page=` giữ nguyên bộ lọc và bỏ `?page=1` khỏi URL chuẩn (`canonical` giữ `?term=`, bỏ `?page=1`).
- **Trang chi tiết (UI-04 — `DetailHero` / `RelatedItemsSection` / `/courses/[slug]/`, `/blog/[slug]/`, `/projects/[slug]/`, `/student-stories/[slug]/`)**:
  - **Đầu trang chi tiết tối (`data-theme="dark"`, `#000000`)**: liên kết `"← Khám phá BAY"`, nhãn `JetBrains Mono` màu cam sáng đạt AA (`#FF7A45`) theo từng loại (`BAY ACADEMY / KHÓA HỌC`, `BAY ACADEMY / KIẾN THỨC`, `BAY ACADEMY / DỰ ÁN`, `BAY ACADEMY / CÂU CHUYỆN`), tiêu đề `h1` `Chakra Petch`, mô tả ngắn, thông tin ngày/tác giả/đối tác/học viên bằng chữ mono và ảnh/video ưu tiên tải (`next/image` / `VideoFacade`).
  - **Trang chi tiết khóa học (`/courses/[slug]/`)**: thân trang nền sáng bố cục 2 cột desktop — cột trái gồm `"Bạn sẽ học gì?"`, `"Nội dung chương trình"` dạng mở/đóng bàn phím (`<details>/<summary>`), `"Về chứng chỉ"` (chỉ hiện khi có dữ liệu từ CMS), lịch khai giảng, biểu mẫu đăng ký (ô nhập nền `#FFFFFF`, viền `#BDBDBD`, focus `#FF4800`, nút gửi `#FF4800` chữ `#000000`, lỗi `#B91C1C` đạt AA), giảng viên, FAQ, câu chuyện học viên, dự án liên quan (`ListingCard`) và cảm nhận học viên; cột phải dính (`sticky`) là hộp `"Học phí tham chiếu"` + `"Lớp học sắp tới"` (nhãn trạng thái pill đồng bộ UI-02) + nút `"Tư vấn khóa học"` cuộn mượt tôn trọng `prefers-reduced-motion` và đưa focus vào biểu mẫu. Trên mobile (`390px`), chuyển thành 1 cột và đưa hộp học phí lên trước chương trình.
  - **Trang bài viết, dự án, câu chuyện học viên**: thân bài nền trắng `#FFFFFF`, độ rộng cột nội dung tối đa `1000px` với đoạn văn tối đa `72ch`, giữ tỷ lệ ảnh và video trong rich text; cuối trang có khối `"Bài liên quan"` gồm tối đa 3 thẻ cùng loại dùng `ListingCard`.
  - **Đường dẫn cũ `/content/[slug]`**: tìm theo thứ tự bài viết → dự án → câu chuyện học viên đã xuất bản (có xác nhận đồng ý) và chuyển hướng vĩnh viễn `308` 1 bước tới URL chi tiết tương ứng; trả `404` với slug không tồn tại hoặc bản nháp và không đưa vào `/sitemap.xml`.
- **Tìm kiếm toàn trang & lớp phủ tìm kiếm (UI-05 — `/search/`, `SearchOverlay`, `GET /api/search/suggest`)**:
  - **Lớp phủ tìm kiếm (`SearchOverlay`)**: mở từ ô pill trên desktop hoặc nút kính lúp trên mobile trong `SiteHeader`; nền đen `#000000` toàn màn hình qua React Portal, khóa cuộn nền, tự động focus ô nhập lớn, đóng bằng `Escape` hoặc nút đóng và trả focus về nút vừa bấm; giữ focus trap bằng `Tab` và hỗ trợ điều hướng danh sách gợi ý bằng phím `ArrowDown` / `ArrowUp` / `Enter`.
  - **Gợi ý tức thì (`GET /api/search/suggest?q=`)**: debounce `250ms` khi gõ từ 2 ký tự trở lên, tối đa 6 gợi ý, chỉ đọc và chỉ trả các trường công khai (`title`, `type`, `typeLabel`, `href`), giới hạn tần suất theo IP (HTTP `429`), không lộ bản nháp hay câu chuyện chưa đồng ý.
  - **Trang `/search/`**: đầu trang tối `data-theme="dark"` kèm ô nhập từ khóa (cắt khoảng trắng, tối đa 100 ký tự; từ khóa rỗng không truy vấn kho nội dung mà gợi ý từ khóa phổ biến lấy động từ nhóm khóa học CMS); thân trang nền sáng `#E9E9E9` có thanh tab lọc 5 nhóm (`Tất cả`, `Khóa học`, `Bài viết`, `Dự án`, `Câu chuyện`) kèm số lượng dùng `?type=`, lưới thẻ `<ListingCard>`, phân trang `?page=` giữ `q` và `type`, trạng thái rỗng kèm nút về `/courses/`; gắn `noindex, nofollow` (cả meta và `X-Robots-Tag`) và không đưa vào `/sitemap.xml`.
- **Chân trang đen (`SiteFooter`)**: nền `#000000`, viền trên `rgba(255,255,255,0.14)`, chữ `#A3A3A3`, tiêu đề cột chữ trắng, link hover chữ trắng; giữ đủ khối thương hiệu + ĐKKD thu gọn mobile, các cột hỗ trợ động, khối Liên hệ (`0919 789 683`, email, Zalo, kèm 2 link trực tiếp **Liên hệ** `/contact/` và **Khiếu nại** `/contact/?type=complaint`), bản đồ Google Maps (`200px`, chỉ render khi URL hợp lệ `https://www.google.com/maps/embed?pb=...`), mạng xã hội màu, logo **Đã thông báo Bộ Công Thương** (`moitNoticeUrl` HTTPS hợp lệ, mở tab mới `rel="noopener noreferrer"`) và dòng `©`.
- **Nút liên hệ nổi (`FloatingContacts`)**: 2 nút tròn nền trắng cố định góc phải dưới gồm **Messenger** (`messengerUrl` từ `https://m.me/...` hoặc `https://www.messenger.com/...`, tự ẩn khi trống) và **Zalo** (`zaloUrl`). Bỏ nút gọi điện và Facebook nổi.
- **Trang 404 `"Signal Lost"` & chuyển trang kiểu bay (UI-08 — `src/app/(site)/not-found.tsx`, `FlightViewTransition`)**:
  - **Trang 404 (`not-found.tsx`)**: nền tối (`data-theme="dark"`), giữ nguyên đầu trang và chân trang dùng chung, trả đúng HTTP `404` và `noindex, nofollow`; nền màn hình FPV mất tín hiệu có nhiễu tĩnh + đường quét mảnh bằng CSS thuần (tắt chuyển động khi `prefers-reduced-motion: reduce`), khung góc OSD trang trí (`aria-hidden="true"`), nhãn HUD `"SIGNAL LOST · RTH"`, mã lỗi `404` bằng `JetBrains Mono`, tiêu đề `"Mất tín hiệu"` bằng `Chakra Petch`, mô tả ngắn tiếng Việt, nút chính `"Về điểm xuất phát"` (`/`), nút phụ `"Xem khóa học"` (`/courses/`) và ô tìm kiếm dẫn tới `/search/` đạt chuẩn tương phản WCAG AA.
  - **Chuyển trang kiểu bay (`FlightViewTransition`)**: dùng View Transitions API (`document.startViewTransition`) không thêm thư viện ngoài cho điều hướng nội bộ giữa các trang công khai trên máy tính (`≥ 768px`), hiệu ứng lướt nhẹ + mờ ngắn `260ms` (`≤ 350ms`), neo cố định đầu trang (`bay-site-header`) và gắn `pointer-events: none` lên các lớp pseudo-element để không chặn tương tác; tắt hoàn toàn trên mobile (`< 768px`), khi `prefers-reduced-motion: reduce` và tự rơi về điều hướng thường trên trình duyệt không hỗ trợ.

## Giao diện quản trị Payload Admin (UI-07)
- Dùng chung bộ token màu **BAY Return Home** (`src/lib/design-tokens.ts`) ánh xạ sang biến CSS của Payload (`--theme-bg`, `--theme-text`, `--theme-elevation-*`, `--theme-success-*`, `--theme-warning-*`, `--theme-error-*`, `--accessibility-outline`) trong `src/app/(payload)/custom.scss`, hỗ trợ đầy đủ cả chế độ **Sáng** (`#E9E9E9` / `#FFFFFF`, chữ `#111111`, chữ phụ `#525252`) và **Tối** (`#000000` / `#111111`, chữ `#FFFFFF`, chữ phụ `#A3A3A3`).
- Thanh điều hướng trái giữ nền đen `#000000` ở cả hai chế độ; giữ nguyên logo quản trị hiện tại.
- Nút chính và mục menu đang chọn luôn dùng nền cam `#FF4800` (hover `#E04000`) với chữ **đen `#000000`** đạt chuẩn tương phản WCAG AA (tuyệt đối không dùng chữ trắng trên cam).
- Focus ring bàn phím (`:focus-visible`) đạt WCAG AA trên cả nền sáng (`#E04000`) và nền tối (`#FF4800`), chuyển sang `#111111`/`#FFFFFF` trên nút cam để luôn thấy rõ.
- Mọi màn hình tự viết trong quản trị (Bảng điều khiển, Danh sách phiếu đăng ký, Tạo phiếu thủ công, Trang chủ, Menu điều hướng, Cài đặt hệ thống) đọc token CSS thay vì hard-code màu; badge trạng thái giữ đúng màu ngữ nghĩa (thành công/cảnh báo/lỗi) đạt tương phản AA ở cả hai chế độ.

## Quy tắc UI & truy cập
- Mobile trước: kiểm thử chuẩn tại `375px` / `390px`, `768px`, `1280px` và `1440px`, không tràn ngang, vùng bấm tối thiểu `44×44px`.
- `prefers-reduced-motion: reduce`: tắt mọi hiệu ứng chuyển động header, menu và nút nổi.
- Hero / Showreel: ảnh poster tải trước, video nhúng không tự phát trên mạng chậm (`BR-VID-02`).
- Ảnh luôn có `alt`. Biểu tượng kèm nhãn chữ hoặc `aria-label`.
