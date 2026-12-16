import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { isAdminUser, isConsultantUser } from '@/access'
import { DomainError } from '@/domain/errors'
import {
  type AdminStatsData,
  computePercentage,
  computePeriodDelta,
  densifyMonthlyRevenue,
  densifyTimeSeries,
  getRegistrationSourceLabel,
  parseStatsQueryParams,
  type PeriodDelta,
  type PreviousStatsDateRange,
  type ResolvedStatsDateRange,
  resolvePreviousStatsDateRange,
  resolveStatsDateRange,
  type StatsConsultantRow,
  type StatsCourseRow,
  type StatsFunnelStage,
  type StatsSourceRow,
  type StatsSummaryDeltas,
  type StatsSummaryMetrics,
  type StatsTimeGranularity,
} from '@/domain/stats'
import type { TransitionActorUser } from '@/lib/registration-transition'
import { getVnDateParts, VN_UTC_OFFSET_HOURS } from '@/lib/time'
import { countWaitlistReadyGroups } from '@/lib/waitlist-dashboard'

export type StatsAccessErrorCode = 'UNAUTHORIZED' | 'FORBIDDEN'

export class StatsAccessError extends DomainError<StatsAccessErrorCode> {
  readonly statusCode: number

  constructor(code: StatsAccessErrorCode, message: string, statusCode: number) {
    super(code, message)
    this.name = 'StatsAccessError'
    this.statusCode = statusCode
  }
}

export function assertAdminStatsAccess(
  user: TransitionActorUser | null | undefined,
): asserts user is TransitionActorUser {
  if (!user) {
    throw new StatsAccessError(
      'UNAUTHORIZED',
      'Vui lòng đăng nhập quản trị để xem trang thống kê.',
      401,
    )
  }
  if (user.active === false || !isAdminUser(user)) {
    throw new StatsAccessError(
      'FORBIDDEN',
      'Chỉ Quản trị viên mới có quyền truy cập trang thống kê tuyển sinh.',
      403,
    )
  }
}

type SqlRow = Record<string, unknown>

function extractRows(rawResult: unknown): SqlRow[] {
  if (Array.isArray(rawResult)) {
    return rawResult as SqlRow[]
  }
  if (rawResult && typeof rawResult === 'object' && 'rows' in rawResult) {
    const maybeRows = (rawResult as { rows?: unknown }).rows
    if (Array.isArray(maybeRows)) {
      return maybeRows as SqlRow[]
    }
  }
  return []
}

function toSafeNonNegInt(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw ?? 0)
  if (!Number.isFinite(num) || num <= 0) {
    return 0
  }
  return Math.trunc(num)
}

function toNullableId(raw: unknown): number | null {
  if (raw === null || raw === undefined) {
    return null
  }
  const num = typeof raw === 'number' ? raw : Number(raw)
  return Number.isInteger(num) && num > 0 ? num : null
}

function computeFollowUpCutoffUtcIso(now: Date): string {
  const { year, month, day } = getVnDateParts(now)
  const startOfTodayVnUtcMs = Date.UTC(year, month - 1, day, -VN_UTC_OFFSET_HOURS, 0, 0, 0)
  return new Date(startOfTodayVnUtcMs + 24 * 60 * 60 * 1000).toISOString()
}

export interface PeriodKpiQueryParams {
  startUtcIso: string
  endExclusiveUtcIso: string
  /**
   * When set, restricts counts and revenue strictly to registrations assigned to this user
   * OR unassigned (`assigned_to_id IS NULL`), matching consultant CRM scope.
   */
  consultantScopeUserId?: number | null
}

