'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { z } from 'zod'

import {
  cancelClass,
  ClassCancellationError,
  type ClassCancelPanelState,
  getClassCancelPanelState,
} from '@/lib/class-cancellation'

export type ClassCancelActionResult =
  | {
      ok: true
      state: ClassCancelPanelState
      message: string
    }
  | {
      ok: false
      error: string
      code?: string
    }

const refreshInputSchema = z.object({
  classId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
})

const cancelClassInputSchema = z.object({
  classId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  reason: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập lý do hủy lớp trước khi xác nhận.')
    .max(1000, 'Lý do hủy lớp không được vượt quá 1.000 ký tự.'),
})

function formatActionError(err: unknown): { error: string; code?: string } {
  if (err instanceof ClassCancellationError) {
    return { error: err.message, code: err.code }
  }
  return {
    error: 'Không thể xử lý hủy lớp lúc này. Vui lòng thử lại.',
  }
}

async function getAuthenticatedContext() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  return { payload, user }
}

export async function refreshClassCancelStateAction(input: {
  classId: number | string
}): Promise<ClassCancelActionResult> {
  try {
    const parsed = refreshInputSchema.safeParse(input)
    if (!parsed.success) {
      return { ok: false, error: 'Mã lớp học không hợp lệ.', code: 'NOT_FOUND' }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return { ok: false, error: 'Vui lòng đăng nhập để tiếp tục.', code: 'UNAUTHORIZED' }
    }

    const state = await getClassCancelPanelState(payload, {
      classId: parsed.data.classId,
      user,
    })
    if (!state) {
      return {
        ok: false,
        error: 'Chỉ Quản trị viên mới có quyền xem danh sách hủy lớp.',
        code: 'FORBIDDEN',
      }
    }

    return { ok: true, state, message: '' }
  } catch (err) {
    return { ok: false, ...formatActionError(err) }
  }
}

export async function cancelClassAction(input: {
  classId: number | string
  reason: string
}): Promise<ClassCancelActionResult> {
  try {
    const parsed = cancelClassInputSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Vui lòng nhập lý do hủy lớp.',
        code: 'REASON_REQUIRED',
      }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return {
        ok: false,
        error: 'Vui lòng đăng nhập bằng tài khoản Quản trị viên để hủy lớp.',
        code: 'UNAUTHORIZED',
      }
    }

    const result = await cancelClass(payload, {
      classId: parsed.data.classId,
      reason: parsed.data.reason,
      user,
    })

    const nextState = await getClassCancelPanelState(payload, {
      classId: parsed.data.classId,
      user,
    })

    if (!nextState) {
      return {
        ok: false,
        error: 'Đã hủy lớp nhưng không tải lại được trạng thái mới.',
      }
    }

    const summaryParts: string[] = []
    if (result.releasedHeldIds.length > 0) {
      summaryParts.push(`${result.releasedHeldIds.length} phiếu giữ chỗ chuyển về Đã liên hệ`)
    }
    if (result.flaggedPaidIds.length > 0) {
      summaryParts.push(
        `${result.flaggedPaidIds.length} phiếu đã thanh toán được đánh dấu cần hoàn tiền/chuyển lớp`,
      )
    }

    const message =
      summaryParts.length > 0
        ? `Đã hủy lớp "${nextState.className}" (${summaryParts.join('; ')}).`
        : `Đã hủy lớp "${nextState.className}".`

    return {
      ok: true,
      state: nextState,
      message,
    }
  } catch (err) {
    return { ok: false, ...formatActionError(err) }
  }
}
