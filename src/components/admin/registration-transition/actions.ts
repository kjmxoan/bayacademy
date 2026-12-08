'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { z } from 'zod'

import { REGISTRATION_STATUSES } from '@/domain/registration/constants'
import {
  getRegistrationTransitionPanelState,
  RegistrationTransitionError,
  type RegistrationTransitionPanelState,
  switchRegistrationClass,
  transitionRegistration,
} from '@/lib/registration-transition'

export type RegistrationTransitionActionResult =
  | {
      ok: true
      state: RegistrationTransitionPanelState
      message: string
    }
  | {
      ok: false
      error: string
      code?: string
    }

const transitionInputSchema = z.object({
  registrationId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  to: z.enum(REGISTRATION_STATUSES),
  classId: z.union([z.number().int().positive(), z.string()]).optional().nullable(),
  reason: z.string().max(1000, 'Lý do không được vượt quá 1.000 ký tự.').optional().nullable(),
  preferredLocationId: z.union([z.number().int().positive(), z.string()]).optional().nullable(),
})

const switchClassInputSchema = z.object({
  registrationId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  targetClassId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  reason: z.string().max(1000, 'Lý do không được vượt quá 1.000 ký tự.').optional().nullable(),
})

function formatTransitionActionError(err: unknown): { error: string; code?: string } {
  if (err instanceof RegistrationTransitionError) {
    return { error: err.message, code: err.code }
  }
  return {
    error: 'Không thể xử lý thao tác lúc này. Vui lòng thử lại.',
  }
}

async function getAuthenticatedContext() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  return { payload, user }
}

export async function refreshRegistrationTransitionAction(input: {
  registrationId: number | string
}): Promise<RegistrationTransitionActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return { ok: false, error: 'Vui lòng đăng nhập để tiếp tục.', code: 'UNAUTHORIZED' }
    }
    const state = await getRegistrationTransitionPanelState(payload, {
      registrationId: input.registrationId,
      user,
    })
    if (!state) {
      return {
        ok: false,
        error: 'Bạn không có quyền truy cập hoặc phiếu không tồn tại.',
        code: 'FORBIDDEN',
      }
    }
    return { ok: true, state, message: '' }
  } catch (err) {
    return { ok: false, ...formatTransitionActionError(err) }
  }
}

export async function transitionRegistrationAction(input: {
  registrationId: number | string
  to: string
  classId?: number | string | null
  reason?: string | null
  preferredLocationId?: number | string | null
}): Promise<RegistrationTransitionActionResult> {
  try {
    const parsed = transitionInputSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Dữ liệu chuyển trạng thái không hợp lệ.',
        code: 'INVALID_TRANSITION',
      }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return {
        ok: false,
        error: 'Vui lòng đăng nhập để chuyển trạng thái phiếu.',
        code: 'UNAUTHORIZED',
      }
    }

    await transitionRegistration(payload, {
      registrationId: parsed.data.registrationId,
      to: parsed.data.to,
      classId: parsed.data.classId ?? undefined,
      reason: parsed.data.reason ?? undefined,
      preferredLocationId: parsed.data.preferredLocationId ?? undefined,
      user,
    })

    const nextState = await getRegistrationTransitionPanelState(payload, {
      registrationId: parsed.data.registrationId,
      user,
    })

    if (!nextState) {
      return {
        ok: false,
        error: 'Đã chuyển trạng thái nhưng không tải lại được thông tin phiếu.',
      }
    }

    return {
      ok: true,
      state: nextState,
      message: `Đã chuyển trạng thái sang "${nextState.currentStatusLabel}".`,
    }
  } catch (err) {
    return { ok: false, ...formatTransitionActionError(err) }
  }
}

export async function switchRegistrationClassAction(input: {
  registrationId: number | string
  targetClassId: number | string
  reason?: string | null
}): Promise<RegistrationTransitionActionResult> {
  try {
    const parsed = switchClassInputSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Vui lòng chọn lớp học đích hợp lệ.',
        code: 'PRECONDITION_FAILED',
      }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return {
        ok: false,
        error: 'Vui lòng đăng nhập để đổi lớp giữ chỗ.',
        code: 'UNAUTHORIZED',
      }
    }

    const switched = await switchRegistrationClass(payload, {
      registrationId: parsed.data.registrationId,
      targetClassId: parsed.data.targetClassId,
      reason: parsed.data.reason ?? undefined,
      user,
    })

    const nextState = await getRegistrationTransitionPanelState(payload, {
      registrationId: parsed.data.registrationId,
      user,
    })

    if (!nextState) {
      return {
        ok: false,
        error: 'Đã đổi lớp nhưng không tải lại được thông tin phiếu.',
      }
    }

    return {
      ok: true,
      state: nextState,
      message: `Đã đổi lớp giữ chỗ sang "${switched.toClassName}".`,
    }
  } catch (err) {
    return { ok: false, ...formatTransitionActionError(err) }
  }
}
