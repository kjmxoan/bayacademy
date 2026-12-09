import type { Payload } from 'payload'

import { hasAnyRole, isAdminUser } from '@/access'
import {
  computeClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
  isClassAcceptingRegistration,
} from '@/domain/class'
import {
  buildManualRegistrationActivityNote,
  buildUpcomingMonthOptions,
  createManualRegistrationSchema,
  MANUAL_REGISTRATION_SOURCE_LABELS,
  type ManualRegistrationFieldName,
  type ManualRegistrationInput,
  type ManualRegistrationResult,
  OPEN_REGISTRATION_STATUSES,
  type UpcomingMonthOption,
} from '@/domain/registration'
import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import { DbTransactionUnavailableError } from '@/lib/db-tx'
import { formatVnd } from '@/lib/money'
import { scheduleRegistrationTelegramNotification } from '@/lib/notify/telegram'
import {
  acquireDedupeAdvisoryLock,
  validateRegistrationTargets,
} from '@/lib/registration-submission'
import { extractRelationId } from '@/lib/seo'
import { formatVnDate, toUtcIso } from '@/lib/time'

export interface ManualRegistrationActorUser {
  id: number | string
  roles?: ReadonlyArray<string> | null
  active?: boolean | null
  name?: string | null
  email?: string | null
}

export interface ManualFormCourseOption {
  id: number
  title: string
  acceptsWaitlist: boolean
  availableLocationIds: number[]
}

export interface ManualFormClassOption {
  id: number
  courseId: number
  name: string
  startDateLabel: string
  locationName: string | null
  priceLabel: string
  seatsLeft: number
  capacity: number
  isAccepting: boolean
  statusSummary: string
}

export interface ManualFormLocationOption {
  id: number
  name: string
}

export interface ManualFormAssigneeOption {
  id: number
  name: string
}

export interface ManualRegistrationFormOptions {
  courses: ManualFormCourseOption[]
  classes: ManualFormClassOption[]
  locations: ManualFormLocationOption[]
  months: UpcomingMonthOption[]
  assignees: ManualFormAssigneeOption[]
  isAdmin: boolean
  currentUserId: number
  currentUserName: string
}

function extractNumericId(raw: unknown): number | undefined {
  const id = extractRelationId(raw)
  if (typeof id === 'number' && Number.isInteger(id)) {
    return id
  }
  if (typeof id === 'string' && /^\d+$/.test(id.trim())) {
    return Number(id.trim())
  }
  return undefined
}

function extractNumericIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const ids: number[] = []
  for (const item of raw) {
    const id = extractNumericId(item)
    if (id !== undefined) {
      ids.push(id)
    }
  }
  return ids
}

function extractManualFieldErrors(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
): Partial<Record<ManualRegistrationFieldName, string>> {
  const fieldErrors: Partial<Record<ManualRegistrationFieldName, string>> = {}
  const allowed = new Set<ManualRegistrationFieldName>([
    'type',
    'courseId',
    'classId',
    'fullName',
    'phone',
    'email',
    'zalo',
    'preferredLocationId',
    'preferredMonth',
    'preferredSlot',
    'source',
    'assignedToId',
    'note',
    'consentConfirmed',
  ])

  for (const issue of issues) {
    const firstKey = issue.path[0]
    if (typeof firstKey === 'string' && allowed.has(firstKey as ManualRegistrationFieldName)) {
      const key = firstKey as ManualRegistrationFieldName
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message
      }
    }
  }

  return fieldErrors
}

function resolveUserDisplayName(user: { name?: string | null; email?: string | null }): string {
  const trimmedName = user.name?.trim()
  if (trimmedName) {
    return trimmedName
  }
  const trimmedEmail = user.email?.trim()
  if (trimmedEmail) {
    return trimmedEmail
  }
  return 'Nhân viên'
}

/**
 * E5-10 / BR-REG-10: Loads CMS-driven options (courses, classes with real-time seatsLeft,
 * active locations, VN upcoming months, and active staff assignees for Admin) for the
 * "Tạo phiếu thủ công" Admin form. Returns `null` if user lacks admin/consultant role.
 */
