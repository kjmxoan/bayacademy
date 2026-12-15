'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { z } from 'zod'

import { type ClassStudentsPanelData, getClassStudentsPanelData } from '@/lib/class-progress'

const refreshStudentsSchema = z.object({
  classId: z.union([z.number().int().positive(), z.string().trim().min(1)]),
})

export type RefreshClassStudentsPanelActionResult =
  { ok: true; data: ClassStudentsPanelData } | { ok: false; error: string }

export async function refreshClassStudentsPanelAction(input: {
  classId: number | string
}): Promise<RefreshClassStudentsPanelActionResult> {
  try {
    const parsed = refreshStudentsSchema.safeParse(input)
    if (!parsed.success) {
      return { ok: false, error: 'Mã lớp học không hợp lệ.' }
    }

    const payload = await getPayload({ config })
    const requestHeaders = await headers()
    const { user } = await payload.auth({ headers: requestHeaders })

    if (!user || user.active === false) {
      return { ok: false, error: 'Vui lòng đăng nhập để xem danh sách học viên.' }
    }

    const data = await getClassStudentsPanelData(payload, {
      classId: parsed.data.classId,
      user,
    })

    if (!data) {
      return { ok: false, error: 'Bạn không có quyền xem danh sách học viên của lớp này.' }
    }

    return { ok: true, data }
  } catch {
    return {
      ok: false,
      error: 'Không thể tải danh sách học viên lúc này. Vui lòng thử lại.',
    }
  }
}
