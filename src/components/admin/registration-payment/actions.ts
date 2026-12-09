'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { z } from 'zod'

import { ALLOWED_MEDIA_MIME_TYPES, MAX_MEDIA_FILE_SIZE_BYTES } from '@/collections/Media'
import { formatVnd, parseVndInput } from '@/lib/money'
import {
  cancelRegistrationPayment,
  getRegistrationPaymentPanelState,
  recordRegistrationPayment,
  RegistrationPaymentError,
  type RegistrationPaymentPanelState,
} from '@/lib/registration-payments'
import { parseVnDateTime, toUtcIso } from '@/lib/time'

export type RegistrationPaymentActionResult =
  | {
      ok: true
      state: RegistrationPaymentPanelState
      message: string
    }
  | {
      ok: false
      error: string
      code?: string
    }

const recordPaymentFieldsSchema = z.object({
  registrationId: z.string().trim().min(1, 'Mã phiếu đăng ký không hợp lệ.'),
  amountRaw: z.string().trim().min(1, 'Vui lòng nhập số tiền thực thu (VNĐ).'),
  method: z.enum(['bank_transfer', 'cash'], {
    message: 'Phương thức thanh toán không hợp lệ.',
  }),
  paidAtRaw: z.string().trim().optional(),
  bankRef: z.string().trim().max(120, 'Mã giao dịch không vượt quá 120 ký tự.').optional(),
  note: z.string().trim().max(1000, 'Ghi chú không vượt quá 1.000 ký tự.').optional(),
})

const cancelPaymentInputSchema = z.object({
  paymentId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  registrationId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  cancelReason: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập lý do hủy khoản thu trước khi xác nhận.')
    .max(1000, 'Lý do hủy không được vượt quá 1.000 ký tự.'),
})

function formatPaymentError(err: unknown): { error: string; code?: string } {
  if (err instanceof RegistrationPaymentError) {
    return { error: err.message, code: err.code }
  }
  return {
    error: 'Không thể cập nhật khoản thu lúc này. Vui lòng thử lại.',
  }
}

async function getAuthenticatedContext() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  return { payload, user }
}

function parsePaidAtInput(raw: string | undefined): Date | string | undefined {
  if (!raw || raw.trim().length === 0) {
    return undefined
  }
  const trimmed = raw.trim()
  const localMatch = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/.exec(trimmed)
  if (localMatch && localMatch[1] && localMatch[2]) {
    return parseVnDateTime(localMatch[1], `${localMatch[2]}:${localMatch[3] ?? '00'}`)
  }
  return toUtcIso(trimmed)
}

