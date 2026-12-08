'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import type { PlacementDrawerState } from '@/domain/placement'
import {
  addPlacementForContent,
  listPlacementsForContent,
  PlacementDrawerError,
  removePlacementForContent,
  updatePlacementForContent,
} from '@/lib/placement-drawer'

export type PlacementDrawerActionResult =
  { ok: true; state: PlacementDrawerState } | { ok: false; error: string }

function formatActionError(err: unknown): string {
  if (err instanceof PlacementDrawerError) {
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
      return 'Bạn không có quyền chỉnh sửa vị trí hiển thị.'
    }
    if (typeof payloadErr.message === 'string' && payloadErr.message.trim().length > 0) {
      return payloadErr.message
    }
  }
  return 'Đã xảy ra lỗi khi cập nhật vị trí hiển thị. Vui lòng thử lại.'
}

async function getAuthenticatedContext() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  return { payload, user }
}

export async function refreshPlacementDrawerAction(input: {
  collectionSlug: string
  docId: number | string
}): Promise<PlacementDrawerActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    const state = await listPlacementsForContent(payload, {
      collectionSlug: input.collectionSlug,
      docId: input.docId,
      user,
    })
    return { ok: true, state }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function addPlacementDrawerAction(input: {
  collectionSlug: string
  docId: number | string
  slotId: number | string
  order: number | string
  enabled: boolean
  startAt?: string | null
  endAt?: string | null
  note?: string | null
}): Promise<PlacementDrawerActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await addPlacementForContent(payload, {
      collectionSlug: input.collectionSlug,
      docId: input.docId,
      slotId: input.slotId,
      order: input.order,
      enabled: input.enabled,
      startAt: input.startAt,
      endAt: input.endAt,
      note: input.note,
      user,
    })
    const state = await listPlacementsForContent(payload, {
      collectionSlug: input.collectionSlug,
      docId: input.docId,
      user,
    })
    return { ok: true, state }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function updatePlacementDrawerAction(input: {
  collectionSlug: string
  docId: number | string
  placementItemId: number | string
  order?: number | string
  enabled?: boolean
  startAt?: string | null
  endAt?: string | null
  note?: string | null
}): Promise<PlacementDrawerActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await updatePlacementForContent(payload, {
      collectionSlug: input.collectionSlug,
      docId: input.docId,
      placementItemId: input.placementItemId,
      order: input.order,
      enabled: input.enabled,
      startAt: input.startAt,
      endAt: input.endAt,
      note: input.note,
      user,
    })
    const state = await listPlacementsForContent(payload, {
      collectionSlug: input.collectionSlug,
      docId: input.docId,
      user,
    })
    return { ok: true, state }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function removePlacementDrawerAction(input: {
  collectionSlug: string
  docId: number | string
  placementItemId: number | string
}): Promise<PlacementDrawerActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await removePlacementForContent(payload, {
      collectionSlug: input.collectionSlug,
      docId: input.docId,
      placementItemId: input.placementItemId,
      user,
    })
    const state = await listPlacementsForContent(payload, {
      collectionSlug: input.collectionSlug,
      docId: input.docId,
      user,
    })
    return { ok: true, state }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}