export async function loadManualRegistrationFormOptions(
  payload: Payload,
  user: ManualRegistrationActorUser | null | undefined,
  now: Date = new Date(),
): Promise<ManualRegistrationFormOptions | null> {
  if (!user || user.active === false || !hasAnyRole(user, ['admin', 'consultant'])) {
    return null
  }

  const currentUserId = extractNumericId(user.id)
  if (currentUserId === undefined) {
    return null
  }

  const isAdmin = isAdminUser(user)

  const [coursesRes, classesRes, locationsRes, settings, assigneesRes] = await Promise.all([
    payload.find({
      collection: 'courses',
      where: { _status: { equals: 'published' } },
      sort: 'title',
      limit: 200,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'classes',
      where: {
        and: [
          { _status: { equals: 'published' } },
          { publishStatus: { not_equals: 'cancelled' } },
          { publishStatus: { not_equals: 'hidden' } },
        ],
      },
      sort: 'startDate',
      limit: 300,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'locations',
      where: { active: { equals: true } },
      sort: 'name',
      limit: 100,
      depth: 0,
      overrideAccess: true,
    }),
    payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    }),
    isAdmin
      ? payload.find({
          collection: 'users',
          where: {
            and: [{ active: { equals: true } }, { roles: { in: ['admin', 'consultant'] } }],
          },
          sort: 'name',
          limit: 100,
          depth: 0,
          overrideAccess: true,
        })
      : Promise.resolve({ docs: [] }),
  ])

  const locationMap = new Map<number, string>()
  const locations: ManualFormLocationOption[] = locationsRes.docs.map((loc) => {
    locationMap.set(loc.id, loc.name)
    return { id: loc.id, name: loc.name }
  })

  const classIds = classesRes.docs.map((cls) => cls.id)
  const seatsTakenMap = await loadSeatsTakenByClassIds(payload, classIds)
  const almostFullSeats =
    typeof settings.thresholds?.almostFullSeats === 'number'
      ? settings.thresholds.almostFullSeats
      : DEFAULT_ALMOST_FULL_SEATS

  const classes: ManualFormClassOption[] = []
  for (const cls of classesRes.docs) {
    const courseId = extractNumericId(cls.course)
    if (courseId === undefined) {
      continue
    }
    const seatsTaken = seatsTakenMap.get(String(cls.id)) ?? 0
    const computed = computeClassStatus(
      {
        _status: cls._status,
        publishStatus: cls.publishStatus ?? null,
        startDate: cls.startDate,
        endDate: cls.endDate ?? null,
        registrationDeadline: cls.registrationDeadline ?? null,
        capacity: cls.capacity,
        manuallyClosed: cls.manuallyClosed === true,
        postponed: cls.postponed === true,
      },
      { now, seatsTaken, almostFullSeats },
    )
    const isAccepting = isClassAcceptingRegistration(computed.enrollmentStatus)
    const locId = extractNumericId(cls.location)
    const locationName = locId !== undefined ? (locationMap.get(locId) ?? null) : null
    const startDateLabel = cls.startDate ? formatVnDate(cls.startDate) : ''
    const statusSummary = isAccepting
      ? `Còn ${computed.seatsLeft}/${cls.capacity} chỗ`
      : computed.enrollmentStatus === 'full'
        ? 'Đã đủ chỗ'
        : cls.postponed === true
          ? 'Tạm hoãn'
          : 'Đã đóng đăng ký'

    classes.push({
      id: cls.id,
      courseId,
      name: cls.name,
      startDateLabel,
      locationName,
      priceLabel: formatVnd(cls.priceVnd),
      seatsLeft: computed.seatsLeft,
      capacity: cls.capacity,
      isAccepting,
      statusSummary,
    })
  }

  const courses: ManualFormCourseOption[] = coursesRes.docs.map((course) => ({
    id: course.id,
    title: course.title,
    acceptsWaitlist: course.acceptsWaitlist !== false,
    availableLocationIds: extractNumericIds(course.availableLocations),
  }))

  const assignees: ManualFormAssigneeOption[] = assigneesRes.docs.map((staff) => ({
    id: staff.id,
    name: resolveUserDisplayName(staff),
  }))

  return {
    courses,
    classes,
    locations,
    months: buildUpcomingMonthOptions(now, 12),
    assignees,
    isAdmin,
    currentUserId,
    currentUserName: resolveUserDisplayName(user),
  }
}

