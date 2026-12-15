import { formatVnd } from '@/lib/money'
import { getVnDateParts } from '@/lib/time'

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function parseValidDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') {
    return null
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  return null
}

/**
 * Formats integer VND amounts in Admin tables and summary cards (e.g. `24.000.000 ₫`).
 * Returns `—` for empty, non-numeric, or non-finite values.
 */
export function formatAdminVnd(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—'
  }
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric)) {
    return '—'
  }
  return formatVnd(Math.round(numeric))
}

/**
 * Formats any timestamp in Vietnam timezone (`Asia/Ho_Chi_Minh`) as `dd/MM/yyyy HH:mm`.
 * Returns `—` for empty or invalid inputs.
 */
export function formatAdminVnDateTime(value: unknown): string {
  const date = parseValidDate(value)
  if (!date) {
    return '—'
  }
  const { day, month, year, hour, minute } = getVnDateParts(date)
  return `${pad2(day)}/${pad2(month)}/${year} ${pad2(hour)}:${pad2(minute)}`
}

/**
 * Formats any date in Vietnam timezone (`Asia/Ho_Chi_Minh`) as `dd/MM/yyyy`.
 * Returns `—` for empty or invalid inputs.
 */
export function formatAdminVnDate(value: unknown): string {
  const date = parseValidDate(value)
  if (!date) {
    return '—'
  }
  const { day, month, year } = getVnDateParts(date)
  return `${pad2(day)}/${pad2(month)}/${year}`
}

/**
 * Maps boolean checkbox values in Admin list columns to plain Vietnamese badge states.
 */
export function formatAdminBoolean(value: unknown): {
  label: 'Bật' | 'Tắt'
  active: boolean
} {
  const active = value === true
  return {
    label: active ? 'Bật' : 'Tắt',
    active,
  }
}