export async function recordPaymentAction(
  formData: FormData,
): Promise<RegistrationPaymentActionResult> {
  try {
    const rawFields = {
      registrationId: String(formData.get('registrationId') ?? ''),
      amountRaw: String(formData.get('amountVnd') ?? ''),
      method: String(formData.get('method') ?? 'bank_transfer'),
      paidAtRaw: String(formData.get('paidAt') ?? ''),
      bankRef: String(formData.get('bankRef') ?? ''),
      note: String(formData.get('note') ?? ''),
    }

    const parsed = recordPaymentFieldsSchema.safeParse(rawFields)
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Thông tin khoản thu chưa hợp lệ.',
        code: 'INVALID_AMOUNT',
      }
    }

    let amountVnd: number
    try {
      amountVnd = parseVndInput(parsed.data.amountRaw)
    } catch {
      return {
        ok: false,
        error: 'Số tiền thực thu phải là số nguyên dương (VNĐ), ví dụ: 5000000 hoặc 5.000.000.',
        code: 'INVALID_AMOUNT',
      }
    }
    if (amountVnd < 1) {
      return {
        ok: false,
        error: 'Số tiền thực thu phải lớn hơn 0 ₫.',
        code: 'INVALID_AMOUNT',
      }
    }

    let paidAt: Date | string | undefined
    try {
      paidAt = parsePaidAtInput(parsed.data.paidAtRaw)
    } catch {
      return {
        ok: false,
        error: 'Thời điểm nhận tiền không hợp lệ.',
        code: 'INVALID_DATE',
      }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return { ok: false, error: 'Vui lòng đăng nhập để ghi khoản thu.', code: 'UNAUTHORIZED' }
    }

    // Handle optional receipt image upload only AFTER verifying user can record payment on this ticket
    let receiptImageId: number | undefined
    const receiptEntry = formData.get('receiptImage')
    if (receiptEntry instanceof File && receiptEntry.size > 0) {
      const mimeType = receiptEntry.type.toLowerCase()
      if (!(ALLOWED_MEDIA_MIME_TYPES as readonly string[]).includes(mimeType)) {
        return {
          ok: false,
          error: 'Ảnh chứng từ chỉ chấp nhận định dạng JPG, PNG, WebP hoặc AVIF.',
          code: 'INVALID_AMOUNT',
        }
      }
      if (receiptEntry.size > MAX_MEDIA_FILE_SIZE_BYTES) {
        return {
          ok: false,
          error: 'Dung lượng ảnh chứng từ tối đa là 10MB.',
          code: 'INVALID_AMOUNT',
        }
      }

      const preflightPanel = await getRegistrationPaymentPanelState(payload, {
        registrationId: parsed.data.registrationId,
        user,
      })
      if (!preflightPanel || !preflightPanel.canRecordPayment) {
        return {
          ok: false,
          error: 'Bạn không có quyền tải ảnh chứng từ cho phiếu đăng ký này.',
          code: 'FORBIDDEN',
        }
      }

      const arrayBuffer = await receiptEntry.arrayBuffer()
      const uploadedMedia = await payload.create({
        collection: 'media',
        data: {
          alt: `Chứng từ thanh toán phiếu ${preflightPanel.code}`,
        },
        file: {
          data: Buffer.from(arrayBuffer),
          mimetype: mimeType,
          name: receiptEntry.name || `receipt-${preflightPanel.code}.png`,
          size: receiptEntry.size,
        },
        overrideAccess: true,
      })
      receiptImageId = uploadedMedia.id
    }

    const result = await recordRegistrationPayment(payload, {
      registrationId: parsed.data.registrationId,
      amountVnd,
      method: parsed.data.method,
      paidAt,
      bankRef: parsed.data.bankRef || null,
      receiptImageId: receiptImageId ?? null,
      note: parsed.data.note || null,
      user,
    })

    const nextState = await getRegistrationPaymentPanelState(payload, {
      registrationId: parsed.data.registrationId,
      user,
    })
    if (!nextState) {
      return { ok: false, error: 'Đã ghi khoản thu nhưng không tải lại được dữ liệu mới.' }
    }

    const sufficientHint = result.summary.isSufficientForPaid
      ? ' Đã đủ học phí — vui lòng đối soát và bấm "Xác nhận Đã thanh toán" ở cột bên phải.'
      : ` Còn thiếu ${formatVnd(result.summary.remainingVnd)}.`

    return {
      ok: true,
      state: nextState,
      message: `Đã ghi nhận khoản thu ${formatVnd(amountVnd)}.${sufficientHint}`,
    }
  } catch (err) {
    return { ok: false, ...formatPaymentError(err) }
  }
}

export async function cancelPaymentAction(input: {
  paymentId: number | string
  registrationId: number | string
  cancelReason: string
}): Promise<RegistrationPaymentActionResult> {
  try {
    const parsed = cancelPaymentInputSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Vui lòng nhập lý do hủy khoản thu.',
        code: 'REASON_REQUIRED',
      }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return {
        ok: false,
        error: 'Vui lòng đăng nhập bằng tài khoản Quản trị viên để hủy khoản thu.',
        code: 'UNAUTHORIZED',
      }
    }

    const result = await cancelRegistrationPayment(payload, {
      paymentId: parsed.data.paymentId,
      cancelReason: parsed.data.cancelReason,
      user,
    })

    const nextState = await getRegistrationPaymentPanelState(payload, {
      registrationId: parsed.data.registrationId,
      user,
    })
    if (!nextState) {
      return { ok: false, error: 'Đã hủy khoản thu nhưng không tải lại được dữ liệu mới.' }
    }

    return {
      ok: true,
      state: nextState,
      message: result.underfundedWarning
        ? 'Đã hủy khoản thu. Lưu ý cảnh báo chênh lệch học phí bên dưới.'
        : 'Đã hủy khoản thu học phí thành công.',
    }
  } catch (err) {
    return { ok: false, ...formatPaymentError(err) }
  }
}
