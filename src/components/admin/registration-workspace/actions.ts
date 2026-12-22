'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { z } from 'zod'

import { isAdminUser } from '@/access'
import { PREFERRED_MONTH_REGEX, REGISTRATION_STATUSES } from '@/domain/registration'
import {
  addQuickRegistrationActivityNote,
  queryRegistrationListWorkspace,
  type RegistrationLinkedStudentSummary,
  type RegistrationListWorkspaceResult,
  type RegistrationTimelineItem,
} from '@/lib/registration-workspace'
import { formatVnDateTime, parseVnDateTime, toUtcIso } from '@/lib/time'

const searchRegistrationsSchema = z.object({
  quickFilter: z.enum(['all', 'mine', 'unassigned', 'inactive_assignee']).optional(),
  status: z.union([z.literal(''), z.enum(REGISTRATION_STATUSES)]).optional(),
  courseId: z.number().int().positive().nullable().optional(),
  classId: z.number().int().positive().nullable().optional(),
  preferredLocationId: z
    .union([z.number().int().positive(), z.literal('none')])
    .nullable()
    .optional(),
  preferredMonth: z
    .union([z.literal('any'), z.literal('past'), z.string().trim().regex(PREFERRED_MONTH_REGEX)])
    .nullable()
    .optional(),
  includeAnyMonth: z.boolean().optional(),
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

export type UpdateRegistrationFollowUpActionResult =
  | {
      ok: true
      nextFollowUpAtLabel: string | null
      nextFollowUpAtInput: string | null
      message: string
    }
  | { ok: false; error: string }

const updateFollowUpSchema = z.object({
  registrationId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  nextFollowUpAtRaw: z.string().trim().max(40).nullable().optional(),
})

export type UpdateRegistrationCertificateActionResult =
  | {
      ok: true
      certificateNumber: string | null
      message: string
    }
  | { ok: false; error: string }

const updateCertificateSchema = z.object({
  registrationId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  certificateNumber: z.string().trim().max(64).nullable().optional(),
})

export type UpdateRegistrationStudentActionResult =
  | {
      ok: true
      linkedStudent: RegistrationLinkedStudentSummary | null
      message: string
    }
  | { ok: false; error: string }

const updateStudentSchema = z.object({
  registrationId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  studentId: z.number().int().positive().nullable(),
})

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

export async function updateRegistrationFollowUpAction(input: {
  registrationId: number | string
  nextFollowUpAtRaw?: string | null
}): Promise<UpdateRegistrationFollowUpActionResult> {
  try {
    const parsed = updateFollowUpSchema.safeParse(input)
    if (!parsed.success) {
      return { ok: false, error: 'Thông tin lịch hẹn gọi lại không hợp lệ.' }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user) {
      return { ok: false, error: 'Vui lòng đăng nhập để cập nhật lịch hẹn gọi lại.' }
    }

    const numericRegId =
      typeof parsed.data.registrationId === 'number'
        ? parsed.data.registrationId
        : /^\d+$/.test(parsed.data.registrationId)
          ? Number(parsed.data.registrationId)
          : undefined
    if (numericRegId === undefined) {
      return { ok: false, error: 'Mã phiếu đăng ký không hợp lệ.' }
    }

    const raw = parsed.data.nextFollowUpAtRaw?.trim() ?? ''
    let nextFollowUpUtcIso: string | null = null
    if (raw.length > 0) {
      const localMatch = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/.exec(raw)
      try {
        if (localMatch && localMatch[1] && localMatch[2]) {
          nextFollowUpUtcIso = toUtcIso(
            parseVnDateTime(localMatch[1], `${localMatch[2]}:${localMatch[3] ?? '00'}`),
          )
        } else {
          nextFollowUpUtcIso = toUtcIso(raw)
        }
      } catch {
        return { ok: false, error: 'Ngày giờ hẹn gọi lại không hợp lệ.' }
      }
    }

    await payload.update({
      collection: 'registrations',
      id: numericRegId,
      data: {
        nextFollowUpAt: nextFollowUpUtcIso,
      },
      depth: 0,
      user,
      overrideAccess: false,
    })

    return {
      ok: true,
      nextFollowUpAtLabel: nextFollowUpUtcIso ? formatVnDateTime(nextFollowUpUtcIso) : null,
      nextFollowUpAtInput: raw.length > 0 ? raw : null,
      message: nextFollowUpUtcIso
        ? `Đã đặt lịch hẹn gọi lại vào ${formatVnDateTime(nextFollowUpUtcIso)}.`
        : 'Đã xóa lịch hẹn gọi lại.',
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'Forbidden') {
      return {
        ok: false,
        error: 'Hãy bấm Nhận phiếu trước khi đặt lịch hẹn gọi lại.',
      }
    }
    return {
      ok: false,
      error: 'Không thể cập nhật lịch hẹn gọi lại lúc này. Vui lòng thử lại.',
    }
  }
}

export async function updateRegistrationCertificateAction(input: {
  registrationId: number | string
  certificateNumber?: string | null
}): Promise<UpdateRegistrationCertificateActionResult> {
  try {
    const parsed = updateCertificateSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Số chứng chỉ không hợp lệ (tối đa 64 ký tự).',
      }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user || user.active === false) {
      return { ok: false, error: 'Vui lòng đăng nhập để cập nhật số chứng chỉ.' }
    }
    if (!isAdminUser(user)) {
      return { ok: false, error: 'Chỉ Quản trị viên mới có quyền cập nhật số chứng chỉ.' }
    }

    const numericRegId =
      typeof parsed.data.registrationId === 'number'
        ? parsed.data.registrationId
        : /^\d+$/.test(parsed.data.registrationId)
          ? Number(parsed.data.registrationId)
          : undefined
    if (numericRegId === undefined) {
      return { ok: false, error: 'Mã phiếu đăng ký không hợp lệ.' }
    }

    const trimmed = parsed.data.certificateNumber?.trim() ?? ''
    const nextValue = trimmed.length > 0 ? trimmed : null

    const updated = await payload.update({
      collection: 'registrations',
      id: numericRegId,
      data: {
        certificateNumber: nextValue,
      },
      depth: 0,
      user,
      overrideAccess: false,
    })

    const saved =
      typeof updated.certificateNumber === 'string' && updated.certificateNumber.trim().length > 0
        ? updated.certificateNumber.trim()
        : null

    return {
      ok: true,
      certificateNumber: saved,
      message: saved ? `Đã lưu số chứng chỉ: ${saved}.` : 'Đã xóa số chứng chỉ.',
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (/unique|duy nhất|23505|certificate/i.test(msg)) {
      return {
        ok: false,
        error: 'Số chứng chỉ này đã được cấp cho một phiếu đăng ký khác.',
      }
    }
    if (err instanceof Error && err.name === 'Forbidden') {
      return { ok: false, error: 'Chỉ Quản trị viên mới có quyền cập nhật số chứng chỉ.' }
    }
    return {
      ok: false,
      error: 'Không thể cập nhật số chứng chỉ lúc này. Vui lòng thử lại.',
    }
  }
}

export async function updateRegistrationStudentAction(input: {
  registrationId: number | string
  studentId: number | null
}): Promise<UpdateRegistrationStudentActionResult> {
  try {
    const parsed = updateStudentSchema.safeParse(input)
    if (!parsed.success) {
      return { ok: false, error: 'Tài khoản học viên được chọn không hợp lệ.' }
    }

    const { payload, user } = await getAuthenticatedContext()
    if (!user || user.active === false) {
      return { ok: false, error: 'Vui lòng đăng nhập để liên kết tài khoản học viên.' }
    }

    const numericRegId =
      typeof parsed.data.registrationId === 'number'
        ? parsed.data.registrationId
        : /^\d+$/.test(parsed.data.registrationId)
          ? Number(parsed.data.registrationId)
          : undefined
    if (numericRegId === undefined) {
      return { ok: false, error: 'Mã phiếu đăng ký không hợp lệ.' }
    }

    const updated = await payload.update({
      collection: 'registrations',
      id: numericRegId,
      data: {
        student: parsed.data.studentId,
      },
      depth: 1,
      user,
      overrideAccess: false,
    })

    const studentObj =
      updated.student && typeof updated.student === 'object'
        ? (updated.student as { id?: number; fullName?: string; email?: string })
        : null

    const linkedStudent: RegistrationLinkedStudentSummary | null =
      studentObj && typeof studentObj.id === 'number'
        ? {
            id: studentObj.id,
            fullName:
              studentObj.fullName?.trim() ||
              studentObj.email?.trim() ||
              `Học viên #${studentObj.id}`,
            email: studentObj.email?.trim() || '',
          }
        : null

    return {
      ok: true,
      linkedStudent,
      message: linkedStudent
        ? `Đã gắn tài khoản học viên: ${linkedStudent.fullName}.`
        : 'Đã gỡ liên kết tài khoản học viên khỏi phiếu.',
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'Forbidden') {
      return {
        ok: false,
        error: 'Hãy bấm Nhận phiếu trước khi gắn tài khoản học viên.',
      }
    }
    return {
      ok: false,
      error: 'Không thể cập nhật liên kết tài khoản học viên lúc này. Vui lòng thử lại.',
    }
  }
}
