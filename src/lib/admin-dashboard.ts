import type { Payload, Where } from 'payload'

import { hasAnyRole, isAdminUser, isConsultantUser } from '@/access'
import { formatAdminVnDate } from '@/lib/admin-format'
import { computeDailySeriesCounts } from '@/lib/admin-ui-helpers'
import {
  buildClassPhaseWhere,
  CLASS_PUBLISHED_STATUS_WHERE,
  computeVnDayBoundsUtc,
} from '@/lib/class-phase-where'
import { loadUncompletedFinishedClassIdsForUser } from '@/lib/class-progress'
import {
  computeAlertCutoffs,
  type DashboardAlertThresholds,
  DEFAULT_ALERT_HELD_DAYS,
  DEFAULT_ALERT_NEW_HOURS,
} from '@/lib/crm-dashboard'
import {
  collectLaunchReadinessInput,
  evaluateLaunchReadiness,
  type LaunchReadinessSummary,
  type SiteSettingsStatusSubset,
} from '@/lib/system-status'
import { getVnDateParts, toVnDateKey, VN_UTC_OFFSET_HOURS } from '@/lib/time'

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
  newRegistrationsSparkline: number[]
  overdueCount: number
  upcomingClassesCount: number
  upcomingClassesSparkline: number[]
  upcomingClasses: UpcomingClassPreview[]
  ongoingClassesCount: number
  ongoingClasses: Array<{ id: number; name: string }>
  uncompletedFinishedClassesCount: number
}

export interface DashboardTodayTicketItem {
  id: number
  code: string
  fullName: string
  statusLabel: string
  tone: 'orange' | 'danger' | 'warning' | 'info'
  createdAtLabel: string
  href: string
  callHref: string | null
}

export interface DashboardTodayTicketsData {
  totalCount: number
  items: DashboardTodayTicketItem[]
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

  const todayStartMs = startOfVnDayUtcMs(now)
  const sparklineRegStartMs = todayStartMs - 6 * DAY_MS
  const sparklineRegStartKey = toVnDateKey(new Date(sparklineRegStartMs))
  const sparklineRegFromIso = new Date(sparklineRegStartMs).toISOString()
  const sparklineRegToIso = new Date(todayStartMs + DAY_MS).toISOString()

  const sparklineClassStartKey = toVnDateKey(now)
  const sparklineClassWhere = buildUpcomingClassesWhere(now, 6)

