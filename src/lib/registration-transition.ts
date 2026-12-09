import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { isAdminUser, isConsultantUser, isEditorUser } from '@/access'
import {
  computeClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
  isClassAcceptingRegistration,
} from '@/domain/class'
import { DomainError } from '@/domain/errors'
import {
  canTransition,
  getAvailableTransitions,
  isOpenRegistrationStatus,
  OPEN_REGISTRATION_STATUSES,
  type RegistrationCancelReasonType,
  type RegistrationStatus,
  REGISTRATION_STATUS_LABELS,
  type TransitionActorRole,
  type TransitionErrorCode,
  type TransitionRule,
} from '@/domain/registration'
import { revalidatePublicCache } from '@/lib/cache'
import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import { getTxDb } from '@/lib/db-tx'
import { formatVnd } from '@/lib/money'
import { extractRelationId } from '@/lib/seo'
import { formatVnDate, toUtcIso } from '@/lib/time'
import type { Class as ClassDoc, Registration, RegistrationActivity } from '@/payload-types'

export type RegistrationTransitionErrorCode =
  | TransitionErrorCode
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_ASSIGNED'
  | 'NOT_FOUND'
  | 'REASON_REQUIRED'
  | 'PRECONDITION_FAILED'
  | 'SEAT_UNAVAILABLE'
  | 'INSUFFICIENT_PAYMENT'
  | 'LOCK_UNAVAILABLE'
  | 'OPEN_REGISTRATION_CONFLICT'

export class RegistrationTransitionError extends DomainError<RegistrationTransitionErrorCode> {
  readonly statusCode: number

  constructor(code: RegistrationTransitionErrorCode, message: string, statusCode: number) {
    super(code, message)
    this.name = 'RegistrationTransitionError'
    this.statusCode = statusCode
  }
}

export interface TransitionActorUser {
  id?: number | string
  roles?: unknown
  active?: unknown
}

export interface TransitionRegistrationParams {
  registrationId: number | string
  to: RegistrationStatus
  classId?: number | string | null
  reason?: string | null
  cancelReasonType?: RegistrationCancelReasonType | null
  preferredLocationId?: number | string | null
  user?: TransitionActorUser | null
  isSystem?: boolean
  now?: Date
}

export interface TransitionRegistrationResult {
  registration: Registration
  activity: RegistrationActivity
}

export interface SwitchRegistrationClassParams {
  registrationId: number | string
  targetClassId: number | string
  reason?: string | null
  user?: TransitionActorUser | null
  now?: Date
}

export interface SwitchRegistrationClassResult {
  registration: Registration
  activity: RegistrationActivity
  fromClassId: number | null
  fromClassName: string | null
  toClassId: number
  toClassName: string
}

export interface RegistrationHoldableClassOption {
  id: number
  name: string
  startDateLabel: string
  locationLabel: string
  priceVnd: number
  priceLabel: string
  capacity: number
  seatsTaken: number
  seatsLeft: number
  enrollmentStatus: 'open' | 'almost_full'
}

export interface RegistrationTransitionPanelOption {
  to: RegistrationStatus
  buttonLabel: string
  buttonTone: TransitionRule['buttonTone']
  requiresReason: boolean
  requiresPreferredLocation: boolean
  requiresClass: boolean
  reasonPlaceholder: string
  conditionHint: string
}

export interface RegistrationTransitionPanelState {
  registrationId: number | string
  code: string
  currentStatus: RegistrationStatus
  currentStatusLabel: string
  canAct: boolean
  needsClaim: boolean
  canSwitchClass: boolean
  currentClassId: number | null
  currentClassName: string | null
  hasPreferredLocation: boolean
  hasCallActivity: boolean
  paymentSummary: {
    amountDueVnd: number
    totalPaidVnd: number
    remainingVnd: number
  } | null
  availableLocations: Array<{ id: number; name: string }>
  holdableClasses: RegistrationHoldableClassOption[]
  transitions: RegistrationTransitionPanelOption[]
}

const MAX_LOCK_RETRY_ATTEMPTS = 3

export const LOCK_UNAVAILABLE_MESSAGE =
  'Không thể khóa dữ liệu để giữ chỗ an toàn. Vui lòng thử lại.'

