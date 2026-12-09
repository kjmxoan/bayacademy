import { sql } from '@payloadcms/db-postgres'
import type { Payload, Where } from 'payload'

import { hasAnyRole, isAdminUser, isConsultantUser } from '@/access'
import { DomainError } from '@/domain/errors'
import { canConsultantSelfUnassignStatus, type RegistrationStatus } from '@/domain/registration'
import { DbTransactionUnavailableError, requireTxDb } from '@/lib/db-tx'
import type { TransitionActorUser } from '@/lib/registration-transition'
import { extractRelationId } from '@/lib/seo'
import { toUtcIso } from '@/lib/time'
import type { Registration, RegistrationActivity, User } from '@/payload-types'

export type RegistrationAssignmentErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INACTIVE_USER'
  | 'NOT_FOUND'
  | 'ALREADY_ASSIGNED'
  | 'REASON_REQUIRED'
  | 'STATUS_NOT_ALLOWED'
  | 'INVALID_ASSIGNEE'
  | 'INACTIVE_ASSIGNEE'
  | 'SAME_ASSIGNEE'
  | 'LOCK_UNAVAILABLE'

export class RegistrationAssignmentError extends DomainError<RegistrationAssignmentErrorCode> {
  readonly statusCode: number

  constructor(code: RegistrationAssignmentErrorCode, message: string, statusCode: number) {
    super(code, message)
    this.name = 'RegistrationAssignmentError'
    this.statusCode = statusCode
  }
}

export interface AssignableStaffOption {
  id: number
  name: string
  roleLabel: string
}

export interface RegistrationAssignmentPanelState {
  registrationId: number
  code: string
  status: RegistrationStatus
  currentAssigneeId: number | null
  currentAssigneeName: string | null
  currentAssigneeActive: boolean | null
  canClaim: boolean
  canSelfUnassign: boolean
  canReassign: boolean
  assignableUsers: AssignableStaffOption[]
}

export interface RegistrationAssignmentResult {
  registration: Registration
  activity: RegistrationActivity
}

export type RegistrationQuickFilterKey = 'all' | 'mine' | 'unassigned' | 'inactive_assignee'

const MAX_ASSIGN_REASON_LENGTH = 1000
const LOCK_UNAVAILABLE_MESSAGE =
  'Không thể khóa dữ liệu phiếu để phân công an toàn. Vui lòng thử lại.'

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

function getUserDisplayName(user: Pick<User, 'name' | 'email'> | null | undefined): string {
  if (!user) {
    return 'nhân sự khác'
  }
  if (typeof user.name === 'string' && user.name.trim().length > 0) {
    return user.name.trim()
  }
  if (typeof user.email === 'string' && user.email.trim().length > 0) {
    return user.email.trim()
  }
  return 'nhân sự khác'
}

function formatStaffRoleLabel(roles: unknown): string {
  if (!Array.isArray(roles)) {
    return ''
  }
  if (roles.includes('admin') && roles.includes('consultant')) {
    return 'Quản trị viên · Tư vấn viên'
  }
  if (roles.includes('admin')) {
    return 'Quản trị viên'
  }
  if (roles.includes('consultant')) {
    return 'Tư vấn viên'
  }
  return ''
}

function requireAssignmentTxDb(payload: Payload, transactionID: string | number) {
  try {
    return requireTxDb(payload, transactionID)
  } catch (err) {
    if (err instanceof DbTransactionUnavailableError) {
      throw new RegistrationAssignmentError('LOCK_UNAVAILABLE', LOCK_UNAVAILABLE_MESSAGE, 503)
    }
    throw err
  }
}

/**
 * Builds canonical Payload `Where` filter clauses for E5-06 Admin list quick filters:
 * - `all`: empty filter `{}`
 * - `mine`: `{ assignedTo: { equals: userId } }`
 * - `unassigned`: `{ assignedTo: { exists: false } }`
 * - `inactive_assignee` (Admin only): `{ 'assignedTo.active': { equals: false } }`
 */
export function buildRegistrationQuickFilterWhere(
  filter: RegistrationQuickFilterKey,
  options: { userId?: number | string | null; isAdmin?: boolean } = {},
): Where {
  if (filter === 'mine') {
    const uid = extractNumericId(options.userId)
    if (uid !== undefined) {
      return {
        assignedTo: {
          equals: uid,
        },
      }
    }
    return {}
  }

  if (filter === 'unassigned') {
    return {
      assignedTo: {
        exists: false,
      },
    }
  }

  if (filter === 'inactive_assignee' && options.isAdmin === true) {
    return {
      'assignedTo.active': {
        equals: false,
      },
    }
  }

  return {}
}

