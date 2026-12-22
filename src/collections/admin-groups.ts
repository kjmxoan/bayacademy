import { hasAnyRole, isAdminUser } from '@/access'

/**
 * UX-06: Admin menu & dashboard groups ordered by daily operational frequency.
 */
export const ADMIN_GROUPS = {
  ENROLLMENT: 'Tuyển sinh',
  STUDENTS: 'Học viên & Đăng ký',
  COURSES_CLASSES: 'Khóa học & Lớp',
  WEBSITE_CONTENT: 'Nội dung website',
  SETTINGS: 'Cài đặt',
  ADVANCED: 'Nâng cao',
} as const

export type AdminGroup = (typeof ADMIN_GROUPS)[keyof typeof ADMIN_GROUPS]

export const ADMIN_GROUP_LIST: readonly AdminGroup[] = [
  ADMIN_GROUPS.ENROLLMENT,
  ADMIN_GROUPS.STUDENTS,
  ADMIN_GROUPS.COURSES_CLASSES,
  ADMIN_GROUPS.WEBSITE_CONTENT,
  ADMIN_GROUPS.SETTINGS,
  ADMIN_GROUPS.ADVANCED,
]

export const DEFAULT_COLLAPSED_ADMIN_GROUPS: ReadonlySet<AdminGroup> = new Set([
  ADMIN_GROUPS.ADVANCED,
])

/**
 * UI-only visibility helpers for `admin.hidden`.
 * Never alters server-side `access` control.
 */
export function hideUnlessAdmin({ user }: { user?: unknown }): boolean {
  return !isAdminUser(user)
}

export function hideUnlessEditorOrAdmin({ user }: { user?: unknown }): boolean {
  return !hasAnyRole(user, ['admin', 'editor'])
}

export function hideUnlessConsultantOrAdmin({ user }: { user?: unknown }): boolean {
  return !hasAnyRole(user, ['admin', 'consultant'])
}

/**
 * Plain-Vietnamese 1-line descriptions shown on Dashboard entity cards.
 */
export const ADMIN_ENTITY_DESCRIPTIONS: Record<string, string> = {
  registrations: 'Theo dõi phiếu đăng ký mới, gọi tư vấn, giữ chỗ và xác nhận học phí.',
  students: 'Quản lý tài khoản học viên đăng ký trên website và trạng thái xác thực email.',
  'contact-requests': 'Tiếp nhận và theo dõi xử lý yêu cầu liên hệ và khiếu nại gửi từ website.',
  payments: 'Lịch sử các khoản chuyển khoản và thu tiền mặt của học viên.',
  courses: 'Thông tin chương trình đào tạo, học phí tham khảo và lộ trình học.',
  classes: 'Lịch khai giảng từng đợt, sĩ số còn trống và học phí thực tế.',
  locations: 'Danh sách cơ sở đào tạo và sân bay thực hành của học viện.',
  people: 'Hồ sơ giảng viên, phi công hướng dẫn và đội ngũ chuyên gia.',
  posts: 'Tin tức, hướng dẫn kỹ thuật bay và chia sẻ từ cộng đồng.',
  projects: 'Các dự án quay chụp, khảo sát và bay thực tế đã triển khai.',
  'student-stories': 'Bài dài, có trang riêng.',
  testimonials: '1–2 câu cảm nhận, hiện trong khối trên trang chủ/khóa học.',
  services: 'Dịch vụ xin giấy phép bay, cung cấp phi công và tư vấn thiết bị.',
  pages: 'Trang giới thiệu, chính sách bảo mật, điều khoản và các trang độc lập.',
  media: 'Kho ảnh bìa, ảnh khóa học, ảnh dự án và logo thương hiệu.',
  'background-videos': 'Video ngắn không tiếng dùng làm nền chuyển động cho đầu trang chủ.',
  'site-settings': 'Logo, hotline, Zalo, tài khoản nhận học phí và ngưỡng nhắc việc.',
  navigation: 'Sắp xếp thanh menu đầu trang và các cột liên kết ở chân trang.',
  vocabularies: 'Nhóm phân loại lớn như Lĩnh vực đào tạo hay Loại dự án.',
  terms: 'Danh mục chi tiết bên trong từng bộ phân loại.',
  slots: 'Khối trang chủ sửa ở màn Trang chủ. Ở đây chỉ dùng cho khối trang khóa học.',
  'placement-items': 'Khối trang chủ sửa ở màn Trang chủ. Ở đây chỉ dùng cho khối trang khóa học.',
  redirects: 'Tự động chuyển khách từ đường dẫn cũ sang đường dẫn mới.',
  'registration-activities': 'Lịch sử cuộc gọi, ghi chú và các lần đổi trạng thái phiếu.',
  'system-audit-logs': 'Lịch sử các thao tác quản trị hệ thống quan trọng.',
  'privacy-audit-logs': 'Nhật ký tra cứu, xuất và ẩn danh dữ liệu cá nhân học viên.',
  users: 'Quản lý tài khoản và phân quyền Quản trị, Tư vấn, Biên tập.',
}

