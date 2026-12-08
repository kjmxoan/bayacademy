'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { z } from 'zod'

import {
  claimRegistration,
  getRegistrationAssignmentPanelState,
  reassignRegistration,
  RegistrationAssignmentError,
  type RegistrationAssignmentPanelState,
  unassignOwnRegistration,
} from '@/lib/registration-assignment'

export type RegistrationAssignmentActionResult =
  | {
      ok: true
      state: RegistrationAssignmentPanelState
      message: string
    }
  | {
      ok: false
      error: string
      code?: string
    }

const claimInputSchema = z.object({
  registrationId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
})

const unassignInputSchema = z.object({
  registrationId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  reason: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập lý do trả phiếu trước khi xác nhận.')
    .max(1000, 'Lý do trả phiếu không được vượt quá 1.000 ký tự.'),
})

const reassignInputSchema = z.object({
  registrationId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  targetUserId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  reason: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập lý do chuyển phiếu trước khi xác nhận.')
    .max(1000, 'Lý do chuyển phiếu không được vượt quá 1.000 ký tự.'),
})

function formatAssignmentError(err: unknown): { error: string; code?: string } {
  if (err instanceof RegistrationAssignmentError) {
    return { error: err.message, code: err.code }
  }
  return {
    error: 'Không thể cập nhật phân công phụ trách lúc này. Vui lòng thử lại.',
  }
}

async function getAuthenticatedContext() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  return { payload, user }
}

export async function claimRegistrationAction(input: {
  registrationId: number | string
}): Promise<RegistrationAssignmentActionResult> {
  try {
    const parsed = claimInputSchema.safeParse(input)
    if (!parsed.success) {
      return { ok: false, error: 'Mã phiếu đăng ký không hợp lệ.', code: 'NOT_FOUND' }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return { ok: false, error: 'Vui lòng đăng nhập để nhận phiếu.', code: 'UNAUTHORIZED' }
    }

    await claimRegistration(payload, {
      registrationId: parsed.data.registrationId,
      user,
    })

    const nextState = await getRegistrationAssignmentPanelState(payload, {
      registrationId: parsed.data.registrationId,
      user,
    })
    if (!nextState) {
      return { ok: false, error: 'Đã nhận phiếu nhưng không tải lại được trạng thái mới.' }
    }

    return {
      ok: true,
      state: nextState,
      message: 'Bạn đã nhận phụ trách phiếu này thành công.',
    }
  } catch (err) {
    return { ok: false, ...formatAssignmentError(err) }
  }
}

export async function unassignOwnRegistrationAction(input: {
  registrationId: number | string
  reason: string
}): Promise<RegistrationAssignmentActionResult> {
  try {
    const parsed = unassignInputSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Vui lòng nhập lý do trả phiếu.',
        code: 'REASON_REQUIRED',
      }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return { ok: false, error: 'Vui lòng đăng nhập để trả phiếu.', code: 'UNAUTHORIZED' }
    }

    await unassignOwnRegistration(payload, {
      registrationId: parsed.data.registrationId,
      reason: parsed.data.reason,
      user,
    })

    const nextState = await getRegistrationAssignmentPanelState(payload, {
      registrationId: parsed.data.registrationId,
      user,
    })
    if (!nextState) {
      return { ok: false, error: 'Đã trả phiếu nhưng không tải lại được trạng thái mới.' }
    }

    return {
      ok: true,
      state: nextState,
      message: 'Đã trả phiếu về hàng chờ chưa phân công.',
    }
  } catch (err) {
    return { ok: false, ...formatAssignmentError(err) }
  }
}

export async function reassignRegistrationAction(input: {
  registrationId: number | string
  targetUserId: number | string
  reason: string
}): Promise<RegistrationAssignmentActionResult> {
  try {
    const parsed = reassignInputSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? 'Vui lòng chọn người nhận và nhập lý do chuyển phiếu.',
        code: 'REASON_REQUIRED',
      }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return {
        ok: false,
        error: 'Vui lòng đăng nhập bằng tài khoản Quản trị viên để chuyển phiếu.',
        code: 'UNAUTHORIZED',
      }
    }

    await reassignRegistration(payload, {
      registrationId: parsed.data.registrationId,
      targetUserId: parsed.data.targetUserId,
      reason: parsed.data.reason,
      user,
    })

    const nextState = await getRegistrationAssignmentPanelState(payload, {
      registrationId: parsed.data.registrationId,
      user,
    })
    if (!nextState) {
      return { ok: false, error: 'Đã chuyển phiếu nhưng không tải lại được trạng thái mới.' }
    }

    return {
      ok: true,
      state: nextState,
      message: `Đã chuyển phiếu cho "${nextState.currentAssigneeName ?? 'nhân sự mới'}".`,
    }
  } catch (err) {
    return { ok: false, ...formatAssignmentError(err) }
  }
}
