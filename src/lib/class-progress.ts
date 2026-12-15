import type { Payload } from 'payload'

import { isAdminUser, isConsultantUser } from '@/access'
import {
  canShowCompleteClassButton,
  type ClassProgressStatus,
  type ClassPublishStatus,
  type ClassStudentCounts,
  computeProgressStatus,
  countClassRegistrationsByStatus,
  maskRosterPhone,
  resolvePublishStatus,
  summarizeClassStudentCounts,
} from '@/domain/class'
import { DomainError } from '@/domain/errors'
import { REGISTRATION_STATUS_LABELS, type RegistrationStatus } from '@/domain/registration'
import { revalidatePublicCache } from '@/lib/cache'
import { buildClassPhaseWhere, computeVnDayBoundsUtc } from '@/lib/class-phase-where'
import {
  type TransitionActorUser,
  transitionRegistration,
  type TransitionRegistrationParams,
  type TransitionRegistrationResult,
} from '@/lib/registration-transition'
import { extractRelationId } from '@/lib/seo'
import { formatVnDateTime, toUtcIso } from '@/lib/time'
import type { Registration } from '@/payload-types'

const CLASS_COMPLETE_ADVISORY_LOCK_NS = 20261216
const ROSTER_QUERY_PAGE_SIZE = 200

const activeClassCompletionIds = new Set<number>()

interface PgPoolClientLike {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>
  release: () => void
}

interface PgPoolConnectableLike {
  connect?: () => Promise<PgPoolClientLike>
}

export type ClassCompletionErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INVALID_CLASS_ID'
  | 'INVALID_BODY'
  | 'NOT_FOUND'
  | 'CLASS_NOT_FINISHED'
  | 'CLASS_CANCELLED'
  | 'IN_PROGRESS'
  | 'COMPLETE_FAILED'

export class ClassCompletionError extends DomainError<ClassCompletionErrorCode> {
  readonly statusCode: number

  constructor(code: ClassCompletionErrorCode, message: string, statusCode: number) {
    super(code, message)
    this.name = 'ClassCompletionError'
    this.statusCode = statusCode
  }
}

export interface ClassStudentRosterItem {
  id: number
  code: string
  fullName: string
  maskedPhone: string
  status: RegistrationStatus
  statusLabel: string
  paidAtLabel: string | null
  certificateNumber: string | null
  href: string
}

export interface ClassStudentsPanelData {
  classId: number
  className: string
  progressStatus: ClassProgressStatus
  publishStatus: ClassPublishStatus
  capacity: number
  counts: ClassStudentCounts
  nonPaidCount: number
  canCompleteClass: boolean
  isAdmin: boolean
  items: ClassStudentRosterItem[]
}

export interface CompleteClassItemError {
  registrationId: number
  code: string
  message: string
}

export interface CompleteClassResult {
  ok: true
  classId: number
  className: string
  completedCount: number
  skippedCount: number
  failedCount: number
  alreadyCompleted: boolean
  completedIds: number[]
  completedCodes: string[]
  errors: CompleteClassItemError[]
  auditLogId: number | null
  message: string
}

export interface ClassCompleteActorUser extends TransitionActorUser {
  name?: string | null
  email?: string | null
}

export type TransitionRegistrationFn = (
  payload: Payload,
  params: TransitionRegistrationParams,
) => Promise<TransitionRegistrationResult>

function toNumericId(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0) {
    return raw
  }
  if (typeof raw === 'string' && /^[1-9]\d{0,9}$/.test(raw.trim())) {
    const parsed = Number.parseInt(raw.trim(), 10)
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
  }
  return null
}

function resolveActorDisplayName(actor: ClassCompleteActorUser): string {
  const name = typeof actor.name === 'string' ? actor.name.trim() : ''
  const email = typeof actor.email === 'string' ? actor.email.trim() : ''
  if (name && email) {
    return `${name} (${email})`
  }
  if (name) {
    return name
  }
  if (email) {
    return email
  }
  return `Admin #${String(actor.id ?? 'unknown')}`
}

function canReadClassRegistrations(user: TransitionActorUser | null | undefined): boolean {
  if (!user || user.active === false) {
    return false
  }
  return isAdminUser(user) || isConsultantUser(user)
}

