import { z } from 'zod'

import { tryNormalizePhone } from '@/lib/phone'
import { getVnDateParts, toVnYearMonth } from '@/lib/time'

import { PREFERRED_SLOTS, REGISTRATION_TYPES } from './constants'
import { isValidPreferredMonth } from './validation'

export const MIN_FORM_FILL_MS = 3_000
export const MAX_FORM_AGE_MS = 24 * 60 * 60 * 1_000
export const MAX_FUTURE_CLOCK_SKEW_MS = 5_000

/**
 * Generic friendly error message shared across honeypot, min fill time, IP rate limit,
 * and daily phone limit so attackers cannot infer anti-spam triggers or phone existence.
 */
export const GENERIC_ANTI_SPAM_MESSAGE =
  'Hệ thống đang ghi nhận nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít phút hoặc liên hệ trực tiếp qua Zalo/Hotline để được hỗ trợ ngay.'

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

const positiveIntIdSchema = z.preprocess(
  (value) => {
    if (typeof value === 'number') {
      return value
    }
    if (typeof value === 'string') {
      const trimmed = value.trim()
      if (/^\d+$/.test(trimmed)) {
        return Number(trimmed)
      }
    }
    return value
  },
  z
    .number({ message: 'Mã định danh không hợp lệ.' })
    .int('Mã định danh không hợp lệ.')
    .positive('Mã định danh không hợp lệ.'),
)

export const optionalPositiveIntIdSchema = z.preprocess((value) => {
  if (value === undefined || value === null) {
    return undefined
  }
  if (typeof value === 'string' && value.trim() === '') {
    return undefined
  }
  return value
}, positiveIntIdSchema.optional())

const optionalTrimmedString = (maxLength: number, maxMessage: string) =>
  z.preprocess((value) => {
    if (value === undefined || value === null) {
      return undefined
    }
    if (typeof value === 'string') {
      const trimmed = value.trim()
      return trimmed.length > 0 ? trimmed : undefined
    }
    return value
  }, z.string().max(maxLength, maxMessage).optional())

const optionalEmailSchema = z.preprocess((value) => {
  if (value === undefined || value === null) {
    return undefined
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : undefined
  }
  return value
}, z.string().max(120, 'Địa chỉ email không được vượt quá 120 ký tự.').email('Địa chỉ email chưa đúng định dạng.').optional())

const optionalPreferredSlotSchema = z.preprocess(
  (value) => {
    if (value === undefined || value === null) {
      return undefined
    }
    if (typeof value === 'string' && value.trim() === '') {
      return undefined
    }
    return value
  },
  z.enum(PREFERRED_SLOTS, { message: 'Khung giờ mong muốn không hợp lệ.' }).optional(),
)

const optionalUtmSchema = z
  .object({
    source: optionalTrimmedString(100, 'UTM source quá dài.'),
    medium: optionalTrimmedString(100, 'UTM medium quá dài.'),
    campaign: optionalTrimmedString(100, 'UTM campaign quá dài.'),
  })
  .optional()
  .nullable()
  .transform((value) => {
    if (!value) {
      return undefined
    }
    if (!value.source && !value.medium && !value.campaign) {
      return undefined
    }
    return {
      ...(value.source ? { source: value.source } : {}),
      ...(value.medium ? { medium: value.medium } : {}),
      ...(value.campaign ? { campaign: value.campaign } : {}),
    }
  })

/**
 * Shared base Zod field schemas reused by both public form (E5-02) and staff manual creation (E5-10).
 */