async function queryPeriodRevenueTotalsSql(
  payload: Payload,
  params: PeriodKpiQueryParams,
): Promise<{ revenueVnd: number; paymentCount: number }> {
  const { startUtcIso, endExclusiveUtcIso, consultantScopeUserId } = params
  const raw =
    typeof consultantScopeUserId === 'number' &&
    Number.isInteger(consultantScopeUserId) &&
    consultantScopeUserId > 0
      ? await payload.db.drizzle.execute(sql`
          SELECT
            COALESCE(SUM(p.amount_vnd), 0)::bigint AS revenue_vnd,
            COUNT(*)::int AS payment_count
          FROM "payments" p
          INNER JOIN "registrations" r ON r.id = p.registration_id
          WHERE p.status = 'recorded'
            AND p.paid_at >= ${startUtcIso}::timestamptz
            AND p.paid_at < ${endExclusiveUtcIso}::timestamptz
            AND (r.assigned_to_id = ${consultantScopeUserId} OR r.assigned_to_id IS NULL)
        `)
      : await payload.db.drizzle.execute(sql`
          SELECT
            COALESCE(SUM(p.amount_vnd), 0)::bigint AS revenue_vnd,
            COUNT(*)::int AS payment_count
          FROM "payments" p
          WHERE p.status = 'recorded'
            AND p.paid_at >= ${startUtcIso}::timestamptz
            AND p.paid_at < ${endExclusiveUtcIso}::timestamptz
        `)

  const row = extractRows(raw)[0] ?? {}
  return {
    revenueVnd: toSafeNonNegInt(row.revenue_vnd),
    paymentCount: toSafeNonNegInt(row.payment_count),
  }
}

/**
 * UX-02 — Reusable aggregate SQL summary query for a half-open UTC interval `[startUtcIso, endExclusiveUtcIso)`.
 * Shared by both `/admin/thong-ke` (previous-period delta comparisons) and the Admin Dashboard KPI row
 * (with optional consultant scope restricting counts/revenue to own + unassigned registrations).
 */
export async function queryPeriodKpiTotals(
  payload: Payload,
  params: PeriodKpiQueryParams,
): Promise<StatsSummaryMetrics> {
  const { startUtcIso, endExclusiveUtcIso, consultantScopeUserId } = params
  const isScoped =
    typeof consultantScopeUserId === 'number' &&
    Number.isInteger(consultantScopeUserId) &&
    consultantScopeUserId > 0

  const [regsRaw, revenue] = await Promise.all([
    isScoped
      ? payload.db.drizzle.execute(sql`
          SELECT
            COUNT(*)::int AS total_new,
            COUNT(*) FILTER (WHERE r.status IN ('PAID', 'COMPLETED'))::int AS paid_count
          FROM "registrations" r
          WHERE r.created_at >= ${startUtcIso}::timestamptz
            AND r.created_at < ${endExclusiveUtcIso}::timestamptz
            AND (r.assigned_to_id = ${consultantScopeUserId} OR r.assigned_to_id IS NULL)
        `)
      : payload.db.drizzle.execute(sql`
          SELECT
            COUNT(*)::int AS total_new,
            COUNT(*) FILTER (WHERE r.status IN ('PAID', 'COMPLETED'))::int AS paid_count
          FROM "registrations" r
          WHERE r.created_at >= ${startUtcIso}::timestamptz
            AND r.created_at < ${endExclusiveUtcIso}::timestamptz
        `),
    queryPeriodRevenueTotalsSql(payload, params),
  ])

  const regRow = extractRows(regsRaw)[0] ?? {}
  const totalNew = toSafeNonNegInt(regRow.total_new)
  const paidCount = toSafeNonNegInt(regRow.paid_count)

  return {
    totalNew,
    paidCount,
    conversionRate: computePercentage(paidCount, totalNew),
    revenueVnd: revenue.revenueVnd,
    paymentCount: revenue.paymentCount,
  }
}

export interface DashboardKpiMetric {
  value: number
  previousValue: number
  delta: PeriodDelta
  href: string
}

export interface DashboardWeeklyPoint {
  bucketKey: string
  label: string
  count: number
}

export interface DashboardKpiData {
  scope: 'admin' | 'consultant'
  currentRange: ResolvedStatsDateRange
  previousRange: PreviousStatsDateRange
  newTickets: DashboardKpiMetric
  paidTickets: DashboardKpiMetric
  revenueVnd: DashboardKpiMetric
  readyWaitlistGroups: DashboardKpiMetric
  weeklyNewSeries: DashboardWeeklyPoint[]
}

/**
 * UX-02 — Admin Dashboard KPI row loader (30-day rolling VN window vs previous 30 days).
 * - Admin sees organization-wide totals; Consultant sees strictly own + unassigned tickets & revenue.
 * - Editor, inactive accounts, and guests return `null` at the server boundary.
 * - Reuses `queryPeriodKpiTotals` (from this module) and `countWaitlistReadyGroups` — zero duplicate SQL, zero customer PII.
 */
