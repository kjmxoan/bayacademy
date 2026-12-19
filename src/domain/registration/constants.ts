export const REGISTRATION_STATUSES = [
  'NEW',
  'CONTACTED',
  'WAITING',
  'HELD',
  'PAID',
  'COMPLETED',
  'CANCELLED',
] as const

export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number]

/**
 * BR-REG-02: Statuses treated as open/active for duplicate detection on (phone, course).
 * Registrations in PAID, COMPLETED, or CANCELLED allow creating a fresh registration.
 */
export const OPEN_REGISTRATION_STATUSES = ['NEW', 'CONTACTED', 'WAITING', 'HELD'] as const

export type OpenRegistrationStatus = (typeof OPEN_REGISTRATION_STATUSES)[number]

/**
 * E5-06 / BR-REG-07: Consultants may self-unassign ("Trả phiếu") their own registrations
 * only while the ticket is still in a pre-seat-hold stage (`NEW`, `CONTACTED`, `WAITING`).
 */
export const SELF_UNASSIGN_ALLOWED_STATUSES = ['NEW', 'CONTACTED', 'WAITING'] as const

export type SelfUnassignAllowedStatus = (typeof SELF_UNASSIGN_ALLOWED_STATUSES)[number]

export function canConsultantSelfUnassignStatus(status: RegistrationStatus): boolean {
  return (SELF_UNASSIGN_ALLOWED_STATUSES as readonly string[]).includes(status)
}

export const REGISTRATION_TYPES = ['class', 'waitlist', 'early_bird'] as const

export type RegistrationType = (typeof REGISTRATION_TYPES)[number]

export const REGISTRATION_SOURCES = [
  'web',
  'phone',
  'zalo',
  'facebook',
  'manual',
  'walk_in',
  'other',
] as const

export type RegistrationSource = (typeof REGISTRATION_SOURCES)[number]

/**
 * E5-10 / BR-REG-10: Allowed sources for staff manual registration creation (strictly non-web).
 */
export const MANUAL_REGISTRATION_SOURCES = [
  'phone',
  'zalo',
  'facebook',
  'walk_in',
  'other',
] as const

export type ManualRegistrationSource = (typeof MANUAL_REGISTRATION_SOURCES)[number]

export const MANUAL_REGISTRATION_SOURCE_LABELS: Record<ManualRegistrationSource, string> = {
  phone: 'Gọi điện',
  zalo: 'Zalo',
  facebook: 'Facebook',
  walk_in: 'Trực tiếp',
  other: 'Khác',
}

export const PREFERRED_SLOTS = ['weekend', 'weekday', 'flexible'] as const

export type PreferredSlot = (typeof PREFERRED_SLOTS)[number]

export const REGISTRATION_CANCEL_REASON_TYPES = [
  'spam',
  'no_longer_interested',
  'schedule_conflict',
  'refunded',
  'other',
] as const

export type RegistrationCancelReasonType = (typeof REGISTRATION_CANCEL_REASON_TYPES)[number]

export const ACTIVITY_KINDS = [
  'status_change',
  'call',
  'note',
  'resubmit',
  'assign',
  'payment',
] as const

export type ActivityKind = (typeof ACTIVITY_KINDS)[number]

export const PAYMENT_METHODS = ['bank_transfer', 'cash'] as const

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const PAYMENT_STATUSES = ['recorded', 'cancelled'] as const

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]
