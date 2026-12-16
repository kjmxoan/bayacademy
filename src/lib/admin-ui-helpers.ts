import { hasAnyRole, isAdminUser, isConsultantUser } from '@/access'
import {
  type ClassPublishStatus,
  type ComputedClassStatus,
  resolvePublishStatus,
} from '@/domain/class'
import { formatAdminVnd } from '@/lib/admin-format'
import type { BackupHealthSnapshot } from '@/lib/backup-status'
import { buildPreviewDestinationPath, isPreviewableCollection } from '@/lib/preview'
import type { SystemStatusFileSnapshot } from '@/lib/system-status'
import { getVnDateParts, parseVnDateTime, toVnDateKey } from '@/lib/time'

const DAY_MS = 24 * 60 * 60 * 1000

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/**
 * Formats a user's highest-priority Admin role in plain Vietnamese.
 */
export function formatUserRoleLabel(roles: unknown): string {
  if (!Array.isArray(roles) || roles.length === 0) {
    return 'Nhân sự'
  }
  if (roles.includes('admin')) {
    return 'Quản trị viên'
  }
  if (roles.includes('consultant')) {
    return 'Tư vấn viên'
  }
  if (roles.includes('editor')) {
    return 'Biên tập viên'
  }
  return 'Nhân sự'
}

export interface AdminHeaderCreateItem {
  id: 'course' | 'class' | 'post' | 'registration'
  label: string
  href: string
}

/**
 * Role-aware dropdown items for the Dashboard top-bar "+ Thêm mới" navy button.
 */
export function buildHeaderCreateMenuItems(user: unknown): AdminHeaderCreateItem[] {
  if (!user || typeof user !== 'object') {
    return []
  }
  if ('active' in user && (user as { active?: unknown }).active === false) {
    return []
  }

  const canEditContent = hasAnyRole(user, ['admin', 'editor'])
  const canEnroll = isAdminUser(user) || isConsultantUser(user)

  const items: AdminHeaderCreateItem[] = []
  if (canEditContent) {
    items.push(
      {
        id: 'course',
        label: 'Khóa học mới',
        href: '/admin/collections/courses/create',
      },
      {
        id: 'class',
        label: 'Lớp học mới',
        href: '/admin/collections/classes/create',
      },
      {
        id: 'post',
        label: 'Bài viết mới',
        href: '/admin/collections/posts/create',
      },
    )
  }

  if (canEnroll) {
    items.push({
      id: 'registration',
      label: 'Phiếu đăng ký mới',
      href: '/admin/collections/registrations',
    })
  }

  return items
}

export interface SidebarDiskUsageInfo {
  label: string
  usedPercent: number | null
  tone: 'ok' | 'warn' | 'error' | 'neutral'
  hasData: boolean
}

/**
 * Extracts compact disk summary for the Admin-only sidebar footer bar from `readSystemStatus()`.
 */
export function extractSidebarDiskUsage(snapshot: SystemStatusFileSnapshot): SidebarDiskUsageInfo {
  const disk = snapshot.record?.checks?.disk
  if (!disk || disk.availGb === null || disk.usedPercent === null) {
    return {
      label: 'Ổ đĩa: Chưa có dữ liệu',
      usedPercent: null,
      tone: 'neutral',
      hasData: false,
    }
  }

  const roundedAvail =
    Number.isInteger(disk.availGb) || disk.availGb >= 10
      ? Math.round(disk.availGb)
      : Number(disk.availGb.toFixed(1))
  const clampedUsed = Math.max(0, Math.min(100, Math.round(disk.usedPercent)))

  return {
    label: `Ổ đĩa: ${roundedAvail} GB còn trống`,
    usedPercent: clampedUsed,
    tone: disk.status,
    hasData: true,
  }
}

export interface DashboardSystemStatusSummary {
  statusLabel: 'Ổn định' | 'Có cảnh báo'
  tone: 'ok' | 'warn'
  backupTimeLabel: string | null
}

function formatVnHourMinute(iso: string | null | undefined): string | null {
  if (!iso) {
    return null
  }
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) {
    return null
  }
  const { hour, minute } = getVnDateParts(new Date(parsed))
  return `${pad2(hour)}:${pad2(minute)}`
}