export async function getDashboardKpiData(
  payload: Payload,
  params: {
    user: TransitionActorUser | null | undefined
    now?: Date
  },
): Promise<DashboardKpiData | null> {
  const { user } = params
  if (!user || user.active === false) {
    return null
  }
  const isAdmin = isAdminUser(user)
  const isConsultant = isConsultantUser(user)
  if (!isAdmin && !isConsultant) {
    return null
  }

  const consultantScopeUserId = isAdmin ? null : toNullableId(user.id)
  if (!isAdmin && consultantScopeUserId === null) {
    return null
  }

  const now = params.now ?? new Date()
  const currentRange = resolveStatsDateRange({ preset: '30d' }, now)
  const previousRange = resolvePreviousStatsDateRange(currentRange)
  const baselineAsOf = new Date(currentRange.startUtcIso)

  const [currentSummary, previousSummary, currentReadyGroups, previousReadyGroups, weeklyRawRows] =
    await Promise.all([
      queryPeriodKpiTotals(payload, {
        startUtcIso: currentRange.startUtcIso,
        endExclusiveUtcIso: currentRange.endExclusiveUtcIso,
        consultantScopeUserId,
      }),
      queryPeriodKpiTotals(payload, {
        startUtcIso: previousRange.startUtcIso,
        endExclusiveUtcIso: previousRange.endExclusiveUtcIso,
        consultantScopeUserId,
      }),
      countWaitlistReadyGroups(payload, { now }),
      countWaitlistReadyGroups(payload, {
        now: baselineAsOf,
        createdBeforeUtcIso: currentRange.startUtcIso,
      }),
      queryTimeSeriesSql(
        payload,
        'week',
        currentRange.startUtcIso,
        currentRange.endExclusiveUtcIso,
        consultantScopeUserId,
      ),
    ])

  const weeklyMap = new Map<string, { totalCount: number; paidCount: number }>()
  for (const row of weeklyRawRows) {
    const key = typeof row.bucket_key === 'string' ? row.bucket_key : ''
    if (!key) continue
    weeklyMap.set(key, {
      totalCount: toSafeNonNegInt(row.total_count),
      paidCount: toSafeNonNegInt(row.paid_count),
    })
  }
  const weeklyNewSeries: DashboardWeeklyPoint[] = densifyTimeSeries(
    currentRange,
    'week',
    weeklyMap,
  ).map((point) => ({
    bucketKey: point.bucketKey,
    label: point.label,
    count: point.totalCount,
  }))

  return {
    scope: isAdmin ? 'admin' : 'consultant',
    currentRange,
    previousRange,
    newTickets: {
      value: currentSummary.totalNew,
      previousValue: previousSummary.totalNew,
      delta: computePeriodDelta(currentSummary.totalNew, previousSummary.totalNew),
      href: '/admin/collections/registrations',
    },
    paidTickets: {
      value: currentSummary.paidCount,
      previousValue: previousSummary.paidCount,
      delta: computePeriodDelta(currentSummary.paidCount, previousSummary.paidCount),
      href: '/admin/collections/registrations?status=PAID',
    },
    revenueVnd: {
      value: currentSummary.revenueVnd,
      previousValue: previousSummary.revenueVnd,
      delta: computePeriodDelta(currentSummary.revenueVnd, previousSummary.revenueVnd),
      href: isAdmin ? '/admin/thong-ke' : '/admin/collections/registrations?status=PAID',
    },
    readyWaitlistGroups: {
      value: currentReadyGroups,
      previousValue: previousReadyGroups,
      delta: computePeriodDelta(currentReadyGroups, previousReadyGroups),
      href: '#dashboard-waitlist-groups',
    },
    weeklyNewSeries,
  }
}