function resolveUserTransitionRole(
  user: TransitionActorUser | null | undefined,
): TransitionActorRole | null {
  if (!user || user.active === false) {
    return null
  }
  if (isAdminUser(user)) {
    return 'admin'
  }
  if (isConsultantUser(user)) {
    return 'consultant'
  }
  if (isEditorUser(user)) {
    return 'editor'
  }
  return null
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

function getTransitionErrorHttpStatus(code: TransitionErrorCode): number {
  switch (code) {
    case 'FORBIDDEN_TRANSITION':
      return 403
    case 'NOT_IMPLEMENTED_YET':
      return 501
    case 'INVALID_TRANSITION':
      return 400
  }
}

function requireTransitionTxDb(payload: Payload, transactionID: string | number) {
  const txDb = getTxDb(payload, transactionID)
  if (!txDb) {
    throw new RegistrationTransitionError('LOCK_UNAVAILABLE', LOCK_UNAVAILABLE_MESSAGE, 503)
  }
  return txDb
}

/**
 * BR-REG-05 / BR-REG-06: Locks class rows in strictly ascending numeric ID order BEFORE any
 * registration row lock to guarantee deadlock freedom across concurrent hold, release, and switch.
 * Fails closed with `LOCK_UNAVAILABLE` if the transactional Drizzle handle is unavailable.
 */
export async function lockClassRowsForUpdate(
  payload: Payload,
  transactionID: string | number,
  classIds: readonly number[],
): Promise<Set<number>> {
  const txDb = requireTransitionTxDb(payload, transactionID)
  const uniqueSorted = Array.from(
    new Set(classIds.filter((id) => Number.isInteger(id) && id > 0)),
  ).sort((a, b) => a - b)

  for (const classId of uniqueSorted) {
    await txDb.execute(sql`SELECT id FROM "classes" WHERE id = ${classId} FOR UPDATE`)
  }
  return new Set(uniqueSorted)
}

/**
 * Locks a registration row inside the active transaction (`FOR UPDATE`).
 * Fails closed with `LOCK_UNAVAILABLE` if the transactional Drizzle handle is unavailable.
 */
export async function lockRegistrationRowForUpdate(
  payload: Payload,
  transactionID: string | number,
  registrationId: number,
): Promise<void> {
  const txDb = requireTransitionTxDb(payload, transactionID)
  await txDb.execute(sql`SELECT id FROM "registrations" WHERE id = ${registrationId} FOR UPDATE`)
}

/**
 * BR-CLS-02 / BR-REG-05: Recounts seatsTaken (HELD + PAID) inside the active transaction while
 * holding the `FOR UPDATE` row lock on the target class.
 * Fails closed with `LOCK_UNAVAILABLE` (no unlocked fallback) if the transactional handle is missing.
 */
export async function countClassSeatsTakenInTx(
  payload: Payload,
  transactionID: string | number,
  classId: number,
): Promise<number> {
  const txDb = requireTransitionTxDb(payload, transactionID)

  const rawResult = await txDb.execute(
    sql`SELECT COUNT(*)::int AS taken FROM "registrations" WHERE class_id = ${classId} AND status IN ('HELD', 'PAID')`,
  )
  const rows = Array.isArray(rawResult)
    ? rawResult
    : ((rawResult as { rows?: Array<Record<string, unknown>> } | null)?.rows ?? [])
  const rawTaken = rows[0]?.taken
  const parsed = typeof rawTaken === 'number' ? rawTaken : Number(rawTaken ?? 0)
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0
}

/**
 * BR-REG-08 / AC-REG-08: Sums all non-cancelled (`status = 'recorded'`) payments for a registration
 * inside the active transaction while holding the registration row lock (`FOR UPDATE`).
 * Fails closed with `LOCK_UNAVAILABLE` if the transactional handle is unavailable.
 */
export async function sumRecordedPaymentsInTx(
  payload: Payload,
  transactionID: string | number,
  registrationId: number,
): Promise<number> {
  const txDb = requireTransitionTxDb(payload, transactionID)

  const rawResult = await txDb.execute(
    sql`SELECT COALESCE(SUM(amount_vnd), 0)::bigint AS total FROM "payments" WHERE registration_id = ${registrationId} AND status = 'recorded'`,
  )
  const rows = Array.isArray(rawResult)
    ? rawResult
    : ((rawResult as { rows?: Array<Record<string, unknown>> } | null)?.rows ?? [])
  const rawTotal = rows[0]?.total
  const parsed = typeof rawTotal === 'number' ? rawTotal : Number(rawTotal ?? 0)
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0
}

async function loadAlmostFullSeatsThreshold(payload: Payload): Promise<number> {
  try {
    const settings = await payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })
    if (
      typeof settings.thresholds?.almostFullSeats === 'number' &&
      Number.isInteger(settings.thresholds.almostFullSeats) &&
      settings.thresholds.almostFullSeats >= 0
    ) {
      return settings.thresholds.almostFullSeats
    }
  } catch {
    // Fall back to canonical default
  }
  return DEFAULT_ALMOST_FULL_SEATS
}

async function revalidateCourseSeatCaches(
  payload: Payload,
  courseId: number | undefined,
): Promise<void> {
  let courseSlug: string | null = null
  if (courseId !== undefined) {
    try {
      const courseDoc = await payload.findByID({
        collection: 'courses',
        id: courseId,
        depth: 0,
        overrideAccess: true,
      })
      if (typeof courseDoc?.slug === 'string' && courseDoc.slug.trim().length > 0) {
        courseSlug = courseDoc.slug.trim()
      }
    } catch {
      // Still revalidate generic course/home caches below
    }
  }
  revalidatePublicCache('classes', courseSlug ? { slug: courseSlug } : null)
}

async function revalidateCourseWaitlistCaches(
  payload: Payload,
  courseId: number | undefined,
): Promise<void> {
  let courseSlug: string | null = null
  if (courseId !== undefined) {
    try {
      const courseDoc = await payload.findByID({
        collection: 'courses',
        id: courseId,
        depth: 0,
        overrideAccess: true,
      })
      if (typeof courseDoc?.slug === 'string' && courseDoc.slug.trim().length > 0) {
        courseSlug = courseDoc.slug.trim()
      }
    } catch {
      // Fall back to generic waitlist revalidation below
    }
  }
  revalidatePublicCache('waitlist', courseSlug ? { slug: courseSlug } : null)
}

/**
 * BR-REG-05 / BR-CLS-03: Validates a locked target class inside the transaction and recounts seatsTaken.
 */
async function validateHoldableClassInTx(params: {
  payload: Payload
  transactionID: string | number
  targetClassId: number
  expectedCourseId: number | undefined
  almostFullSeats: number
  now: Date
}): Promise<ClassDoc> {
  const { payload, transactionID, targetClassId, expectedCourseId, almostFullSeats, now } = params
  const txReq = { transactionID }

  const targetClass = await payload
    .findByID({
      collection: 'classes',
      id: targetClassId,
      depth: 0,
      overrideAccess: true,
      req: txReq,
    })
    .catch(() => null)

  if (!targetClass) {
    throw new RegistrationTransitionError(
      'PRECONDITION_FAILED',
      'Không tìm thấy lớp học được chọn để giữ chỗ.',
      400,
    )
  }

  if (targetClass._status !== 'published') {
    throw new RegistrationTransitionError(
      'PRECONDITION_FAILED',
      `Lớp "${targetClass.name}" chưa xuất bản nên không thể giữ chỗ.`,
      400,
    )
  }

  if (targetClass.publishStatus === 'cancelled') {
    throw new RegistrationTransitionError(
      'PRECONDITION_FAILED',
      `Lớp "${targetClass.name}" đã bị hủy nên không thể giữ chỗ.`,
      400,
    )
  }

  if (targetClass.publishStatus === 'hidden') {
    throw new RegistrationTransitionError(
      'PRECONDITION_FAILED',
      `Lớp "${targetClass.name}" đang tạm ẩn nên không thể giữ chỗ.`,
      400,
    )
  }

  const targetCourseId = extractNumericId(targetClass.course)
  if (expectedCourseId === undefined || targetCourseId !== expectedCourseId) {
    throw new RegistrationTransitionError(
      'PRECONDITION_FAILED',
      `Lớp "${targetClass.name}" không thuộc khóa học của phiếu đăng ký này.`,
      400,
    )
  }

  const seatsTaken = await countClassSeatsTakenInTx(payload, transactionID, targetClass.id)
  const computed = computeClassStatus(
    {
      _status: targetClass._status,
      publishStatus: targetClass.publishStatus ?? null,
      startDate: targetClass.startDate,
      endDate: targetClass.endDate ?? null,
      registrationDeadline: targetClass.registrationDeadline ?? null,
      capacity: targetClass.capacity,
      manuallyClosed: targetClass.manuallyClosed === true,
      postponed: targetClass.postponed === true,
    },
    {
      now,
      seatsTaken,
      almostFullSeats,
    },
  )

  if (computed.postponed) {
    throw new RegistrationTransitionError(
      'PRECONDITION_FAILED',
      `Lớp "${targetClass.name}" hiện đang tạm hoãn, không thể giữ chỗ.`,
      400,
    )
  }

  if (computed.seatsLeft < 1 || computed.enrollmentStatus === 'full') {
    throw new RegistrationTransitionError(
      'SEAT_UNAVAILABLE',
      `Lớp "${targetClass.name}" đã hết chỗ trống (0/${targetClass.capacity} chỗ). Vui lòng chọn lớp khác hoặc chuyển phiếu sang Đang chờ lớp.`,
      409,
    )
  }

  if (!isClassAcceptingRegistration(computed.enrollmentStatus)) {
    throw new RegistrationTransitionError(
      'PRECONDITION_FAILED',
      `Lớp "${targetClass.name}" đã đóng đăng ký hoặc đã khai giảng, không thể giữ chỗ.`,
      400,
    )
  }

  return targetClass
}

