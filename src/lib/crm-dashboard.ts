import type { Payload, Where } from 'payload'

import { isAdminUser, isConsultantUser } from '@/access'
import type { TransitionActorUser } from '@/lib/registration-transition'
import {
  formatVnDateTime,
  formatVnDayMonth,
  getVnDateParts,
  toDate,
  toVnDateKey,
  VN_UTC_OFFSET_HOURS,
} from '@/lib/time'

export const DEFAULT_ALERT_NEW_HOURS = 24
export const DEFAULT_ALERT_HELD_DAYS = 3
export const DEFAULT_DASHBOARD_BLOCK_LIMIT = 10

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

export type DashboardAlertBlockKey = 'uncalled' | 'heldOverdue' | 'followUpDue' | 'refundOrTransfer'

export type DashboardAssigneeFilter = 'all' | 'unassigned' | number

export interface DashboardAlertThresholds {
  alertNewHours: number
  alertHeldDays: number
}

export interface DashboardAlertItem {
  id: number
  code: string
  fullName: string
  courseTitle: string
  className: string | null
  assigneeName: string | null
  ageLabel: string
  timestampLabel: string
}

export interface DashboardAlertBlock {
  key: DashboardAlertBlockKey
  title: string
  description: string
  tone: 'warning' | 'danger' | 'info'
  totalCount: number
  items: DashboardAlertItem[]
}