/**
 * OPS-02: Loads per-class registration counts (`paid`, `held`, `completed`, `seatsTaken`)
 * strictly using `overrideAccess: false` scoped to the signed-in user.
 * Returns `null` when the user has no registration read permission (e.g. Editor).
 */
export async function loadClassStudentCountsForUser(
  payload: Payload,
  params: {
    classIds: readonly number[]
    user: TransitionActorUser | null | undefined
  },
): Promise<Map<string, ClassStudentCounts> | null> {
  if (!canReadClassRegistrations(params.user) || !params.user) {
    return null
  }

  const uniqueIds = Array.from(
    new Set(params.classIds.filter((id) => Number.isInteger(id) && id > 0)),
  )
  if (uniqueIds.length === 0) {
    return new Map<string, ClassStudentCounts>()
  }

  const rows: Array<{ classId: number | string | null | undefined; status: string }> = []
  let page = 1
  let hasNextPage = true

  while (hasNextPage) {
    try {
      const res = await payload.find({
        collection: 'registrations',
        where: {
          and: [
            { class: { in: uniqueIds } },
            { status: { in: ['HELD', 'PAID', 'COMPLETED', 'CANCELLED'] } },
          ],
        },
        depth: 0,
        limit: ROSTER_QUERY_PAGE_SIZE,
        page,
        pagination: true,
        select: {
          class: true,
          status: true,
        },
        user: params.user as never,
        overrideAccess: false,
      })

      for (const doc of res.docs) {
        rows.push({
          classId: extractRelationId(doc.class),
          status: doc.status,
        })
      }

      hasNextPage = res.hasNextPage === true && res.docs.length > 0
      page += 1
    } catch {
      return null
    }
  }

  return countClassRegistrationsByStatus(rows)
}

/**
 * OPS-02: Finds all non-cancelled `finished` class IDs that still have at least one
 * user-readable `PAID` registration waiting for completion (`overrideAccess: false`).
 */
export async function loadUncompletedFinishedClassIdsForUser(
  payload: Payload,
  params: {
    user: TransitionActorUser | null | undefined
    now?: Date
  },
): Promise<number[]> {
  if (!canReadClassRegistrations(params.user) || !params.user) {
    return []
  }

  const paidClassIdSet = new Set<number>()
  let regPage = 1
  let regHasNext = true

  while (regHasNext) {
    try {
      const res = await payload.find({
        collection: 'registrations',
        where: {
          and: [{ status: { equals: 'PAID' } }, { class: { exists: true } }],
        },
        depth: 0,
        limit: ROSTER_QUERY_PAGE_SIZE,
        page: regPage,
        pagination: true,
        select: {
          class: true,
        },
        user: params.user as never,
        overrideAccess: false,
      })

      for (const doc of res.docs) {
        const numericId = toNumericId(extractRelationId(doc.class))
        if (numericId !== null) {
          paidClassIdSet.add(numericId)
        }
      }

      regHasNext = res.hasNextPage === true && res.docs.length > 0
      regPage += 1
    } catch {
      return []
    }
  }

  const paidClassIds = Array.from(paidClassIdSet)
  if (paidClassIds.length === 0) {
    return []
  }

  const bounds = computeVnDayBoundsUtc(params.now ?? new Date())
  const finishedWithPaidWhere = buildClassPhaseWhere('finished', bounds, {
    id: { in: paidClassIds },
  })

  const matchingIds: number[] = []
  let clsPage = 1
  let clsHasNext = true

  while (clsHasNext) {
    try {
      const res = await payload.find({
        collection: 'classes',
        where: finishedWithPaidWhere,
        depth: 0,
        limit: ROSTER_QUERY_PAGE_SIZE,
        page: clsPage,
        pagination: true,
        select: {
          startDate: true,
        },
        user: params.user as never,
        overrideAccess: false,
      })

      for (const doc of res.docs) {
        const numericId = toNumericId(doc.id)
        if (numericId !== null) {
          matchingIds.push(numericId)
        }
      }

      clsHasNext = res.hasNextPage === true && res.docs.length > 0
      clsPage += 1
    } catch {
      return []
    }
  }

  return matchingIds
}

