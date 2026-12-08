import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { isAdminUser } from '@/access'
import { type ClassPublishStatus, resolvePublishStatus } from '@/domain/class'
import { DomainError } from '@/domain/errors'
import { REGISTRATION_STATUS_LABELS, type RegistrationStatus } from '@/domain/registration'
import { revalidatePublicCache } from '@/lib/cache'
import { DbTransactionUnavailableError, requireTxDb } from '@/lib/db-tx'
import { applyHeldSeatReleaseInTx, type TransitionActorUser } from '@/lib/registration-transition'
import { extractRelationId } from '@/lib/seo'
import { formatVnDateTime, toUtcIso } from '@/lib/time'
import type { Class as ClassDoc, Registration } from '@/payload-types'

export type ClassCancellationErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'REASON_REQUIRED'
  | 'ALREADY_CANCELLED'
  | 'LOCK_UNAVAILABLE'

export class ClassCancellationError extends DomainError<ClassCancellationErrorCode> {
  readonly statusCode: number

  constructor(code: ClassCancellationErrorCode, message: string, statusCode: number) {
    super(code, message)
    this.name = 'ClassCancellationError'
    this.statusCode = statusCode
  }
}

/**
 * Non-PII summary row displayed in Admin's "Hủy lớp" confirmation dialog (BR-CLS-06).
 * Explicitly omits phone, email, and Zalo.
 */
export interface AffectedRegistrationSummary {
  id: number
  code: string
  fullName: string
  status: Extract<RegistrationStatus, 'HELD' | 'PAID'>
  statusLabel: string
  assignedToName: string | null
}

export interface ClassCancelPanelState {
  classId: number
  className: string
  publishStatus: ClassPublishStatus
  isCancelled: boolean
  cancelledAt: string | null
  cancelledAtLabel: string | null
  cancelReason: string | null
  heldCount: number
  paidCount: number
  affectedRegistrations: AffectedRegistrationSummary[]
}

export interface CancelClassParams {
  classId: number | string
  reason: string
  user?: TransitionActorUser | null
  now?: Date
  /**
   * Internal testing hook invoked inside the open DB transaction right before commit
   * to verify atomic rollback on mid-transaction failure.
   */
  _beforeCommitTestHook?: () => Promise<void> | void
}

export interface CancelClassResult {
  classDoc: ClassDoc
  releasedHeldIds: number[]
  flaggedPaidIds: number[]
  activityIds: number[]
}

const MAX_CANCEL_REASON_LENGTH = 1000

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

function readAssigneeDisplayName(assignedTo: unknown): string | null {
  if (!assignedTo || typeof assignedTo !== 'object') {
    return null
  }
  const userObj = assignedTo as Record<string, unknown>
  if (typeof userObj.name === 'string' && userObj.name.trim().length > 0) {
    return userObj.name.trim()
  }
  if (typeof userObj.email === 'string' && userObj.email.trim().length > 0) {
    return userObj.email.trim()
  }
  return null
}

async function revalidateCancelledClassCaches(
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
      // Fall through to generic revalidation
    }
  }
  revalidatePublicCache('classes', courseSlug ? { slug: courseSlug } : null)
}

/**
 * Loads Admin-only state for the "Hủy lớp" panel and confirmation dialog on the Class edit page.
 * Returns `null` for non-admin users (consultant, editor, guest) and omits all customer PII
 * (no phone, email, or Zalo).
 */