export interface CrmDashboardData {
  isAdmin: boolean
  thresholds: DashboardAlertThresholds
  selectedAssigneeFilter: string
  assignees: Array<{ id: number; name: string; active: boolean }>
  totalAlerts: number
  blocks: Record<DashboardAlertBlockKey, DashboardAlertBlock>
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function startOfVnDayUtcMs(date: Date): number {
  const { year, month, day } = getVnDateParts(date)
  return Date.UTC(year, month - 1, day, -VN_UTC_OFFSET_HOURS, 0, 0, 0)
}

/**
 * Computes exact UTC ISO cutoff bounds for BR-REG-09 alert queries:
 * - `uncalledBeforeIso`: `now - alertNewHours` hours
 * - `heldBeforeIso`: `now - alertHeldDays` days
 * - `followUpBeforeIso`: start of TOMORROW in `Asia/Ho_Chi_Minh` (UTC+7),
 *   so `nextFollowUpAt < followUpBeforeIso` matches every follow-up on or before
 *   today's Vietnam calendar day (including e.g. 23:30 UTC of the previous UTC day = 06:30 VN today).
 */
export function computeAlertCutoffs(
  now: Date,
  thresholds: DashboardAlertThresholds,
): {
  uncalledBeforeIso: string
  heldBeforeIso: string
  followUpBeforeIso: string
} {
  const safeNewHours =
    Number.isInteger(thresholds.alertNewHours) && thresholds.alertNewHours >= 1
      ? thresholds.alertNewHours
      : DEFAULT_ALERT_NEW_HOURS
  const safeHeldDays =
    Number.isInteger(thresholds.alertHeldDays) && thresholds.alertHeldDays >= 1
      ? thresholds.alertHeldDays
      : DEFAULT_ALERT_HELD_DAYS

  const uncalledBeforeIso = new Date(now.getTime() - safeNewHours * HOUR_MS).toISOString()
  const heldBeforeIso = new Date(now.getTime() - safeHeldDays * DAY_MS).toISOString()
  const followUpBeforeIso = new Date(startOfVnDayUtcMs(now) + DAY_MS).toISOString()

  return {
    uncalledBeforeIso,
    heldBeforeIso,
    followUpBeforeIso,
  }
}

export function formatElapsedDurationVi(targetIso: string, now: Date): string {
  const diffMs = Math.max(0, now.getTime() - toDate(targetIso).getTime())
  const totalMinutes = Math.max(1, Math.floor(diffMs / 60_000))
  if (totalMinutes < 60) {
    return `${totalMinutes} phút trước`
  }
  const totalHours = Math.floor(diffMs / HOUR_MS)
  if (totalHours < 48) {
    return `${totalHours} giờ trước`
  }
  const totalDays = Math.floor(diffMs / DAY_MS)
  return `${totalDays} ngày trước`
}

export function formatFollowUpUrgencyVi(followUpIso: string, now: Date): string {
  const targetDate = toDate(followUpIso)
  const targetDayKey = toVnDateKey(targetDate)
  const todayKey = toVnDateKey(now)
  const { hour, minute } = getVnDateParts(targetDate)

  if (targetDayKey === todayKey) {
    return `Hôm nay ${pad2(hour)}:${pad2(minute)}`
  }

  const dayDiff = Math.round((startOfVnDayUtcMs(now) - startOfVnDayUtcMs(targetDate)) / DAY_MS)
  if (dayDiff > 0) {
    return `Quá hạn ${dayDiff} ngày (${formatVnDayMonth(targetDate)})`
  }

  return `${formatVnDayMonth(targetDate)} ${pad2(hour)}:${pad2(minute)}`
}

function buildAssigneeWhere(
  assigneeFilter: DashboardAssigneeFilter | undefined,
  isAdmin: boolean,
): Where | null {
  if (!isAdmin || assigneeFilter === undefined || assigneeFilter === 'all') {
    return null
  }
  if (assigneeFilter === 'unassigned') {
    return { assignedTo: { exists: false } }
  }
  if (
    typeof assigneeFilter === 'number' &&
    Number.isInteger(assigneeFilter) &&
    assigneeFilter > 0
  ) {
    return { assignedTo: { equals: assigneeFilter } }
  }
  return null
}

function combineAnd(clauses: Array<Where | null | undefined>): Where {
  const filtered = clauses.filter((c): c is Where => Boolean(c))
  if (filtered.length === 1) {
    return filtered[0]!
  }
  return { and: filtered }
}

/**
 * Builds indexed Payload `Where` clauses for all 4 BR-REG-09 alert blocks.
 * Uses indexed columns: `status`, `createdAt`, `heldAt`, `nextFollowUpAt`, `needsRefundOrTransfer`, `class`, `assignedTo`.
 */
export function buildDashboardAlertWheres(params: {
  now: Date
  thresholds: DashboardAlertThresholds
  assigneeFilter?: DashboardAssigneeFilter
  isAdmin: boolean
}): Record<DashboardAlertBlockKey, Where> {
  const cutoffs = computeAlertCutoffs(params.now, params.thresholds)
  const assigneeClause = buildAssigneeWhere(params.assigneeFilter, params.isAdmin)

  return {
    uncalled: combineAnd([
      { status: { equals: 'NEW' } },
      { createdAt: { less_than: cutoffs.uncalledBeforeIso } },
      assigneeClause,
    ]),
    heldOverdue: combineAnd([
      { status: { equals: 'HELD' } },
      { heldAt: { exists: true } },
      { heldAt: { less_than: cutoffs.heldBeforeIso } },
      assigneeClause,
    ]),
    followUpDue: combineAnd([
      { status: { not_in: ['COMPLETED', 'CANCELLED'] } },
      { nextFollowUpAt: { exists: true } },
      { nextFollowUpAt: { less_than: cutoffs.followUpBeforeIso } },
      assigneeClause,
    ]),
    refundOrTransfer: combineAnd([
      { status: { equals: 'PAID' } },
      {
        or: [
          { needsRefundOrTransfer: { equals: true } },
          { 'class.publishStatus': { equals: 'cancelled' } },
        ],
      },
      assigneeClause,
    ]),
  }
}

async function loadAlertThresholds(payload: Payload): Promise<DashboardAlertThresholds> {
  try {
    const settings = await payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })
    const rawNew = settings.thresholds?.alertNewHours
    const rawHeld = settings.thresholds?.alertHeldDays
    return {
      alertNewHours:
        typeof rawNew === 'number' && Number.isInteger(rawNew) && rawNew >= 1
          ? rawNew
          : DEFAULT_ALERT_NEW_HOURS,
      alertHeldDays:
        typeof rawHeld === 'number' && Number.isInteger(rawHeld) && rawHeld >= 1
          ? rawHeld
          : DEFAULT_ALERT_HELD_DAYS,
    }
  } catch {
    return {
      alertNewHours: DEFAULT_ALERT_NEW_HOURS,
      alertHeldDays: DEFAULT_ALERT_HELD_DAYS,
    }
  }
}

