import type { Payload } from 'payload'

import { hasAnyRole, isStaffUser } from '@/access'
import {
  filterEligibleDrawerSlots,
  isPlacementDrawerCollection,
  type PlacementContentType,
  type PlacementDrawerAddInput,
  type PlacementDrawerCollection,
  type PlacementDrawerItemDto,
  type PlacementDrawerSlotOption,
  type PlacementDrawerState,
  type PlacementDrawerUpdateInput,
  sortPlacementDrawerItems,
  validatePlacementDrawerAddInput,
  validatePlacementDrawerUpdateInput,
} from '@/domain/placement'
import { extractRelationId } from '@/lib/seo'
import type { PlacementItem, Slot, User } from '@/payload-types'

export type PlacementDrawerErrorCode = 'FORBIDDEN' | 'INVALID_INPUT' | 'NOT_FOUND'

export class PlacementDrawerError extends Error {
  readonly code: PlacementDrawerErrorCode

  constructor(code: PlacementDrawerErrorCode, message: string) {
    super(message)
    this.name = 'PlacementDrawerError'
    this.code = code
  }
}

function parsePositiveId(value: number | string, label: string): number {
  const num = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isInteger(num) || num <= 0) {
    throw new PlacementDrawerError('INVALID_INPUT', `${label} không hợp lệ.`)
  }
  return num
}

function assertDrawerCollection(collectionSlug: string): PlacementDrawerCollection {
  if (!isPlacementDrawerCollection(collectionSlug)) {
    throw new PlacementDrawerError(
      'INVALID_INPUT',
      `Loại nội dung "${collectionSlug}" không hỗ trợ Placement Drawer.`,
    )
  }
  return collectionSlug
}

function assertActiveStaffUser(user: unknown): User {
  if (!isStaffUser(user)) {
    throw new PlacementDrawerError(
      'FORBIDDEN',
      'Bạn cần đăng nhập bằng tài khoản quản trị đang hoạt động.',
    )
  }
  return user as User
}

function extractContentTarget(content: unknown): { relationTo: string; valueId: number } | null {
  if (!content || typeof content !== 'object') {
    return null
  }
  const record = content as { relationTo?: unknown; value?: unknown }
  if (typeof record.relationTo !== 'string') {
    return null
  }
  const valueId = extractRelationId(record.value)
  if (valueId === undefined) {
    return null
  }
  const numericId = Number(valueId)
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return null
  }
  return {
    relationTo: record.relationTo,
    valueId: numericId,
  }
}

function mapPlacementItemToDto(
  doc: PlacementItem,
  options: { includeNote: boolean; fallbackSlot?: Slot | null },
): PlacementDrawerItemDto | null {
  const slotObj =
    doc.slot && typeof doc.slot === 'object' ? (doc.slot as Slot) : (options.fallbackSlot ?? null)
  if (!slotObj) {
    return null
  }

  return {
    id: doc.id,
    slotId: slotObj.id,
    slotKey: slotObj.key,
    slotLabel: slotObj.label,
    slotEnabled: slotObj.enabled !== false,
    order: typeof doc.order === 'number' ? doc.order : 0,
    enabled: doc.enabled !== false,
    startAt: typeof doc.startAt === 'string' && doc.startAt.length > 0 ? doc.startAt : null,
    endAt: typeof doc.endAt === 'string' && doc.endAt.length > 0 ? doc.endAt : null,
    note:
      options.includeNote && typeof doc.note === 'string' && doc.note.trim().length > 0
        ? doc.note
        : null,
    createdAt: typeof doc.createdAt === 'string' ? doc.createdAt : null,
  }
}

function mapSlotDocToOption(slot: Slot): PlacementDrawerSlotOption {
  return {
    id: slot.id,
    key: slot.key,
    label: slot.label,
    enabled: slot.enabled !== false,
    mode: slot.mode,
    allowedTypes: (slot.allowedTypes ?? []) as PlacementContentType[],
  }
}

