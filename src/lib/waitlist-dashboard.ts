import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { isAdminUser, isConsultantUser } from '@/access'
import {
  DEFAULT_ALMOST_READY_LIMIT,
  DEFAULT_WAITLIST_THRESHOLD,
  groupWaitlistRegistrations,
  type WaitlistGroup,
  type WaitlistRegistrationInput,
} from '@/domain/waitlist'
import {
  buildCreateClassFromWaitlistHref,
  buildPastMonthWaitlistHref,
  buildWaitlistRegistrationsHref,
} from '@/lib/list-query'
import type { TransitionActorUser } from '@/lib/registration-transition'
import { toVnYearMonth } from '@/lib/time'
import {
  type ClassWaitlistCallListData,
  getRecentWaitlistOpenedClasses,
} from '@/lib/waitlist-class'

export interface DashboardWaitlistGroupItem extends WaitlistGroup {
  listHref: string
  createClassHref: string | null
}

export interface DashboardWaitlistData {
  isAdmin: boolean
  defaultThreshold: number
  readyGroups: DashboardWaitlistGroupItem[]
  almostReadyGroups: DashboardWaitlistGroupItem[]
  pastMonthCount: number
  pastMonthListHref: string
  openedClasses: ClassWaitlistCallListData[]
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

function toNullablePositiveInt(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') {
    return null
  }
  const num = typeof raw === 'number' ? raw : Number(raw)
  return Number.isInteger(num) && num >= 1 ? num : null
}

function toSafeNonNegInt(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw ?? 0)
  return Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0
}

/**
 * E6-02 RBAC: Only active `admin` and `consultant` roles may view waitlist readiness groups.
 * Editors, guests, and deactivated accounts are denied at the server boundary.
 */
export function canViewWaitlistGroups(user: TransitionActorUser | null | undefined): boolean {
  if (!user || user.active === false) {
    return false
  }
  return isAdminUser(user) || isConsultantUser(user)
}

async function loadDefaultWaitlistThreshold(payload: Payload): Promise<number> {
  try {
    const settings = await payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })
    const raw = settings.thresholds?.waitlistThresholdDefault
    return typeof raw === 'number' && Number.isInteger(raw) && raw >= 1
      ? raw
      : DEFAULT_WAITLIST_THRESHOLD
  } catch {
    return DEFAULT_WAITLIST_THRESHOLD
  }
}

function attachGroupLinks(group: WaitlistGroup, isAdmin: boolean): DashboardWaitlistGroupItem {
  return {
    ...group,
    listHref: buildWaitlistRegistrationsHref({
      courseId: group.courseId,
      locationId: group.locationId,
      preferredMonth: group.preferredMonth,
    }),
    createClassHref: isAdmin
      ? buildCreateClassFromWaitlistHref({
          courseId: group.courseId,
          locationId: group.locationId,
          preferredMonth: group.preferredMonth,
        })
      : null,
  }
}

function parseWaitlistSqlRows(rows: SqlRow[]): WaitlistRegistrationInput[] {
  const records: WaitlistRegistrationInput[] = []

  for (const row of rows) {
    const courseId = toNullablePositiveInt(row.course_id)
    const phone = typeof row.phone === 'string' ? row.phone : ''
    if (courseId === null || phone.trim().length === 0) {
      continue
    }

    records.push({
      status: 'WAITING',
      phone,
      courseId,
      courseTitle:
        typeof row.course_title === 'string' && row.course_title.trim().length > 0
          ? row.course_title.trim()
          : `Khóa học #${courseId}`,
      courseWaitlistThreshold: toNullablePositiveInt(row.course_waitlist_threshold),
      locationId: toNullablePositiveInt(row.location_id),
      locationName: typeof row.location_name === 'string' ? row.location_name : null,
      preferredMonth: typeof row.preferred_month === 'string' ? row.preferred_month : null,
    })
  }

  return records
}