  const [
    newRegCountRes,
    sparklineRegDocsRes,
    upcomingCountRes,
    upcomingDocsRes,
    sparklineClassDocsRes,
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
    canViewRegistrations
      ? payload
          .find({
            collection: 'registrations',
            where: {
              and: [
                { createdAt: { greater_than_equal: sparklineRegFromIso } },
                { createdAt: { less_than: sparklineRegToIso } },
              ],
            },
            limit: 500,
            depth: 0,
            pagination: false,
            select: { createdAt: true },
            user: user as never,
            overrideAccess: false,
          })
          .catch(() => ({ docs: [] }))
      : Promise.resolve({ docs: [] }),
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
      .find({
        collection: 'classes',
        where: sparklineClassWhere,
        limit: 200,
        depth: 0,
        pagination: false,
        select: { startDate: true },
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

  const newRegistrationsSparkline = computeDailySeriesCounts(
    sparklineRegDocsRes.docs
      .map((doc) => (typeof doc.createdAt === 'string' ? doc.createdAt : ''))
      .filter(Boolean),
    sparklineRegStartKey,
    7,
  )

  const upcomingClassesSparkline = computeDailySeriesCounts(
    sparklineClassDocsRes.docs
      .map((doc) => (typeof doc.startDate === 'string' ? doc.startDate : ''))
      .filter(Boolean),
    sparklineClassStartKey,
    7,
  )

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
    newRegistrationsSparkline,
    overdueCount: canViewRegistrations ? overdueCount : 0,
    upcomingClassesCount: upcomingCountRes.totalDocs,
    upcomingClassesSparkline,
    upcomingClasses,
    ongoingClassesCount: ongoingCountRes.totalDocs,
    ongoingClasses,
    uncompletedFinishedClassesCount: canViewRegistrations ? uncompletedFinishedClassIds.length : 0,
  }
}

/**
 * Counts NEW registrations visible to the current signed-in user (`overrideAccess: false`)
 * for the sidebar "Phiếu đăng ký" badge. Returns `null` for roles without CRM access.
 */
export async function loadAdminNewRegistrationCount(
  payload: Payload,
  user: unknown,
): Promise<number | null> {
  if (!user || typeof user !== 'object') {
    return null
  }
  if ('active' in user && (user as { active?: unknown }).active === false) {
    return null
  }
  if (!isAdminUser(user) && !isConsultantUser(user)) {
    return null
  }
  try {
    const res = await payload.count({
      collection: 'registrations',
      where: { status: { equals: 'NEW' } },
      user: user as never,
      overrideAccess: false,
    })
    return res.totalDocs
  } catch {
    return 0
  }
}

function buildSafeTelHref(rawPhone: unknown): string | null {
  if (typeof rawPhone !== 'string') {
    return null
  }
  const digits = rawPhone.replace(/[^\d+]/g, '').trim()
  if (!digits || digits.length < 8) {
    return null
  }
  return `tel:${digits}`
}

/**
 * UX-10: Loads up to 5 actionable NEW or overdue registrations for the Dashboard
 * "Phiếu cần xử lý hôm nay" card (strictly Admin & Consultant, `overrideAccess: false`).
 * Supplies a `tel:` href for "Gọi ngay" without exposing raw phone text in visible columns.
 */
export async function loadDashboardTodayTickets(
  payload: Payload,
  params: {
    user: unknown
    thresholds?: DashboardAlertThresholds
    now?: Date
    limit?: number
  },
): Promise<DashboardTodayTicketsData | null> {
  const { user } = params
  if (!user || typeof user !== 'object') {
    return null
  }
  if ('active' in user && (user as { active?: unknown }).active === false) {
    return null
  }
  if (!isAdminUser(user) && !isConsultantUser(user)) {
    return null
  }

  const now = params.now ?? new Date()
  const limit = Math.min(5, Math.max(1, Math.trunc(params.limit ?? 5)))
  const thresholds: DashboardAlertThresholds = params.thresholds ?? {
    alertNewHours: DEFAULT_ALERT_NEW_HOURS,
    alertHeldDays: DEFAULT_ALERT_HELD_DAYS,
  }
  const cutoffs = computeAlertCutoffs(now, thresholds)

  const where: Where = {
    or: [
      { status: { equals: 'NEW' } },
      {
        and: [
          { status: { equals: 'HELD' } },
          { heldAt: { exists: true } },
          { heldAt: { less_than: cutoffs.heldBeforeIso } },
        ],
      },
      {
        and: [
          { status: { not_in: ['COMPLETED', 'CANCELLED'] } },
          { nextFollowUpAt: { exists: true } },
          { nextFollowUpAt: { less_than: cutoffs.followUpBeforeIso } },
        ],
      },
      {
        and: [{ status: { equals: 'PAID' } }, { needsRefundOrTransfer: { equals: true } }],
      },
    ],
  }

  const [countRes, docsRes] = await Promise.all([
    payload
      .count({
        collection: 'registrations',
        where,
        user: user as never,
        overrideAccess: false,
      })
      .catch(() => ({ totalDocs: 0 })),
    payload
      .find({
        collection: 'registrations',
        where,
        sort: 'createdAt',
        limit,
        depth: 0,
        select: {
          code: true,
          fullName: true,
          phone: true,
          status: true,
          createdAt: true,
          heldAt: true,
          nextFollowUpAt: true,
          needsRefundOrTransfer: true,
        },
        user: user as never,
        overrideAccess: false,
      })
      .catch(() => ({ docs: [] })),
  ])

  const items: DashboardTodayTicketItem[] = docsRes.docs.map((doc) => {
    let statusLabel = 'Mới (Chưa gọi)'
    let tone: DashboardTodayTicketItem['tone'] = 'orange'

    if (doc.status === 'NEW') {
      const isUncalledOverdue =
        typeof doc.createdAt === 'string' && doc.createdAt < cutoffs.uncalledBeforeIso
      statusLabel = isUncalledOverdue ? 'Mới · Quá hạn gọi' : 'Mới (Chưa gọi)'
      tone = isUncalledOverdue ? 'danger' : 'orange'
    } else if (doc.status === 'PAID' && doc.needsRefundOrTransfer) {
      statusLabel = 'Cần hoàn / chuyển lớp'
      tone = 'danger'
    } else if (
      doc.status === 'HELD' &&
      typeof doc.heldAt === 'string' &&
      doc.heldAt < cutoffs.heldBeforeIso
    ) {
      statusLabel = 'Giữ chỗ lâu'
      tone = 'warning'
    } else if (
      typeof doc.nextFollowUpAt === 'string' &&
      doc.nextFollowUpAt < cutoffs.followUpBeforeIso
    ) {
      statusLabel = 'Đến hẹn gọi lại'
      tone = 'info'
    }

    return {
      id: doc.id,
      code: doc.code,
      fullName:
        typeof doc.fullName === 'string' && doc.fullName.trim() ? doc.fullName.trim() : 'Học viên',
      statusLabel,
      tone,
      createdAtLabel: formatAdminVnDate(doc.createdAt),
      href: `/admin/collections/registrations/${doc.id}`,
      callHref: buildSafeTelHref(doc.phone),
    }
  })

  return {
    totalCount: countRes.totalDocs,
    items,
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
