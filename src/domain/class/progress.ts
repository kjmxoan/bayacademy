import { isAnonymizedPhoneHash } from '@/domain/privacy/types'
import { tryNormalizePhone } from '@/lib/phone'

import type { ClassProgressStatus, ClassPublishStatus } from './constants'

export interface ClassStudentCounts {
  paid: number
  held: number
  completed: number
  cancelled: number
  other: number
  seatsTaken: number
  total: number
}

export function createEmptyClassStudentCounts(): ClassStudentCounts {
  return {
    paid: 0,
    held: 0,
    completed: 0,
    cancelled: 0,
    other: 0,
    seatsTaken: 0,
    total: 0,
  }
}

/**
 * Pure counter summarizing a class's registrations by status.
 * `seatsTaken` follows BR-CLS-02 (`HELD + PAID`).
 */
export function summarizeClassStudentCounts(statuses: readonly string[]): ClassStudentCounts {
  const counts = createEmptyClassStudentCounts()

  for (const status of statuses) {
    counts.total += 1
    switch (status) {
      case 'PAID':
        counts.paid += 1
        counts.seatsTaken += 1
        break
      case 'HELD':
        counts.held += 1
        counts.seatsTaken += 1
        break
      case 'COMPLETED':
        counts.completed += 1
        break
      case 'CANCELLED':
        counts.cancelled += 1
        break
      default:
        counts.other += 1
        break
    }
  }

  return counts
}

/**
 * Pure aggregator grouping registration status counts per class ID.
 */
export function countClassRegistrationsByStatus(
  rows: ReadonlyArray<{ classId: number | string | null | undefined; status: string }>,
): Map<string, ClassStudentCounts> {
  const byClass = new Map<string, string[]>()

  for (const row of rows) {
    if (row.classId === null || row.classId === undefined || row.classId === '') {
      continue
    }
    const key = String(row.classId)
    const list = byClass.get(key)
    if (list) {
      list.push(row.status)
    } else {
      byClass.set(key, [row.status])
    }
  }

  const out = new Map<string, ClassStudentCounts>()
  for (const [classId, statuses] of byClass.entries()) {
    out.set(classId, summarizeClassStudentCounts(statuses))
  }
  return out
}

/**
 * OPS-02: The "Chốt hoàn thành cả lớp" action is strictly visible ONLY to active Admins
 * on non-cancelled classes whose `progressStatus` (VN calendar day, BR-CLS-04) is `finished`.
 */
export function canShowCompleteClassButton(params: {
  isAdmin: boolean
  progressStatus: ClassProgressStatus
  publishStatus: ClassPublishStatus
}): boolean {
  return (
    params.isAdmin === true &&
    params.publishStatus !== 'cancelled' &&
    params.progressStatus === 'finished'
  )
}

/**
 * Masks a student's phone number for the class roster panel (`0901234111` -> `090****111`).
 * Never exposes full PII inside the class view.
 */
export function maskRosterPhone(raw: string | null | undefined): string {
  if (typeof raw !== 'string') {
    return '***'
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return '***'
  }
  if (isAnonymizedPhoneHash(trimmed)) {
    return 'Đã ẩn danh'
  }
  const normalized = tryNormalizePhone(trimmed)
  if (normalized) {
    return `${normalized.slice(0, 3)}****${normalized.slice(-3)}`
  }
  if (trimmed.length >= 6) {
    return `${trimmed.slice(0, 3)}****${trimmed.slice(-3)}`
  }
  return '***'
}