async function queryWaitingRegistrationRows(
  payload: Payload,
  options?: { createdBeforeUtcIso?: string },
): Promise<WaitlistRegistrationInput[]> {
  const createdBeforeUtcIso = options?.createdBeforeUtcIso
  const rawResult = createdBeforeUtcIso
    ? await payload.db.drizzle.execute(sql`
        SELECT DISTINCT
          r.course_id AS course_id,
          COALESCE(NULLIF(BTRIM(c.title), ''), 'Khóa học #' || r.course_id::text) AS course_title,
          c.waitlist_threshold AS course_waitlist_threshold,
          r.preferred_location_id AS location_id,
          NULLIF(BTRIM(l.name), '') AS location_name,
          NULLIF(BTRIM(r.preferred_month), '') AS preferred_month,
          r.phone AS phone
        FROM "registrations" r
        LEFT JOIN "courses" c ON c.id = r.course_id
        LEFT JOIN "locations" l ON l.id = r.preferred_location_id
        WHERE r.status = 'WAITING'
          AND r.created_at < ${createdBeforeUtcIso}::timestamptz
      `)
    : await payload.db.drizzle.execute(sql`
        SELECT DISTINCT
          r.course_id AS course_id,
          COALESCE(NULLIF(BTRIM(c.title), ''), 'Khóa học #' || r.course_id::text) AS course_title,
          c.waitlist_threshold AS course_waitlist_threshold,
          r.preferred_location_id AS location_id,
          NULLIF(BTRIM(l.name), '') AS location_name,
          NULLIF(BTRIM(r.preferred_month), '') AS preferred_month,
          r.phone AS phone
        FROM "registrations" r
        LEFT JOIN "courses" c ON c.id = r.course_id
        LEFT JOIN "locations" l ON l.id = r.preferred_location_id
        WHERE r.status = 'WAITING'
      `)

  return parseWaitlistSqlRows(extractRows(rawResult))
}

/**
 * UX-02: Counts active waitlist groups currently meeting their opening threshold.
 * Reuses the exact SQL projection & pure domain grouping logic of `getDashboardWaitlistGroups`.
 * Optionally snapshots registrations created before `createdBeforeUtcIso` for 30-day delta baselines.
 */
export async function countWaitlistReadyGroups(
  payload: Payload,
  params?: {
    now?: Date
    createdBeforeUtcIso?: string
  },
): Promise<number> {
  const now = params?.now ?? new Date()
  const [defaultThreshold, records] = await Promise.all([
    loadDefaultWaitlistThreshold(payload),
    queryWaitingRegistrationRows(payload, { createdBeforeUtcIso: params?.createdBeforeUtcIso }),
  ])

  const grouped = groupWaitlistRegistrations(records, {
    defaultThreshold,
    almostReadyLimit: 0,
    now,
  })
  return grouped.readyGroups.length
}

/**
 * E6-01 + E6-02 + E6-03 — Strictly read-only waitlist dashboard loader.
 * - Enforces server-side RBAC (`admin` & `consultant` only; returns `null` for `editor`/guest/inactive).
 * - Excludes past-month groups (Vietnam timezone) from ready/almost-ready blocks and counts them
 *   in `pastMonthCount` with a filtered list link.
 * - Queries ONLY minimal scalar columns via PostgreSQL `SELECT DISTINCT` for group counts.
 * - Never includes customer PII in `readyGroups` or `almostReadyGroups`.
 * - Loads live calling lists for recently opened waitlist classes (`openedClasses`) respecting
 *   per-user access control (`overrideAccess: false`).
 * - Never mutates any registration or creates any class.
 */
export async function getDashboardWaitlistGroups(
  payload: Payload,
  params: {
    user: TransitionActorUser | null | undefined
    almostReadyLimit?: number
    now?: Date
  },
): Promise<DashboardWaitlistData | null> {
  if (!canViewWaitlistGroups(params.user) || !params.user) {
    return null
  }

  const isAdmin = isAdminUser(params.user)
  const now = params.now ?? new Date()
  const currentVnMonth = toVnYearMonth(now)

  const [defaultThreshold, records, pastCountResult, openedClasses] = await Promise.all([
    loadDefaultWaitlistThreshold(payload),
    queryWaitingRegistrationRows(payload),
    payload.db.drizzle.execute(sql`
      SELECT COUNT(*)::int AS total_count
      FROM "registrations" r
      WHERE r.status = 'WAITING'
        AND NULLIF(BTRIM(r.preferred_month), '') IS NOT NULL
        AND BTRIM(r.preferred_month) < ${currentVnMonth}
    `),
    getRecentWaitlistOpenedClasses(payload, { user: params.user, limit: 5 }),
  ])

  const grouped = groupWaitlistRegistrations(records, {
    defaultThreshold,
    almostReadyLimit: params.almostReadyLimit ?? DEFAULT_ALMOST_READY_LIMIT,
    now,
  })

  const pastCountRow = extractRows(pastCountResult)[0] ?? {}
  const pastMonthCount = toSafeNonNegInt(pastCountRow.total_count)

  return {
    isAdmin,
    defaultThreshold: grouped.defaultThreshold,
    readyGroups: grouped.readyGroups.map((g) => attachGroupLinks(g, isAdmin)),
    almostReadyGroups: grouped.almostReadyGroups.map((g) => attachGroupLinks(g, isAdmin)),
    pastMonthCount,
    pastMonthListHref: buildPastMonthWaitlistHref(),
    openedClasses,
  }
}
