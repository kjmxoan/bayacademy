import type { Payload, Where } from 'payload'

import { hasAnyRole, isAdminUser, isConsultantUser } from '@/access'
import { formatAdminVnDate } from '@/lib/admin-format'
import {
  buildClassPhaseWhere,
  CLASS_PUBLISHED_STATUS_WHERE,
  computeVnDayBoundsUtc,
} from '@/lib/class-phase-where'
import { loadUncompletedFinishedClassIdsForUser } from '@/lib/class-progress'
import {
  collectLaunchReadinessInput,
  evaluateLaunchReadiness,
  type LaunchReadinessSummary,
  type SiteSettingsStatusSubset,
} from '@/lib/system-status'
import { getVnDateParts, VN_UTC_OFFSET_HOURS } from '@/lib/time'

const DAY_MS = 24 * 60 * 60 * 1000
export const UPCOMING_CLASSES_WINDOW_DAYS = 14

export interface AdminQuickAction {
  id: 'new_registrations' | 'create_course' | 'create_class' | 'create_post' | 'edit_contact'
  label: string
  href: string
  primary?: boolean
}

export interface UpcomingClassPreview {
  id: number
  name: string
  startDateLabel: string
  locationName: string | null
  capacity: number
}

export interface AdminTodayTasksData {
  canViewRegistrations: boolean
  newUncalledCount: number
  overdueCount: number
  upcomingClassesCount: number
  upcomingClasses: UpcomingClassPreview[]
  ongoingClassesCount: number
  ongoingClasses: Array<{ id: number; name: string }>
  uncompletedFinishedClassesCount: number
}

export interface GettingStartedChecklistItem {
  id: string
  title: string
  description: string
  done: boolean
  href: string
  actionLabel: string
}

export interface GettingStartedData {
  completedCount: number
  totalCount: number
  items: GettingStartedChecklistItem[]
}

function startOfVnDayUtcMs(date: Date): number {
  const { year, month, day } = getVnDateParts(date)
  return Date.UTC(year, month - 1, day, -VN_UTC_OFFSET_HOURS, 0, 0, 0)
}

/**
 * Pure helper: computes exact UTC window bounds for classes starting within the next N Vietnam days
 * (inclusive of today in `Asia/Ho_Chi_Minh`).
 */
export function computeUpcomingClassWindow(
  now: Date,
  windowDays: number = UPCOMING_CLASSES_WINDOW_DAYS,
): { fromIso: string; toIso: string } {
  const safeDays = Math.max(1, Math.trunc(windowDays))
  const startMs = startOfVnDayUtcMs(now)
  const endMs = startMs + (safeDays + 1) * DAY_MS
  return {
    fromIso: new Date(startMs).toISOString(),
    toIso: new Date(endMs).toISOString(),
  }
}

/**
 * Pure helper: builds the SQL-NULL-safe Payload `Where` clause for Dashboard
 * "Lớp sắp khai giảng (14 ngày tới)". Aligns with `resolvePublishStatus`:
 * classes with `_status = 'published'` and `publishStatus` either `'published'` or `NULL`
 * are included, while `draft`, `hidden`, and `cancelled` are excluded.
 */
export function buildUpcomingClassesWhere(
  now: Date,
  windowDays: number = UPCOMING_CLASSES_WINDOW_DAYS,
): Where {
  const { fromIso, toIso } = computeUpcomingClassWindow(now, windowDays)
  return {
    and: [
      { _status: { equals: 'published' } },
      CLASS_PUBLISHED_STATUS_WHERE,
      { startDate: { greater_than_equal: fromIso } },
      { startDate: { less_than: toIso } },
    ],
  }
}

/**
 * Pure helper: returns quick action links tailored to the signed-in user's role.
 */
export function buildQuickActionsForUser(user: unknown): AdminQuickAction[] {
  const isAdmin = isAdminUser(user)
  const canEnroll = hasAnyRole(user, ['admin', 'consultant'])
  const canEditContent = hasAnyRole(user, ['admin', 'editor'])

  const actions: AdminQuickAction[] = []

  if (canEnroll) {
    actions.push({
      id: 'new_registrations',
      label: 'Xem phiếu mới',
      href: '/admin/collections/registrations?status=NEW',
      primary: true,
    })
  }

  if (canEditContent) {
    actions.push(
      {
        id: 'create_course',
        label: 'Thêm khóa học',
        href: '/admin/collections/courses/create',
        primary: !canEnroll,
      },
      {
        id: 'create_class',
        label: 'Thêm lớp học',
        href: '/admin/collections/classes/create',
      },
      {
        id: 'create_post',
        label: 'Viết bài',
        href: '/admin/collections/posts/create',
      },
    )
  }

  if (isAdmin) {
    actions.push({
      id: 'edit_contact',
      label: 'Sửa thông tin liên hệ',
      href: '/admin/globals/site-settings',
    })
  }

  return actions
}

