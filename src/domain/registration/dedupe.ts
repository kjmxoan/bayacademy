import 'server-only'

import { createHash } from 'node:crypto'

import type { PreferredSlot, RegistrationType } from './constants'

const TYPE_LABELS: Record<RegistrationType, string> = {
  class: 'Đăng ký lớp cụ thể',
  waitlist: 'Chờ đợt sau',
  early_bird: 'Đăng ký sớm',
}

const SLOT_LABELS: Record<PreferredSlot, string> = {
  weekend: 'Cuối tuần',
  weekday: 'Ngày thường',
  flexible: 'Linh hoạt',
}

/**
 * Derives a deterministic pair of signed 32-bit integers for PostgreSQL
 * `pg_advisory_xact_lock(int4, int4)` scoped to `(normalizedPhone, courseId)`.
 */
export function computeDedupeLockKeys(
  normalizedPhone: string,
  courseId: number | string,
): [number, number] {
  const digest = createHash('sha256')
    .update(`bay:registration:dedupe:${normalizedPhone}:${String(courseId)}`)
    .digest()
  return [digest.readInt32BE(0), digest.readInt32BE(4)]
}

/**
 * BR-REG-02: Formats the Vietnamese `resubmit` activity note capturing newly submitted
 * preferences (class, preferred location, month, time slot, customer note) without repeating PII (phone/email).
 */
export function buildResubmitActivityNote(params: {
  type: RegistrationType
  className?: string | null
  preferredLocationName?: string | null
  preferredMonth?: string | null
  preferredSlot?: PreferredSlot | null
  note?: string | null
}): string {
  const details: string[] = []

  if (params.className?.trim()) {
    details.push(`Lớp: ${params.className.trim()}`)
  }
  if (params.preferredLocationName?.trim()) {
    details.push(`Địa điểm mong muốn: ${params.preferredLocationName.trim()}`)
  }
  if (params.preferredMonth?.trim()) {
    details.push(`Tháng mong muốn: ${params.preferredMonth.trim()}`)
  }
  if (params.preferredSlot) {
    details.push(`Khung giờ: ${SLOT_LABELS[params.preferredSlot]}`)
  }
  if (params.note?.trim()) {
    details.push(`Ghi chú: ${params.note.trim()}`)
  }

  const header = `Khách gửi lại biểu mẫu đăng ký (${TYPE_LABELS[params.type]})`
  if (details.length === 0) {
    return `${header}.`
  }
  return `${header} — ${details.join(' · ')}.`
}
