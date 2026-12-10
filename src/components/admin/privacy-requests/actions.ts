'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { z } from 'zod'

import type { PrivacyAuditLogSummaryRow, PrivacyLookupSummary } from '@/domain/privacy/types'
import {
  executePrivacyDataRequest,
  loadRecentPrivacyAuditLogs,
  lookupPrivacyDataByPhone,
  type PrivacyExecutionResult,
  PrivacyRequestError,
} from '@/lib/privacy-requests'

const lookupSchema = z.object({
  phone: z.string().trim().min(1, 'Vui lòng nhập số điện thoại cần tra cứu.').max(40),
  reason: z.string().trim().max(1000).optional(),
})

const executeSchema = z.object({
  phone: z.string().trim().min(1, 'Thiếu số điện thoại cần xử lý.').max(40),
  mode: z.enum(['anonymize', 'delete']),
  confirmLast4: z.string().trim().min(1, 'Vui lòng nhập 4 số cuối của số điện thoại.').max(10),
  reason: z.string().trim().min(1, 'Vui lòng nhập lý do thực hiện.').max(1000),
})

export type PrivacyLookupActionResult =
  | {
      ok: true
      summary: PrivacyLookupSummary
      auditLogs: PrivacyAuditLogSummaryRow[]
    }
  | {
      ok: false
      error: string
      code?: string
      field?: 'phone' | 'confirmLast4' | 'reason'
    }

export type PrivacyExecuteActionResult =
  | {
      ok: true
      result: PrivacyExecutionResult
      auditLogs: PrivacyAuditLogSummaryRow[]
    }
  | {
      ok: false
      error: string
      code?: string
      field?: 'phone' | 'confirmLast4' | 'reason'
    }

export type PrivacyAuditRefreshResult =
  | {
      ok: true
      auditLogs: PrivacyAuditLogSummaryRow[]
    }
  | {
      ok: false
      error: string
      code?: string
    }

async function getAuthenticatedContext() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  return { payload, user }
}

function formatError(err: unknown): {
  error: string
  code?: string
  field?: 'phone' | 'confirmLast4' | 'reason'
} {
  if (err instanceof PrivacyRequestError) {
    return {
      error: err.message,
      code: err.code,
      ...(err.field ? { field: err.field } : {}),
    }
  }
  return {
    error: 'Không thể xử lý yêu cầu dữ liệu cá nhân lúc này. Vui lòng thử lại.',
    code: 'INTERNAL_ERROR',
  }
}

export async function lookupPrivacyDataAction(input: {
  phone: string
  reason?: string
}): Promise<PrivacyLookupActionResult> {
  try {
    const parsed = lookupSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Vui lòng nhập số điện thoại hợp lệ.',
        code: 'INVALID_PHONE',
        field: 'phone',
      }
    }

    const { payload, user } = await getAuthenticatedContext()
    const summary = await lookupPrivacyDataByPhone(payload, {
      phone: parsed.data.phone,
      reason: parsed.data.reason,
      user,
    })
    const auditLogs = await loadRecentPrivacyAuditLogs(payload, { user })

    return { ok: true, summary, auditLogs }
  } catch (err) {
    return { ok: false, ...formatError(err) }
  }
}

export async function executePrivacyDataRequestAction(input: {
  phone: string
  mode: 'anonymize' | 'delete'
  confirmLast4: string
  reason: string
}): Promise<PrivacyExecuteActionResult> {
  try {
    const parsed = executeSchema.safeParse(input)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      const firstPath = issue?.path[0]
      const field =
        firstPath === 'confirmLast4' || firstPath === 'reason' || firstPath === 'phone'
          ? firstPath
          : undefined
      return {
        ok: false,
        error: issue?.message ?? 'Thông tin xác nhận chưa đầy đủ.',
        code: 'INVALID_CONFIRMATION',
        ...(field ? { field } : {}),
      }
    }

    const { payload, user } = await getAuthenticatedContext()
    const result = await executePrivacyDataRequest(payload, {
      phone: parsed.data.phone,
      mode: parsed.data.mode,
      confirmLast4: parsed.data.confirmLast4,
      reason: parsed.data.reason,
      user,
    })
    const auditLogs = await loadRecentPrivacyAuditLogs(payload, { user })

    return { ok: true, result, auditLogs }
  } catch (err) {
    return { ok: false, ...formatError(err) }
  }
}

export async function refreshPrivacyAuditLogsAction(): Promise<PrivacyAuditRefreshResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    const auditLogs = await loadRecentPrivacyAuditLogs(payload, { user })
    return { ok: true, auditLogs }
  } catch (err) {
    return { ok: false, ...formatError(err) }
  }
}
