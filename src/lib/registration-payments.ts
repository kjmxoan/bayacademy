import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { isAdminUser, isConsultantUser, isEditorUser } from '@/access'
import { DomainError } from '@/domain/errors'
import type { PaymentMethod, PaymentStatus, RegistrationStatus } from '@/domain/registration'
import { DbTransactionUnavailableError, requireTxDb } from '@/lib/db-tx'
import { formatVnd } from '@/lib/money'
import type { TransitionActorUser } from '@/lib/registration-transition'
import { extractRelationId } from '@/lib/seo'
import { formatVnDateTime, toUtcIso } from '@/lib/time'
import {
  createRegistrationVietQr,
  parseBankTransferConfig,
  type VietQrDisplayData,
} from '@/lib/vietqr'
import type { Payment, RegistrationActivity } from '@/payload-types'

export type RegistrationPaymentErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_ASSIGNED'
  | 'NOT_FOUND'
  | 'STATUS_NOT_ALLOWED'
  | 'INVALID_AMOUNT'
  | 'INVALID_DATE'
  | 'REASON_REQUIRED'
  | 'ALREADY_CANCELLED'
  | 'LOCK_UNAVAILABLE'

export class RegistrationPaymentError extends DomainError<RegistrationPaymentErrorCode> {
  readonly statusCode: number

  constructor(code: RegistrationPaymentErrorCode, message: string, statusCode: number) {
    super(code, message)
    this.name = 'RegistrationPaymentError'
    this.statusCode = statusCode
  }
}

export interface RegistrationPaymentItem {
  id: number
  amountVnd: number
  amountLabel: string
  method: PaymentMethod
  methodLabel: string
  status: PaymentStatus
  paidAt: string
  paidAtLabel: string
  bankRef: string | null
  note: string | null
  receiptUrl: string | null
  receiptFilename: string | null
  recordedByName: string | null
  cancelReason: string | null
  cancelledAtLabel: string | null
}

export interface RegistrationPaymentSummary {
  amountDueVnd: number
  totalPaidVnd: number
  remainingVnd: number
  isSufficientForPaid: boolean
  isPaidUnderfunded: boolean
}

export interface RegistrationPaymentPanelState {
  registrationId: number
  code: string
  status: RegistrationStatus
  summary: RegistrationPaymentSummary
  bankConfigured: boolean
  showAdminBankWarning: boolean
  bankWarningMessage: string | null
  underfundedWarningMessage: string | null
  vietQr: VietQrDisplayData | null
  canRecordPayment: boolean
  canCancelPayment: boolean
  payments: RegistrationPaymentItem[]
}

export interface RecordPaymentParams {
  registrationId: number | string
  amountVnd: number
  method: PaymentMethod
  paidAt?: Date | string
  bankRef?: string | null
  receiptImageId?: number | string | null
  note?: string | null
  user?: TransitionActorUser | null
  now?: Date
}

export interface RecordPaymentResult {
  payment: Payment
  activity: RegistrationActivity
  summary: RegistrationPaymentSummary
}

export interface CancelPaymentParams {
  paymentId: number | string
  cancelReason: string
  user?: TransitionActorUser | null
  now?: Date
}

export interface CancelPaymentResult {
  payment: Payment
  activity: RegistrationActivity
  summary: RegistrationPaymentSummary
  underfundedWarning: string | null
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  bank_transfer: 'Chuyển khoản ngân hàng',
  cash: 'Tiền mặt tại cơ sở',
}

const PAYMENT_LOCK_UNAVAILABLE_MESSAGE =
  'Không thể khóa dữ liệu để cập nhật khoản thu an toàn. Vui lòng thử lại.'

const ADMIN_BANK_WARNING_MESSAGE =
  'Chưa cấu hình đầy đủ Tài khoản nhận chuyển khoản (Mã BIN NAPAS 6 chữ số, Số tài khoản, Tên chủ tài khoản) trong Cài đặt hệ thống. Mã VietQR đang tạm ẩn cho đến khi hoàn tất cấu hình.'

