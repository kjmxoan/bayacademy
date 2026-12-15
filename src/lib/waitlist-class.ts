import type { Payload, Where } from 'payload'

import { isAdminUser, isConsultantUser } from '@/access'
import {
  buildClassPrefillFromWaitlistGroup,
  formatWaitlistMonthLabel,
  normalizeWaitlistMonth,
  parseCreateClassFromWaitlistParams,
  signWaitlistOriginToken,
  UNSPECIFIED_LOCATION_LABEL,
  WAITLIST_ORIGIN_TOKEN_TTL_MS,
} from '@/domain/waitlist'
import type { TransitionActorUser } from '@/lib/registration-transition'
import { CLASS_NOT_CANCELLED_WHERE } from '@/lib/class-phase-where'
import { extractRelationId } from '@/lib/seo'
import { formatVnDateTime, toVnYearMonth } from '@/lib/time'

export interface VerifiedClassWaitlistPrefill {
  courseId: number
  courseTitle: string
  locationId: number | null
  locationName: string
  originMonth: string | null
  originMonthLabel: string
  suggestedStartDateIso: string | null
  originToken: string
}

export interface WaitlistCallListItem {
  id: number
  code: string
  fullName: string
  phone: string
  telHref: string
  assigneeName: string | null
  createdAt: string
  createdAtLabel: string
  preferredMonthLabel: string
  href: string
}

export interface ClassWaitlistCallListData {
  classId: number
  className: string
  classHref: string
  isDraft: boolean
  courseTitle: string
  locationName: string
  originMonth: string | null
  originMonthLabel: string
  createdFromGroupAtLabel: string
  totalCount: number
  items: WaitlistCallListItem[]
}

function extractNumericId(raw: unknown): number | null {
  const id = extractRelationId(raw)
  if (typeof id === 'number' && Number.isInteger(id) && id > 0) {
    return id
  }
  if (typeof id === 'string' && /^\d+$/.test(id.trim())) {
    const parsed = Number(id.trim())
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null
  }
  return null
}

function canViewWaitlistCallList(user: TransitionActorUser | null | undefined): boolean {
  if (!user || user.active === false) {
    return false
  }
  return isAdminUser(user) || isConsultantUser(user)
}

/**
 * E6-03 #2 & #3: Server-side validator for `/admin/collections/classes/create?fromWaitlist=1&...`.
 * - Strictly restricted to active `admin` accounts.
 * - Verifies `course` exists in DB (invalid/missing course -> returns `null`, never throws).
 * - Verifies optional `location` exists in DB (invalid location -> ignored as `null`).
 * - Mints a short-lived HMAC-SHA256 `originToken` bound to `(userId, courseId, locationId, month)`
 *   so `Classes` `beforeValidate` hook can stamp `waitlistOrigin` safely without trusting client fields.
 */
export async function resolveClassCreatePrefillFromSearchParams(
  payload: Payload,
  params: {
    user: TransitionActorUser | null | undefined
    searchParams?: Record<string, string | string[] | undefined>
    nowMs?: number
  },
): Promise<VerifiedClassWaitlistPrefill | null> {
  const { user } = params
  if (!user || user.active === false || !isAdminUser(user)) {
    return null
  }
  const adminUserId = extractNumericId(user.id)
  if (adminUserId === null) {
    return null
  }

  const parsed = parseCreateClassFromWaitlistParams(params.searchParams)
  if (!parsed) {
    return null
  }

  const [courseDoc, locationDoc] = await Promise.all([
    payload
      .findByID({
        collection: 'courses',
        id: parsed.courseId,
        depth: 0,
        draft: true,
        overrideAccess: true,
      })
      .catch(() => null),
    parsed.locationId !== null
      ? payload
          .findByID({
            collection: 'locations',
            id: parsed.locationId,
            depth: 0,
            overrideAccess: true,
          })
          .catch(() => null)
      : Promise.resolve(null),
  ])

  if (!courseDoc) {
    return null
  }

  const verifiedLocationId = locationDoc ? locationDoc.id : null
  const prefill = buildClassPrefillFromWaitlistGroup({
    courseId: courseDoc.id,
    locationId: verifiedLocationId,
    preferredMonth: parsed.preferredMonth,
  })

  const nowMs = params.nowMs ?? Date.now()
  const originToken = signWaitlistOriginToken(
    {
      userId: adminUserId,
      courseId: prefill.courseId,
      locationId: prefill.locationId,
      month: prefill.originMonth,
      exp: nowMs + WAITLIST_ORIGIN_TOKEN_TTL_MS,
    },
    payload.secret,
  )

  return {
    courseId: prefill.courseId,
    courseTitle: courseDoc.title?.trim() || `Khóa học #${courseDoc.id}`,
    locationId: prefill.locationId,
    locationName: locationDoc?.name?.trim() || UNSPECIFIED_LOCATION_LABEL,
    originMonth: prefill.originMonth,
    originMonthLabel: prefill.originMonthLabel,
    suggestedStartDateIso: prefill.suggestedStartDateIso,
    originToken,
  }
}

/**
 * E6-03 #4 & #5 (BR-WL-03 / AC-WL-04): Live calling list of `WAITING` registrations
 * matching a class created from a waitlist group:
 * - Same `course` + `location` (or unspecified location if class came from "Chưa chọn địa điểm")
 *   + (`originMonth` OR `"Bất kỳ tháng"`).
 * - Strictly sorted oldest `createdAt` first (earliest waiter called first).
 * - Enforces Payload access control (`overrideAccess: false, user`):
 *   admin sees all, consultant sees own + unassigned, editor/guest denied (`null`).
 * - Strictly read-only: never mutates any registration status or class link.
 */