async function fetchAllClassRegistrationsForUser(
  payload: Payload,
  params: {
    classId: number
    user: TransitionActorUser
  },
): Promise<Registration[]> {
  const docs: Registration[] = []
  let page = 1
  let hasNextPage = true

  while (hasNextPage) {
    const res = await payload.find({
      collection: 'registrations',
      where: { class: { equals: params.classId } },
      sort: 'id',
      depth: 0,
      limit: ROSTER_QUERY_PAGE_SIZE,
      page,
      pagination: true,
      user: params.user as never,
      overrideAccess: false,
    })

    docs.push(...res.docs)
    hasNextPage = res.hasNextPage === true && res.docs.length > 0
    page += 1
  }

  return docs
}

/**
 * OPS-02: Loads the "Học viên của lớp" panel data for Class edit view.
 * - Returns `null` for Editors, guests, or inactive accounts (no registration data exposed).
 * - Consultants see strictly the registrations allowed by `registrationAccess` (`overrideAccess: false`).
 * - Phone numbers are masked as `090****111`.
 */
export async function getClassStudentsPanelData(
  payload: Payload,
  params: {
    classId: number | string
    user: TransitionActorUser | null | undefined
    now?: Date
  },
): Promise<ClassStudentsPanelData | null> {
  if (!canReadClassRegistrations(params.user) || !params.user) {
    return null
  }

  const numericClassId = toNumericId(params.classId)
  if (numericClassId === null) {
    return null
  }

  const classDoc = await payload
    .findByID({
      collection: 'classes',
      id: numericClassId,
      depth: 0,
      user: params.user as never,
      overrideAccess: false,
    })
    .catch(() => null)

  if (!classDoc) {
    return null
  }

  const now = params.now ?? new Date()
  const publishStatus = resolvePublishStatus({
    _status: classDoc._status,
    publishStatus: classDoc.publishStatus ?? null,
  })
  const progressStatus: ClassProgressStatus = classDoc.startDate
    ? computeProgressStatus({
        startDate: classDoc.startDate,
        endDate: classDoc.endDate ?? null,
        now,
      })
    : 'upcoming'

  let registrations: Registration[]
  try {
    registrations = await fetchAllClassRegistrationsForUser(payload, {
      classId: numericClassId,
      user: params.user,
    })
  } catch {
    return null
  }

  const counts = summarizeClassStudentCounts(registrations.map((r) => r.status))
  const isAdmin = isAdminUser(params.user)
  const canCompleteClass = canShowCompleteClassButton({
    isAdmin,
    progressStatus,
    publishStatus,
  })

  const items: ClassStudentRosterItem[] = registrations.map((reg) => {
    const status = reg.status as RegistrationStatus
    return {
      id: reg.id,
      code: reg.code,
      fullName: reg.fullName,
      maskedPhone: maskRosterPhone(reg.phone),
      status,
      statusLabel: REGISTRATION_STATUS_LABELS[status] ?? status,
      paidAtLabel: reg.paidAt ? formatVnDateTime(reg.paidAt) : null,
      certificateNumber:
        typeof reg.certificateNumber === 'string' && reg.certificateNumber.trim().length > 0
          ? reg.certificateNumber.trim()
          : null,
      href: `/admin/collections/registrations/${reg.id}`,
    }
  })

  return {
    classId: numericClassId,
    className: classDoc.name || `Lớp #${numericClassId}`,
    progressStatus,
    publishStatus,
    capacity: Math.max(0, Math.trunc(classDoc.capacity ?? 0)),
    counts,
    nonPaidCount: Math.max(0, registrations.length - counts.paid),
    canCompleteClass,
    isAdmin,
    items,
  }
}