type PaymentActorRole = 'admin' | 'consultant' | 'editor'

function resolveActorRole(user: TransitionActorUser | null | undefined): PaymentActorRole | null {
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

function requirePaymentTxDb(payload: Payload, transactionID: string | number) {
  try {
    return requireTxDb(payload, transactionID)
  } catch (error) {
    if (error instanceof DbTransactionUnavailableError) {
      throw new RegistrationPaymentError('LOCK_UNAVAILABLE', PAYMENT_LOCK_UNAVAILABLE_MESSAGE, 503)
    }
    throw error
  }
}

async function lockRegistrationForPaymentInTx(
  payload: Payload,
  transactionID: string | number,
  registrationId: number,
): Promise<void> {
  const txDb = requirePaymentTxDb(payload, transactionID)
  await txDb.execute(sql`SELECT id FROM "registrations" WHERE id = ${registrationId} FOR UPDATE`)
}

async function sumRecordedPaymentsForRegistrationInTx(
  payload: Payload,
  transactionID: string | number,
  registrationId: number,
): Promise<number> {
  const txDb = requirePaymentTxDb(payload, transactionID)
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

export function computePaymentSummary(params: {
  status: RegistrationStatus
  amountDueVnd: number
  totalPaidVnd: number
}): RegistrationPaymentSummary {
  const amountDueVnd = Math.max(0, Math.trunc(params.amountDueVnd))
  const totalPaidVnd = Math.max(0, Math.trunc(params.totalPaidVnd))
  const remainingVnd = Math.max(0, amountDueVnd - totalPaidVnd)
  const isSufficientForPaid = totalPaidVnd >= amountDueVnd
  const isPaidUnderfunded = params.status === 'PAID' && totalPaidVnd < amountDueVnd

  return {
    amountDueVnd,
    totalPaidVnd,
    remainingVnd,
    isSufficientForPaid,
    isPaidUnderfunded,
  }
}

export function formatUnderfundedPaidWarning(summary: RegistrationPaymentSummary): string | null {
  if (!summary.isPaidUnderfunded) {
    return null
  }
  return `Cảnh báo chênh lệch học phí: Phiếu đang ở trạng thái Đã thanh toán nhưng tổng khoản thu hợp lệ hiện chỉ còn ${formatVnd(summary.totalPaidVnd)} / ${formatVnd(summary.amountDueVnd)} (còn thiếu ${formatVnd(summary.remainingVnd)}). Hệ thống không tự đổi trạng thái phiếu — vui lòng đối soát hoặc ghi bổ sung khoản thu.`
}

async function resolveAmountDueInTx(
  payload: Payload,
  registration: { amountDueVnd?: number | null; class?: unknown },
  txReq?: { transactionID?: string | number },
): Promise<number> {
  if (
    typeof registration.amountDueVnd === 'number' &&
    Number.isSafeInteger(registration.amountDueVnd) &&
    registration.amountDueVnd >= 0
  ) {
    return registration.amountDueVnd
  }
  const classId = extractNumericId(registration.class)
  if (classId !== undefined) {
    const cls = await payload
      .findByID({
        collection: 'classes',
        id: classId,
        depth: 0,
        overrideAccess: true,
        ...(txReq ? { req: txReq } : {}),
      })
      .catch(() => null)
    if (
      cls &&
      typeof cls.priceVnd === 'number' &&
      Number.isSafeInteger(cls.priceVnd) &&
      cls.priceVnd >= 0
    ) {
      return cls.priceVnd
    }
  }
  return 0
}

/**
 * BR-REG-08 / AC-REG-08: Records a positive VND payment on a `HELD` (or `PAID`) registration
 * inside a single transaction with `FOR UPDATE` row lock on the registration.
 *
 * IMPORTANT: Never auto-transitions the registration to `PAID` even when totalPaidVnd >= amountDueVnd;
 * staff must manually verify and click "Xác nhận Đã thanh toán" after bank reconciliation.
 */
export async function recordRegistrationPayment(
  payload: Payload,
  params: RecordPaymentParams,
): Promise<RecordPaymentResult> {
  const now = params.now ?? new Date()
  const nowUtcIso = toUtcIso(now)

  if (!params.user) {
    throw new RegistrationPaymentError(
      'UNAUTHORIZED',
      'Vui lòng đăng nhập để ghi nhận khoản thu học phí.',
      401,
    )
  }

  const actorRole = resolveActorRole(params.user)
  if (!actorRole || actorRole === 'editor') {
    throw new RegistrationPaymentError(
      'FORBIDDEN',
      'Bạn không có quyền ghi khoản thu học phí.',
      403,
    )
  }

  const actorUserId = extractNumericId(params.user.id)
  if (actorUserId === undefined) {
    throw new RegistrationPaymentError('UNAUTHORIZED', 'Tài khoản không hợp lệ.', 401)
  }

  const numericRegId = extractNumericId(params.registrationId)
  if (numericRegId === undefined) {
    throw new RegistrationPaymentError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
  }

  if (
    typeof params.amountVnd !== 'number' ||
    !Number.isSafeInteger(params.amountVnd) ||
    params.amountVnd < 1
  ) {
    throw new RegistrationPaymentError(
      'INVALID_AMOUNT',
      'Số tiền thực thu phải là số nguyên dương (VNĐ).',
      400,
    )
  }

  if (params.method !== 'bank_transfer' && params.method !== 'cash') {
    throw new RegistrationPaymentError(
      'INVALID_AMOUNT',
      'Phương thức thanh toán không hợp lệ.',
      400,
    )
  }

  let paidAtUtcIso: string
  try {
    paidAtUtcIso = toUtcIso(params.paidAt ?? now)
  } catch {
    throw new RegistrationPaymentError('INVALID_DATE', 'Ngày giờ nhận tiền không hợp lệ.', 400)
  }

  const numericReceiptId =
    params.receiptImageId !== undefined &&
    params.receiptImageId !== null &&
    params.receiptImageId !== ''
      ? extractNumericId(params.receiptImageId)
      : undefined

  const trimmedBankRef = params.bankRef?.trim() || undefined
  const trimmedNote = params.note?.trim() || undefined

  const transactionID = await payload.db.beginTransaction()
  if (!transactionID) {
    throw new RegistrationPaymentError('LOCK_UNAVAILABLE', PAYMENT_LOCK_UNAVAILABLE_MESSAGE, 503)
  }

  const txReq = { transactionID }
  let committed = false

  try {
    await lockRegistrationForPaymentInTx(payload, transactionID, numericRegId)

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
      throw new RegistrationPaymentError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
    }

    const assigneeId = extractNumericId(registration.assignedTo)
    if (actorRole === 'consultant') {
      if (assigneeId === undefined) {
        throw new RegistrationPaymentError(
          'NOT_ASSIGNED',
          'Hãy bấm Nhận phiếu trước khi ghi khoản thu.',
          403,
        )
      }
      if (assigneeId !== actorUserId) {
        throw new RegistrationPaymentError(
          'FORBIDDEN',
          'Bạn chỉ được ghi khoản thu cho phiếu được giao cho mình.',
          403,
        )
      }
    }

    const currentStatus = registration.status as RegistrationStatus
    if (currentStatus !== 'HELD' && currentStatus !== 'PAID') {
      throw new RegistrationPaymentError(
        'STATUS_NOT_ALLOWED',
        'Chỉ có thể ghi khoản thu khi phiếu đang ở trạng thái Đã giữ chỗ hoặc Đã thanh toán.',
        400,
      )
    }

    const amountDueVnd = await resolveAmountDueInTx(payload, registration, txReq)

    const payment = await payload.create({
      collection: 'payments',
      context: { allowInitialPaymentStatus: true },
      data: {
        registration: registration.id,
        amountVnd: params.amountVnd,
        method: params.method,
        paidAt: paidAtUtcIso,
        bankRef: trimmedBankRef,
        receiptImage: numericReceiptId,
        recordedBy: actorUserId,
        note: trimmedNote,
        status: 'recorded',
      },
      depth: 0,
      overrideAccess: true,
      req: txReq,
    })

    const totalPaidVnd = await sumRecordedPaymentsForRegistrationInTx(
      payload,
      transactionID,
      registration.id,
    )
    const summary = computePaymentSummary({
      status: currentStatus,
      amountDueVnd,
      totalPaidVnd,
    })

    const methodLabel = PAYMENT_METHOD_LABELS[params.method]
    const refPart = trimmedBankRef ? `, mã GD: ${trimmedBankRef}` : ''
    const notePart = trimmedNote ? ` — ${trimmedNote}` : ''
    const activityNote = `Ghi khoản thu ${formatVnd(params.amountVnd)} (${methodLabel}${refPart}). Tổng đã thu: ${formatVnd(summary.totalPaidVnd)} / ${formatVnd(summary.amountDueVnd)}${notePart}.`

    const activity = await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: registration.id,
        actor: actorUserId,
        kind: 'payment',
        note: activityNote,
        at: nowUtcIso,
      },
      overrideAccess: true,
      req: txReq,
    })

    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: {
        lastActivityAt: nowUtcIso,
      },
      depth: 0,
      overrideAccess: true,
      req: txReq,
    })

    await payload.db.commitTransaction(transactionID)
    committed = true

    return {
      payment,
      activity,
      summary,
    }
  } catch (error) {
    if (!committed) {
      await payload.db.rollbackTransaction(transactionID)
    }
    throw error
  }
}