export async function getClassCancelPanelState(
  payload: Payload,
  params: {
    classId: number | string
    user?: TransitionActorUser | null
  },
): Promise<ClassCancelPanelState | null> {
  if (!params.user || params.user.active === false || !isAdminUser(params.user)) {
    return null
  }

  const numericClassId = extractNumericId(params.classId)
  if (numericClassId === undefined) {
    return null
  }

  const classDoc = await payload
    .findByID({
      collection: 'classes',
      id: numericClassId,
      depth: 0,
      draft: true,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!classDoc) {
    return null
  }

  const effectivePublishStatus = resolvePublishStatus({
    _status: classDoc._status,
    publishStatus: classDoc.publishStatus ?? null,
  })
  const isCancelled = effectivePublishStatus === 'cancelled'

  const affectedRes = await payload.find({
    collection: 'registrations',
    where: {
      and: [{ class: { equals: classDoc.id } }, { status: { in: ['HELD', 'PAID'] } }],
    },
    sort: 'id',
    limit: 500,
    depth: 1,
    overrideAccess: true,
  })

  const affectedRegistrations: AffectedRegistrationSummary[] = []
  let heldCount = 0
  let paidCount = 0

  for (const reg of affectedRes.docs) {
    if (reg.status !== 'HELD' && reg.status !== 'PAID') {
      continue
    }
    if (reg.status === 'HELD') {
      heldCount += 1
    } else {
      paidCount += 1
    }
    affectedRegistrations.push({
      id: reg.id,
      code: reg.code,
      fullName: reg.fullName,
      status: reg.status,
      statusLabel: REGISTRATION_STATUS_LABELS[reg.status],
      assignedToName: readAssigneeDisplayName(reg.assignedTo),
    })
  }

  let cancelledAtLabel: string | null = null
  if (classDoc.cancelledAt) {
    try {
      cancelledAtLabel = formatVnDateTime(classDoc.cancelledAt)
    } catch {
      cancelledAtLabel = null
    }
  }

  return {
    classId: classDoc.id,
    className: classDoc.name,
    publishStatus: effectivePublishStatus,
    isCancelled,
    cancelledAt: classDoc.cancelledAt ?? null,
    cancelledAtLabel,
    cancelReason: classDoc.cancelReason ?? null,
    heldCount,
    paidCount,
    affectedRegistrations,
  }
}

/**
 * E4-04 / BR-CLS-06 / AC-CLS-04: Admin-only confirmed atomic class cancellation.
 *
 * Concurrency, atomicity & fail-closed invariants:
 * 1. Runs in a single PostgreSQL transaction using fail-closed `requireTxDb`.
 * 2. Locks the target `classes` row `FOR UPDATE` FIRST, then locks affected `HELD`/`PAID`
 *    `registrations` rows in strictly ascending ID order (deadlock-free with E5-05).
 * 3. Sets class `publishStatus = 'cancelled'`, `cancelledAt`, and `cancelReason`.
 * 4. Releases every `HELD` registration back to `CONTACTED` via shared `applyHeldSeatReleaseInTx`
 *    (clearing `class` & `heldAt`, bumping `lastActivityAt`, recording 1 `status_change` activity
 *    `"Lớp bị hủy: <lý do> (<tên lớp>)"`).
 * 5. Keeps every `PAID` registration in `PAID` status, flags `needsRefundOrTransfer = true`,
 *    bumps `lastActivityAt`, and logs a `note` activity noting refund/transfer follow-up.
 * 6. Any mid-transaction error rolls back the entire transaction cleanly.
 * 7. Immediately revalidates `/`, `/courses/`, and `/courses/{slug}/` after commit.
 */
export async function cancelClass(
  payload: Payload,
  params: CancelClassParams,
): Promise<CancelClassResult> {
  if (!params.user) {
    throw new ClassCancellationError(
      'UNAUTHORIZED',
      'Vui lòng đăng nhập bằng tài khoản Quản trị viên để hủy lớp.',
      401,
    )
  }

  if (params.user.active === false || !isAdminUser(params.user)) {
    throw new ClassCancellationError(
      'FORBIDDEN',
      'Chỉ Quản trị viên mới có quyền hủy lớp học (BR-CLS-06).',
      403,
    )
  }

  const adminUserId = extractNumericId(params.user.id)
  if (adminUserId === undefined) {
    throw new ClassCancellationError('UNAUTHORIZED', 'Tài khoản quản trị không hợp lệ.', 401)
  }

  const numericClassId = extractNumericId(params.classId)
  if (numericClassId === undefined) {
    throw new ClassCancellationError('NOT_FOUND', 'Không tìm thấy lớp học cần hủy.', 404)
  }

  const trimmedReason = params.reason?.trim() ?? ''
  if (trimmedReason.length === 0) {
    throw new ClassCancellationError(
      'REASON_REQUIRED',
      'Vui lòng nhập lý do hủy lớp trước khi xác nhận.',
      400,
    )
  }
  if (trimmedReason.length > MAX_CANCEL_REASON_LENGTH) {
    throw new ClassCancellationError(
      'REASON_REQUIRED',
      `Lý do hủy lớp không được vượt quá ${MAX_CANCEL_REASON_LENGTH} ký tự.`,
      400,
    )
  }

  const now = params.now ?? new Date()
  const nowUtcIso = toUtcIso(now)

  const transactionID = await payload.db.beginTransaction()
  if (!transactionID) {
    throw new ClassCancellationError(
      'LOCK_UNAVAILABLE',
      'Không thể khởi tạo giao dịch cơ sở dữ liệu để hủy lớp. Vui lòng thử lại.',
      503,
    )
  }

  const txReq = { transactionID }
  let committed = false
  let courseIdForRevalidation: number | undefined

  try {
    let txDb
    try {
      txDb = requireTxDb(payload, transactionID)
    } catch (err) {
      if (err instanceof DbTransactionUnavailableError) {
        throw new ClassCancellationError(
          'LOCK_UNAVAILABLE',
          'Không thể khóa dữ liệu lớp học để hủy an toàn. Vui lòng thử lại.',
          503,
        )
      }
      throw err
    }

    // 1. Fixed lock hierarchy: lock target class row FIRST
    await txDb.execute(sql`SELECT id FROM "classes" WHERE id = ${numericClassId} FOR UPDATE`)

    const classDoc = await payload
      .findByID({
        collection: 'classes',
        id: numericClassId,
        depth: 0,
        draft: true,
        overrideAccess: true,
        req: txReq,
      })
      .catch(() => null)

    if (!classDoc) {
      throw new ClassCancellationError('NOT_FOUND', 'Không tìm thấy lớp học cần hủy.', 404)
    }

    if (classDoc.publishStatus === 'cancelled') {
      throw new ClassCancellationError(
        'ALREADY_CANCELLED',
        `Lớp "${classDoc.name}" đã được hủy trước đó.`,
        400,
      )
    }

    courseIdForRevalidation = extractNumericId(classDoc.course)

    // 2. Lock all affected HELD/PAID registrations in strictly ascending ID order SECOND
    await txDb.execute(
      sql`SELECT id FROM "registrations" WHERE class_id = ${classDoc.id} AND status IN ('HELD', 'PAID') ORDER BY id ASC FOR UPDATE`,
    )

    const affectedRes = await payload.find({
      collection: 'registrations',
      where: {
        and: [{ class: { equals: classDoc.id } }, { status: { in: ['HELD', 'PAID'] } }],
      },
      sort: 'id',
      limit: 1000,
      depth: 0,
      overrideAccess: true,
      req: txReq,
    })

    // 3. Mark class cancelled via confirmed context flag
    const updatedClass = await payload.update({
      collection: 'classes',
      id: classDoc.id,
      data: {
        publishStatus: 'cancelled',
        cancelledAt: nowUtcIso,
        cancelReason: trimmedReason,
      },
      depth: 0,
      context: { allowClassCancellation: true },
      overrideAccess: true,
      req: txReq,
    })

    const releasedHeldIds: number[] = []
    const flaggedPaidIds: number[] = []
    const activityIds: number[] = []

    const heldActivityNote = `Lớp bị hủy: ${trimmedReason} (${classDoc.name})`
    const paidActivityNote = `Lớp bị hủy: ${trimmedReason} (${classDoc.name}) — Cần xử lý hoàn tiền/chuyển lớp.`

    // 4. Process every locked HELD and PAID registration inside the same transaction
    for (const reg of affectedRes.docs as Registration[]) {
      if (reg.status === 'HELD') {
        const released = await applyHeldSeatReleaseInTx({
          payload,
          transactionID,
          registration: reg,
          to: 'CONTACTED',
          actorUserId: adminUserId,
          actorRole: 'admin',
          activityNote: heldActivityNote,
          nowUtcIso,
        })
        releasedHeldIds.push(reg.id)
        activityIds.push(released.activity.id)
      } else if (reg.status === 'PAID') {
        await payload.update({
          collection: 'registrations',
          id: reg.id,
          data: {
            needsRefundOrTransfer: true,
            lastActivityAt: nowUtcIso,
          },
          depth: 0,
          overrideAccess: true,
          req: txReq,
        })

        const paidActivity = await payload.create({
          collection: 'registration-activities',
          context: { systemActivity: true },
          data: {
            registration: reg.id,
            actor: adminUserId,
            kind: 'note',
            toStatus: 'PAID',
            note: paidActivityNote,
            at: nowUtcIso,
          },
          overrideAccess: true,
          req: txReq,
        })
        flaggedPaidIds.push(reg.id)
        activityIds.push(paidActivity.id)
      }
    }

    if (params._beforeCommitTestHook) {
      await params._beforeCommitTestHook()
    }

    await payload.db.commitTransaction(transactionID)
    committed = true

    await revalidateCancelledClassCaches(payload, courseIdForRevalidation)

    return {
      classDoc: updatedClass,
      releasedHeldIds,
      flaggedPaidIds,
      activityIds,
    }
  } catch (error) {
    if (!committed) {
      await payload.db.rollbackTransaction(transactionID)
    }
    throw error
  }
}