/**
 * Pure helper: turns Launch Readiness + brand logo check into plain-Vietnamese onboarding steps.
 */
export function buildGettingStartedChecklist(params: {
  launchReadiness: LaunchReadinessSummary
  hasLogo: boolean
}): GettingStartedData {
  const { launchReadiness, hasLogo } = params
  const byId = new Map(launchReadiness.items.map((item) => [item.id, item]))

  const ogFavicon = byId.get('og_and_favicon')
  const siteSettings = byId.get('site_settings_ready')
  const sampleData = byId.get('sample_data')
  const legalPages = byId.get('legal_pages')
  const adminAccounts = byId.get('admin_accounts')
  const siteEnv = byId.get('site_env')

  const brandingDone = hasLogo && ogFavicon?.status === 'ok'
  const brandingDesc = !hasLogo
    ? 'Tải lên logo thương hiệu, biểu tượng trang và ảnh khi chia sẻ lên mạng xã hội.'
    : ogFavicon?.status === 'ok'
      ? 'Đã cấu hình đầy đủ logo, biểu tượng trang và ảnh chia sẻ mạng xã hội.'
      : 'Đã có logo; hãy bổ sung thêm ảnh khi chia sẻ lên mạng xã hội và biểu tượng trang.'

  const items: GettingStartedChecklistItem[] = [
    {
      id: 'branding',
      title: 'Thay logo & ảnh chia sẻ website',
      description: brandingDesc,
      done: brandingDone,
      href: '/admin/globals/site-settings',
      actionLabel: 'Mở Cài đặt hệ thống',
    },
    {
      id: 'contact_and_bank',
      title: 'Cập nhật hotline, Zalo & tài khoản nhận học phí',
      description:
        siteSettings?.status === 'ok'
          ? 'Đã điền đầy đủ thông tin liên hệ và tài khoản chuyển khoản.'
          : (siteSettings?.summary ?? 'Điền hotline, email, Zalo và số tài khoản chuyển khoản.'),
      done: siteSettings?.status === 'ok',
      href: '/admin/globals/site-settings',
      actionLabel: 'Cập nhật liên hệ',
    },
    {
      id: 'replace_sample_data',
      title: 'Thay dữ liệu [Mẫu] bằng nội dung thật',
      description:
        sampleData?.status === 'ok'
          ? 'Không còn khóa học, giảng viên hay phiếu đăng ký mẫu.'
          : (sampleData?.summary ?? 'Chỉnh sửa hoặc xóa các mục có nhãn [Mẫu] trước khi ra mắt.'),
      done: sampleData?.status === 'ok',
      href: '/admin/collections/courses',
      actionLabel: 'Rà soát khóa học',
    },
    {
      id: 'legal_pages',
      title: 'Hoàn thiện Chính sách bảo mật & Điều khoản',
      description:
        legalPages?.status === 'ok'
          ? 'Cả hai trang pháp lý đã được xuất bản đầy đủ.'
          : (legalPages?.summary ?? 'Xuất bản đủ Chính sách bảo mật và Điều khoản sử dụng.'),
      done: legalPages?.status === 'ok',
      href: '/admin/collections/pages',
      actionLabel: 'Mở Trang tĩnh',
    },
    {
      id: 'backup_admin',
      title: 'Tạo tài khoản Quản trị viên dự phòng',
      description:
        adminAccounts?.status === 'ok'
          ? (adminAccounts.summary ?? 'Đã có từ 2 tài khoản Quản trị viên trở lên.')
          : 'Nên tạo ít nhất 2 tài khoản Quản trị viên để dự phòng khi cần.',
      done: adminAccounts?.status === 'ok',
      href: '/admin/collections/users',
      actionLabel: 'Quản lý người dùng',
    },
    {
      id: 'launch_check',
      title: 'Kiểm tra tình trạng máy chủ & sao lưu trước ra mắt',
      description:
        siteEnv?.status === 'ok'
          ? 'Website đang ở chế độ công khai chính thức.'
          : 'Kiểm tra sao lưu, cảnh báo Telegram và bật chế độ công khai khi sẵn sàng ra mắt.',
      done: siteEnv?.status === 'ok',
      href: '/admin/tinh-trang-he-thong',
      actionLabel: 'Mở Tình trạng hệ thống',
    },
  ]

  const completedCount = items.filter((item) => item.done).length
  return {
    completedCount,
    totalCount: items.length,
    items,
  }
}

