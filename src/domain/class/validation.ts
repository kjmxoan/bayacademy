import { isValidVnd } from '@/lib/money'
import { type DateInput, getVnDateParts, toDate, toVnDateKey } from '@/lib/time'

import { CLASS_ERROR_CODES, type ClassErrorCode } from './constants'

export type ClassValidationResult =
  { valid: true } | { valid: false; code: ClassErrorCode; message: string }

/**
 * Validates that endDate (when present) is on or after startDate in Asia/Ho_Chi_Minh calendar days.
 */
export function validateClassDateRange(params: {
  startDate: DateInput | null | undefined
  endDate?: DateInput | null
}): ClassValidationResult {
  if (params.startDate === null || params.startDate === undefined || params.endDate == null) {
    return { valid: true }
  }

  let startKey: string
  let endKey: string
  try {
    startKey = toVnDateKey(toDate(params.startDate))
    endKey = toVnDateKey(toDate(params.endDate))
  } catch {
    return {
      valid: false,
      code: CLASS_ERROR_CODES.INVALID_DATE_RANGE,
      message: 'Ngày bắt đầu hoặc ngày kết thúc không hợp lệ.',
    }
  }

  if (endKey < startKey) {
    return {
      valid: false,
      code: CLASS_ERROR_CODES.INVALID_DATE_RANGE,
      message: 'Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.',
    }
  }

  return { valid: true }
}

/**
 * Validates capacity >= 1 safe integer and capacity >= seatsTaken (held/paid seats).
 */
export function validateClassCapacity(params: {
  capacity: unknown
  seatsTaken?: number
}): ClassValidationResult {
  const { capacity, seatsTaken = 0 } = params

  if (typeof capacity !== 'number' || !Number.isSafeInteger(capacity) || capacity < 1) {
    return {
      valid: false,
      code: CLASS_ERROR_CODES.INVALID_CAPACITY,
      message: 'Sức chứa lớp học phải là số nguyên lớn hơn hoặc bằng 1.',
    }
  }

  const normalizedTaken = Number.isFinite(seatsTaken) && seatsTaken > 0 ? Math.trunc(seatsTaken) : 0
  if (capacity < normalizedTaken) {
    return {
      valid: false,
      code: CLASS_ERROR_CODES.CAPACITY_BELOW_SEATS_TAKEN,
      message: `Không thể giảm sức chứa xuống dưới số chỗ đã giữ (${normalizedTaken}).`,
    }
  }

  return { valid: true }
}

/**
 * Validates class tuition priceVnd as non-negative safe integer VND.
 */
export function validateClassPriceVnd(priceVnd: unknown): ClassValidationResult {
  if (!isValidVnd(priceVnd)) {
    return {
      valid: false,
      code: CLASS_ERROR_CODES.INVALID_PRICE,
      message: 'Học phí phải là số nguyên VND không âm.',
    }
  }
  return { valid: true }
}

/**
 * Builds suggested display name "{Course} – {Location} – {MM/YYYY}" in Asia/Ho_Chi_Minh timezone.
 */
export function buildSuggestedClassName(params: {
  courseTitle: string
  locationName: string
  startDate: DateInput
}): string {
  const { year, month } = getVnDateParts(params.startDate)
  const mm = String(month).padStart(2, '0')
  const yyyy = String(year).padStart(4, '0')
  return `${params.courseTitle.trim()} – ${params.locationName.trim()} – ${mm}/${yyyy}`
}
