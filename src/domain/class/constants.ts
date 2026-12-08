/**
 * Canonical class status enums and error codes aligned with docs/03-business-rules.md (BR-CLS-01..06).
 * Never scatter raw status literals across the codebase.
 */

export const CLASS_PUBLISH_STATUSES = ['draft', 'published', 'hidden', 'cancelled'] as const
export type ClassPublishStatus = (typeof CLASS_PUBLISH_STATUSES)[number]

export const CLASS_PUBLISH_STATUS_LABELS: Record<ClassPublishStatus, string> = {
  draft: 'Bản nháp',
  published: 'Đang xuất bản',
  hidden: 'Tạm ẩn',
  cancelled: 'Đã hủy',
}

export function isClassPublishStatus(value: unknown): value is ClassPublishStatus {
  return typeof value === 'string' && (CLASS_PUBLISH_STATUSES as readonly string[]).includes(value)
}

export const CLASS_ENROLLMENT_STATUSES = ['open', 'almost_full', 'full', 'closed'] as const
export type ClassEnrollmentStatus = (typeof CLASS_ENROLLMENT_STATUSES)[number]

export const CLASS_PROGRESS_STATUSES = ['upcoming', 'ongoing', 'finished'] as const
export type ClassProgressStatus = (typeof CLASS_PROGRESS_STATUSES)[number]

export const DEFAULT_ALMOST_FULL_SEATS = 2

export const CLASS_ERROR_CODES = {
  INVALID_DATE_RANGE: 'CLASS_INVALID_DATE_RANGE',
  INVALID_CAPACITY: 'CLASS_INVALID_CAPACITY',
  CAPACITY_BELOW_SEATS_TAKEN: 'CAPACITY_BELOW_SEATS_TAKEN',
  INVALID_PRICE: 'CLASS_INVALID_PRICE',
  CANCEL_CONFIRMATION_REQUIRED: 'CLASS_CANCEL_CONFIRMATION_REQUIRED',
} as const

export type ClassErrorCode = (typeof CLASS_ERROR_CODES)[keyof typeof CLASS_ERROR_CODES]