/**
 * Loads "Việc cần làm hôm nay" metrics for the top of Admin Dashboard.
 * Respects user permissions (`overrideAccess: false, user`).
 */
export async function loadAdminTodayTasks(
  payload: Payload,
  params: {
    user: unknown
    overdueCount: number
    now?: Date
  },
): Promise<AdminTodayTasksData> {
  const { user, overdueCount } = params
  const now = params.now ?? new Date()
  const canViewRegistrations = isAdminUser(user) || isConsultantUser(user)
  const bounds = computeVnDayBoundsUtc(now)
  const ongoingWhere = buildClassPhaseWhere('ongoing', bounds)
  const upcomingWhere = buildUpcomingClassesWhere(now, UPCOMING_CLASSES_WINDOW_DAYS)

  const [
    newRegCountRes,
    upcomingCountRes,
    upcomingDocsRes,
    ongoingCountRes,
    ongoingDocsRes,
    uncompletedFinishedClassIds,
  ] = await Promise.all([
    canViewRegistrations
      ? payload
          .count({
            collection: 'registrations',
            where: { status: { equals: 'NEW' } },
            user: user as never,
            overrideAccess: false,
          })
          .catch(() => ({ totalDocs: 0 }))
      : Promise.resolve({ totalDocs: 0 }),
    payload
      .count({
        collection: 'classes',
        where: upcomingWhere,
        user: user as never,
        overrideAccess: false,
      })
      .catch(() => ({ totalDocs: 0 })),
    payload
      .find({
        collection: 'classes',
        where: upcomingWhere,
        sort: 'startDate',
        limit: 3,
        depth: 1,
        user: user as never,
        overrideAccess: false,
      })
      .catch(() => ({ docs: [] })),
    payload
      .count({
        collection: 'classes',
        where: ongoingWhere,
        user: user as never,
        overrideAccess: false,
      })
      .catch(() => ({ totalDocs: 0 })),
    payload
      .find({
        collection: 'classes',
        where: ongoingWhere,
        sort: 'startDate',
        limit: 3,
        depth: 0,
        select: { name: true },
        user: user as never,
        overrideAccess: false,
      })
      .catch(() => ({ docs: [] })),
    canViewRegistrations
      ? loadUncompletedFinishedClassIdsForUser(payload, {
          user: user as never,
          now,
        }).catch(() => [])
      : Promise.resolve([]),
  ])

  const upcomingClasses: UpcomingClassPreview[] = upcomingDocsRes.docs.map((cls) => {
    const locObj =
      cls.location && typeof cls.location === 'object'
        ? (cls.location as { name?: string | null })
        : null
    return {
      id: cls.id,
      name: typeof cls.name === 'string' && cls.name.trim() ? cls.name.trim() : `Lớp #${cls.id}`,
      startDateLabel: formatAdminVnDate(cls.startDate),
      locationName: locObj?.name?.trim() || null,
      capacity: typeof cls.capacity === 'number' ? cls.capacity : 0,
    }
  })

  const ongoingClasses = ongoingDocsRes.docs.map((cls) => ({
    id: cls.id,
    name: typeof cls.name === 'string' && cls.name.trim() ? cls.name.trim() : `Lớp #${cls.id}`,
  }))

  return {
    canViewRegistrations,
    newUncalledCount: newRegCountRes.totalDocs,
    overdueCount: canViewRegistrations ? overdueCount : 0,
    upcomingClassesCount: upcomingCountRes.totalDocs,
    upcomingClasses,
    ongoingClassesCount: ongoingCountRes.totalDocs,
    ongoingClasses,
    uncompletedFinishedClassesCount: canViewRegistrations ? uncompletedFinishedClassIds.length : 0,
  }
}

/**
 * Admin-only loader for the "Bắt đầu sử dụng" checklist on `/admin`.
 */
export async function loadAdminGettingStarted(
  payload: Payload,
  user: unknown,
): Promise<GettingStartedData | null> {
  if (!isAdminUser(user)) {
    return null
  }

  let siteSettings: SiteSettingsStatusSubset | null = null
  try {
    const rawSettings = await payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })
    siteSettings = {
      seo: rawSettings.seo ?? null,
      contact: rawSettings.contact ?? null,
      bank: rawSettings.bank ?? null,
    }
  } catch {
    siteSettings = null
  }

  const readinessInput = await collectLaunchReadinessInput(payload, siteSettings)
  const launchReadiness = evaluateLaunchReadiness({
    env: process.env,
    siteSettings,
    input: readinessInput,
  })

  return buildGettingStartedChecklist({
    launchReadiness,
    hasLogo: Boolean(siteSettings?.seo?.logo),
  })
}