async function acquireClassCompletionLock(
  payload: Payload,
  classId: number,
): Promise<{ release: () => Promise<void> }> {
  if (activeClassCompletionIds.has(classId)) {
    throw new ClassCompletionError(
      'IN_PROGRESS',
      'Lớp học này đang được chốt hoàn thành bởi một yêu cầu khác. Vui lòng đợi vài giây rồi tải lại.',
      409,
    )
  }
  activeClassCompletionIds.add(classId)

  const dbAdapter = payload.db as unknown as { pool?: PgPoolConnectableLike }
  const pool = dbAdapter?.pool

  let client: PgPoolClientLike | null = null
  let pgLocked = false

  if (pool && typeof pool.connect === 'function') {
    try {
      client = await pool.connect()
      const lockRes = await client.query<{ locked: boolean }>(
        'SELECT pg_try_advisory_lock($1, $2) AS locked',
        [CLASS_COMPLETE_ADVISORY_LOCK_NS, classId],
      )
      pgLocked = lockRes.rows[0]?.locked === true
      if (!pgLocked) {
        client.release()
        client = null
        activeClassCompletionIds.delete(classId)
        throw new ClassCompletionError(
          'IN_PROGRESS',
          'Lớp học này đang được chốt hoàn thành bởi một yêu cầu khác. Vui lòng đợi vài giây rồi tải lại.',
          409,
        )
      }
    } catch (err) {
      if (client) {
        try {
          client.release()
        } catch {
          // ignore release error
        }
      }
      activeClassCompletionIds.delete(classId)
      if (err instanceof ClassCompletionError) {
        throw err
      }
      throw new ClassCompletionError(
        'COMPLETE_FAILED',
        'Không thể khóa lớp học để chốt hoàn thành an toàn. Vui lòng thử lại.',
        503,
      )
    }
  }

  return {
    release: async () => {
      try {
        if (pgLocked && client) {
          await client
            .query('SELECT pg_advisory_unlock($1, $2)', [CLASS_COMPLETE_ADVISORY_LOCK_NS, classId])
            .catch(() => {})
        }
      } finally {
        if (client) {
          try {
            client.release()
          } catch {
            // ignore release error
          }
        }
        activeClassCompletionIds.delete(classId)
      }
    },
  }
}

export function assertAdminClassCompletionAccess(
  user: ClassCompleteActorUser | null | undefined,
): asserts user is ClassCompleteActorUser {
  if (!user) {
    throw new ClassCompletionError(
      'UNAUTHORIZED',
      'Vui lòng đăng nhập tài khoản Quản trị viên để chốt hoàn thành lớp học.',
      401,
    )
  }
  if (user.active === false || !isAdminUser(user)) {
    throw new ClassCompletionError(
      'FORBIDDEN',
      'Chỉ Quản trị viên đang hoạt động mới có quyền chốt hoàn thành lớp học.',
      403,
    )
  }
}

/**
 * OPS-02: Authoritative bulk class completion service.
 * - Requires active Admin role.
 * - Guards against double-submit / concurrent runs via PostgreSQL advisory lock per `classId`.
 * - Reuses `computeProgressStatus` (BR-CLS-04): rejects non-finished or cancelled classes with 409.
 * - Calls `transitionRegistration` (`PAID -> COMPLETED`, actor = current Admin) sequentially for
 *   every `PAID` registration; isolates individual failures and continues processing the batch.
 * - Skips non-`PAID` registrations and reports exact counts.
 * - Idempotent: when called again after completion (`0` PAID remaining), returns 200 with
 *   `completedCount: 0, alreadyCompleted: true` and writes ZERO duplicate activities or audit logs.
 */