/**
 * E5-06 #1 & #5: Race-safe "Nhận phiếu" for active consultants and Admins on unassigned tickets.
 * Runs in a single PostgreSQL transaction using fail-closed `requireTxDb`, locks the registration
 * row `FOR UPDATE`, verifies live DB `user.active === true`, refuses to overwrite if already
 * claimed (`"Phiếu đã được <tên> nhận"`), assigns `assignedTo = actor`, updates `lastActivityAt`,
 * and records 1 `assign` activity.
 */
export async function claimRegistration(
  payload: Payload,
  params: {
    registrationId: number | string
    user?: TransitionActorUser | null
    now?: Date
  },
): Promise<RegistrationAssignmentResult> {
  if (!params.user) {
    throw new RegistrationAssignmentError(
      'UNAUTHORIZED',
      'Vui lòng đăng nhập để nhận phiếu đăng ký.',
      401,
    )
  }

  if (params.user.active === false) {
    throw new RegistrationAssignmentError(
      'INACTIVE_USER',
      'Tài khoản đã bị vô hiệu hóa nên không thể nhận phiếu.',
      403,
    )
  }

  if (!isAdminUser(params.user) && !isConsultantUser(params.user)) {
    throw new RegistrationAssignmentError(
      'FORBIDDEN',
      'Bạn không có quyền nhận phiếu đăng ký.',
      403,
    )
  }

  const actorUserId = extractNumericId(params.user.id)
  if (actorUserId === undefined) {
    throw new RegistrationAssignmentError('UNAUTHORIZED', 'Tài khoản không hợp lệ.', 401)
  }

  const numericRegId = extractNumericId(params.registrationId)
  if (numericRegId === undefined) {
    throw new RegistrationAssignmentError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
  }

  const nowUtcIso = toUtcIso(params.now ?? new Date())

  const transactionID = await payload.db.beginTransaction()
  if (!transactionID) {
    throw new RegistrationAssignmentError('LOCK_UNAVAILABLE', LOCK_UNAVAILABLE_MESSAGE, 503)
  }

  const txReq = { transactionID }
  let committed = false

  try {
    const txDb = requireAssignmentTxDb(payload, transactionID)

    // Lock registration row FOR UPDATE so two concurrent claimers strictly serialize
    await txDb.execute(sql`SELECT id FROM "registrations" WHERE id = ${numericRegId} FOR UPDATE`)

    // Re-verify live DB active status and role to prevent deactivated users with stale sessions
    const actorDoc = await payload
      .findByID({
        collection: 'users',
        id: actorUserId,
        depth: 0,
        overrideAccess: true,
        req: txReq,
      })
      .catch(() => null)

    if (!actorDoc || actorDoc.active === false) {
      throw new RegistrationAssignmentError(
        'INACTIVE_USER',
        'Tài khoản đã bị vô hiệu hóa nên không thể nhận phiếu.',
        403,
      )
    }

    if (!hasAnyRole(actorDoc, ['admin', 'consultant'])) {
      throw new RegistrationAssignmentError(
        'FORBIDDEN',
        'Chỉ Quản trị viên hoặc Tư vấn viên mới có quyền nhận phiếu.',
        403,
      )
    }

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
      throw new RegistrationAssignmentError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
    }

    const existingAssigneeId = extractNumericId(registration.assignedTo)
    if (existingAssigneeId !== undefined) {
      const existingAssigneeDoc = await payload
        .findByID({
          collection: 'users',
          id: existingAssigneeId,
          depth: 0,
          overrideAccess: true,
          req: txReq,
        })
        .catch(() => null)
      const existingName = getUserDisplayName(existingAssigneeDoc)
      throw new RegistrationAssignmentError(
        'ALREADY_ASSIGNED',
        `Phiếu đã được ${existingName} nhận.`,
        409,
      )
    }

    const updatedRegistration = await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: {
        assignedTo: actorDoc.id,
        lastActivityAt: nowUtcIso,
      },
      depth: 0,
      context: { allowAssignmentChange: true },
      overrideAccess: true,
      req: txReq,
    })

    const actorName = getUserDisplayName(actorDoc)
    const activity = await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: registration.id,
        actor: actorDoc.id,
        kind: 'assign',
        note: `${actorName} đã nhận phụ trách phiếu.`,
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
 * E5-06 #2: Self-unassign ("Trả phiếu") own ticket back to unassigned pool.
 * Allowed ONLY when actor owns the ticket AND status is in {NEW, CONTACTED, WAITING}.
 * Requires a non-blank reason and writes 1 `assign` activity atomically.
 */