function mapAlertDoc(
  reg: {
    id: number
    code: string
    fullName: string
    course?: unknown
    class?: unknown
    assignedTo?: unknown
    createdAt: string
    heldAt?: string | null
    nextFollowUpAt?: string | null
    lastActivityAt?: string | null
  },
  blockKey: DashboardAlertBlockKey,
  now: Date,
): DashboardAlertItem {
  const courseObj =
    reg.course && typeof reg.course === 'object' ? (reg.course as { title?: string }) : null
  const classObj =
    reg.class && typeof reg.class === 'object' ? (reg.class as { name?: string }) : null
  const assigneeObj =
    reg.assignedTo && typeof reg.assignedTo === 'object'
      ? (reg.assignedTo as { name?: string | null; email?: string | null })
      : null

  let timestampIso = reg.createdAt
  let ageLabel = formatElapsedDurationVi(reg.createdAt, now)

  if (blockKey === 'heldOverdue' && reg.heldAt) {
    timestampIso = reg.heldAt
    ageLabel = formatElapsedDurationVi(reg.heldAt, now)
  } else if (blockKey === 'followUpDue' && reg.nextFollowUpAt) {
    timestampIso = reg.nextFollowUpAt
    ageLabel = formatFollowUpUrgencyVi(reg.nextFollowUpAt, now)
  } else if (blockKey === 'refundOrTransfer') {
    timestampIso = reg.lastActivityAt || reg.createdAt
    ageLabel = formatElapsedDurationVi(timestampIso, now)
  }

  return {
    id: reg.id,
    code: reg.code,
    fullName: reg.fullName,
    courseTitle: courseObj?.title?.trim() || '—',
    className: classObj?.name?.trim() || null,
    assigneeName: assigneeObj?.name?.trim() || assigneeObj?.email?.trim() || null,
    ageLabel,
    timestampLabel: formatVnDateTime(timestampIso),
  }
}

/**
 * BR-REG-09 / AC-REG-07 / AC-REG-14:
 * Strictly read-only CRM Dashboard alert loader.
 * - Never modifies any registration status or releases any seat.
 * - Uses indexed `payload.count` for exact totals and `payload.find(..., { limit })` for short preview lists.
 * - Always runs with `overrideAccess: false, user` so consultants only see their own and unassigned tickets.
 * - Never includes customer phone numbers or emails in the returned payload.
 */