export async function completeFinishedClass(
  payload: Payload,
  params: {
    classId: number | string
    actor: ClassCompleteActorUser | null | undefined
    reason?: string | null
    now?: Date
    transitionFn?: TransitionRegistrationFn
  },
): Promise<CompleteClassResult> {
  assertAdminClassCompletionAccess(params.actor)

  const numericClassId = toNumericId(params.classId)
  if (numericClassId === null) {
    throw new ClassCompletionError('INVALID_CLASS_ID', 'Mã lớp học không hợp lệ.', 400)
  }

  const now = params.now ?? new Date()
  const transitionFn = params.transitionFn ?? transitionRegistration
  const lock = await acquireClassCompletionLock(payload, numericClassId)

  try {
    const classDoc = await payload
      .findByID({
        collection: 'classes',
        id: numericClassId,
        depth: 0,
        user: params.actor as never,
        overrideAccess: false,
      })
      .catch(() => null)

    if (!classDoc) {
      throw new ClassCompletionError('NOT_FOUND', 'Không tìm thấy lớp học.', 404)
    }

    const publishStatus = resolvePublishStatus({
      _status: classDoc._status,
      publishStatus: classDoc.publishStatus ?? null,
    })

    if (publishStatus === 'cancelled') {
      throw new ClassCompletionError(
        'CLASS_CANCELLED',
        'Không thể chốt hoàn thành vì lớp học này đã bị hủy.',
        409,
      )
    }

    const progressStatus = classDoc.startDate
      ? computeProgressStatus({
          startDate: classDoc.startDate,
          endDate: classDoc.endDate ?? null,
          now,
        })
      : 'upcoming'

    if (progressStatus !== 'finished') {
      throw new ClassCompletionError(
        'CLASS_NOT_FINISHED',
        'Chỉ có thể chốt hoàn thành khi lớp học đã kết thúc (theo ngày Việt Nam).',
        409,
      )
    }

    const className = classDoc.name || `Lớp #${numericClassId}`
    const registrations = await fetchAllClassRegistrationsForUser(payload, {
      classId: numericClassId,
      user: params.actor,
    })

    const paidRegs = registrations.filter((reg) => reg.status === 'PAID')
    const skippedCount = registrations.length - paidRegs.length

    if (paidRegs.length === 0) {
      return {
        ok: true,
        classId: numericClassId,
        className,
        completedCount: 0,
        skippedCount,
        failedCount: 0,
        alreadyCompleted: true,
        completedIds: [],
        completedCodes: [],
        errors: [],
        auditLogId: null,
        message:
          skippedCount > 0
            ? `Không còn học viên Đã thanh toán nào cần chốt (đã bỏ qua ${skippedCount} phiếu ở trạng thái khác).`
            : 'Lớp học chưa có học viên Đã thanh toán nào cần chốt hoàn thành.',
      }
    }

    const trimmedReason = params.reason?.trim() ?? ''
    const batchReason =
      trimmedReason.length > 0 ? trimmedReason : `Chốt hoàn thành khóa học cho lớp "${className}".`

    const completedIds: number[] = []
    const completedCodes: string[] = []
    const errors: CompleteClassItemError[] = []

    // Sequential execution with strict per-ticket error isolation
    for (const reg of paidRegs) {
      try {
        await transitionFn(payload, {
          registrationId: reg.id,
          to: 'COMPLETED',
          reason: batchReason,
          user: params.actor,
          now,
        })
        completedIds.push(reg.id)
        completedCodes.push(reg.code)
      } catch (err) {
        errors.push({
          registrationId: reg.id,
          code: reg.code,
          message:
            err instanceof Error && err.message.trim().length > 0
              ? err.message
              : 'Không thể chuyển trạng thái phiếu sang Hoàn thành khóa học.',
        })
      }
    }

    const completedCount = completedIds.length
    const failedCount = errors.length
    const summaryParts = [
      `Chốt hoàn thành lớp "${className}" (#${numericClassId}): đã chuyển ${completedCount} phiếu Đã thanh toán sang Hoàn thành khóa học`,
    ]
    if (skippedCount > 0) {
      summaryParts.push(`bỏ qua ${skippedCount} phiếu không ở trạng thái Đã thanh toán`)
    }
    if (failedCount > 0) {
      summaryParts.push(`${failedCount} phiếu lỗi cần kiểm tra lại`)
    }
    const summary = `${summaryParts.join(', ')}.`

    const actorName = resolveActorDisplayName(params.actor)
    const actorNumericId = toNumericId(params.actor.id)
    const nowUtc = toUtcIso(now)

    const auditDoc = await payload.create({
      collection: 'system-audit-logs',
      data: {
        action: 'class_complete',
        ...(actorNumericId !== null ? { actor: actorNumericId } : {}),
        actorName,
        at: nowUtc,
        totalCreated: completedCount,
        summary,
        counts: {
          classId: numericClassId,
          completedCount,
          skippedCount,
          failedCount,
          completedCodes,
          failedCodes: errors.map((e) => e.code),
        },
      },
      overrideAccess: true,
    })

    payload.logger?.info({
      msg: '[class-complete] Completed bulk class completion',
      action: 'class_complete',
      auditLogId: auditDoc.id,
      classId: numericClassId,
      actorId: actorNumericId ?? String(params.actor.id),
      completedCount,
      skippedCount,
      failedCount,
    })

    if (completedCount > 0) {
      revalidatePublicCache('classes')
    }

    return {
      ok: true,
      classId: numericClassId,
      className,
      completedCount,
      skippedCount,
      failedCount,
      alreadyCompleted: false,
      completedIds,
      completedCodes,
      errors,
      auditLogId: auditDoc.id,
      message: summary,
    }
  } finally {
    await lock.release()
  }
}