export async function unassignOwnRegistration(
  payload: Payload,
  params: {
    registrationId: number | string
    reason: string
    user?: TransitionActorUser | null
    now?: Date
  },
): Promise<RegistrationAssignmentResult> {
  if (!params.user) {
    throw new RegistrationAssignmentError('UNAUTHORIZED', 'Vui lòng đăng nhập để trả phiếu.', 401)
  }

  if (params.user.active === false) {
    throw new RegistrationAssignmentError(
      'INACTIVE_USER',
      'Tài khoản đã bị vô hiệu hóa nên không thể thao tác.',
      403,
    )
  }

  if (!isAdminUser(params.user) && !isConsultantUser(params.user)) {
    throw new RegistrationAssignmentError(
      'FORBIDDEN',
      'Bạn không có quyền thao tác phân công phiếu.',
      403,
    )
  }

  const actorUserId = extractNumericId(params.user.id)
  if (actorUserId === undefined) {
    throw new RegistrationAssignmentError('UNAUTHORIZED', 'Tài khoản không hợp lệ.', 401)
  }

  const numericRegId = extractNumericId(params.registrationId)
  if (numericRegId === undefined) {
    throw new RegistrationAssignmentError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
  }

  const trimmedReason = params.reason?.trim() ?? ''
  if (trimmedReason.length === 0) {
    throw new RegistrationAssignmentError(
      'REASON_REQUIRED',
      'Vui lòng nhập lý do trả phiếu trước khi xác nhận.',
      400,
    )
  }
  if (trimmedReason.length > MAX_ASSIGN_REASON_LENGTH) {
    throw new RegistrationAssignmentError(
      'REASON_REQUIRED',
      `Lý do trả phiếu không được vượt quá ${MAX_ASSIGN_REASON_LENGTH} ký tự.`,
      400,
    )
  }

  const nowUtcIso = toUtcIso(params.now ?? new Date())

  const transactionID = await payload.db.beginTransaction()
  if (!transactionID) {
    throw new RegistrationAssignmentError('LOCK_UNAVAILABLE', LOCK_UNAVAILABLE_MESSAGE, 503)
  }

  const txReq = { transactionID }
  let committed = false

  try {
    const txDb = requireAssignmentTxDb(payload, transactionID)
    await txDb.execute(sql`SELECT id FROM "registrations" WHERE id = ${numericRegId} FOR UPDATE`)

    const actorDoc = await payload
      .findByID({
        collection: 'users',
        id: actorUserId,
        depth: 0,
        overrideAccess: true,
        req: txReq,
      })
      .catch(() => null)

    if (!actorDoc || actorDoc.active === false) {
      throw new RegistrationAssignmentError(
        'INACTIVE_USER',
        'Tài khoản đã bị vô hiệu hóa nên không thể thao tác.',
        403,
      )
    }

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
      throw new RegistrationAssignmentError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
    }

    const existingAssigneeId = extractNumericId(registration.assignedTo)
    if (existingAssigneeId !== actorDoc.id) {
      throw new RegistrationAssignmentError(
        'FORBIDDEN',
        'Bạn chỉ có thể trả phiếu đang do chính mình phụ trách.',
        403,
      )
    }

    const currentStatus = registration.status as RegistrationStatus
    if (!canConsultantSelfUnassignStatus(currentStatus)) {
      throw new RegistrationAssignmentError(
        'STATUS_NOT_ALLOWED',
        'Chỉ có thể trả phiếu khi phiếu đang ở trạng thái Mới tiếp nhận, Đã liên hệ hoặc Đang chờ lớp.',
        400,
      )
    }

    const updatedRegistration = await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: {
        assignedTo: null,
        lastActivityAt: nowUtcIso,
      },
      depth: 0,
      context: { allowAssignmentChange: true },
      overrideAccess: true,
      req: txReq,
    })

    const actorName = getUserDisplayName(actorDoc)
    const activity = await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: registration.id,
        actor: actorDoc.id,
        kind: 'assign',
        note: `${actorName} đã trả phiếu về hàng chờ chưa phân công — Lý do: ${trimmedReason}`,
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
 * E5-06 #3 & #5: Admin-only reassignment to an active admin/consultant user.
 * Requires a non-blank reason, locks the registration row `FOR UPDATE`, validates that the
 * target user is active and has role `admin` or `consultant`, updates `assignedTo` and
 * `lastActivityAt`, and logs 1 `assign` activity containing BOTH previous and new assignee names.
 */