async function queryTimeSeriesSql(
  payload: Payload,
  granularity: StatsTimeGranularity,
  startUtcIso: string,
  endExclusiveUtcIso: string,
  consultantScopeUserId?: number | null,
): Promise<SqlRow[]> {
  const isScoped =
    typeof consultantScopeUserId === 'number' &&
    Number.isInteger(consultantScopeUserId) &&
    consultantScopeUserId > 0

  if (granularity === 'day') {
    const res = isScoped
      ? await payload.db.drizzle.execute(sql`
          SELECT
            to_char(date_trunc('day', r.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD') AS bucket_key,
            COUNT(*)::int AS total_count,
            COUNT(*) FILTER (WHERE r.status IN ('PAID', 'COMPLETED'))::int AS paid_count
          FROM "registrations" r
          WHERE r.created_at >= ${startUtcIso}::timestamptz
            AND r.created_at < ${endExclusiveUtcIso}::timestamptz
            AND (r.assigned_to_id = ${consultantScopeUserId} OR r.assigned_to_id IS NULL)
          GROUP BY 1
          ORDER BY 1 ASC
        `)
      : await payload.db.drizzle.execute(sql`
          SELECT
            to_char(date_trunc('day', r.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD') AS bucket_key,
            COUNT(*)::int AS total_count,
            COUNT(*) FILTER (WHERE r.status IN ('PAID', 'COMPLETED'))::int AS paid_count
          FROM "registrations" r
          WHERE r.created_at >= ${startUtcIso}::timestamptz
            AND r.created_at < ${endExclusiveUtcIso}::timestamptz
          GROUP BY 1
          ORDER BY 1 ASC
        `)
    return extractRows(res)
  }

  if (granularity === 'week') {
    const res = isScoped
      ? await payload.db.drizzle.execute(sql`
          SELECT
            to_char(date_trunc('week', r.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD') AS bucket_key,
            COUNT(*)::int AS total_count,
            COUNT(*) FILTER (WHERE r.status IN ('PAID', 'COMPLETED'))::int AS paid_count
          FROM "registrations" r
          WHERE r.created_at >= ${startUtcIso}::timestamptz
            AND r.created_at < ${endExclusiveUtcIso}::timestamptz
            AND (r.assigned_to_id = ${consultantScopeUserId} OR r.assigned_to_id IS NULL)
          GROUP BY 1
          ORDER BY 1 ASC
        `)
      : await payload.db.drizzle.execute(sql`
          SELECT
            to_char(date_trunc('week', r.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD') AS bucket_key,
            COUNT(*)::int AS total_count,
            COUNT(*) FILTER (WHERE r.status IN ('PAID', 'COMPLETED'))::int AS paid_count
          FROM "registrations" r
          WHERE r.created_at >= ${startUtcIso}::timestamptz
            AND r.created_at < ${endExclusiveUtcIso}::timestamptz
          GROUP BY 1
          ORDER BY 1 ASC
        `)
    return extractRows(res)
  }

  const res = isScoped
    ? await payload.db.drizzle.execute(sql`
        SELECT
          to_char(date_trunc('month', r.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM') AS bucket_key,
          COUNT(*)::int AS total_count,
          COUNT(*) FILTER (WHERE r.status IN ('PAID', 'COMPLETED'))::int AS paid_count
        FROM "registrations" r
        WHERE r.created_at >= ${startUtcIso}::timestamptz
          AND r.created_at < ${endExclusiveUtcIso}::timestamptz
          AND (r.assigned_to_id = ${consultantScopeUserId} OR r.assigned_to_id IS NULL)
        GROUP BY 1
        ORDER BY 1 ASC
      `)
    : await payload.db.drizzle.execute(sql`
        SELECT
          to_char(date_trunc('month', r.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM') AS bucket_key,
          COUNT(*)::int AS total_count,
          COUNT(*) FILTER (WHERE r.status IN ('PAID', 'COMPLETED'))::int AS paid_count
        FROM "registrations" r
        WHERE r.created_at >= ${startUtcIso}::timestamptz
          AND r.created_at < ${endExclusiveUtcIso}::timestamptz
        GROUP BY 1
        ORDER BY 1 ASC
      `)
  return extractRows(res)
}

/**
 * E5-12 — Admin-only enrollment & revenue analytics service.
 * - Strictly enforces `admin` role at the server boundary (`assertAdminStatsAccess`).
 * - Executes pure PostgreSQL aggregate queries in parallel via `payload.db.drizzle`
 *   (never loads full registration/payment collections into JS memory).
 * - Uses Vietnam timezone (`Asia/Ho_Chi_Minh`) for all date boundaries and time-series grouping.
 * - Returns aggregated metrics & staff names ONLY — zero customer PII.
 */