/**
 * Builds the Admin-only single-line system & backup summary beneath the Dashboard greeting.
 */
export function buildDashboardSystemStatusSummary(params: {
  systemSnapshot: SystemStatusFileSnapshot
  backupSnapshot: BackupHealthSnapshot
}): DashboardSystemStatusSummary {
  const { systemSnapshot, backupSnapshot } = params

  const hasSystemIssue =
    systemSnapshot.state === 'invalid' ||
    (systemSnapshot.record !== null &&
      (systemSnapshot.isStale || systemSnapshot.record.overallStatus !== 'ok'))
  const hasBackupIssue =
    backupSnapshot.state === 'error' ||
    backupSnapshot.state === 'stale' ||
    backupSnapshot.state === 'invalid'

  const tone: 'ok' | 'warn' = hasSystemIssue || hasBackupIssue ? 'warn' : 'ok'
  const statusLabel: 'Ổn định' | 'Có cảnh báo' = tone === 'ok' ? 'Ổn định' : 'Có cảnh báo'

  const lastBackupIso =
    backupSnapshot.status?.lastSuccessAt ??
    systemSnapshot.record?.checks?.backup?.lastSuccessAt ??
    null
  const backupTimeLabel = formatVnHourMinute(lastBackupIso)

  return {
    statusLabel,
    tone,
    backupTimeLabel,
  }
}

/**
 * Buckets ISO timestamps into `days` consecutive Vietnam-timezone daily counts starting at `windowStartDateKey` (`YYYY-MM-DD`).
 */
export function computeDailySeriesCounts(
  isoTimestamps: readonly string[],
  windowStartDateKey: string,
  days: number = 7,
): number[] {
  const safeDays = Math.max(1, Math.trunc(days))
  const startMs = parseVnDateTime(windowStartDateKey, '00:00:00').getTime()

  const keyToIndex = new Map<string, number>()
  for (let i = 0; i < safeDays; i += 1) {
    const key = toVnDateKey(new Date(startMs + i * DAY_MS))
    keyToIndex.set(key, i)
  }

  const counts = new Array<number>(safeDays).fill(0)
  for (const iso of isoTimestamps) {
    if (!iso) continue
    const ts = Date.parse(iso)
    if (Number.isNaN(ts)) continue
    const key = toVnDateKey(new Date(ts))
    const idx = keyToIndex.get(key)
    if (idx !== undefined) {
      counts[idx] = (counts[idx] ?? 0) + 1
    }
  }

  return counts
}

/**
 * Builds pure SVG stroke & area paths for sparkline and weekly trend charts.
 * Produces clean coordinates with zero NaN even for all-zero series.
 */
export function buildSparklineSvgPaths(
  values: readonly number[],
  width: number = 72,
  height: number = 26,
): {
  linePath: string
  areaPath: string
  points: Array<{ x: number; y: number; value: number }>
} {
  const safeValues =
    values.length > 0 ? values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0)) : [0, 0]
  const count = safeValues.length
  const padX = 2
  const padTop = 3
  const padBottom = 3
  const usableW = Math.max(1, width - padX * 2)
  const usableH = Math.max(1, height - padTop - padBottom)
  const maxVal = Math.max(...safeValues, 0)
  const baselineY = Number((height - padBottom).toFixed(2))

  const points = safeValues.map((value, idx) => {
    const x =
      count === 1
        ? Number((width / 2).toFixed(2))
        : Number((padX + (idx / (count - 1)) * usableW).toFixed(2))
    const ratio = maxVal > 0 ? value / maxVal : 0
    const y = Number((baselineY - ratio * usableH).toFixed(2))
    return { x, y, value }
  })

  if (points.length === 1) {
    const p = points[0]!
    return {
      linePath: `M ${padX} ${p.y} L ${width - padX} ${p.y}`,
      areaPath: `M ${padX} ${p.y} L ${width - padX} ${p.y} L ${width - padX} ${baselineY} L ${padX} ${baselineY} Z`,
      points,
    }
  }

  // Smooth quadratic midpoint curve
  let linePath = `M ${points[0]!.x} ${points[0]!.y}`
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1]!
    const curr = points[i]!
    const midX = Number(((prev.x + curr.x) / 2).toFixed(2))
    const midY = Number(((prev.y + curr.y) / 2).toFixed(2))
    if (i === 1) {
      linePath += ` Q ${prev.x} ${prev.y} ${midX} ${midY}`
    } else {
      linePath += ` T ${midX} ${midY}`
    }
  }
  const last = points[points.length - 1]!
  linePath += ` L ${last.x} ${last.y}`

  const areaPath = `${linePath} L ${last.x} ${baselineY} L ${points[0]!.x} ${baselineY} Z`

  return { linePath, areaPath, points }
}