export function createBaseRegistrationFieldSchemas(now: Date = new Date()) {
  const currentVnMonth = toVnYearMonth(now)

  const optionalPreferredMonthSchema = z.preprocess(
    (value) => {
      if (value === undefined || value === null) {
        return undefined
      }
      if (typeof value === 'string') {
        const trimmed = value.trim()
        return trimmed.length > 0 ? trimmed : undefined
      }
      return value
    },
    z
      .string()
      .refine((val) => isValidPreferredMonth(val), {
        message: 'Tháng mong muốn không hợp lệ (định dạng YYYY-MM).',
      })
      .refine((val) => val >= currentVnMonth, {
        message: 'Tháng mong muốn không thể ở quá khứ.',
      })
      .optional(),
  )

  return {
    type: z.enum(REGISTRATION_TYPES, { message: 'Loại đăng ký không hợp lệ.' }),
    courseId: positiveIntIdSchema,
    classId: optionalPositiveIntIdSchema,
    fullName: z
      .string({ message: 'Vui lòng nhập họ và tên.' })
      .trim()
      .min(2, 'Họ và tên phải có ít nhất 2 ký tự.')
      .max(80, 'Họ và tên không được vượt quá 80 ký tự.'),
    phone: z
      .string({ message: 'Vui lòng nhập số điện thoại.' })
      .trim()
      .min(1, 'Vui lòng nhập số điện thoại.')
      .transform((raw, ctx) => {
        const normalized = tryNormalizePhone(raw)
        if (!normalized) {
          ctx.addIssue({
            code: 'custom',
            message: 'Số điện thoại chưa đúng. Ví dụ: 0912 345 678',
          })
          return z.NEVER
        }
        return normalized
      }),
    email: optionalEmailSchema,
    zalo: optionalTrimmedString(80, 'Tài khoản Zalo không được vượt quá 80 ký tự.'),
    preferredLocationId: optionalPositiveIntIdSchema,
    preferredMonth: optionalPreferredMonthSchema,
    preferredSlot: optionalPreferredSlotSchema,
    note: optionalTrimmedString(1000, 'Ghi chú không được vượt quá 1.000 ký tự.'),
  }
}

/**
 * BR-REG-01, AC-REG-02, AC-REG-03:
 * Pure server-authoritative Zod schema for public course/class/waitlist registration forms.
 */
export function createPublicRegistrationSchema(now: Date = new Date()) {
  const baseFields = createBaseRegistrationFieldSchemas(now)

  return z
    .object({
      ...baseFields,
      consentConfirmed: z
        .boolean({ message: 'Vui lòng đồng ý xử lý thông tin cá nhân để tiếp tục.' })
        .refine((val) => val === true, {
          message: 'Vui lòng đồng ý xử lý thông tin cá nhân để tiếp tục.',
        }),
      utm: optionalUtmSchema,
    })
    .superRefine((data, ctx) => {
      if (data.type === 'class' && data.classId === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['classId'],
          message: 'Vui lòng chọn đợt khai giảng bạn muốn đăng ký.',
        })
      }
    })
}

export const publicRegistrationSchema = createPublicRegistrationSchema()

export type ValidatedPublicRegistration = z.infer<ReturnType<typeof createPublicRegistrationSchema>>

export type AntiSpamResult =
  | { ok: true }
  | {
      ok: false
      reason: 'honeypot' | 'missing_timestamp' | 'too_fast' | 'invalid_timestamp'
    }

export function evaluateAntiSpamSignals(params: {
  honeypot?: string | null
  startedAt?: number | string | null
  nowMs?: number
}): AntiSpamResult {
  const nowMs = params.nowMs ?? Date.now()

  if (typeof params.honeypot === 'string' && params.honeypot.trim().length > 0) {
    return { ok: false, reason: 'honeypot' }
  }

  const rawStart = params.startedAt
  if (rawStart === undefined || rawStart === null || rawStart === '') {
    return { ok: false, reason: 'missing_timestamp' }
  }

  const startedAtMs = typeof rawStart === 'number' ? rawStart : Number(String(rawStart).trim())
  if (!Number.isFinite(startedAtMs) || startedAtMs <= 0) {
    return { ok: false, reason: 'invalid_timestamp' }
  }

  if (startedAtMs > nowMs + MAX_FUTURE_CLOCK_SKEW_MS) {
    return { ok: false, reason: 'invalid_timestamp' }
  }

  const elapsedMs = nowMs - startedAtMs
  if (elapsedMs < MIN_FORM_FILL_MS) {
    return { ok: false, reason: 'too_fast' }
  }

  if (elapsedMs > MAX_FORM_AGE_MS) {
    return { ok: false, reason: 'invalid_timestamp' }
  }

  return { ok: true }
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
