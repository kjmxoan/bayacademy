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
import { buildWaitlistRegistrationsHref } from '@/lib/list-query'
import type { TransitionActorUser } from '@/lib/registration-transition'

export interface DashboardWaitlistGroupItem extends WaitlistGroup {
  listHref: string
}

export interface DashboardWaitlistData {
  defaultThreshold: number
  readyGroups: DashboardWaitlistGroupItem[]
  almostReadyGroups: DashboardWaitlistGroupItem[]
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

function attachListHref(group: WaitlistGroup): DashboardWaitlistGroupItem {
  return {
    ...group,
    listHref: buildWaitlistRegistrationsHref({
      courseId: group.courseId,
      locationId: group.locationId,
      preferredMonth: group.preferredMonth,
    }),
  }
}

/**
 * E6-01 + E6-02 — Strictly read-only waitlist group loader for the Admin Dashboard.
 * - Enforces server-side RBAC (`admin` & `consultant` only; returns `null` for `editor`/guest/inactive).
 * - Queries ONLY minimal scalar columns via PostgreSQL `SELECT DISTINCT` (never loads full documents).
 * - Delegates all BR-WL-01/BR-WL-02 grouping, "Bất kỳ tháng" union, phone dedupe, and threshold logic
 *   to the pure domain engine `groupWaitlistRegistrations()`.
 * - Never returns customer names, phone numbers, emails, or registration IDs.
 * - Never mutates any registration or creates any class.
 */
export async function getDashboardWaitlistGroups(
  payload: Payload,
  params: {
    user: TransitionActorUser | null | undefined
    almostReadyLimit?: number
  },
): Promise<DashboardWaitlistData | null> {
  if (!canViewWaitlistGroups(params.user)) {
    return null
  }

  const [defaultThreshold, rawRowsResult] = await Promise.all([
    loadDefaultWaitlistThreshold(payload),
    payload.db.drizzle.execute(sql`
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
    `),
  ])

  const rows = extractRows(rawRowsResult)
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

  const grouped = groupWaitlistRegistrations(records, {
    defaultThreshold,
    almostReadyLimit: params.almostReadyLimit ?? DEFAULT_ALMOST_READY_LIMIT,
  })

  return {
    defaultThreshold: grouped.defaultThreshold,
    readyGroups: grouped.readyGroups.map(attachListHref),
    almostReadyGroups: grouped.almostReadyGroups.map(attachListHref),
  }
}
