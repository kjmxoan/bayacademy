import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { isAdminUser, isConsultantUser, isEditorUser } from '@/access'
import { computeClassStatus } from '@/domain/class'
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
import { extractRelationId } from '@/lib/seo'
import { toUtcIso } from '@/lib/time'
import type { Registration, RegistrationActivity } from '@/payload-types'

export type RegistrationTransitionErrorCode =
  | TransitionErrorCode
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'REASON_REQUIRED'
  | 'PRECONDITION_FAILED'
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

export interface RegistrationTransitionPanelOption {
  to: RegistrationStatus
  buttonLabel: string
  buttonTone: TransitionRule['buttonTone']
  requiresReason: boolean
  requiresPreferredLocation: boolean
  reasonPlaceholder: string
  conditionHint: string
}

export interface RegistrationTransitionPanelState {
  registrationId: number | string
  code: string
  currentStatus: RegistrationStatus
  currentStatusLabel: string
  canAct: boolean
  hasPreferredLocation: boolean
  hasCallActivity: boolean
  availableLocations: Array<{ id: number; name: string }>
  transitions: RegistrationTransitionPanelOption[]
}

interface DrizzleSessionLike {
  db?: {
    execute?: (query: unknown) => Promise<unknown>
  }
}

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

async function lockRegistrationRowForUpdate(
  payload: Payload,
  transactionID: string | number,
  registrationId: number,
): Promise<void> {
  const dbAdapter = payload.db as unknown as {
    sessions?: Record<string, DrizzleSessionLike>
  }
  const txDb = dbAdapter.sessions?.[String(transactionID)]?.db
  if (!txDb || typeof txDb.execute !== 'function') {
    return
  }
  await txDb.execute(sql`SELECT id FROM "registrations" WHERE id = ${registrationId} FOR UPDATE`)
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
 * E5-04 single authoritative status transition service (BR-REG-04, AC-REG-06, AC-REG-09, AC-REG-10).
 * Runs inside a PostgreSQL transaction with row-level lock (`FOR UPDATE`), checks role + consultant
 * ownership scope, enforces `canTransition` + business preconditions + required reasons, updates
 * `status` via `req.context.allowStatusTransition = true`, updates `lastActivityAt`, and appends
 * exactly 1 `status_change` activity atomically.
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

  const transactionID = await payload.db.beginTransaction()
  if (!transactionID) {
    throw new Error('Failed to start database transaction for registration transition')
  }

  const txReq = { transactionID }
  let committed = false

  try {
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

    // Consultant ownership check (BR-REG-07, AC-REG-11): only own or unassigned tickets
    if (actorRole === 'consultant') {
      const assigneeId = extractNumericId(registration.assignedTo)
      if (assigneeId !== undefined && assigneeId !== actorUserId) {
        throw new RegistrationTransitionError(
          'FORBIDDEN',
          'Bạn chỉ được chuyển trạng thái phiếu được giao cho mình hoặc phiếu chưa ai nhận.',
          403,
        )
      }
    }

    const from = registration.status as RegistrationStatus
    const to = params.to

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
      const computed = computeClassStatus(
        {
          _status: cls._status,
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
    const regCourseId = extractNumericId(registration.course)
    if (!isOpenRegistrationStatus(from) && isOpenRegistrationStatus(to) && regCourseId) {
      await assertNoOpenRegistrationConflict({
        payload,
        phone: registration.phone,
        courseId: regCourseId,
        excludeRegistrationId: registration.id,
        req: txReq,
      })
    }

    // Build atomic status update payload
    const updateData: Record<string, unknown> = {
      status: to,
      lastActivityAt: nowUtcIso,
    }

    if (to === 'CANCELLED') {
      updateData.cancelledAt = nowUtcIso
      updateData.cancelReason = trimmedReason
      if (params.cancelReasonType) {
        updateData.cancelReasonType = params.cancelReasonType
      }
    }

    if (from === 'HELD' && to === 'CONTACTED') {
      updateData.heldAt = null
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
    const activityNote =
      trimmedReason.length > 0
        ? trimmedReason
        : `Chuyển trạng thái từ ${REGISTRATION_STATUS_LABELS[from]} sang ${REGISTRATION_STATUS_LABELS[to]}.`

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

    return {
      registration: updatedRegistration,
      activity,
    }
  } catch (error) {
    if (!committed) {
      await payload.db.rollbackTransaction(transactionID)
    }
    throw error
  }
}

/**
 * Loads non-PII state for the Admin sidebar "Chuyển trạng thái phiếu" panel.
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
  const canAct =
    actorRole === 'admin' ||
    (actorRole === 'consultant' && (assigneeId === undefined || assigneeId === actorUserId))

  const currentStatus = registration.status as RegistrationStatus
  const hasPreferredLocation = extractNumericId(registration.preferredLocation) !== undefined

  const [callCount, locationsRes] = await Promise.all([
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
  ])

  const hasCallActivity = callCount.totalDocs > 0
  const rules = canAct ? getAvailableTransitions(currentStatus, actorRole) : []

  const transitions: RegistrationTransitionPanelOption[] = rules.map((rule) => ({
    to: rule.to,
    buttonLabel: rule.buttonLabel,
    buttonTone: rule.buttonTone,
    requiresReason:
      rule.reasonMode === 'required' ||
      (rule.reasonMode === 'required_without_call' && !hasCallActivity),
    requiresPreferredLocation: Boolean(rule.requiresPreferredLocation && !hasPreferredLocation),
    reasonPlaceholder: rule.reasonPlaceholder,
    conditionHint: rule.conditionHint,
  }))

  return {
    registrationId: registration.id,
    code: registration.code,
    currentStatus,
    currentStatusLabel: REGISTRATION_STATUS_LABELS[currentStatus],
    canAct,
    hasPreferredLocation,
    hasCallActivity,
    availableLocations: locationsRes.docs.map((loc) => ({ id: loc.id, name: loc.name })),
    transitions,
  }
}
