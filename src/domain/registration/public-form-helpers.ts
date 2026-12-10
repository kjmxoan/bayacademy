import { getVnDateParts } from '@/lib/time'

export type PublicRegistrationFieldName =
  | 'type'
  | 'courseId'
  | 'classId'
  | 'fullName'
  | 'phone'
  | 'email'
  | 'zalo'
  | 'preferredLocationId'
  | 'preferredMonth'
  | 'preferredSlot'
  | 'note'
  | 'consentConfirmed'

export interface PublicRegistrationActionInput {
  type: 'class' | 'waitlist' | 'early_bird'
  courseId: number | string
  classId?: number | string | null
  fullName: string
  phone: string
  email?: string | null
  zalo?: string | null
  preferredLocationId?: number | string | null
  preferredMonth?: string | null
  preferredSlot?: string | null
  note?: string | null
  consentConfirmed: boolean
  honeypot?: string | null
  startedAt?: number | string | null
  utm?: {
    source?: string | null
    medium?: string | null
    campaign?: string | null
  } | null
}

export interface PublicRegistrationSuccessResult {
  ok: true
  code: string
  type: 'class' | 'waitlist' | 'early_bird'
  courseTitle: string
  className: string | null
  startDateLabel: string | null
  message: string
}

export interface PublicRegistrationErrorResult {
  ok: false
  error: string
  fieldErrors?: Partial<Record<PublicRegistrationFieldName, string>>
}

export type PublicRegistrationActionResult =
  PublicRegistrationSuccessResult | PublicRegistrationErrorResult

export interface UpcomingMonthOption {
  value: string
  label: string
}

export type RegistrationFormMode = 'class' | 'waitlist' | 'early_bird' | 'course'

/**
 * E4-03 / E5-02: Resolves the canonical server registration `type` for the shared form/modal:
 * - `early_bird` when explicitly requested or when no displayed classes exist for the course.
 * - `waitlist` when registering from a full/postponed/closed class or a course with listed full classes only.
 * - `class` when registering for an open/almost_full class.
 */
export function resolveRegistrationSubmissionType(params: {
  mode: RegistrationFormMode
  hasAcceptingClasses: boolean
  hasDisplayedClasses: boolean
  initialClassId?: string | null
}): 'class' | 'waitlist' | 'early_bird' {
  if (params.mode === 'early_bird') {
    return 'early_bird'
  }
  if (params.mode === 'waitlist') {
    if (!params.initialClassId && !params.hasDisplayedClasses) {
      return 'early_bird'
    }
    return 'waitlist'
  }
  if (params.mode === 'course') {
    if (params.hasAcceptingClasses || params.initialClassId) {
      return 'class'
    }
    return params.hasDisplayedClasses ? 'waitlist' : 'early_bird'
  }
  return 'class'
}

/**
 * Generates upcoming calendar month choices in Asia/Ho_Chi_Minh timezone for the waitlist selector.
 */
export function buildUpcomingMonthOptions(
  now: Date = new Date(),
  count = 12,
): UpcomingMonthOption[] {
  const { year, month } = getVnDateParts(now)
  const options: UpcomingMonthOption[] = []

  for (let offset = 0; offset < count; offset += 1) {
    const totalMonthIndex = year * 12 + (month - 1) + offset
    const targetYear = Math.floor(totalMonthIndex / 12)
    const targetMonth = (totalMonthIndex % 12) + 1
    const mm = String(targetMonth).padStart(2, '0')
    options.push({
      value: `${targetYear}-${mm}`,
      label: `Tháng ${targetMonth}/${targetYear}`,
    })
  }

  return options
}