/**
 * Defensive conflict guard for any transition from a closed status into an open status
 * (`NEW`, `CONTACTED`, `WAITING`, `HELD`). Prevents hitting the PostgreSQL partial unique index
 * `registrations_open_phone_course_unique_idx` with a raw 500 error and surfaces the conflicting code.
 */
export async function assertNoOpenRegistrationConflict(params: {
  payload: Payload
  phone: string
  courseId: number
  excludeRegistrationId: number | string
  req?: { transactionID?: string | number }
}): Promise<void> {
  const existing = await params.payload.find({
    collection: 'registrations',
    where: {
      and: [
        { phone: { equals: params.phone } },
        { course: { equals: params.courseId } },
        { status: { in: [...OPEN_REGISTRATION_STATUSES] } },
        { id: { not_equals: params.excludeRegistrationId } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    ...(params.req ? { req: params.req } : {}),
  })

  const conflict = existing.docs[0]
  if (conflict) {
    throw new RegistrationTransitionError(
      'OPEN_REGISTRATION_CONFLICT',
      `Khách đã có phiếu đang mở cho khóa này: ${conflict.code}`,
      409,
    )
  }
}

function isOpenUniqueIndexViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false
  }
  const errObj = error as {
    code?: unknown
    constraint?: unknown
    message?: unknown
    cause?: unknown
  }
  const code = errObj.code ?? (errObj.cause as { code?: unknown } | undefined)?.code
  const constraint =
    errObj.constraint ?? (errObj.cause as { constraint?: unknown } | undefined)?.constraint
  const message = String(errObj.message ?? '')

  if (code === '23505') {
    if (
      typeof constraint === 'string' &&
      constraint.includes('registrations_open_phone_course_unique_idx')
    ) {
      return true
    }
    if (message.includes('registrations_open_phone_course_unique_idx')) {
      return true
    }
  }

  return false
}

/**
 * Maps a PostgreSQL 23505 unique-index error on `registrations_open_phone_course_unique_idx`
 * into a friendly 409 DomainError citing the existing open registration code (never 500).
 */
export async function mapOpenConflictDbError(
  error: unknown,
  lookupExistingOpenCode: () => Promise<string | null>,
): Promise<RegistrationTransitionError | null> {
  if (!isOpenUniqueIndexViolation(error)) {
    return null
  }
  const existingCode = await lookupExistingOpenCode().catch(() => null)
  const message = existingCode
    ? `Khách đã có phiếu đang mở cho khóa này: ${existingCode}`
    : 'Khách đã có phiếu đang mở cho khóa học này.'
  return new RegistrationTransitionError('OPEN_REGISTRATION_CONFLICT', message, 409)
}

/**
 * Shared transactional core for releasing a `HELD` registration back to `CONTACTED` or `CANCELLED`
 * inside an already-open transaction where the class row and registration row are locked `FOR UPDATE`.
 *
 * Used by both `transitionRegistration` (E5-05 manual release) and `cancelClass` (E4-04 BR-CLS-06)
 * so both paths enforce `canTransition`, clear `class` and `heldAt`, update `lastActivityAt`,
 * and write exactly 1 `status_change` activity atomically.
 */
export async function applyHeldSeatReleaseInTx(params: {
  payload: Payload
  transactionID: string | number
  registration: Registration
  to: 'CONTACTED' | 'CANCELLED'
  actorUserId: number | null
  actorRole: TransitionActorRole
  activityNote: string
  cancelReason?: string | null
  cancelReasonType?: RegistrationCancelReasonType | null
  nowUtcIso: string
}): Promise<TransitionRegistrationResult> {
  const from = params.registration.status as RegistrationStatus
  const check = canTransition(from, params.to, params.actorRole)
  if (!check.ok) {
    throw new RegistrationTransitionError(
      check.code,
      check.message,
      getTransitionErrorHttpStatus(check.code),
    )
  }

  const txReq = { transactionID: params.transactionID }
  const updateData: Record<string, unknown> = {
    status: params.to,
    class: null,
    heldAt: null,
    lastActivityAt: params.nowUtcIso,
  }

  if (params.to === 'CANCELLED') {
    updateData.cancelledAt = params.nowUtcIso
    if (params.cancelReason) {
      updateData.cancelReason = params.cancelReason
    }
    if (params.cancelReasonType) {
      updateData.cancelReasonType = params.cancelReasonType
    }
  }

  const updatedRegistration = await params.payload.update({
    collection: 'registrations',
    id: params.registration.id,
    data: updateData,
    depth: 0,
    context: { allowStatusTransition: true },
    overrideAccess: true,
    req: txReq,
  })

  const activity = await params.payload.create({
    collection: 'registration-activities',
    context: { systemActivity: true },
    data: {
      registration: params.registration.id,
      actor: params.actorUserId,
      kind: 'status_change',
      fromStatus: from,
      toStatus: params.to,
      note: params.activityNote,
      at: params.nowUtcIso,
    },
    overrideAccess: true,
    req: txReq,
  })

  return {
    registration: updatedRegistration,
    activity,
  }
}

/**
 * E5-04 + E5-05 single authoritative status transition service (BR-REG-04, BR-REG-05, AC-REG-05,
 * AC-REG-06, AC-REG-09, AC-REG-10).
 *
 * Concurrency & locking order:
 * - Always acquires `FOR UPDATE` row locks on `classes` (in ascending ID order) FIRST, then
 *   locks the `registrations` row, eliminating deadlocks with concurrent holds, releases, and switches.
 * - For `CONTACTED -> HELD`, recounts seatsTaken inside the transaction, enforces `seatsLeft >= 1`
 *   and `open`/`almost_full` on a published class of the same course, assigns `class`, `heldAt`,
 *   `amountDueVnd = class.priceVnd`, and auto-assigns unassigned tickets to the holding consultant.
 * - For `HELD -> CONTACTED/CANCELLED` (Admin only), locks the class row, frees the seat, and
 *   includes the released class name in the audit activity.
 * - Immediately revalidates `/`, `/courses/`, and `/courses/{slug}/` whenever seat availability changes.
 */
export async function transitionRegistration(
  payload: Payload,
  params: TransitionRegistrationParams,
): Promise<TransitionRegistrationResult> {
  const now = params.now ?? new Date()
  const nowUtcIso = toUtcIso(now)

  let actorRole: TransitionActorRole
  let actorUserId: number | null = null

  if (params.isSystem === true) {
    actorRole = 'system'
    actorUserId = null
  } else {
    if (!params.user) {
      throw new RegistrationTransitionError(
        'UNAUTHORIZED',
        'Vui lòng đăng nhập để thực hiện chuyển trạng thái phiếu.',
        401,
      )
    }
    const resolvedRole = resolveUserTransitionRole(params.user)
    if (!resolvedRole || resolvedRole === 'editor') {
      throw new RegistrationTransitionError(
        'FORBIDDEN',
        'Bạn không có quyền xử lý phiếu đăng ký.',
        403,
      )
    }
    actorRole = resolvedRole
    const numericActorId = extractNumericId(params.user.id)
    if (numericActorId === undefined) {
      throw new RegistrationTransitionError('UNAUTHORIZED', 'Tài khoản không hợp lệ.', 401)
    }
    actorUserId = numericActorId
  }

  const numericRegId = extractNumericId(params.registrationId)
  if (numericRegId === undefined) {
    throw new RegistrationTransitionError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
  }

  const explicitTargetClassId =
    params.classId !== undefined && params.classId !== null && params.classId !== ''
      ? extractNumericId(params.classId)
      : undefined
  if (
    params.classId !== undefined &&
    params.classId !== null &&
    params.classId !== '' &&
    explicitTargetClassId === undefined
  ) {
    throw new RegistrationTransitionError(
      'PRECONDITION_FAILED',
      'Mã lớp học được chọn không hợp lệ.',
      400,
    )
  }

  const almostFullSeats =
    params.to === 'HELD' ? await loadAlmostFullSeatsThreshold(payload) : DEFAULT_ALMOST_FULL_SEATS

  for (let attempt = 0; attempt < MAX_LOCK_RETRY_ATTEMPTS; attempt += 1) {
    // Non-locking peek to discover candidate class IDs so we lock `classes` BEFORE `registrations`
    const peekReg = await payload
      .findByID({
        collection: 'registrations',
        id: numericRegId,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)

    if (!peekReg) {
      throw new RegistrationTransitionError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
    }

    const peekedClassId = extractNumericId(peekReg.class)
    const candidateClassIds: number[] = []
    if (params.to === 'HELD') {
      const targetId = explicitTargetClassId ?? peekedClassId
      if (targetId !== undefined) {
        candidateClassIds.push(targetId)
      }
    }
    if (peekReg.status === 'HELD' && peekedClassId !== undefined) {
      candidateClassIds.push(peekedClassId)
    }

    const transactionID = await payload.db.beginTransaction()
    if (!transactionID) {
      throw new Error('Failed to start database transaction for registration transition')
    }

    const txReq = { transactionID }
    let committed = false
    let needsRetry = false
    let shouldRevalidateSeats = false
    let revalidationCourseId: number | undefined

    try {
      // Fixed lock hierarchy: classes (ascending ID) FIRST -> registration row SECOND
      const lockedClassIds = await lockClassRowsForUpdate(payload, transactionID, candidateClassIds)
      await lockRegistrationRowForUpdate(payload, transactionID, numericRegId)

      const registration = await payload
        .findByID({
          collection: 'registrations',
          id: numericRegId,
          depth: 0,
          overrideAccess: true,
          req: txReq,
        })
        .catch(() => null)

      if (!registration) {
        throw new RegistrationTransitionError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
      }

      const from = registration.status as RegistrationStatus
      const to = params.to
      const actualCurrentClassId = extractNumericId(registration.class)
      const actualTargetHoldClassId =
        to === 'HELD' ? (explicitTargetClassId ?? actualCurrentClassId) : undefined

      // If another concurrent tx changed registration.class before our lock, rollback & retry cleanly
      const missingHoldLock =
        to === 'HELD' &&
        actualTargetHoldClassId !== undefined &&
        !lockedClassIds.has(actualTargetHoldClassId)
      const missingReleaseLock =
        from === 'HELD' &&
        actualCurrentClassId !== undefined &&
        !lockedClassIds.has(actualCurrentClassId)

      if (missingHoldLock || missingReleaseLock) {
        needsRetry = true
        await payload.db.rollbackTransaction(transactionID)
        continue
      }

      // Consultant ownership check (BR-REG-07, AC-REG-11, E5-06):
      // Consultants MUST claim an unassigned ticket ("Nhận phiếu") before processing it.
      const currentAssigneeId = extractNumericId(registration.assignedTo)
      if (actorRole === 'consultant') {
        if (currentAssigneeId === undefined) {
          throw new RegistrationTransitionError(
            'NOT_ASSIGNED',
            'Hãy bấm Nhận phiếu trước khi xử lý.',
            403,
          )
        }
        if (currentAssigneeId !== actorUserId) {
          throw new RegistrationTransitionError(
            'FORBIDDEN',
            'Bạn chỉ được chuyển trạng thái phiếu được giao cho mình.',
            403,
          )
        }
      }

      const check = canTransition(from, to, actorRole)
      if (!check.ok) {
        throw new RegistrationTransitionError(
          check.code,
          check.message,
          getTransitionErrorHttpStatus(check.code),
        )
      }

      const { rule } = check
      const trimmedReason = params.reason?.trim() ?? ''

      // Enforce required reasons per BR-REG-04
      if (rule.reasonMode === 'required' && trimmedReason.length === 0) {
        throw new RegistrationTransitionError(
          'REASON_REQUIRED',
          rule.conditionHint || 'Vui lòng nhập lý do chuyển trạng thái.',
          400,
        )
      }

      if (rule.reasonMode === 'required_without_call' && trimmedReason.length === 0) {
        const existingCalls = await payload.count({
          collection: 'registration-activities',
          where: {
            and: [{ registration: { equals: registration.id } }, { kind: { equals: 'call' } }],
          },
          overrideAccess: true,
          req: txReq,
        })
        if (existingCalls.totalDocs === 0) {
          throw new RegistrationTransitionError(
            'REASON_REQUIRED',
            'Vui lòng nhập ghi chú liên hệ hoặc ghi nhận nhật ký cuộc gọi trước khi chuyển sang Đã liên hệ.',
            400,
          )
        }
      }

      // Precondition: CONTACTED -> WAITING requires preferredLocation (existing or provided)
      let resolvedPreferredLocationId = extractNumericId(registration.preferredLocation)
      if (rule.requiresPreferredLocation) {
        const candidateLocationId =
          params.preferredLocationId !== undefined &&
          params.preferredLocationId !== null &&
          params.preferredLocationId !== ''
            ? extractNumericId(params.preferredLocationId)
            : resolvedPreferredLocationId

        if (candidateLocationId === undefined) {
          throw new RegistrationTransitionError(
            'PRECONDITION_FAILED',
            'Phiếu cần có địa điểm học mong muốn trước khi chuyển sang Đang chờ lớp.',
            400,
          )
        }

        const locationDoc = await payload
          .findByID({
            collection: 'locations',
            id: candidateLocationId,
            depth: 0,
            overrideAccess: true,
            req: txReq,
          })
          .catch(() => null)
        if (!locationDoc) {
          throw new RegistrationTransitionError(
            'PRECONDITION_FAILED',
            'Địa điểm học mong muốn không tồn tại.',
            400,
          )
        }
        resolvedPreferredLocationId = locationDoc.id
      }

      const regCourseId = extractNumericId(registration.course)
      revalidationCourseId = regCourseId

      // Precondition: CONTACTED -> HELD (BR-REG-05)
      let heldClassDoc: ClassDoc | null = null
      if (to === 'HELD') {
        if (actualTargetHoldClassId === undefined) {
          throw new RegistrationTransitionError(
            'PRECONDITION_FAILED',
            'Vui lòng chọn lớp học còn chỗ để giữ chỗ.',
            400,
          )
        }

        heldClassDoc = await validateHoldableClassInTx({
          payload,
          transactionID,
          targetClassId: actualTargetHoldClassId,
          expectedCourseId: regCourseId,
          almostFullSeats,
          now,
        })
        shouldRevalidateSeats = true
      }

      // Seat release metadata: HELD -> CONTACTED / CANCELLED (Admin only, locked class row)
      let releasedClassName: string | null = null
      if (from === 'HELD' && (to === 'CONTACTED' || to === 'CANCELLED')) {
        shouldRevalidateSeats = true
        if (actualCurrentClassId !== undefined) {
          const releasedClass = await payload
            .findByID({
              collection: 'classes',
              id: actualCurrentClassId,
              depth: 0,
              overrideAccess: true,
              req: txReq,
            })
            .catch(() => null)
          releasedClassName = releasedClass?.name ?? null
        }
      }

      // Precondition: HELD -> PAID requires sum of recorded payments >= amountDueVnd (BR-REG-08, AC-REG-08)
      let paidConfirmSummary: { amountDueVnd: number; totalPaidVnd: number } | null = null
      if (from === 'HELD' && to === 'PAID') {
        let resolvedAmountDue =
          typeof registration.amountDueVnd === 'number' &&
          Number.isSafeInteger(registration.amountDueVnd) &&
          registration.amountDueVnd >= 0
            ? registration.amountDueVnd
            : undefined

        if (resolvedAmountDue === undefined && actualCurrentClassId !== undefined) {
          const linkedClass = await payload
            .findByID({
              collection: 'classes',
              id: actualCurrentClassId,
              depth: 0,
              overrideAccess: true,
              req: txReq,
            })
            .catch(() => null)
          if (
            linkedClass &&
            typeof linkedClass.priceVnd === 'number' &&
            Number.isSafeInteger(linkedClass.priceVnd) &&
            linkedClass.priceVnd >= 0
          ) {
            resolvedAmountDue = linkedClass.priceVnd
          }
        }

        if (resolvedAmountDue === undefined) {
          throw new RegistrationTransitionError(
            'PRECONDITION_FAILED',
            'Phiếu chưa xác định số tiền học phí cần thu nên chưa thể xác nhận Đã thanh toán.',
            400,
          )
        }

        const totalPaidVnd = await sumRecordedPaymentsInTx(payload, transactionID, registration.id)
        if (totalPaidVnd < resolvedAmountDue) {
          const shortfall = resolvedAmountDue - totalPaidVnd
          throw new RegistrationTransitionError(
            'INSUFFICIENT_PAYMENT',
            `Chưa đủ học phí để xác nhận Đã thanh toán. Còn thiếu ${formatVnd(shortfall)} (đã thu ${formatVnd(totalPaidVnd)} / cần thu ${formatVnd(resolvedAmountDue)}).`,
            400,
          )
        }

        paidConfirmSummary = {
          amountDueVnd: resolvedAmountDue,
          totalPaidVnd,
        }
      }

      // Precondition: PAID -> COMPLETED requires linked class progressStatus === 'finished'
      if (rule.requiresFinishedClass) {
        const classId = extractNumericId(registration.class)
        if (classId === undefined) {
          throw new RegistrationTransitionError(
            'PRECONDITION_FAILED',
            'Phiếu chưa gắn lớp học nên chưa thể đánh dấu Hoàn thành.',
            400,
          )
        }
        const cls = await payload
          .findByID({
            collection: 'classes',
            id: classId,
            depth: 0,
            overrideAccess: true,
            req: txReq,
          })
          .catch(() => null)
        if (!cls) {
          throw new RegistrationTransitionError(
            'PRECONDITION_FAILED',
            'Không tìm thấy lớp học gắn với phiếu này.',
            400,
          )
        }
        if (cls.publishStatus === 'cancelled') {
          throw new RegistrationTransitionError(
            'PRECONDITION_FAILED',
            'Không thể chuyển sang Hoàn thành vì lớp học gắn với phiếu này đã bị hủy. Vui lòng xử lý hoàn tiền hoặc chuyển lớp.',
            400,
          )
        }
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
          { now, seatsTaken: 0 },
        )
        if (computed.progressStatus !== 'finished') {
          throw new RegistrationTransitionError(
            'PRECONDITION_FAILED',
            'Chỉ có thể chuyển sang Hoàn thành khi lớp học đã kết thúc.',
            400,
          )
        }
      }

      // Defensive unique-index guard when reopening from non-open to open status
      if (!isOpenRegistrationStatus(from) && isOpenRegistrationStatus(to) && regCourseId) {
        await assertNoOpenRegistrationConflict({
          payload,
          phone: registration.phone,
          courseId: regCourseId,
          excludeRegistrationId: registration.id,
          req: txReq,
        })
      }

      // Shared HELD seat-release path (E5-05 / E4-04): clears class + heldAt, logs 1 status_change
      if (from === 'HELD' && (to === 'CONTACTED' || to === 'CANCELLED')) {
        const releaseActivityNote =
          releasedClassName && !trimmedReason.includes(releasedClassName)
            ? `Trả chỗ lớp ${releasedClassName} — ${trimmedReason}`
            : trimmedReason

        const released = await applyHeldSeatReleaseInTx({
          payload,
          transactionID,
          registration,
          to,
          actorUserId,
          actorRole,
          activityNote: releaseActivityNote,
          cancelReason: to === 'CANCELLED' ? trimmedReason : null,
          cancelReasonType: to === 'CANCELLED' ? (params.cancelReasonType ?? null) : null,
          nowUtcIso,
        })

        await payload.db.commitTransaction(transactionID)
        committed = true

        if (shouldRevalidateSeats) {
          await revalidateCourseSeatCaches(payload, revalidationCourseId)
        }

        return released
      }

      // Build atomic status update payload
      const updateData: Record<string, unknown> = {
        status: to,
        lastActivityAt: nowUtcIso,
      }

      if (to === 'HELD' && heldClassDoc) {
        updateData.class = heldClassDoc.id
        updateData.heldAt = nowUtcIso
        updateData.amountDueVnd = heldClassDoc.priceVnd
      }

      if (to === 'PAID' && paidConfirmSummary) {
        updateData.paidAt = nowUtcIso
        if (
          typeof registration.amountDueVnd !== 'number' ||
          !Number.isSafeInteger(registration.amountDueVnd)
        ) {
          updateData.amountDueVnd = paidConfirmSummary.amountDueVnd
        }
      }

      if (to === 'CANCELLED') {
        updateData.cancelledAt = nowUtcIso
        updateData.cancelReason = trimmedReason
        if (params.cancelReasonType) {
          updateData.cancelReasonType = params.cancelReasonType
        }
      }

      if (
        rule.requiresPreferredLocation &&
        resolvedPreferredLocationId !== undefined &&
        resolvedPreferredLocationId !== extractNumericId(registration.preferredLocation)
      ) {
        updateData.preferredLocation = resolvedPreferredLocationId
      }

      let updatedRegistration: Registration
      try {
        updatedRegistration = await payload.update({
          collection: 'registrations',
          id: registration.id,
          data: updateData,
          depth: 0,
          context: { allowStatusTransition: true },
          overrideAccess: true,
          req: txReq,
        })
      } catch (updateErr) {
        const mapped = await mapOpenConflictDbError(updateErr, async () => {
          if (!regCourseId) {
            return null
          }
          const openRes = await payload.find({
            collection: 'registrations',
            where: {
              and: [
                { phone: { equals: registration.phone } },
                { course: { equals: regCourseId } },
                { status: { in: [...OPEN_REGISTRATION_STATUSES] } },
                { id: { not_equals: registration.id } },
              ],
            },
            limit: 1,
            depth: 0,
            overrideAccess: true,
          })
          return openRes.docs[0]?.code ?? null
        })
        if (mapped) {
          throw mapped
        }
        throw updateErr
      }

      // AC-REG-10: Write exactly 1 `status_change` activity atomically in the same transaction
      let activityNote: string
      if (to === 'HELD' && heldClassDoc) {
        activityNote =
          trimmedReason.length > 0
            ? `Giữ chỗ lớp ${heldClassDoc.name} — ${trimmedReason}`
            : `Giữ chỗ lớp ${heldClassDoc.name}.`
      } else if (to === 'PAID' && paidConfirmSummary) {
        const base = `Xác nhận Đã thanh toán (đã thu ${formatVnd(paidConfirmSummary.totalPaidVnd)} / ${formatVnd(paidConfirmSummary.amountDueVnd)})`
        activityNote = trimmedReason.length > 0 ? `${base} — ${trimmedReason}` : `${base}.`
      } else if (from === 'HELD' && (to === 'CONTACTED' || to === 'CANCELLED')) {
        activityNote =
          releasedClassName && !trimmedReason.includes(releasedClassName)
            ? `Trả chỗ lớp ${releasedClassName} — ${trimmedReason}`
            : trimmedReason
      } else {
        activityNote =
          trimmedReason.length > 0
            ? trimmedReason
            : `Chuyển trạng thái từ ${REGISTRATION_STATUS_LABELS[from]} sang ${REGISTRATION_STATUS_LABELS[to]}.`
      }

      const activity = await payload.create({
        collection: 'registration-activities',
        context: { systemActivity: true },
        data: {
          registration: registration.id,
          actor: actorUserId,
          kind: 'status_change',
          fromStatus: from,
          toStatus: to,
          note: activityNote,
          at: nowUtcIso,
        },
        overrideAccess: true,
        req: txReq,
      })

      await payload.db.commitTransaction(transactionID)
      committed = true

      if (shouldRevalidateSeats) {
        await revalidateCourseSeatCaches(payload, revalidationCourseId)
      }
      if (from === 'WAITING' || to === 'WAITING') {
        await revalidateCourseWaitlistCaches(payload, extractNumericId(registration.course))
      }

      return {
        registration: updatedRegistration,
        activity,
      }
    } catch (error) {
      if (!committed && !needsRetry) {
        await payload.db.rollbackTransaction(transactionID)
      }
      throw error
    }
  }

  throw new RegistrationTransitionError(
    'PRECONDITION_FAILED',
    'Thông tin lớp học của phiếu vừa thay đổi đồng thời. Vui lòng thử lại.',
    409,
  )
}

/**
 * E5-05 / BR-REG-06: Admin-only atomic class switch for a `HELD` registration.
 * Locks both origin and destination class rows in strictly ascending ID order BEFORE locking
 * the registration row, validates target seat availability inside the transaction, updates
 * `class`, `amountDueVnd`, `heldAt`, and `lastActivityAt`, writes 1 audit activity, and
 * immediately revalidates public course/home caches.
 */
export async function switchRegistrationClass(
  payload: Payload,
  params: SwitchRegistrationClassParams,
): Promise<SwitchRegistrationClassResult> {
  const now = params.now ?? new Date()
  const nowUtcIso = toUtcIso(now)

  if (!params.user) {
    throw new RegistrationTransitionError(
      'UNAUTHORIZED',
      'Vui lòng đăng nhập để đổi lớp giữ chỗ.',
      401,
    )
  }

  const actorRole = resolveUserTransitionRole(params.user)
  if (actorRole !== 'admin') {
    throw new RegistrationTransitionError(
      'FORBIDDEN_TRANSITION',
      'Chỉ Quản trị viên mới được đổi lớp cho phiếu đang giữ chỗ (BR-REG-06).',
      403,
    )
  }

  const actorUserId = extractNumericId(params.user.id)
  if (actorUserId === undefined) {
    throw new RegistrationTransitionError('UNAUTHORIZED', 'Tài khoản không hợp lệ.', 401)
  }

  const numericRegId = extractNumericId(params.registrationId)
  if (numericRegId === undefined) {
    throw new RegistrationTransitionError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
  }

  const numericTargetClassId = extractNumericId(params.targetClassId)
  if (numericTargetClassId === undefined) {
    throw new RegistrationTransitionError(
      'PRECONDITION_FAILED',
      'Vui lòng chọn lớp học đích hợp lệ để đổi lớp.',
      400,
    )
  }

  const almostFullSeats = await loadAlmostFullSeatsThreshold(payload)
  const trimmedReason = params.reason?.trim() ?? ''

  for (let attempt = 0; attempt < MAX_LOCK_RETRY_ATTEMPTS; attempt += 1) {
    // Non-locking peek to discover origin class ID so we lock both classes in ascending ID order
    const peekReg = await payload
      .findByID({
        collection: 'registrations',
        id: numericRegId,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)

    if (!peekReg) {
      throw new RegistrationTransitionError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
    }

    const peekedOldClassId = extractNumericId(peekReg.class)
    const candidateClassIds =
      peekedOldClassId !== undefined
        ? [peekedOldClassId, numericTargetClassId]
        : [numericTargetClassId]

    const transactionID = await payload.db.beginTransaction()
    if (!transactionID) {
      throw new Error('Failed to start database transaction for class switch')
    }

    const txReq = { transactionID }
    let committed = false
    let needsRetry = false

    try {
      // Fixed lock hierarchy: both classes sorted ascending FIRST -> registration row SECOND
      const lockedClassIds = await lockClassRowsForUpdate(payload, transactionID, candidateClassIds)
      await lockRegistrationRowForUpdate(payload, transactionID, numericRegId)

      const registration = await payload
        .findByID({
          collection: 'registrations',
          id: numericRegId,
          depth: 0,
          overrideAccess: true,
          req: txReq,
        })
        .catch(() => null)

      if (!registration) {
        throw new RegistrationTransitionError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
      }

      if (registration.status !== 'HELD') {
        throw new RegistrationTransitionError(
          'INVALID_TRANSITION',
          'Chỉ có thể đổi lớp khi phiếu đang ở trạng thái Đã giữ chỗ (HELD).',
          400,
        )
      }

      const actualOldClassId = extractNumericId(registration.class) ?? null
      if (actualOldClassId !== null && !lockedClassIds.has(actualOldClassId)) {
        needsRetry = true
        await payload.db.rollbackTransaction(transactionID)
        continue
      }

      if (actualOldClassId === numericTargetClassId) {
        throw new RegistrationTransitionError(
          'PRECONDITION_FAILED',
          'Phiếu đang giữ chỗ ở đúng lớp học này. Vui lòng chọn lớp khác.',
          400,
        )
      }

      const regCourseId = extractNumericId(registration.course)
      const targetClass = await validateHoldableClassInTx({
        payload,
        transactionID,
        targetClassId: numericTargetClassId,
        expectedCourseId: regCourseId,
        almostFullSeats,
        now,
      })

      let oldClassName: string | null = null
      if (actualOldClassId !== null) {
        const oldClass = await payload
          .findByID({
            collection: 'classes',
            id: actualOldClassId,
            depth: 0,
            overrideAccess: true,
            req: txReq,
          })
          .catch(() => null)
        oldClassName = oldClass?.name ?? null
      }

      const updatedRegistration = await payload.update({
        collection: 'registrations',
        id: registration.id,
        data: {
          class: targetClass.id,
          amountDueVnd: targetClass.priceVnd,
          heldAt: nowUtcIso,
          lastActivityAt: nowUtcIso,
        },
        depth: 0,
        context: { allowStatusTransition: true },
        overrideAccess: true,
        req: txReq,
      })

      const baseNote = oldClassName
        ? `Đổi lớp giữ chỗ từ "${oldClassName}" sang "${targetClass.name}"`
        : `Đổi lớp giữ chỗ sang "${targetClass.name}"`
      const activityNote =
        trimmedReason.length > 0 ? `${baseNote} — ${trimmedReason}` : `${baseNote}.`

      const activity = await payload.create({
        collection: 'registration-activities',
        context: { systemActivity: true },
        data: {
          registration: registration.id,
          actor: actorUserId,
          kind: 'status_change',
          fromStatus: 'HELD',
          toStatus: 'HELD',
          note: activityNote,
          at: nowUtcIso,
        },
        overrideAccess: true,
        req: txReq,
      })

      await payload.db.commitTransaction(transactionID)
      committed = true

      await revalidateCourseSeatCaches(payload, regCourseId)

      return {
        registration: updatedRegistration,
        activity,
        fromClassId: actualOldClassId,
        fromClassName: oldClassName,
        toClassId: targetClass.id,
        toClassName: targetClass.name,
      }
    } catch (error) {
      if (!committed && !needsRetry) {
        await payload.db.rollbackTransaction(transactionID)
      }
      throw error
    }
  }

  throw new RegistrationTransitionError(
    'PRECONDITION_FAILED',
    'Thông tin lớp học của phiếu vừa thay đổi đồng thời. Vui lòng thử lại.',
    409,
  )
}

/**
 * Loads non-PII state for the Admin sidebar "Chuyển trạng thái phiếu" panel,
 * including live holdable classes with remaining seats and Admin-only `canSwitchClass`.
 */
export async function getRegistrationTransitionPanelState(
  payload: Payload,
  params: {
    registrationId: number | string
    user?: TransitionActorUser | null
  },
): Promise<RegistrationTransitionPanelState | null> {
  const actorRole = resolveUserTransitionRole(params.user)
  if (!actorRole || actorRole === 'editor') {
    return null
  }

  const numericRegId = extractNumericId(params.registrationId)
  if (numericRegId === undefined) {
    return null
  }

  const registration = await payload
    .findByID({
      collection: 'registrations',
      id: numericRegId,
      depth: 0,
      user: params.user ?? undefined,
      overrideAccess: false,
    })
    .catch(() => null)

  if (!registration) {
    return null
  }

  const assigneeId = extractNumericId(registration.assignedTo)
  const actorUserId = extractNumericId(params.user?.id)
  const needsClaim = actorRole === 'consultant' && assigneeId === undefined
  const canAct =
    actorRole === 'admin' ||
    (actorRole === 'consultant' && assigneeId !== undefined && assigneeId === actorUserId)

  const currentStatus = registration.status as RegistrationStatus
  const canSwitchClass = canAct && actorRole === 'admin' && currentStatus === 'HELD'
  const hasPreferredLocation = extractNumericId(registration.preferredLocation) !== undefined
  const regCourseId = extractNumericId(registration.course)
  const currentClassId = extractNumericId(registration.class) ?? null

  const shouldLoadCourseClasses =
    canAct && regCourseId !== undefined && (currentStatus === 'CONTACTED' || canSwitchClass)

  const shouldLoadPayments = currentStatus === 'HELD' || currentStatus === 'PAID'

  const [callCount, locationsRes, courseClassesRes, almostFullSeats, recordedPaymentsRes] =
    await Promise.all([
      payload.count({
        collection: 'registration-activities',
        where: {
          and: [{ registration: { equals: registration.id } }, { kind: { equals: 'call' } }],
        },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'locations',
        where: { active: { equals: true } },
        sort: 'name',
        limit: 50,
        depth: 0,
        overrideAccess: true,
      }),
      shouldLoadCourseClasses
        ? payload.find({
            collection: 'classes',
            where: {
              and: [{ course: { equals: regCourseId } }, { _status: { equals: 'published' } }],
            },
            sort: 'startDate',
            limit: 50,
            depth: 1,
            overrideAccess: true,
          })
        : Promise.resolve({ docs: [] as ClassDoc[] }),
      shouldLoadCourseClasses
        ? loadAlmostFullSeatsThreshold(payload)
        : Promise.resolve(DEFAULT_ALMOST_FULL_SEATS),
      shouldLoadPayments
        ? payload.find({
            collection: 'payments',
            where: {
              and: [
                { registration: { equals: registration.id } },
                { status: { equals: 'recorded' } },
              ],
            },
            limit: 100,
            depth: 0,
            overrideAccess: true,
          })
        : Promise.resolve({ docs: [] }),
    ])

  const now = new Date()
  let currentClassName: string | null = null
  const holdableClasses: RegistrationHoldableClassOption[] = []

  if (shouldLoadCourseClasses && courseClassesRes.docs.length > 0) {
    const classIds = courseClassesRes.docs.map((cls) => cls.id)
    const seatsTakenMap = await loadSeatsTakenByClassIds(payload, classIds)

    for (const cls of courseClassesRes.docs) {
      if (currentClassId !== null && cls.id === currentClassId) {
        currentClassName = cls.name
      }
      if (!cls.startDate) {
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

      if (!isClassAcceptingRegistration(computed.enrollmentStatus) || computed.seatsLeft < 1) {
        continue
      }

      const loc =
        cls.location && typeof cls.location === 'object'
          ? (cls.location as unknown as Record<string, unknown>)
          : null
      const locationLabel =
        (typeof loc?.city === 'string' && loc.city.trim()) ||
        (typeof loc?.name === 'string' && loc.name.trim()) ||
        'Liên hệ'

      holdableClasses.push({
        id: cls.id,
        name: cls.name,
        startDateLabel: formatVnDate(cls.startDate),
        locationLabel,
        priceVnd: cls.priceVnd,
        priceLabel: formatVnd(cls.priceVnd),
        capacity: cls.capacity,
        seatsTaken: computed.seatsTaken,
        seatsLeft: computed.seatsLeft,
        enrollmentStatus: computed.enrollmentStatus === 'almost_full' ? 'almost_full' : 'open',
      })
    }
  }

  let currentClassPriceVnd: number | null = null
  if (currentClassId !== null && currentClassName === null) {
    const currentCls = await payload
      .findByID({
        collection: 'classes',
        id: currentClassId,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)
    currentClassName = currentCls?.name ?? null
    currentClassPriceVnd =
      typeof currentCls?.priceVnd === 'number' && Number.isSafeInteger(currentCls.priceVnd)
        ? currentCls.priceVnd
        : null
  } else if (currentClassId !== null) {
    const matched = courseClassesRes.docs.find((cls) => cls.id === currentClassId)
    if (matched && typeof matched.priceVnd === 'number' && Number.isSafeInteger(matched.priceVnd)) {
      currentClassPriceVnd = matched.priceVnd
    }
  }

  let paymentSummary: RegistrationTransitionPanelState['paymentSummary'] = null
  if (shouldLoadPayments) {
    const resolvedDue =
      typeof registration.amountDueVnd === 'number' &&
      Number.isSafeInteger(registration.amountDueVnd) &&
      registration.amountDueVnd >= 0
        ? registration.amountDueVnd
        : (currentClassPriceVnd ?? 0)
    const totalPaidVnd = recordedPaymentsRes.docs.reduce(
      (sum, item) => sum + (typeof item.amountVnd === 'number' ? Math.trunc(item.amountVnd) : 0),
      0,
    )
    paymentSummary = {
      amountDueVnd: resolvedDue,
      totalPaidVnd,
      remainingVnd: Math.max(0, resolvedDue - totalPaidVnd),
    }
  }

  const hasCallActivity = callCount.totalDocs > 0
  const rules = canAct ? getAvailableTransitions(currentStatus, actorRole) : []

  const transitions: RegistrationTransitionPanelOption[] = rules.map((rule) => {
    let conditionHint = rule.conditionHint
    if (rule.to === 'PAID' && paymentSummary) {
      conditionHint =
        paymentSummary.remainingVnd > 0
          ? `Hiện đã thu ${formatVnd(paymentSummary.totalPaidVnd)} / ${formatVnd(paymentSummary.amountDueVnd)} (còn thiếu ${formatVnd(paymentSummary.remainingVnd)}).`
          : `Đã thu đủ ${formatVnd(paymentSummary.totalPaidVnd)} / ${formatVnd(paymentSummary.amountDueVnd)}. Bấm xác nhận sau khi đối soát.`
    }

    return {
      to: rule.to,
      buttonLabel: rule.buttonLabel,
      buttonTone: rule.buttonTone,
      requiresReason:
        rule.reasonMode === 'required' ||
        (rule.reasonMode === 'required_without_call' && !hasCallActivity),
      requiresPreferredLocation: Boolean(rule.requiresPreferredLocation && !hasPreferredLocation),
      requiresClass: Boolean(rule.requiresClass),
      reasonPlaceholder: rule.reasonPlaceholder,
      conditionHint,
    }
  })

  return {
    registrationId: registration.id,
    code: registration.code,
    currentStatus,
    currentStatusLabel: REGISTRATION_STATUS_LABELS[currentStatus],
    canAct,
    needsClaim,
    canSwitchClass,
    currentClassId,
    currentClassName,
    hasPreferredLocation,
    hasCallActivity,
    paymentSummary,
    availableLocations: locationsRes.docs.map((loc) => ({ id: loc.id, name: loc.name })),
    holdableClasses,
    transitions,
  }
}
