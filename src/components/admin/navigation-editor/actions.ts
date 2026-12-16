'use server'

import config from '@payload-config'
import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import type { NavEditorTree } from '@/domain/navigation'
import {
  loadNavigationEditorData,
  NavigationEditorError,
  type NavigationEditorViewData,
  saveNavigationEditorTree,
} from '@/lib/navigation-editor'

export type NavigationEditorActionResult =
  { ok: true; data: NavigationEditorViewData; message?: string } | { ok: false; error: string }

function formatActionError(err: unknown): string {
  if (err instanceof NavigationEditorError) {
    return err.message
  }
  if (err && typeof err === 'object') {
    const payloadErr = err as {
      data?: { errors?: Array<{ message?: unknown }> }
      status?: unknown
      message?: unknown
    }
    const firstFieldMessage = payloadErr.data?.errors?.[0]?.message
    if (typeof firstFieldMessage === 'string' && firstFieldMessage.trim().length > 0) {
      return firstFieldMessage
    }
    if (payloadErr.status === 403) {
      return 'Bạn không có quyền chỉnh sửa Menu điều hướng.'
    }
    if (typeof payloadErr.message === 'string' && payloadErr.message.trim().length > 0) {
      return payloadErr.message
    }
  }
  return 'Đã xảy ra lỗi khi lưu Menu điều hướng. Vui lòng thử lại.'
}

async function getAuthenticatedContext() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  return { payload, user }
}

function safeRevalidateAdminNavigation(): void {
  try {
    revalidatePath('/admin/globals/navigation')
  } catch {
    // Ignore outside Next.js server request context
  }
}

export async function saveNavigationEditorAction(input: {
  tree: NavEditorTree
}): Promise<NavigationEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    const data = await saveNavigationEditorTree(payload, {
      user,
      tree: input.tree,
    })
    safeRevalidateAdminNavigation()
    return {
      ok: true,
      data,
      message: 'Đã lưu Menu điều hướng và cập nhật website.',
    }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function refreshNavigationEditorAction(): Promise<NavigationEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    const data = await loadNavigationEditorData(payload, user)
    return { ok: true, data }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}