async function resolvePopulatedSlot(
  payload: Payload,
  slotValue: PlacementItem['slot'],
): Promise<Slot | null> {
  if (slotValue && typeof slotValue === 'object') {
    return slotValue as Slot
  }
  const slotId = extractRelationId(slotValue)
  if (slotId === undefined) {
    return null
  }
  return payload
    .findByID({
      collection: 'slots',
      id: slotId,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)
}

export async function listPlacementsForContent(
  payload: Payload,
  params: {
    collectionSlug: string
    docId: number | string
    user: unknown
  },
): Promise<PlacementDrawerState> {
  const collectionSlug = assertDrawerCollection(params.collectionSlug)
  const numericDocId = parsePositiveId(params.docId, 'Mã nội dung')
  const staffUser = assertActiveStaffUser(params.user)
  const canManage = hasAnyRole(staffUser, ['admin', 'editor'])

  if (!canManage) {
    // Verify read-only role (e.g. consultant) has read permission on this target document
    const accessibleDoc = await payload
      .findByID({
        collection: collectionSlug,
        id: numericDocId,
        depth: 0,
        draft: true,
        user: staffUser,
        overrideAccess: false,
      })
      .catch(() => null)

    if (!accessibleDoc) {
      throw new PlacementDrawerError('FORBIDDEN', 'Bạn không có quyền xem nội dung này.')
    }

    const foundItems = await payload.find({
      collection: 'placement-items',
      where: {
        content: {
          equals: {
            relationTo: collectionSlug,
            value: numericDocId,
          },
        },
      },
      depth: 1,
      limit: 100,
      overrideAccess: true,
    })

    const mapped: PlacementDrawerItemDto[] = []
    for (const item of foundItems.docs) {
      const target = extractContentTarget(item.content)
      if (!target || target.relationTo !== collectionSlug || target.valueId !== numericDocId) {
        continue
      }
      const dto = mapPlacementItemToDto(item, { includeNote: false })
      if (dto) {
        mapped.push(dto)
      }
    }

    return {
      canManage: false,
      items: sortPlacementDrawerItems(mapped),
      availableSlots: [],
    }
  }

  const [foundItems, foundSlots] = await Promise.all([
    payload.find({
      collection: 'placement-items',
      where: {
        content: {
          equals: {
            relationTo: collectionSlug,
            value: numericDocId,
          },
        },
      },
      depth: 1,
      limit: 100,
      user: staffUser,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'slots',
      depth: 0,
      limit: 100,
      user: staffUser,
      overrideAccess: false,
    }),
  ])

  const mappedItems: PlacementDrawerItemDto[] = []
  for (const item of foundItems.docs) {
    const target = extractContentTarget(item.content)
    if (!target || target.relationTo !== collectionSlug || target.valueId !== numericDocId) {
      continue
    }
    const dto = mapPlacementItemToDto(item, { includeNote: true })
    if (dto) {
      mappedItems.push(dto)
    }
  }

  const slotOptions = filterEligibleDrawerSlots(
    foundSlots.docs.map(mapSlotDocToOption),
    collectionSlug,
  )

  return {
    canManage: true,
    items: sortPlacementDrawerItems(mappedItems),
    availableSlots: slotOptions,
  }
}

export async function addPlacementForContent(
  payload: Payload,
  params: PlacementDrawerAddInput & {
    collectionSlug: string
    docId: number | string
    user: unknown
  },
): Promise<PlacementDrawerItemDto> {
  const collectionSlug = assertDrawerCollection(params.collectionSlug)
  const numericDocId = parsePositiveId(params.docId, 'Mã nội dung')
  const staffUser = assertActiveStaffUser(params.user)

  const validation = validatePlacementDrawerAddInput(params)
  if (!validation.ok) {
    throw new PlacementDrawerError('INVALID_INPUT', validation.message)
  }

  const { slotId, order, enabled, startAt, endAt, note } = validation.data

  const created = await payload.create({
    collection: 'placement-items',
    data: {
      slot: slotId,
      content: {
        relationTo: collectionSlug,
        value: numericDocId,
      },
      order,
      enabled,
      ...(startAt !== null ? { startAt } : {}),
      ...(endAt !== null ? { endAt } : {}),
      ...(note !== null ? { note } : {}),
    },
    depth: 1,
    user: staffUser,
    overrideAccess: false,
  })

  const fallbackSlot = await resolvePopulatedSlot(payload, created.slot)
  const dto = mapPlacementItemToDto(created, { includeNote: true, fallbackSlot })
  if (!dto) {
    throw new PlacementDrawerError('NOT_FOUND', 'Không đọc được thông tin vị trí hiển thị vừa tạo.')
  }
  return dto
}

async function assertOwnedPlacementItem(
  payload: Payload,
  params: {
    placementItemId: number
    collectionSlug: PlacementDrawerCollection
    docId: number
    user: User
  },
): Promise<PlacementItem> {
  const existing = await payload.findByID({
    collection: 'placement-items',
    id: params.placementItemId,
    depth: 0,
    user: params.user,
    overrideAccess: false,
  })

  const target = extractContentTarget(existing.content)
  if (!target || target.relationTo !== params.collectionSlug || target.valueId !== params.docId) {
    throw new PlacementDrawerError(
      'FORBIDDEN',
      'Mục hiển thị này không thuộc nội dung bạn đang chỉnh sửa.',
    )
  }

  return existing
}

export async function updatePlacementForContent(
  payload: Payload,
  params: PlacementDrawerUpdateInput & {
    placementItemId: number | string
    collectionSlug: string
    docId: number | string
    user: unknown
  },
): Promise<PlacementDrawerItemDto> {
  const collectionSlug = assertDrawerCollection(params.collectionSlug)
  const numericDocId = parsePositiveId(params.docId, 'Mã nội dung')
  const numericItemId = parsePositiveId(params.placementItemId, 'Mã mục hiển thị')
  const staffUser = assertActiveStaffUser(params.user)

  const validation = validatePlacementDrawerUpdateInput(params)
  if (!validation.ok) {
    throw new PlacementDrawerError('INVALID_INPUT', validation.message)
  }

  await assertOwnedPlacementItem(payload, {
    placementItemId: numericItemId,
    collectionSlug,
    docId: numericDocId,
    user: staffUser,
  })

  const updated = await payload.update({
    collection: 'placement-items',
    id: numericItemId,
    data: validation.data,
    depth: 1,
    user: staffUser,
    overrideAccess: false,
  })

  const fallbackSlot = await resolvePopulatedSlot(payload, updated.slot)
  const dto = mapPlacementItemToDto(updated, { includeNote: true, fallbackSlot })
  if (!dto) {
    throw new PlacementDrawerError(
      'NOT_FOUND',
      'Không đọc được thông tin mục hiển thị sau khi lưu.',
    )
  }
  return dto
}

export async function removePlacementForContent(
  payload: Payload,
  params: {
    placementItemId: number | string
    collectionSlug: string
    docId: number | string
    user: unknown
  },
): Promise<{ deletedId: number }> {
  const collectionSlug = assertDrawerCollection(params.collectionSlug)
  const numericDocId = parsePositiveId(params.docId, 'Mã nội dung')
  const numericItemId = parsePositiveId(params.placementItemId, 'Mã mục hiển thị')
  const staffUser = assertActiveStaffUser(params.user)

  await assertOwnedPlacementItem(payload, {
    placementItemId: numericItemId,
    collectionSlug,
    docId: numericDocId,
    user: staffUser,
  })

  await payload.delete({
    collection: 'placement-items',
    id: numericItemId,
    user: staffUser,
    overrideAccess: false,
  })

  return { deletedId: numericItemId }
}