export async function getCrmDashboardAlerts(
  payload: Payload,
  params: {
    user: TransitionActorUser | null | undefined
    assigneeFilter?: DashboardAssigneeFilter
    now?: Date
    limit?: number
  },
): Promise<CrmDashboardData | null> {
  const { user } = params
  if (!user || user.active === false) {
    return null
  }
  const isAdmin = isAdminUser(user)
  const isConsultant = isConsultantUser(user)
  if (!isAdmin && !isConsultant) {
    return null
  }

  const now = params.now ?? new Date()
  const limit = Math.min(25, Math.max(1, Math.trunc(params.limit ?? DEFAULT_DASHBOARD_BLOCK_LIMIT)))
  const effectiveAssigneeFilter: DashboardAssigneeFilter = isAdmin
    ? (params.assigneeFilter ?? 'all')
    : 'all'

  const [thresholds, assigneesRes] = await Promise.all([
    loadAlertThresholds(payload),
    isAdmin
      ? payload.find({
          collection: 'users',
          where: {
            roles: { in: ['admin', 'consultant'] },
          },
          sort: 'name',
          limit: 100,
          depth: 0,
          overrideAccess: true,
        })
      : Promise.resolve({ docs: [] }),
  ])

  const wheres = buildDashboardAlertWheres({
    now,
    thresholds,
    assigneeFilter: effectiveAssigneeFilter,
    isAdmin,
  })

  const [
    uncalledCount,
    uncalledDocs,
    heldCount,
    heldDocs,
    followUpCount,
    followUpDocs,
    refundCount,
    refundDocs,
  ] = await Promise.all([
    payload.count({
      collection: 'registrations',
      where: wheres.uncalled,
      user: user as never,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'registrations',
      where: wheres.uncalled,
      sort: 'createdAt',
      limit,
      depth: 1,
      user: user as never,
      overrideAccess: false,
    }),
    payload.count({
      collection: 'registrations',
      where: wheres.heldOverdue,
      user: user as never,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'registrations',
      where: wheres.heldOverdue,
      sort: 'heldAt',
      limit,
      depth: 1,
      user: user as never,
      overrideAccess: false,
    }),
    payload.count({
      collection: 'registrations',
      where: wheres.followUpDue,
      user: user as never,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'registrations',
      where: wheres.followUpDue,
      sort: 'nextFollowUpAt',
      limit,
      depth: 1,
      user: user as never,
      overrideAccess: false,
    }),
    payload.count({
      collection: 'registrations',
      where: wheres.refundOrTransfer,
      user: user as never,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'registrations',
      where: wheres.refundOrTransfer,
      sort: '-lastActivityAt',
      limit,
      depth: 1,
      user: user as never,
      overrideAccess: false,
    }),
  ])

  const blocks: Record<DashboardAlertBlockKey, DashboardAlertBlock> = {
    uncalled: {
      key: 'uncalled',
      title: 'Chưa gọi',
      description: `Phiếu Mới tiếp nhận quá ${thresholds.alertNewHours} giờ chưa chuyển trạng thái.`,
      tone: 'warning',
      totalCount: uncalledCount.totalDocs,
      items: uncalledDocs.docs.map((doc) => mapAlertDoc(doc, 'uncalled', now)),
    },
    heldOverdue: {
      key: 'heldOverdue',
      title: 'Giữ chỗ lâu chưa chuyển khoản',
      description: `Phiếu Đã giữ chỗ quá ${thresholds.alertHeldDays} ngày chưa thanh toán (hệ thống không tự trả chỗ).`,
      tone: 'warning',
      totalCount: heldCount.totalDocs,
      items: heldDocs.docs.map((doc) => mapAlertDoc(doc, 'heldOverdue', now)),
    },
    followUpDue: {
      key: 'followUpDue',
      title: 'Đến hẹn gọi lại',
      description: 'Phiếu có lịch hẹn gọi lại đến hết hôm nay theo giờ Việt Nam.',
      tone: 'info',
      totalCount: followUpCount.totalDocs,
      items: followUpDocs.docs.map((doc) => mapAlertDoc(doc, 'followUpDue', now)),
    },
    refundOrTransfer: {
      key: 'refundOrTransfer',
      title: 'Cần xử lý hoàn tiền / chuyển lớp',
      description: 'Phiếu Đã thanh toán thuộc lớp đã hủy hoặc được đánh dấu cần xử lý.',
      tone: 'danger',
      totalCount: refundCount.totalDocs,
      items: refundDocs.docs.map((doc) => mapAlertDoc(doc, 'refundOrTransfer', now)),
    },
  }

  const totalAlerts =
    blocks.uncalled.totalCount +
    blocks.heldOverdue.totalCount +
    blocks.followUpDue.totalCount +
    blocks.refundOrTransfer.totalCount

  return {
    isAdmin,
    thresholds,
    selectedAssigneeFilter:
      typeof effectiveAssigneeFilter === 'number'
        ? String(effectiveAssigneeFilter)
        : effectiveAssigneeFilter,
    assignees: assigneesRes.docs.map((u) => ({
      id: u.id,
      name: (typeof u.name === 'string' && u.name.trim()) || u.email,
      active: u.active !== false,
    })),
    totalAlerts,
    blocks,
  }
}
