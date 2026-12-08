import {
  type DateInput,
  formatVnDateTime,
  getVnDateParts,
  parseVnDateTime,
  toDate,
  toUtcIso,
} from '@/lib/time'

import type { PlacementContentType, PlacementSlotMode } from './resolve'

export const PLACEMENT_DRAWER_COLLECTIONS = [
  'courses',
  'posts',
  'projects',
  'pages',
  'services',
] as const

export type PlacementDrawerCollection = (typeof PLACEMENT_DRAWER_COLLECTIONS)[number]

const PLACEMENT_DRAWER_COLLECTION_SET = new Set<string>(PLACEMENT_DRAWER_COLLECTIONS)

export function isPlacementDrawerCollection(value: string): value is PlacementDrawerCollection {
  return PLACEMENT_DRAWER_COLLECTION_SET.has(value)
}

export interface PlacementDrawerSlotOption {
  id: number
  key: string
  label: string
  enabled: boolean
  mode: PlacementSlotMode
  allowedTypes: readonly PlacementContentType[]
}

export interface PlacementDrawerItemDto {
  id: number
  slotId: number
  slotKey: string
  slotLabel: string
  slotEnabled: boolean
  order: number
  enabled: boolean
  startAt: string | null
  endAt: string | null
  note: string | null
  createdAt: string | null
}

export interface PlacementDrawerState {
  canManage: boolean
  items: PlacementDrawerItemDto[]
  availableSlots: PlacementDrawerSlotOption[]
}

export interface PlacementDrawerAddInput {
  slotId: unknown
  order?: unknown
  enabled?: unknown
  startAt?: unknown
  endAt?: unknown
  note?: unknown
}

export interface ValidatedPlacementDrawerAddInput {
  slotId: number
  order: number
  enabled: boolean
  startAt: string | null
  endAt: string | null
  note: string | null
}

export interface PlacementDrawerUpdateInput {
  order?: unknown
  enabled?: unknown
  startAt?: unknown
  endAt?: unknown
  note?: unknown
}

export interface ValidatedPlacementDrawerUpdateInput {
  order?: number
  enabled?: boolean
  startAt?: string | null
  endAt?: string | null
  note?: string | null
}

export type DrawerValidationResult<T> = { ok: true; data: T } | { ok: false; message: string }

const MAX_NOTE_LENGTH = 500
const VN_DATETIME_LOCAL_REGEX = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function filterEligibleDrawerSlots(
  slots: readonly PlacementDrawerSlotOption[],
  collectionSlug: PlacementDrawerCollection,
): PlacementDrawerSlotOption[] {
  return slots
    .filter((slot) => slot.mode !== 'auto' && slot.allowedTypes.includes(collectionSlug))
    .slice()
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'))
}

export function formatPlacementScheduleWindow(
  startAt?: DateInput | null,
  endAt?: DateInput | null,
): string | null {
  const hasStart = startAt !== null && startAt !== undefined && startAt !== ''
  const hasEnd = endAt !== null && endAt !== undefined && endAt !== ''
  if (!hasStart && !hasEnd) {
    return null
  }
  if (hasStart && hasEnd) {
    return `${formatVnDateTime(startAt)} → ${formatVnDateTime(endAt)}`
  }
  if (hasStart) {
    return `Từ ${formatVnDateTime(startAt)}`
  }
  return `Đến ${formatVnDateTime(endAt as DateInput)}`
}

export function formatVnDateTimeInputValue(input?: DateInput | null): string {
  if (input === null || input === undefined || input === '') {
    return ''
  }
  try {
    const parts = getVnDateParts(input)
    return `${String(parts.year).padStart(4, '0')}-${pad2(parts.month)}-${pad2(parts.day)}T${pad2(parts.hour)}:${pad2(parts.minute)}`
  } catch {
    return ''
  }
}

export function parseVnDateTimeInputValue(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return null
  }
  const localMatch = VN_DATETIME_LOCAL_REGEX.exec(trimmed)
  if (localMatch) {
    const datePart = localMatch[1] ?? ''
    const timePart = localMatch[3] ? `${localMatch[2]}:${localMatch[3]}` : `${localMatch[2]}:00`
    return parseVnDateTime(datePart, timePart).toISOString()
  }
  return toUtcIso(trimmed)
}

function normalizeOptionalDate(
  raw: unknown,
  fieldLabel: string,
): DrawerValidationResult<string | null> {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, data: null }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: `${fieldLabel} không hợp lệ.` }
  }
  try {
    return { ok: true, data: parseVnDateTimeInputValue(raw) }
  } catch {
    return { ok: false, message: `${fieldLabel} không đúng định dạng ngày giờ.` }
  }
}