/**
 * BR-REG-08: Admin-only soft cancellation of a recorded payment with mandatory reason.
 * Cancelled payments are excluded from totalPaidVnd.
 * When cancelling a payment on an already-PAID registration drops totalPaidVnd < amountDueVnd,
 * status NEVER auto-reverts — returns an explicit underfunded warning for staff review.
 */
export async function cancelRegistrationPayment(
  payload: Payload,
  params: CancelPaymentParams,
): Promise<CancelPaymentResult> {
  const now = params.now ?? new Date()
  const nowUtcIso = toUtcIso(now)

  if (!params.user) {
    throw new RegistrationPaymentError('UNAUTHORIZED', 'Vui lòng đăng nhập để hủy khoản thu.', 401)
  }

  const actorRole = resolveActorRole(params.user)
  if (actorRole !== 'admin') {
    throw new RegistrationPaymentError(
      'FORBIDDEN',
      'Chỉ Quản trị viên mới có quyền hủy khoản thu học phí.',
      403,
    )
  }

  const actorUserId = extractNumericId(params.user.id)
  if (actorUserId === undefined) {
    throw new RegistrationPaymentError('UNAUTHORIZED', 'Tài khoản không hợp lệ.', 401)
  }

  const trimmedReason = params.cancelReason?.trim() ?? ''
  if (trimmedReason.length === 0) {
    throw new RegistrationPaymentError(
      'REASON_REQUIRED',
      'Vui lòng nhập lý do hủy khoản thu học phí.',
      400,
    )
  }

  const numericPaymentId = extractNumericId(params.paymentId)
  if (numericPaymentId === undefined) {
    throw new RegistrationPaymentError('NOT_FOUND', 'Không tìm thấy khoản thu cần hủy.', 404)
  }

  // Peek to discover registration ID so we lock the parent registration row first
  const peekPayment = await payload
    .findByID({
      collection: 'payments',
      id: numericPaymentId,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!peekPayment) {
    throw new RegistrationPaymentError('NOT_FOUND', 'Không tìm thấy khoản thu cần hủy.', 404)
  }

  const registrationId = extractNumericId(peekPayment.registration)
  if (registrationId === undefined) {
    throw new RegistrationPaymentError(
      'NOT_FOUND',
      'Không tìm thấy phiếu đăng ký gắn với khoản thu này.',
      404,
    )
  }

  const transactionID = await payload.db.beginTransaction()
  if (!transactionID) {
    throw new RegistrationPaymentError('LOCK_UNAVAILABLE', PAYMENT_LOCK_UNAVAILABLE_MESSAGE, 503)
  }

  const txReq = { transactionID }
  let committed = false

  try {
    await lockRegistrationForPaymentInTx(payload, transactionID, registrationId)

    const payment = await payload
      .findByID({
        collection: 'payments',
        id: numericPaymentId,
        depth: 0,
        overrideAccess: true,
        req: txReq,
      })
      .catch(() => null)

    if (!payment) {
      throw new RegistrationPaymentError('NOT_FOUND', 'Không tìm thấy khoản thu cần hủy.', 404)
    }

    if (payment.status === 'cancelled') {
      throw new RegistrationPaymentError(
        'ALREADY_CANCELLED',
        'Khoản thu này đã được hủy trước đó.',
        400,
      )
    }

    const registration = await payload
      .findByID({
        collection: 'registrations',
        id: registrationId,
        depth: 0,
        overrideAccess: true,
        req: txReq,
      })
      .catch(() => null)

    if (!registration) {
      throw new RegistrationPaymentError('NOT_FOUND', 'Không tìm thấy phiếu đăng ký.', 404)
    }

    const updatedPayment = await payload.update({
      collection: 'payments',
      id: payment.id,
      data: {
        status: 'cancelled',
        cancelReason: trimmedReason,
        cancelledAt: nowUtcIso,
      },
      depth: 0,
      overrideAccess: true,
      req: txReq,
    })

    const amountDueVnd = await resolveAmountDueInTx(payload, registration, txReq)
    const totalPaidVnd = await sumRecordedPaymentsForRegistrationInTx(
      payload,
      transactionID,
      registration.id,
    )
    const currentStatus = registration.status as RegistrationStatus
    const summary = computePaymentSummary({
      status: currentStatus,
      amountDueVnd,
      totalPaidVnd,
    })
    const underfundedWarning = formatUnderfundedPaidWarning(summary)

    const warningSuffix = underfundedWarning
      ? ` Lưu ý: Phiếu vẫn giữ trạng thái Đã thanh toán nhưng hiện còn thiếu ${formatVnd(summary.remainingVnd)}.`
      : ''
    const activityNote = `Hủy khoản thu ${formatVnd(payment.amountVnd)} — Lý do: ${trimmedReason}. Tổng hợp lệ còn lại: ${formatVnd(summary.totalPaidVnd)} / ${formatVnd(summary.amountDueVnd)}.${warningSuffix}`

    const activity = await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: registration.id,
        actor: actorUserId,
        kind: 'payment',
        note: activityNote,
        at: nowUtcIso,
      },
      overrideAccess: true,
      req: txReq,
    })

    // IMPORTANT: Never alter registration.status when cancelling a payment; only bump lastActivityAt.
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: {
        lastActivityAt: nowUtcIso,
      },
      depth: 0,
      overrideAccess: true,
      req: txReq,
    })

    await payload.db.commitTransaction(transactionID)
    committed = true

    return {
      payment: updatedPayment,
      activity,
      summary,
      underfundedWarning,
    }
  } catch (error) {
    if (!committed) {
      await payload.db.rollbackTransaction(transactionID)
    }
    throw error
  }
}

