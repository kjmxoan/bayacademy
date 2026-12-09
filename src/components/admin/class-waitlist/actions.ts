'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { z } from 'zod'

import {
  type ClassWaitlistCallListData,
  getClassWaitlistCallList,
  resolveClassCreatePrefillFromSearchParams,
  type VerifiedClassWaitlistPrefill,
} from '@/lib/waitlist-class'

const resolvePrefillSchema = z.object({
  fromWaitlist: z.string().trim().max(20).optional(),
  course: z.string().trim().max(20).optional(),
  location: z.string().trim().max(20).optional(),
  month: z.string().trim().max(20).optional(),
})

const refreshCallListSchema = z.object({
  classId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
})

export type ResolveClassWaitlistPrefillActionResult =
  { ok: true; prefill: VerifiedClassWaitlistPrefill } | { ok: false }

export type RefreshClassWaitlistCallListActionResult =
  { ok: true; data: ClassWaitlistCallListData } | { ok: false; error: string }

async function getAuthenticatedContext() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  return { payload, user }
}

/**
 * Server-validates waitlist query params on `/admin/collections/classes/create`
 * and returns verified prefill values + short-lived HMAC `originToken` for Admins only.
 */
export async function resolveClassWaitlistPrefillAction(
  input: z.input<typeof resolvePrefillSchema>,
): Promise<ResolveClassWaitlistPrefillActionResult> {
  try {
    const parsed = resolvePrefillSchema.safeParse(input)
    if (!parsed.success) {
      return { ok: false }
    }

    const { payload, user } = await getAuthenticatedContext()
    const prefill = await resolveClassCreatePrefillFromSearchParams(payload, {
      user,
      searchParams: parsed.data,
    })

    if (!prefill) {
      return { ok: false }
    }

    return { ok: true, prefill }
  } catch {
    return { ok: false }
  }
}

/**
 * Refreshes the live WAITING calling list on a class edit screen, strictly enforcing
 * server-side RBAC (admin sees all, consultant sees own + unassigned, editor denied).
 */
export async function refreshClassWaitlistCallListAction(input: {
  classId: number | string
}): Promise<RefreshClassWaitlistCallListActionResult> {
  try {
    const parsed = refreshCallListSchema.safeParse(input)
    if (!parsed.success) {
      return { ok: false, error: 'Mã lớp học không hợp lệ.' }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return { ok: false, error: 'Vui lòng đăng nhập để xem danh sách gọi.' }
    }

    const data = await getClassWaitlistCallList(payload, {
      classId: parsed.data.classId,
      user,
    })

    if (!data) {
      return { ok: false, error: 'Không có danh sách gọi hoặc bạn không có quyền xem.' }
    }

    return { ok: true, data }
  } catch {
    return { ok: false, error: 'Không thể làm mới danh sách gọi lúc này. Vui lòng thử lại.' }
  }
}