export async function reassignRegistration(
  payload: Payload,
  params: {
    registrationId: number | string
    targetUserId: number | string
    reason: string
    user?: TransitionActorUser | null
    now?: Date
  },
): Promise<RegistrationAssignmentResult> {
  if (!params.user) {
    throw new RegistrationAssignmentError(
      'UNAUTHORIZED',
      'Vui lòng đăng nhập bằng tài khoản Quản trị viên để chuyển phiếu.',
      401,
    )
  }

  if (params.user.active === false) {
    throw new RegistrationAssignmentError(
      'INACTIVE_USER',
      'Tài khoản đã bị vô hiệu hóa nên không thể thao tác.',
      403,
    )
  }

  if (!isAdminUser(params.user)) {
    throw new RegistrationAssignmentError(
      'FORBIDDEN',
      'Chỉ Quản trị viên mới có quyền chuyển phiếu cho nhân sự khác (BR-REG-07).',
      403,
    )
  }

  const adminUserId = extractNumericId(params.user.id)
  if (adminUserId === undefined) {
    throw new RegistrationAssignmentError('UNAUTHORIZED', 'Tài khoản quản trị không hợp lệ.', 401)
  }

  const numericRegId = extractNumericId(params.registrationId)
  if (numericRegId === undefined) {
    throw new RegistrationAssignmentError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
  }

  const numericTargetUserId = extractNumericId(params.targetUserId)
  if (numericTargetUserId === undefined) {
    throw new RegistrationAssignmentError(
      'INVALID_ASSIGNEE',
      'Vui lòng chọn người phụ trách hợp lệ.',
      400,
    )
  }

  const trimmedReason = params.reason?.trim() ?? ''
  if (trimmedReason.length === 0) {
    throw new RegistrationAssignmentError(
      'REASON_REQUIRED',
      'Vui lòng nhập lý do chuyển phiếu trước khi xác nhận.',
      400,
    )
  }
  if (trimmedReason.length > MAX_ASSIGN_REASON_LENGTH) {
    throw new RegistrationAssignmentError(
      'REASON_REQUIRED',
      `Lý do chuyển phiếu không được vượt quá ${MAX_ASSIGN_REASON_LENGTH} ký tự.`,
      400,
    )
  }

  const nowUtcIso = toUtcIso(params.now ?? new Date())

  const transactionID = await payload.db.beginTransaction()
  if (!transactionID) {
    throw new RegistrationAssignmentError('LOCK_UNAVAILABLE', LOCK_UNAVAILABLE_MESSAGE, 503)
  }

  const txReq = { transactionID }
  let committed = false

  try {
    const txDb = requireAssignmentTxDb(payload, transactionID)
    await txDb.execute(sql`SELECT id FROM "registrations" WHERE id = ${numericRegId} FOR UPDATE`)

    // Sequential queries inside the single transactional pg.Client connection
    const adminDoc = await payload
      .findByID({
        collection: 'users',
        id: adminUserId,
        depth: 0,
        overrideAccess: true,
        req: txReq,
      })
      .catch(() => null)

    const targetUserDoc = await payload
      .findByID({
        collection: 'users',
        id: numericTargetUserId,
        depth: 0,
        overrideAccess: true,
        req: txReq,
      })
      .catch(() => null)

    const registration = await payload
      .findByID({
        collection: 'registrations',
        id: numericRegId,
        depth: 0,
        overrideAccess: true,
        req: txReq,
      })
      .catch(() => null)

    if (!adminDoc || adminDoc.active === false) {
      throw new RegistrationAssignmentError(
        'INACTIVE_USER',
        'Tài khoản quản trị đã bị vô hiệu hóa.',
        403,
      )
    }

    if (!registration) {
      throw new RegistrationAssignmentError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
    }

    if (!targetUserDoc) {
      throw new RegistrationAssignmentError(
        'INVALID_ASSIGNEE',
        'Không tìm thấy người phụ trách được chọn.',
        400,
      )
    }

    if (targetUserDoc.active === false) {
      throw new RegistrationAssignmentError(
        'INACTIVE_ASSIGNEE',
        'Không thể chuyển phiếu cho tài khoản đã bị vô hiệu hóa.',
        400,
      )
    }

    if (!hasAnyRole(targetUserDoc, ['admin', 'consultant'])) {
      throw new RegistrationAssignmentError(
        'INVALID_ASSIGNEE',
        'Chỉ được chuyển phiếu cho nhân sự đang hoạt động có vai trò Quản trị viên hoặc Tư vấn viên.',
        400,
      )
    }

    const previousAssigneeId = extractNumericId(registration.assignedTo)
    if (previousAssigneeId === targetUserDoc.id) {
      throw new RegistrationAssignmentError(
        'SAME_ASSIGNEE',
        'Phiếu hiện đã thuộc người phụ trách này.',
        400,
      )
    }

    let previousAssigneeName = 'Chưa phân công'
    if (previousAssigneeId !== undefined) {
      const prevDoc = await payload
        .findByID({
          collection: 'users',
          id: previousAssigneeId,
          depth: 0,
          overrideAccess: true,
          req: txReq,
        })
        .catch(() => null)
      previousAssigneeName = getUserDisplayName(prevDoc)
    }

    const nextAssigneeName = getUserDisplayName(targetUserDoc)

    const updatedRegistration = await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: {
        assignedTo: targetUserDoc.id,
        lastActivityAt: nowUtcIso,
      },
      depth: 0,
      context: { allowAssignmentChange: true },
      overrideAccess: true,
      req: txReq,
    })

    const activity = await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: registration.id,
        actor: adminDoc.id,
        kind: 'assign',
        note: `Chuyển phụ trách từ ${previousAssigneeName} sang ${nextAssigneeName} — Lý do: ${trimmedReason}`,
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
 * Loads non-PII assignment state for the Admin sidebar "Phân công phụ trách" panel.
 * Returns `null` for unauthorized users or registrations outside a consultant's read scope.
 */
