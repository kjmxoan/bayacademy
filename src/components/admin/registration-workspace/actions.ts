'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { z } from 'zod'

import { REGISTRATION_STATUSES } from '@/domain/registration'
import {
  addQuickRegistrationActivityNote,
  queryRegistrationListWorkspace,
  type RegistrationListWorkspaceResult,
  type RegistrationTimelineItem,
} from '@/lib/registration-workspace'

const searchRegistrationsSchema = z.object({
  quickFilter: z.enum(['all', 'mine', 'unassigned', 'inactive_assignee']).optional(),
  status: z.union([z.literal(''), z.enum(REGISTRATION_STATUSES)]).optional(),
  courseId: z.number().int().positive().nullable().optional(),
  classId: z.number().int().positive().nullable().optional(),
  assigneeId: z.number().int().positive().nullable().optional(),
  search: z.string().max(120).optional(),
  page: z.number().int().min(1).max(1000).optional(),
  limit: z.number().int().min(1).max(50).optional(),
})

const addQuickNoteSchema = z.object({
  registrationId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  kind: z.enum(['note', 'call']).default('note'),
  note: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập nội dung ghi chú.')
    .max(2000, 'Ghi chú không được vượt quá 2.000 ký tự.'),
})

export type SearchRegistrationsActionResult =
  { ok: true; data: RegistrationListWorkspaceResult } | { ok: false; error: string }

export type AddQuickActivityNoteActionResult =
  { ok: true; item: RegistrationTimelineItem; message: string } | { ok: false; error: string }

async function getAuthenticatedContext() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  return { payload, user }
}

/**
 * POST Server Action for searching & filtering registrations.
 * Keeps customer phone numbers strictly out of URL query parameters and server access logs.
 */
export async function searchRegistrationsAction(
  input: z.input<typeof searchRegistrationsSchema>,
): Promise<SearchRegistrationsActionResult> {
  try {
    const parsed = searchRegistrationsSchema.safeParse(input)
    if (!parsed.success) {
      return { ok: false, error: 'Bộ lọc tìm kiếm không hợp lệ.' }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return { ok: false, error: 'Vui lòng đăng nhập để xem danh sách phiếu.' }
    }

    const data = await queryRegistrationListWorkspace(payload, {
      user,
      filters: parsed.data,
    })

    if (!data) {
      return { ok: false, error: 'Bạn không có quyền truy cập danh sách phiếu đăng ký.' }
    }

    return { ok: true, data }
  } catch {
    return { ok: false, error: 'Không thể tải danh sách phiếu lúc này. Vui lòng thử lại.' }
  }
}

export async function addQuickActivityNoteAction(input: {
  registrationId: number | string
  kind?: 'note' | 'call'
  note: string
}): Promise<AddQuickActivityNoteActionResult> {
  try {
    const parsed = addQuickNoteSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Vui lòng nhập nội dung ghi chú.',
      }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return { ok: false, error: 'Vui lòng đăng nhập để thêm ghi chú.' }
    }

    const result = await addQuickRegistrationActivityNote(payload, {
      registrationId: parsed.data.registrationId,
      kind: parsed.data.kind,
      note: parsed.data.note,
      user,
    })

    return {
      ok: true,
      item: result.item,
      message:
        parsed.data.kind === 'call' ? 'Đã ghi nhận cuộc gọi tư vấn.' : 'Đã thêm ghi chú mới.',
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'Forbidden') {
      return {
        ok: false,
        error: 'Hãy bấm Nhận phiếu trước khi thêm ghi chú (hoặc phiếu đang thuộc người khác).',
      }
    }
    return {
      ok: false,
      error: 'Không thể thêm ghi chú lúc này. Vui lòng kiểm tra quyền và thử lại.',
    }
  }
}