/**
 * Formats live VND preview text beneath money inputs (e.g. `= 24.000.000 ₫`).
 */
export function formatVndInputPreview(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null
  }
  const numeric = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isFinite(numeric) || numeric < 0) {
    return null
  }
  const formatted = formatAdminVnd(Math.round(numeric))
  if (formatted === '—') {
    return null
  }
  return `= ${formatted}`
}

const VALID_CLASS_PUBLISH_STATUSES: ReadonlySet<string> = new Set([
  'draft',
  'published',
  'hidden',
  'cancelled',
])

/**
 * UX-10: Resolves the displayed value for `Classes.publishStatus` when DB value is NULL,
 * falling back to `resolvePublishStatus()` so published classes show "Đang xuất bản" instead of blank.
 */
export function resolveDisplayedClassPublishStatus(input: {
  publishStatus?: unknown
  _status?: unknown
}): ClassPublishStatus {
  const rawPub =
    typeof input.publishStatus === 'string' && VALID_CLASS_PUBLISH_STATUSES.has(input.publishStatus)
      ? (input.publishStatus as ClassPublishStatus)
      : null
  const rawDocStatus =
    input._status === 'published' || input._status === 'draft' ? input._status : null
  return resolvePublishStatus({
    publishStatus: rawPub,
    _status: rawDocStatus,
  })
}

export type ClassAdminBadgeTone = 'orange' | 'danger' | 'warning' | 'success' | 'info' | 'neutral'

export interface ClassAdminBadge {
  label: string
  tone: ClassAdminBadgeTone
}

/**
 * Maps `computeClassStatus()` output into a concise Vietnamese header badge for Class edit forms.
 */
export function resolveClassAdminBadge(computed: ComputedClassStatus): ClassAdminBadge {
  if (computed.publishStatus === 'cancelled') {
    return { label: 'Đã hủy', tone: 'danger' }
  }
  if (computed.publishStatus === 'hidden') {
    return { label: 'Tạm ẩn', tone: 'neutral' }
  }
  if (computed.publishStatus === 'draft') {
    return { label: 'Bản nháp', tone: 'warning' }
  }
  if (computed.postponed) {
    return { label: 'Tạm hoãn', tone: 'orange' }
  }
  if (computed.progressStatus === 'finished') {
    return { label: 'Đã kết thúc', tone: 'neutral' }
  }
  if (computed.progressStatus === 'ongoing') {
    return { label: 'Đang đào tạo', tone: 'info' }
  }
  if (computed.enrollmentStatus === 'full') {
    return { label: 'Đã đầy', tone: 'danger' }
  }
  if (computed.enrollmentStatus === 'almost_full') {
    return { label: 'Sắp đầy', tone: 'warning' }
  }
  if (computed.enrollmentStatus === 'closed') {
    return { label: 'Đóng đăng ký', tone: 'danger' }
  }
  return { label: 'Đang mở đăng ký', tone: 'success' }
}

/**
 * Returns the clean public URL path for edit headers (replacing repeated collection descriptions).
 */
export function resolveEditPublicUrlPath(
  collectionSlug: string | undefined | null,
  slug: unknown,
): string | null {
  if (!collectionSlug || !isPreviewableCollection(collectionSlug)) {
    return null
  }
  const normalized = typeof slug === 'string' ? slug.trim() : ''
  if (!normalized) {
    return null
  }
  return buildPreviewDestinationPath(collectionSlug, normalized)
}

/**
 * Plain Vietnamese ticket counter for Dashboard "Phiếu cần xử lý hôm nay" (never English "items").
 */
export function formatTodayTicketCountLabel(count: number): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0
  return `${safe.toLocaleString('vi-VN')} phiếu`
}
