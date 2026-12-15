export interface StarterContentCounts {
  media: number
  locations: number
  people: number
  vocabularies: number
  terms: number
  courses: number
  classes: number
  projects: number
  studentStories: number
  posts: number
  pages: number
  slots: number
  placementItems: number
  siteSettings: number
  navigation: number
}

export interface StarterContentExistingCounts {
  courses: number
  classes: number
  people: number
}

export interface StarterContentCountDescriptor {
  key: keyof StarterContentCounts
  label: string
  note: string
}

export const STARTER_CONTENT_COUNT_DESCRIPTORS: readonly StarterContentCountDescriptor[] = [
  {
    key: 'media',
    label: 'Ảnh mẫu (Thư viện media)',
    note: 'Sinh từ buffer PNG lưu vào thư mục media',
  },
  { key: 'locations', label: 'Địa điểm học', note: 'Hà Nội, TP.HCM, Đà Nẵng (nhãn [Mẫu])' },
  { key: 'people', label: 'Giảng viên', note: 'Hồ sơ giảng viên mẫu đã xuất bản (nhãn [Mẫu])' },
  { key: 'vocabularies', label: 'Bộ danh mục', note: 'Lĩnh vực và Loại job' },
  { key: 'terms', label: 'Nhóm phân loại (Terms)', note: 'Cây danh mục khóa học và dự án' },
  { key: 'courses', label: 'Khóa học', note: '8 khóa UAV, Flycam, FPV, Dù lượn (nhãn [Mẫu])' },
  {
    key: 'classes',
    label: 'Lớp khai giảng',
    note: '5 lớp có ngày khai giảng ở tương lai (nhãn [Mẫu])',
  },
  { key: 'projects', label: 'Dự án thực tế', note: '3 dự án mẫu có video minh họa' },
  {
    key: 'studentStories',
    label: 'Câu chuyện học viên',
    note: '2 câu chuyện mẫu có xác nhận đồng ý',
  },
  { key: 'posts', label: 'Bài viết / Cộng đồng', note: '3 bài viết kiến thức bay mẫu' },
  {
    key: 'pages',
    label: 'Trang tĩnh',
    note: '4 điểm giá trị Vì sao chọn BAY + Chính sách bảo mật',
  },
  {
    key: 'slots',
    label: 'Vị trí hiển thị (Slots)',
    note: '12 vị trí mặc định trên trang chủ & trang khóa',
  },
  {
    key: 'placementItems',
    label: 'Mục hiển thị trang chủ',
    note: 'Hero, Showreel, Hot Trend, Vì sao chọn BAY',
  },
  {
    key: 'siteSettings',
    label: 'Cài đặt hệ thống',
    note: 'Tên web, SEO mặc định, liên hệ & dải số liệu uy tín',
  },
  {
    key: 'navigation',
    label: 'Menu điều hướng',
    note: 'Menu đầu trang & chân trang kèm Chính sách bảo mật',
  },
]

export const STARTER_CONTENT_EXCLUDED_ITEMS: readonly string[] = [
  'Tài khoản người dùng (users) — giữ nguyên toàn bộ tài khoản quản trị hiện có',
  'Phiếu đăng ký học (registrations) — không tạo dữ liệu khách hàng thử nghiệm',
  'Nhật ký chăm sóc phiếu (registration-activities)',
  'Khoản thu học phí (payments)',
]

export interface StarterContentLastRunSummary {
  id: number
  actorName: string
  atUtc: string
  atVn: string
  totalCreated: number
  summary: string
}

export interface StarterContentPageState {
  isEmpty: boolean
  existingCounts: StarterContentExistingCounts
  previewCounts: StarterContentCounts
  totalPreviewCount: number
  lastRun: StarterContentLastRunSummary | null
}

export interface StarterContentDryRunResponse {
  ok: true
  dryRun: true
  plannedCounts: StarterContentCounts
  totalPlanned: number
  message: string
}

export interface StarterContentExecuteResponse {
  ok: true
  dryRun: false
  createdCounts: StarterContentCounts
  totalCreated: number
  auditLogId: number | null
  actorName: string
  executedAtUtc: string
  executedAtVn: string
  message: string
}

export type StarterContentRunResponse = StarterContentDryRunResponse | StarterContentExecuteResponse