export type AdminCustomNavRole = 'admin' | 'editor' | 'consultant'

export interface AdminCustomNavItem {
  id: string
  label: string
  description: string
  href: string
  group: AdminGroup
  testId: string
  icon: 'homepage' | 'stats' | 'starter' | 'system' | 'privacy'
  allowedRoles: readonly AdminCustomNavRole[]
  position?: 'start' | 'end'
  adminOnly?: boolean
}

export function isStarterContentMenuEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.SHOW_STARTER_CONTENT === 'true'
}

export function isCustomNavItemVisibleForUser(
  item: AdminCustomNavItem,
  user: unknown,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (item.id === 'admin-starter-content' && !isStarterContentMenuEnabled(env)) {
    return false
  }
  return hasAnyRole(user, [...item.allowedRoles])
}

export const ADMIN_CUSTOM_NAV_ITEMS: readonly AdminCustomNavItem[] = [
  {
    id: 'admin-homepage-editor',
    label: 'Trang chủ',
    description: 'Sắp xếp, bật/tắt các khối hiển thị và gắn ảnh hoặc video nền cho trang chủ.',
    href: '/admin/trang-chu',
    group: ADMIN_GROUPS.WEBSITE_CONTENT,
    testId: 'nav-homepage-editor-link',
    icon: 'homepage',
    allowedRoles: ['admin', 'editor'],
    position: 'start',
  },
  {
    id: 'admin-stats',
    label: 'Thống kê tuyển sinh',
    description: 'Báo cáo số phiếu, tỉ lệ chuyển đổi, doanh thu và hiệu quả tư vấn.',
    href: '/admin/thong-ke',
    group: ADMIN_GROUPS.ENROLLMENT,
    testId: 'nav-stats-link',
    icon: 'stats',
    allowedRoles: ['admin'],
    adminOnly: true,
  },
  {
    id: 'admin-starter-content',
    label: 'Nạp nội dung khởi tạo',
    description: 'Tạo bộ khóa học, lớp và trang mẫu khi mới dựng website trống.',
    href: '/admin/noi-dung-khoi-tao',
    group: ADMIN_GROUPS.ADVANCED,
    testId: 'nav-starter-content-link',
    icon: 'starter',
    allowedRoles: ['admin'],
    adminOnly: true,
  },
  {
    id: 'admin-system-status',
    label: 'Tích hợp & Tình trạng',
    description: 'Theo dõi máy chủ, sao lưu, thông báo Telegram và kiểm tra ra mắt.',
    href: '/admin/tinh-trang-he-thong',
    group: ADMIN_GROUPS.ADVANCED,
    testId: 'nav-system-status-link',
    icon: 'system',
    allowedRoles: ['admin'],
    adminOnly: true,
  },
  {
    id: 'admin-privacy-requests',
    label: 'Yêu cầu dữ liệu cá nhân',
    description: 'Tra cứu, trích xuất hoặc ẩn danh thông tin theo số điện thoại khách.',
    href: '/admin/du-lieu-ca-nhan',
    group: ADMIN_GROUPS.ADVANCED,
    testId: 'nav-privacy-requests-link',
    icon: 'privacy',
    allowedRoles: ['admin'],
    adminOnly: true,
  },
]
