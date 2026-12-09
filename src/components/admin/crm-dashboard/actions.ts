'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { z } from 'zod'

import {
  getCrmDashboardAlerts,
  type CrmDashboardData,
  type DashboardAssigneeFilter,
} from '@/lib/crm-dashboard'

const loadDashboardSchema = z.object({
  assigneeFilter: z.string().trim().max(40).optional(),
})

export type LoadCrmDashboardActionResult =
  { ok: true; data: CrmDashboardData } | { ok: false; error: string }

function parseAssigneeFilter(raw: string | undefined): DashboardAssigneeFilter {
  if (!raw || raw === 'all') {
    return 'all'
  }
  if (raw === 'unassigned') {
    return 'unassigned'
  }
  if (/^\d+$/.test(raw)) {
    const num = Number(raw)
    if (Number.isInteger(num) && num > 0) {
      return num
    }
  }
  return 'all'
}

export async function loadCrmDashboardAlertsAction(input: {
  assigneeFilter?: string
}): Promise<LoadCrmDashboardActionResult> {
  try {
    const parsed = loadDashboardSchema.safeParse(input)
    if (!parsed.success) {
      return { ok: false, error: 'Bộ lọc người phụ trách không hợp lệ.' }
    }

    const payload = await getPayload({ config })
    const requestHeaders = await headers()
    const { user } = await payload.auth({ headers: requestHeaders })

    if (!user) {
      return { ok: false, error: 'Vui lòng đăng nhập để xem bảng cảnh báo.' }
    }

    const data = await getCrmDashboardAlerts(payload, {
      user,
      assigneeFilter: parseAssigneeFilter(parsed.data.assigneeFilter),
    })

    if (!data) {
      return { ok: false, error: 'Bạn không có quyền truy cập bảng cảnh báo tuyển sinh.' }
    }

    return { ok: true, data }
  } catch {
    return { ok: false, error: 'Không thể tải dữ liệu cảnh báo lúc này. Vui lòng thử lại.' }
  }
}