/**
 * E5-10 / BR-REG-10 + BR-REG-02 server-authoritative manual registration creation core.
 *
 * Invariants:
 * - Strictly requires an active `admin` or `consultant` user (editors & guests rejected with FORBIDDEN).
 * - Never applies IP rate limit or anti-spam fill-time/honeypot checks to staff.
 * - Shares Zod field validation, VN phone normalization, course/class/location validation,
 *   and transactional `pg_advisory_xact_lock` deduplication with public registration submission.
 * - Rejects `source === 'web'` and missing consent confirmation.
 * - When an open ticket (NEW, CONTACTED, WAITING, HELD) already exists for (phone, course),
 *   does NOT create a new ticket and returns the existing code & ID (`DUPLICATE_OPEN_REGISTRATION`).
 * - Always sets `status = 'NEW'`, `consentAt = now`, `lastActivityAt = now`.
 * - Consultant: automatically assigns `assignedTo = user.id` (rejects attempts to assign to others).
 * - Admin: optionally assigns to any active `admin`/`consultant` user.
 * - Records 1 activity `"Nhân viên tạo phiếu thủ công (nguồn: …)"` with `actor = creator`.
 */
export async function createManualRegistrationCore(params: {
  payload: Payload
  input: ManualRegistrationInput
  user: ManualRegistrationActorUser | null | undefined
  now?: Date
}): Promise<ManualRegistrationResult> {
  const { payload, input, user } = params
  const now = params.now ?? new Date()

  // 1. Authentication & role check
  if (!user || user.active === false || !hasAnyRole(user, ['admin', 'consultant'])) {
    return {
      ok: false,
      errorCode: 'FORBIDDEN',
      error: 'Bạn không có quyền tạo phiếu đăng ký thủ công.',
    }
  }

  const actorUserId = extractNumericId(user.id)
  if (actorUserId === undefined) {
    return {
      ok: false,
      errorCode: 'FORBIDDEN',
      error: 'Tài khoản người thực hiện không hợp lệ.',
    }
  }

  const isAdmin = isAdminUser(user)

  // 2. Shared server-side Zod validation & VN phone normalization (source != web, consent required)
  const schema = createManualRegistrationSchema(now)
  const parsedResult = schema.safeParse(input)
  if (!parsedResult.success) {
    const fieldErrors = extractManualFieldErrors(parsedResult.error.issues)
    const firstMessage =
      parsedResult.error.issues[0]?.message ?? 'Vui lòng kiểm tra lại thông tin đã nhập.'
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      error: firstMessage,
      fieldErrors,
    }
  }

  const parsed = parsedResult.data

  // 3. Resolve & validate assignee according to role (BR-REG-07 + BR-REG-10)
  let resolvedAssigneeId: number | undefined
  let resolvedAssigneeName: string | null = null

  if (!isAdmin) {
    if (parsed.assignedToId !== undefined && parsed.assignedToId !== actorUserId) {
      return {
        ok: false,
        errorCode: 'FORBIDDEN',
        error: 'Tư vấn viên không có quyền gán phiếu cho người khác.',
        fieldErrors: { assignedToId: 'Tư vấn viên chỉ được gán phiếu cho chính mình.' },
      }
    }
    resolvedAssigneeId = actorUserId
    resolvedAssigneeName = resolveUserDisplayName(user)
  } else if (parsed.assignedToId !== undefined) {
    const targetAssignee = await payload
      .findByID({
        collection: 'users',
        id: parsed.assignedToId,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)

    if (!targetAssignee) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        error: 'Người phụ trách được chọn không tồn tại.',
        fieldErrors: { assignedToId: 'Người phụ trách không tồn tại.' },
      }
    }
    if (targetAssignee.active === false) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        error: 'Không thể phân công phiếu cho tài khoản đã bị vô hiệu hóa.',
        fieldErrors: { assignedToId: 'Tài khoản người phụ trách đã bị vô hiệu hóa.' },
      }
    }
    if (!hasAnyRole(targetAssignee, ['admin', 'consultant'])) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        error: 'Người phụ trách phải có vai trò Quản trị viên hoặc Tư vấn viên.',
        fieldErrors: { assignedToId: 'Vai trò người phụ trách không phù hợp.' },
      }
    }
    resolvedAssigneeId = targetAssignee.id
    resolvedAssigneeName = resolveUserDisplayName(targetAssignee)
  }

  // 4. Shared server validation for course, class availability, and preferred location
  const targets = await validateRegistrationTargets({
    payload,
    courseId: parsed.courseId,
    type: parsed.type,
    classId: parsed.classId,
    preferredLocationId: parsed.preferredLocationId,
    now,
    enforceAcceptsWaitlist: true,
  })
  if (!targets.ok) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      error: targets.error,
      ...(targets.fieldErrors ? { fieldErrors: targets.fieldErrors } : {}),
    }
  }

  const {
    courseId,
    courseTitle,
    validatedClassId,
    validatedLocationId,
    validatedLocationName,
    displayClassName,
  } = targets

  // 5. Transactional BR-REG-02 deduplication (pg_advisory_xact_lock) + creation + activity log
  const consentAt = toUtcIso(now)
  const sourceLabel = MANUAL_REGISTRATION_SOURCE_LABELS[parsed.source]

  const transactionID = await payload.db.beginTransaction()
  if (!transactionID) {
    return {
      ok: false,
      errorCode: 'LOCK_UNAVAILABLE',
      error: 'Không thể khởi tạo giao dịch cơ sở dữ liệu. Vui lòng thử lại.',
    }
  }

  const txReq = { transactionID }
  let committed = false

  try {
    await acquireDedupeAdvisoryLock(payload, transactionID, parsed.phone, courseId)

    const existingOpen = await payload.find({
      collection: 'registrations',
      where: {
        and: [
          { phone: { equals: parsed.phone } },
          { course: { equals: courseId } },
          { status: { in: [...OPEN_REGISTRATION_STATUSES] } },
        ],
      },
      sort: '-lastActivityAt',
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req: txReq,
    })

    const existingReg = existingOpen.docs[0]
    if (existingReg) {
      await payload.db.rollbackTransaction(transactionID)
      committed = true

      const existingAssigneeId = extractNumericId(existingReg.assignedTo)
      const canViewExisting =
        isAdmin || existingAssigneeId === undefined || existingAssigneeId === actorUserId

      return {
        ok: false,
        errorCode: 'DUPLICATE_OPEN_REGISTRATION',
        error: `Khách đã có phiếu đang mở: ${existingReg.code}`,
        existingRegistrationId: existingReg.id,
        existingCode: existingReg.code,
        canViewExisting,
      }
    }

    const createdReg = await payload.create({
      collection: 'registrations',
      data: {
        type: parsed.type,
        status: 'NEW',
        fullName: parsed.fullName,
        phone: parsed.phone,
        ...(parsed.email ? { email: parsed.email } : {}),
        ...(parsed.zalo ? { zalo: parsed.zalo } : {}),
        course: courseId,
        ...(validatedClassId !== undefined ? { class: validatedClassId } : {}),
        ...(validatedLocationId !== undefined ? { preferredLocation: validatedLocationId } : {}),
        ...(parsed.preferredMonth ? { preferredMonth: parsed.preferredMonth } : {}),
        ...(parsed.preferredSlot ? { preferredSlot: parsed.preferredSlot } : {}),
        ...(resolvedAssigneeId !== undefined ? { assignedTo: resolvedAssigneeId } : {}),
        source: parsed.source,
        consentConfirmed: true,
        consentAt,
        lastActivityAt: consentAt,
        ...(parsed.note ? { note: parsed.note } : {}),
      } as never,
      overrideAccess: true,
      req: txReq,
    })

    const activityNote = buildManualRegistrationActivityNote({
      sourceLabel,
      type: parsed.type,
      courseTitle,
      className: displayClassName,
    })

    await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: createdReg.id,
        actor: actorUserId,
        kind: 'note',
        toStatus: 'NEW',
        note: activityNote,
        at: consentAt,
      },
      overrideAccess: true,
      req: txReq,
    })

    await payload.db.commitTransaction(transactionID)
    committed = true

    const siteSettings = await payload
      .findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)

    // E5-11: Schedule non-blocking PII-free Telegram alert strictly AFTER DB commit
    scheduleRegistrationTelegramNotification({
      event: 'manual_created',
      registrationId: createdReg.id,
      code: createdReg.code,
      type: parsed.type,
      courseTitle,
      className: displayClassName,
      preferredLocationName: validatedLocationName,
      preferredMonth: parsed.preferredMonth ?? null,
      source: parsed.source,
      createdByStaffName: resolveUserDisplayName(user),
      siteName: siteSettings?.siteName ?? null,
    })

    return {
      ok: true,
      id: createdReg.id,
      code: createdReg.code,
      status: 'NEW',
      type: parsed.type,
      source: parsed.source,
      sourceLabel,
      courseTitle,
      className: displayClassName,
      assignedToId: resolvedAssigneeId ?? null,
      assigneeName: resolvedAssigneeName,
    }
  } catch (error) {
    if (!committed) {
      await payload.db.rollbackTransaction(transactionID)
    }
    if (error instanceof DbTransactionUnavailableError) {
      return {
        ok: false,
        errorCode: 'LOCK_UNAVAILABLE',
        error: 'Không thể khóa dữ liệu chống trùng phiếu. Vui lòng thử lại.',
      }
    }
    throw error
  }
}