export async function getAdminStatsData(
  payload: Payload,
  params: {
    user: TransitionActorUser | null | undefined
    searchParams?: Record<string, string | string[] | undefined>
    now?: Date
  },
): Promise<AdminStatsData> {
  assertAdminStatsAccess(params.user)

  const now = params.now ?? new Date()
  const { range, requestedGroup, effectiveGranularity } = parseStatsQueryParams(
    params.searchParams,
    now,
  )
  const { startUtcIso, endExclusiveUtcIso } = range
  const previousRange = resolvePreviousStatsDateRange(range)
  const followUpCutoffUtcIso = computeFollowUpCutoffUtcIso(now)

  const [
    summaryFunnelRaw,
    periodRevenue,
    previousSummary,
    timeSeriesRows,
    byCourseRaw,
    bySourceRaw,
    monthlyRevenueRaw,
    consultantAssignedRaw,
    consultantRevenueRaw,
    consultantOverdueRaw,
    staffRosterRaw,
  ] = await Promise.all([
    // 1. Summary totals + Historical Funnel (tickets created in period that EVER reached each stage)
    payload.db.drizzle.execute(sql`
      WITH period_regs AS (
        SELECT
          r.id,
          r.status,
          (
            r.status IN ('CONTACTED', 'WAITING', 'HELD', 'PAID', 'COMPLETED')
            OR r.held_at IS NOT NULL
            OR r.paid_at IS NOT NULL
            OR EXISTS (
              SELECT 1
              FROM "registration_activities" ra
              WHERE ra.registration_id = r.id
                AND ra.to_status IN ('CONTACTED', 'WAITING', 'HELD', 'PAID', 'COMPLETED')
            )
          ) AS reached_contacted,
          (
            r.status IN ('HELD', 'PAID', 'COMPLETED')
            OR r.held_at IS NOT NULL
            OR r.paid_at IS NOT NULL
            OR EXISTS (
              SELECT 1
              FROM "registration_activities" ra
              WHERE ra.registration_id = r.id
                AND ra.to_status IN ('HELD', 'PAID', 'COMPLETED')
            )
          ) AS reached_held,
          (
            r.status IN ('PAID', 'COMPLETED')
            OR r.paid_at IS NOT NULL
            OR EXISTS (
              SELECT 1
              FROM "registration_activities" ra
              WHERE ra.registration_id = r.id
                AND ra.to_status IN ('PAID', 'COMPLETED')
            )
          ) AS reached_paid
        FROM "registrations" r
        WHERE r.created_at >= ${startUtcIso}::timestamptz
          AND r.created_at < ${endExclusiveUtcIso}::timestamptz
      )
      SELECT
        COUNT(*)::int AS total_new,
        COUNT(*) FILTER (WHERE status IN ('PAID', 'COMPLETED'))::int AS paid_count,
        COUNT(*) FILTER (WHERE reached_contacted)::int AS funnel_contacted,
        COUNT(*) FILTER (WHERE reached_held)::int AS funnel_held,
        COUNT(*) FILTER (WHERE reached_paid)::int AS funnel_paid
      FROM period_regs
    `),
    // 2. Collected revenue in period (recorded payments only; excludes cancelled payments)
    queryPeriodRevenueTotalsSql(payload, { startUtcIso, endExclusiveUtcIso }),
    // 2b. Previous period KPI totals for UX-02 % delta comparisons
    queryPeriodKpiTotals(payload, {
      startUtcIso: previousRange.startUtcIso,
      endExclusiveUtcIso: previousRange.endExclusiveUtcIso,
    }),
    // 3. Time-series registrations grouped by VN day/week/month
    queryTimeSeriesSql(payload, effectiveGranularity, startUtcIso, endExclusiveUtcIso),
    // 4. Breakdown by course
    payload.db.drizzle.execute(sql`
      SELECT
        r.course_id AS course_id,
        COALESCE(c.title, 'Khóa học không xác định') AS course_title,
        COUNT(*)::int AS total_count,
        COUNT(*) FILTER (WHERE r.status IN ('PAID', 'COMPLETED'))::int AS paid_count
      FROM "registrations" r
      LEFT JOIN "courses" c ON c.id = r.course_id
      WHERE r.created_at >= ${startUtcIso}::timestamptz
        AND r.created_at < ${endExclusiveUtcIso}::timestamptz
      GROUP BY r.course_id, c.title
      ORDER BY total_count DESC, course_title ASC
    `),
    // 5. Breakdown by source
    payload.db.drizzle.execute(sql`
      SELECT
        r.source::text AS source,
        COUNT(*)::int AS total_count,
        COUNT(*) FILTER (WHERE r.status IN ('PAID', 'COMPLETED'))::int AS paid_count
      FROM "registrations" r
      WHERE r.created_at >= ${startUtcIso}::timestamptz
        AND r.created_at < ${endExclusiveUtcIso}::timestamptz
      GROUP BY r.source
      ORDER BY total_count DESC, r.source ASC
    `),
    // 6. Monthly revenue grouped by VN month (recorded payments only)
    payload.db.drizzle.execute(sql`
      SELECT
        to_char(date_trunc('month', p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM') AS month_key,
        COALESCE(SUM(p.amount_vnd), 0)::bigint AS revenue_vnd,
        COUNT(*)::int AS payment_count
      FROM "payments" p
      WHERE p.status = 'recorded'
        AND p.paid_at >= ${startUtcIso}::timestamptz
        AND p.paid_at < ${endExclusiveUtcIso}::timestamptz
      GROUP BY 1
      ORDER BY 1 ASC
    `),
    // 7a. Consultant assigned tickets & PAID count in period
    payload.db.drizzle.execute(sql`
      SELECT
        r.assigned_to_id AS consultant_id,
        COUNT(*)::int AS assigned_count,
        COUNT(*) FILTER (WHERE r.status IN ('PAID', 'COMPLETED'))::int AS paid_count
      FROM "registrations" r
      WHERE r.created_at >= ${startUtcIso}::timestamptz
        AND r.created_at < ${endExclusiveUtcIso}::timestamptz
      GROUP BY r.assigned_to_id
    `),
    // 7b. Consultant revenue collected in period (recorded payments on tickets assigned to consultant)
    payload.db.drizzle.execute(sql`
      SELECT
        r.assigned_to_id AS consultant_id,
        COALESCE(SUM(p.amount_vnd), 0)::bigint AS revenue_vnd
      FROM "payments" p
      INNER JOIN "registrations" r ON r.id = p.registration_id
      WHERE p.status = 'recorded'
        AND p.paid_at >= ${startUtcIso}::timestamptz
        AND p.paid_at < ${endExclusiveUtcIso}::timestamptz
      GROUP BY r.assigned_to_id
    `),
    // 7c. Current overdue follow-ups per consultant (open tickets with next_follow_up_at <= today VN)
    payload.db.drizzle.execute(sql`
      SELECT
        r.assigned_to_id AS consultant_id,
        COUNT(*)::int AS overdue_follow_up_count
      FROM "registrations" r
      WHERE r.status IN ('NEW', 'CONTACTED', 'WAITING', 'HELD')
        AND r.next_follow_up_at IS NOT NULL
        AND r.next_follow_up_at < ${followUpCutoffUtcIso}::timestamptz
      GROUP BY r.assigned_to_id
    `),
    // 7d. Staff names (admin/consultant roles or staff referenced on registrations; no customer PII)
    payload.db.drizzle.execute(sql`
      SELECT
        u.id AS id,
        COALESCE(NULLIF(BTRIM(u.name), ''), 'Nhân sự #' || u.id::text) AS display_name,
        COALESCE(u.active, true) AS active
      FROM "users" u
      WHERE EXISTS (
        SELECT 1
        FROM "users_roles" ur
        WHERE ur.parent_id = u.id
          AND ur.value IN ('admin', 'consultant')
      )
      OR EXISTS (
        SELECT 1
        FROM "registrations" r
        WHERE r.assigned_to_id = u.id
      )
      ORDER BY display_name ASC
    `),
  ])

  const summaryRow = extractRows(summaryFunnelRaw)[0] ?? {}

  const totalNew = toSafeNonNegInt(summaryRow.total_new)
  const paidCount = toSafeNonNegInt(summaryRow.paid_count)
  const funnelContacted = toSafeNonNegInt(summaryRow.funnel_contacted)
  const funnelHeld = toSafeNonNegInt(summaryRow.funnel_held)
  const funnelPaid = toSafeNonNegInt(summaryRow.funnel_paid)
  const revenueVnd = periodRevenue.revenueVnd
  const paymentCount = periodRevenue.paymentCount

  const funnel: StatsFunnelStage[] = [
    {
      stage: 'NEW',
      label: 'Mới tiếp nhận (NEW)',
      count: totalNew,
      rateFromPrevious: totalNew > 0 ? 100 : 0,
      rateFromStart: totalNew > 0 ? 100 : 0,
    },
    {
      stage: 'CONTACTED',
      label: 'Đã liên hệ (CONTACTED)',
      count: funnelContacted,
      rateFromPrevious: computePercentage(funnelContacted, totalNew),
      rateFromStart: computePercentage(funnelContacted, totalNew),
    },
    {
      stage: 'HELD',
      label: 'Đã giữ chỗ (HELD)',
      count: funnelHeld,
      rateFromPrevious: computePercentage(funnelHeld, funnelContacted),
      rateFromStart: computePercentage(funnelHeld, totalNew),
    },
    {
      stage: 'PAID',
      label: 'Đã thanh toán (PAID)',
      count: funnelPaid,
      rateFromPrevious: computePercentage(funnelPaid, funnelHeld),
      rateFromStart: computePercentage(funnelPaid, totalNew),
    },
  ]

  const timeSeriesMap = new Map<string, { totalCount: number; paidCount: number }>()
  for (const row of timeSeriesRows) {
    const key = typeof row.bucket_key === 'string' ? row.bucket_key : ''
    if (!key) {
      continue
    }
    timeSeriesMap.set(key, {
      totalCount: toSafeNonNegInt(row.total_count),
      paidCount: toSafeNonNegInt(row.paid_count),
    })
  }
  const timeSeries = densifyTimeSeries(range, effectiveGranularity, timeSeriesMap)

  const byCourse: StatsCourseRow[] = extractRows(byCourseRaw).map((row) => {
    const count = toSafeNonNegInt(row.total_count)
    const paid = toSafeNonNegInt(row.paid_count)
    return {
      courseId: toNullableId(row.course_id) ?? 0,
      courseTitle:
        typeof row.course_title === 'string' && row.course_title.trim().length > 0
          ? row.course_title.trim()
          : 'Khóa học không xác định',
      totalCount: count,
      paidCount: paid,
      conversionRate: computePercentage(paid, count),
      sharePercent: computePercentage(count, totalNew),
    }
  })

  const bySource: StatsSourceRow[] = extractRows(bySourceRaw).map((row) => {
    const source = typeof row.source === 'string' ? row.source : 'other'
    const count = toSafeNonNegInt(row.total_count)
    const paid = toSafeNonNegInt(row.paid_count)
    return {
      source,
      label: getRegistrationSourceLabel(source),
      totalCount: count,
      paidCount: paid,
      conversionRate: computePercentage(paid, count),
      sharePercent: computePercentage(count, totalNew),
    }
  })

  const monthlyRevenueMap = new Map<string, { revenueVnd: number; paymentCount: number }>()
  for (const row of extractRows(monthlyRevenueRaw)) {
    const monthKey = typeof row.month_key === 'string' ? row.month_key : ''
    if (!monthKey) {
      continue
    }
    monthlyRevenueMap.set(monthKey, {
      revenueVnd: toSafeNonNegInt(row.revenue_vnd),
      paymentCount: toSafeNonNegInt(row.payment_count),
    })
  }
  const monthlyRevenue = densifyMonthlyRevenue(range, monthlyRevenueMap)

  // Merge consultant stats across 7a/7b/7c/7d
  const staffMap = new Map<number, { name: string; active: boolean }>()
  for (const row of extractRows(staffRosterRaw)) {
    const id = toNullableId(row.id)
    if (id === null) {
      continue
    }
    staffMap.set(id, {
      name:
        typeof row.display_name === 'string' && row.display_name.trim().length > 0
          ? row.display_name.trim()
          : `Nhân sự #${id}`,
      active: row.active !== false,
    })
  }

  const assignedMap = new Map<number | null, { assignedCount: number; paidCount: number }>()
  for (const row of extractRows(consultantAssignedRaw)) {
    const id = toNullableId(row.consultant_id)
    assignedMap.set(id, {
      assignedCount: toSafeNonNegInt(row.assigned_count),
      paidCount: toSafeNonNegInt(row.paid_count),
    })
  }

  const revMap = new Map<number | null, number>()
  for (const row of extractRows(consultantRevenueRaw)) {
    const id = toNullableId(row.consultant_id)
    revMap.set(id, toSafeNonNegInt(row.revenue_vnd))
  }

  const overdueMap = new Map<number | null, number>()
  for (const row of extractRows(consultantOverdueRaw)) {
    const id = toNullableId(row.consultant_id)
    overdueMap.set(id, toSafeNonNegInt(row.overdue_follow_up_count))
  }

  const allStaffIds = new Set<number>()
  for (const id of staffMap.keys()) {
    allStaffIds.add(id)
  }
  for (const id of assignedMap.keys()) {
    if (id !== null) allStaffIds.add(id)
  }
  for (const id of revMap.keys()) {
    if (id !== null) allStaffIds.add(id)
  }
  for (const id of overdueMap.keys()) {
    if (id !== null) allStaffIds.add(id)
  }

  const consultants: StatsConsultantRow[] = []
  for (const staffId of allStaffIds) {
    const meta = staffMap.get(staffId) ?? { name: `Nhân sự #${staffId}`, active: false }
    const assigned = assignedMap.get(staffId) ?? { assignedCount: 0, paidCount: 0 }
    const rev = revMap.get(staffId) ?? 0
    const overdue = overdueMap.get(staffId) ?? 0

    // Hide inactive staff who have zero activity in this period and zero overdue follow-ups
    if (!meta.active && assigned.assignedCount === 0 && rev === 0 && overdue === 0) {
      continue
    }

    consultants.push({
      consultantId: staffId,
      consultantName: meta.name,
      active: meta.active,
      isUnassigned: false,
      assignedCount: assigned.assignedCount,
      paidCount: assigned.paidCount,
      conversionRate: computePercentage(assigned.paidCount, assigned.assignedCount),
      revenueVnd: rev,
      overdueFollowUpCount: overdue,
    })
  }

  consultants.sort((a, b) => {
    if (b.revenueVnd !== a.revenueVnd) return b.revenueVnd - a.revenueVnd
    if (b.assignedCount !== a.assignedCount) return b.assignedCount - a.assignedCount
    return a.consultantName.localeCompare(b.consultantName, 'vi')
  })

  // Append Unassigned bucket at the bottom whenever unassigned registrations/revenue/overdue exist
  const unassignedAssigned = assignedMap.get(null) ?? { assignedCount: 0, paidCount: 0 }
  const unassignedRev = revMap.get(null) ?? 0
  const unassignedOverdue = overdueMap.get(null) ?? 0
  if (unassignedAssigned.assignedCount > 0 || unassignedRev > 0 || unassignedOverdue > 0) {
    consultants.push({
      consultantId: null,
      consultantName: 'Chưa phân công',
      active: true,
      isUnassigned: true,
      assignedCount: unassignedAssigned.assignedCount,
      paidCount: unassignedAssigned.paidCount,
      conversionRate: computePercentage(
        unassignedAssigned.paidCount,
        unassignedAssigned.assignedCount,
      ),
      revenueVnd: unassignedRev,
      overdueFollowUpCount: unassignedOverdue,
    })
  }

  const summary: StatsSummaryMetrics = {
    totalNew,
    paidCount,
    conversionRate: computePercentage(paidCount, totalNew),
    revenueVnd,
    paymentCount,
  }

  const deltas: StatsSummaryDeltas = {
    totalNew: computePeriodDelta(summary.totalNew, previousSummary.totalNew),
    paidCount: computePeriodDelta(summary.paidCount, previousSummary.paidCount),
    conversionRate: computePeriodDelta(summary.conversionRate, previousSummary.conversionRate),
    revenueVnd: computePeriodDelta(summary.revenueVnd, previousSummary.revenueVnd),
  }

  return {
    range,
    previousRange,
    requestedGroup,
    effectiveGranularity,
    generatedAtIso: now.toISOString(),
    summary,
    previousSummary,
    deltas,
    timeSeries,
    byCourse,
    bySource,
    funnel,
    monthlyRevenue,
    consultants,
  }
}