export async function getClassWaitlistCallList(
  payload: Payload,
  params: {
    classId: number | string
    user: TransitionActorUser | null | undefined
    limit?: number
  },
): Promise<ClassWaitlistCallListData | null> {
  if (!canViewWaitlistCallList(params.user) || !params.user) {
    return null
  }

  const numericClassId = extractNumericId(params.classId)
  if (numericClassId === null) {
    return null
  }

  const classDoc = await payload
    .findByID({
      collection: 'classes',
      id: numericClassId,
      depth: 1,
      draft: true,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!classDoc) {
    return null
  }

  const origin = classDoc.waitlistOrigin
  if (!origin?.createdFromGroupAt) {
    return null
  }

  const courseId = extractNumericId(classDoc.course)
  if (courseId === null) {
    return null
  }
  const locationId = extractNumericId(classDoc.location)

  const courseObj =
    classDoc.course && typeof classDoc.course === 'object'
      ? (classDoc.course as { title?: string })
      : null
  const locationObj =
    classDoc.location && typeof classDoc.location === 'object'
      ? (classDoc.location as { name?: string })
      : null

  const originMonth = normalizeWaitlistMonth(origin.month)
  const effectiveMonth =
    originMonth ?? (classDoc.startDate ? toVnYearMonth(classDoc.startDate) : null)

  const conditions: Where[] = [{ status: { equals: 'WAITING' } }, { course: { equals: courseId } }]

  if (origin.fromUnspecifiedLocation === true) {
    if (locationId !== null) {
      conditions.push({
        or: [
          { preferredLocation: { equals: locationId } },
          { preferredLocation: { exists: false } },
        ],
      })
    } else {
      conditions.push({ preferredLocation: { exists: false } })
    }
  } else if (locationId !== null) {
    conditions.push({ preferredLocation: { equals: locationId } })
  } else {
    conditions.push({ preferredLocation: { exists: false } })
  }

  if (effectiveMonth !== null) {
    conditions.push({
      or: [
        { preferredMonth: { equals: effectiveMonth } },
        { preferredMonth: { exists: false } },
        { preferredMonth: { equals: '' } },
      ],
    })
  } else {
    conditions.push({
      or: [{ preferredMonth: { exists: false } }, { preferredMonth: { equals: '' } }],
    })
  }

  const limit = Math.min(200, Math.max(1, Math.trunc(params.limit ?? 100)))
  const regsRes = await payload.find({
    collection: 'registrations',
    where: { and: conditions },
    sort: 'createdAt',
    limit,
    depth: 1,
    user: params.user as never,
    overrideAccess: false,
  })

  const items: WaitlistCallListItem[] = regsRes.docs.map((reg) => {
    const assigneeObj =
      reg.assignedTo && typeof reg.assignedTo === 'object'
        ? (reg.assignedTo as { name?: string | null; email?: string | null })
        : null
    const cleanPhone = reg.phone.trim()
    return {
      id: reg.id,
      code: reg.code,
      fullName: reg.fullName,
      phone: cleanPhone,
      telHref: `tel:${cleanPhone}`,
      assigneeName: assigneeObj?.name?.trim() || assigneeObj?.email?.trim() || null,
      createdAt: reg.createdAt,
      createdAtLabel: formatVnDateTime(reg.createdAt),
      preferredMonthLabel: formatWaitlistMonthLabel(normalizeWaitlistMonth(reg.preferredMonth)),
      href: `/admin/collections/registrations/${reg.id}`,
    }
  })

  return {
    classId: classDoc.id,
    className:
      classDoc.name?.trim() ||
      `${courseObj?.title?.trim() || `Khóa học #${courseId}`} (Bản nháp #${classDoc.id})`,
    classHref: `/admin/collections/classes/${classDoc.id}`,
    isDraft: classDoc._status !== 'published',
    courseTitle: courseObj?.title?.trim() || `Khóa học #${courseId}`,
    locationName: locationObj?.name?.trim() || UNSPECIFIED_LOCATION_LABEL,
    originMonth,
    originMonthLabel: formatWaitlistMonthLabel(originMonth),
    createdFromGroupAtLabel: formatVnDateTime(origin.createdFromGroupAt),
    totalCount: regsRes.totalDocs,
    items,
  }
}

/**
 * Loads recent non-cancelled classes created from waitlist groups that STILL have
 * pending `WAITING` members to call, for the Dashboard "Lớp mới mở từ nhóm chờ" block.
 * Respects per-user RBAC (`overrideAccess: false`); returns `[]` for editors/guests.
 */
export async function getRecentWaitlistOpenedClasses(
  payload: Payload,
  params: {
    user: TransitionActorUser | null | undefined
    limit?: number
  },
): Promise<ClassWaitlistCallListData[]> {
  if (!canViewWaitlistCallList(params.user) || !params.user) {
    return []
  }

  const maxClasses = Math.min(10, Math.max(1, Math.trunc(params.limit ?? 5)))
  const classesRes = await payload.find({
    collection: 'classes',
    where: {
      and: [{ 'waitlistOrigin.createdFromGroupAt': { exists: true } }, CLASS_NOT_CANCELLED_WHERE],
    },
    sort: '-waitlistOrigin.createdFromGroupAt',
    limit: 15,
    depth: 0,
    draft: true,
    overrideAccess: true,
  })

  if (classesRes.docs.length === 0) {
    return []
  }

  const callLists = await Promise.all(
    classesRes.docs.map((cls) =>
      getClassWaitlistCallList(payload, {
        classId: cls.id,
        user: params.user,
        limit: 50,
      }),
    ),
  )

  return callLists
    .filter((entry): entry is ClassWaitlistCallListData => entry !== null && entry.items.length > 0)
    .slice(0, maxClasses)
}