export async function getRegistrationAssignmentPanelState(
  payload: Payload,
  params: {
    registrationId: number | string
    user?: TransitionActorUser | null
  },
): Promise<RegistrationAssignmentPanelState | null> {
  if (!params.user || params.user.active === false) {
    return null
  }

  const isAdmin = isAdminUser(params.user)
  const isConsultant = isConsultantUser(params.user)
  if (!isAdmin && !isConsultant) {
    return null
  }

  const actorUserId = extractNumericId(params.user.id)
  const numericRegId = extractNumericId(params.registrationId)
  if (actorUserId === undefined || numericRegId === undefined) {
    return null
  }

  // Respect collection read access (consultant only sees own + unassigned)
  const registration = await payload
    .findByID({
      collection: 'registrations',
      id: numericRegId,
      depth: 0,
      user: params.user,
      overrideAccess: false,
    })
    .catch(() => null)

  if (!registration) {
    return null
  }

  const currentAssigneeId = extractNumericId(registration.assignedTo) ?? null
  let currentAssigneeName: string | null = null
  let currentAssigneeActive: boolean | null = null

  if (currentAssigneeId !== null) {
    const assigneeDoc = await payload
      .findByID({
        collection: 'users',
        id: currentAssigneeId,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)
    if (assigneeDoc) {
      currentAssigneeName = getUserDisplayName(assigneeDoc)
      currentAssigneeActive = assigneeDoc.active !== false
    }
  }

  const assignableUsers: AssignableStaffOption[] = []
  if (isAdmin) {
    const staffRes = await payload.find({
      collection: 'users',
      where: {
        and: [{ active: { equals: true } }, { roles: { in: ['admin', 'consultant'] } }],
      },
      sort: 'name',
      limit: 200,
      depth: 0,
      overrideAccess: true,
    })

    for (const staff of staffRes.docs) {
      if (staff.active === false || !hasAnyRole(staff, ['admin', 'consultant'])) {
        continue
      }
      assignableUsers.push({
        id: staff.id,
        name: getUserDisplayName(staff),
        roleLabel: formatStaffRoleLabel(staff.roles),
      })
    }
  }

  const status = registration.status as RegistrationStatus
  const canClaim = currentAssigneeId === null
  const canSelfUnassign =
    currentAssigneeId === actorUserId && canConsultantSelfUnassignStatus(status)
  const canReassign = isAdmin

  return {
    registrationId: registration.id,
    code: registration.code,
    status,
    currentAssigneeId,
    currentAssigneeName,
    currentAssigneeActive,
    canClaim,
    canSelfUnassign,
    canReassign,
    assignableUsers,
  }
}
