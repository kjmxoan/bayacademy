export type SlotContentType =
  | 'courses'
  | 'classes'
  | 'posts'
  | 'projects'
  | 'student-stories'
  | 'services'
  | 'testimonials'
  | 'people'
  | 'pages'
  | 'products'

export interface DefaultSlotDefinition {
  key: string
  label: string
  enabled: boolean
  mode: 'manual' | 'auto' | 'mixed'
  allowedTypes: SlotContentType[]
  limit: number
  emptyBehavior: 'hide'
  title: string
  subtitle?: string
  displayOrder?: number
  campaignConfig?: {
    eyebrow?: string
    secondaryCtaLabel?: string
    secondaryCtaHref?: string
    footnote?: string
  }
  autoRule?: {
    sourceType: SlotContentType
    statusFilter?: 'published' | 'upcoming_classes' | 'featured_video'
    sortBy?: 'newest' | 'startDateAsc' | 'titleAsc'
  }
}

export const DEFAULT_SLOT_DEFINITIONS: readonly DefaultSlotDefinition[] = [
  {
    key: 'home.hero',
    label: 'Trang chủ — Hero chính',
    enabled: true,
    mode: 'manual',
    allowedTypes: ['courses', 'projects', 'pages'],
    limit: 1,
    emptyBehavior: 'hide',
    title: 'Đào tạo bay UAV, Flycam, FPV & Dù lượn bài bản',
    subtitle: 'Lộ trình từ mô phỏng đến sân bay thực hành chuẩn an toàn cùng phi công thực chiến.',
    displayOrder: 1,
  },
  {
    key: 'home.showreel',
    label: 'Trang chủ — Video nền Showreel',
    enabled: true,
    mode: 'manual',
    allowedTypes: ['projects', 'courses'],
    limit: 1,
    emptyBehavior: 'hide',
    title: 'Showreel BAY Academy',
    displayOrder: 2,
  },
  {
    key: 'home.campaign',
    label: 'Trang chủ — Tuyển sinh chứng chỉ',
    enabled: false,
    mode: 'manual',
    allowedTypes: ['courses'],
    limit: 2,
    emptyBehavior: 'hide',
    title: 'Chứng chỉ điều khiển UAV',
    displayOrder: 3,
    campaignConfig: {
      eyebrow: 'Đang tuyển sinh',
      secondaryCtaLabel: 'So sánh các hạng',
      secondaryCtaHref: '/courses/?linh-vuc=chung-chi-uav',
      footnote: 'Sát hạch theo quy định hiện hành, chứng chỉ do đơn vị có thẩm quyền cấp.',
    },
  },
  {
    key: 'home.hot_trend',
    label: 'Trang chủ — Đang được quan tâm (Hot Trend)',
    enabled: true,
    mode: 'mixed',
    allowedTypes: ['courses', 'projects', 'posts', 'products'],
    limit: 6,
    emptyBehavior: 'hide',
    title: 'Đang được quan tâm',
    subtitle: 'Các khóa học, dự án và chủ đề nổi bật nhất thời gian gần đây.',
    displayOrder: 4,
    autoRule: {
      sourceType: 'courses',
      statusFilter: 'published',
      sortBy: 'newest',
    },
  },
  {
    key: 'home.courses',
    label: 'Trang chủ — Bạn muốn học gì',
    enabled: true,
    mode: 'mixed',
    allowedTypes: ['courses'],
    limit: 8,
    emptyBehavior: 'hide',
    title: 'Chương trình đào tạo',
    subtitle: 'Chọn lộ trình phù hợp mục tiêu cá nhân hoặc dự án thương mại của bạn.',
    displayOrder: 5,
    autoRule: {
      sourceType: 'courses',
      statusFilter: 'published',
      sortBy: 'newest',
    },
  },
  {
    key: 'home.explore',
    label: 'Trang chủ — Khám phá',
    enabled: false,
    mode: 'manual',
    allowedTypes: ['courses', 'projects', 'posts', 'pages'],
    limit: 4,
    emptyBehavior: 'hide',
    title: 'Khám phá thế giới UAV cùng BAY',
    displayOrder: 6,
  },
  {
    key: 'home.schedule',
    label: 'Trang chủ — Lịch khai giảng sắp tới',
    enabled: true,
    mode: 'auto',
    allowedTypes: ['classes'],
    limit: 6,
    emptyBehavior: 'hide',
    title: 'Lịch khai giảng sắp tới',
    subtitle: 'Cập nhật tự động các đợt học sắp khai giảng và tình trạng chỗ ngồi thực tế.',
    displayOrder: 7,
    autoRule: {
      sourceType: 'classes',
      statusFilter: 'upcoming_classes',
      sortBy: 'startDateAsc',
    },
  },
  {
    key: 'home.projects',
    label: 'Trang chủ — Dự án thực tế',
    enabled: true,
    mode: 'mixed',
    allowedTypes: ['projects'],
    limit: 3,
    emptyBehavior: 'hide',
    title: 'Dự án thực tế BAY đã triển khai',
    subtitle: 'Video và hình ảnh từ các dự án cinematic, sự kiện, khảo sát và nông nghiệp.',
    displayOrder: 8,
    autoRule: {
      sourceType: 'projects',
      statusFilter: 'published',
      sortBy: 'newest',
    },
  },
  {
    key: 'home.student_stories',
    label: 'Trang chủ — Câu chuyện học viên',
    enabled: true,
    mode: 'mixed',
    allowedTypes: ['student-stories'],
    limit: 4,
    emptyBehavior: 'hide',
    title: 'Học viên làm được gì sau khóa học',
    subtitle: 'Hành trình từ người mới đến nhận job bay thực tế của cựu học viên BAY Academy.',
    displayOrder: 9,
    autoRule: {
      sourceType: 'student-stories',
      statusFilter: 'published',
      sortBy: 'newest',
    },
  },
  {
    key: 'home.proof',
    label: 'Trang chủ — Bay thật. Người thật.',
    enabled: false,
    mode: 'manual',
    allowedTypes: ['student-stories', 'people'],
    limit: 2,
    emptyBehavior: 'hide',
    title: 'Bay thật. Người thật.',
    displayOrder: 10,
  },
  {
    key: 'home.why_bay',
    label: 'Trang chủ — Vì sao chọn BAY',
    enabled: true,
    mode: 'manual',
    allowedTypes: ['people', 'pages', 'services'],
    limit: 4,
    emptyBehavior: 'hide',
    title: 'Học để bay thật, không chỉ để có chứng chỉ',
    displayOrder: 11,
  },
  {
    key: 'home.community',
    label: 'Trang chủ — Cộng đồng & Kiến thức bay',
    enabled: true,
    mode: 'mixed',
    allowedTypes: ['testimonials', 'posts'],
    limit: 6,
    emptyBehavior: 'hide',
    title: 'Cộng đồng BAY Academy',
    displayOrder: 12,
    autoRule: {
      sourceType: 'posts',
      statusFilter: 'published',
      sortBy: 'newest',
    },
  },
  {
    key: 'home.store',
    label: 'Trang chủ — BAY Store',
    enabled: true,
    mode: 'manual',
    allowedTypes: ['products'],
    limit: 4,
    emptyBehavior: 'hide',
    title: 'BAY Store — Thiết bị bay chính hãng',
    displayOrder: 13,
  },
  {
    key: 'course.testimonials',
    label: 'Trang khóa học — Cảm nhận học viên',
    enabled: true,
    mode: 'mixed',
    allowedTypes: ['testimonials'],
    limit: 6,
    emptyBehavior: 'hide',
    title: 'Học viên nói gì về khóa học này',
    autoRule: {
      sourceType: 'testimonials',
      statusFilter: 'published',
      sortBy: 'newest',
    },
  },
  {
    key: 'course.stories',
    label: 'Trang khóa học — Câu chuyện học viên theo khóa',
    enabled: true,
    mode: 'mixed',
    allowedTypes: ['student-stories'],
    limit: 4,
    emptyBehavior: 'hide',
    title: 'Học viên khóa này đang làm gì',
    autoRule: {
      sourceType: 'student-stories',
      statusFilter: 'published',
      sortBy: 'newest',
    },
  },
]

export const DEFAULT_SLOT_KEYS = DEFAULT_SLOT_DEFINITIONS.map((slot) => slot.key)