function normalizeOptionalNote(raw: unknown): DrawerValidationResult<string | null> {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, data: null }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Ghi chú không hợp lệ.' }
  }
  const trimmed = raw.trim()
  if (trimmed.length > MAX_NOTE_LENGTH) {
    return { ok: false, message: `Ghi chú không vượt quá ${MAX_NOTE_LENGTH} ký tự.` }
  }
  return { ok: true, data: trimmed.length > 0 ? trimmed : null }
}

function parsePositiveIntegerId(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0) {
    return raw
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const parsed = Number(raw.trim())
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed
    }
  }
  return null
}

function parseIntegerOrder(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    return raw
  }
  if (typeof raw === 'string' && /^-?\d+$/.test(raw.trim())) {
    const parsed = Number(raw.trim())
    if (Number.isInteger(parsed)) {
      return parsed
    }
  }
  return null
}

export function validatePlacementDrawerAddInput(
  input: PlacementDrawerAddInput,
): DrawerValidationResult<ValidatedPlacementDrawerAddInput> {
  const slotId = parsePositiveIntegerId(input.slotId)
  if (slotId === null) {
    return { ok: false, message: 'Vui lòng chọn một vị trí hiển thị hợp lệ.' }
  }

  const order = input.order === undefined || input.order === '' ? 0 : parseIntegerOrder(input.order)
  if (order === null) {
    return { ok: false, message: 'Thứ tự ưu tiên phải là số nguyên.' }
  }

  const enabled = input.enabled === undefined ? true : Boolean(input.enabled)

  const startRes = normalizeOptionalDate(input.startAt, 'Thời điểm bắt đầu')
  if (!startRes.ok) {
    return startRes
  }
  const endRes = normalizeOptionalDate(input.endAt, 'Thời điểm kết thúc')
  if (!endRes.ok) {
    return endRes
  }

  if (
    startRes.data !== null &&
    endRes.data !== null &&
    toDate(endRes.data).getTime() <= toDate(startRes.data).getTime()
  ) {
    return {
      ok: false,
      message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
    }
  }

  const noteRes = normalizeOptionalNote(input.note)
  if (!noteRes.ok) {
    return noteRes
  }

  return {
    ok: true,
    data: {
      slotId,
      order,
      enabled,
      startAt: startRes.data,
      endAt: endRes.data,
      note: noteRes.data,
    },
  }
}

export function validatePlacementDrawerUpdateInput(
  input: PlacementDrawerUpdateInput,
): DrawerValidationResult<ValidatedPlacementDrawerUpdateInput> {
  const patch: ValidatedPlacementDrawerUpdateInput = {}
  let hasField = false

  if (input.order !== undefined) {
    const order = parseIntegerOrder(input.order)
    if (order === null) {
      return { ok: false, message: 'Thứ tự ưu tiên phải là số nguyên.' }
    }
    patch.order = order
    hasField = true
  }

  if (input.enabled !== undefined) {
    if (typeof input.enabled !== 'boolean') {
      return { ok: false, message: 'Trạng thái bật/tắt không hợp lệ.' }
    }
    patch.enabled = input.enabled
    hasField = true
  }

  if (input.startAt !== undefined) {
    const startRes = normalizeOptionalDate(input.startAt, 'Thời điểm bắt đầu')
    if (!startRes.ok) {
      return startRes
    }
    patch.startAt = startRes.data
    hasField = true
  }

  if (input.endAt !== undefined) {
    const endRes = normalizeOptionalDate(input.endAt, 'Thời điểm kết thúc')
    if (!endRes.ok) {
      return endRes
    }
    patch.endAt = endRes.data
    hasField = true
  }

  if (
    patch.startAt !== undefined &&
    patch.startAt !== null &&
    patch.endAt !== undefined &&
    patch.endAt !== null &&
    toDate(patch.endAt).getTime() <= toDate(patch.startAt).getTime()
  ) {
    return {
      ok: false,
      message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
    }
  }

  if (input.note !== undefined) {
    const noteRes = normalizeOptionalNote(input.note)
    if (!noteRes.ok) {
      return noteRes
    }
    patch.note = noteRes.data
    hasField = true
  }

  if (!hasField) {
    return { ok: false, message: 'Không có thay đổi nào để cập nhật.' }
  }

  return { ok: true, data: patch }
}

export function sortPlacementDrawerItems(
  items: readonly PlacementDrawerItemDto[],
): PlacementDrawerItemDto[] {
  return items.slice().sort((a, b) => {
    const labelDiff = a.slotLabel.localeCompare(b.slotLabel, 'vi')
    if (labelDiff !== 0) {
      return labelDiff
    }
    const orderDiff = a.order - b.order
    if (orderDiff !== 0) {
      return orderDiff
    }
    const aTime = a.createdAt ? toDate(a.createdAt).getTime() : 0
    const bTime = b.createdAt ? toDate(b.createdAt).getTime() : 0
    return bTime - aTime
  })
}