/**
 * Loads non-PII payment summary, history, and local EMVCo/NAPAS VietQR (for HELD registrations
 * with remaining balance > 0) for the Admin registration detail screen (AC-REG-08, AC-REG-13).
 */
export async function getRegistrationPaymentPanelState(
  payload: Payload,
  params: {
    registrationId: number | string
    user?: TransitionActorUser | null
  },
): Promise<RegistrationPaymentPanelState | null> {
  const actorRole = resolveActorRole(params.user)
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

  const [siteSettings, paymentsRes, amountDueVnd] = await Promise.all([
    payload
      .findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null),
    payload.find({
      collection: 'payments',
      where: {
        registration: { equals: registration.id },
      },
      sort: '-paidAt',
      limit: 100,
      depth: 1,
      overrideAccess: true,
    }),
    resolveAmountDueInTx(payload, registration),
  ])

  const status = registration.status as RegistrationStatus
  const totalPaidVnd = paymentsRes.docs.reduce((sum, item) => {
    if (item.status !== 'recorded') {
      return sum
    }
    return sum + (typeof item.amountVnd === 'number' ? Math.trunc(item.amountVnd) : 0)
  }, 0)

  const summary = computePaymentSummary({
    status,
    amountDueVnd,
    totalPaidVnd,
  })

  const bank = parseBankTransferConfig(siteSettings?.bank)
  const bankConfigured = bank !== null
  const showAdminBankWarning = !bankConfigured && actorRole === 'admin'
  const bankWarningMessage = showAdminBankWarning ? ADMIN_BANK_WARNING_MESSAGE : null
  const underfundedWarningMessage = formatUnderfundedPaidWarning(summary)

  let vietQr: VietQrDisplayData | null = null
  if (bank !== null && status === 'HELD' && summary.remainingVnd > 0) {
    vietQr = await createRegistrationVietQr({
      bank,
      amountVnd: summary.remainingVnd,
      registrationCode: registration.code,
    })
  }

  const assigneeId = extractNumericId(registration.assignedTo)
  const actorUserId = extractNumericId(params.user?.id)
  const isOwnerOrAdmin =
    actorRole === 'admin' ||
    (actorRole === 'consultant' && assigneeId !== undefined && assigneeId === actorUserId)

  const canRecordPayment = isOwnerOrAdmin && (status === 'HELD' || status === 'PAID')
  const canCancelPayment = actorRole === 'admin'

  const payments: RegistrationPaymentItem[] = paymentsRes.docs.map((item) => {
    const method = (item.method === 'cash' ? 'cash' : 'bank_transfer') as PaymentMethod
    const itemStatus = (item.status === 'cancelled' ? 'cancelled' : 'recorded') as PaymentStatus
    const amountVnd = typeof item.amountVnd === 'number' ? Math.trunc(item.amountVnd) : 0

    const receiptObj =
      item.receiptImage && typeof item.receiptImage === 'object'
        ? (item.receiptImage as { url?: string | null; filename?: string | null })
        : null
    const recordedByObj =
      item.recordedBy && typeof item.recordedBy === 'object'
        ? (item.recordedBy as { name?: string | null; email?: string | null })
        : null

    return {
      id: item.id,
      amountVnd,
      amountLabel: formatVnd(amountVnd),
      method,
      methodLabel: PAYMENT_METHOD_LABELS[method],
      status: itemStatus,
      paidAt: item.paidAt,
      paidAtLabel: formatVnDateTime(item.paidAt),
      bankRef: item.bankRef ?? null,
      note: item.note ?? null,
      receiptUrl: receiptObj?.url ?? null,
      receiptFilename: receiptObj?.filename ?? null,
      recordedByName: recordedByObj?.name?.trim() || recordedByObj?.email?.trim() || null,
      cancelReason: item.cancelReason ?? null,
      cancelledAtLabel: item.cancelledAt ? formatVnDateTime(item.cancelledAt) : null,
    }
  })

  return {
    registrationId: registration.id,
    code: registration.code,
    status,
    summary,
    bankConfigured,
    showAdminBankWarning,
    bankWarningMessage,
    underfundedWarningMessage,
    vietQr,
    canRecordPayment,
    canCancelPayment,
    payments,
  }
}
