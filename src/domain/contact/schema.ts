import { z } from 'zod'

import { tryNormalizePhone } from '@/lib/phone'

import {
  CONTACT_FULL_NAME_MAX_LENGTH,
  CONTACT_FULL_NAME_MIN_LENGTH,
  CONTACT_MESSAGE_MAX_LENGTH,
  CONTACT_MESSAGE_MIN_LENGTH,
  CONTACT_RELATED_CODE_MAX_LENGTH,
  CONTACT_REQUEST_TYPES,
  type ContactRequestFieldName,
  type ContactRequestType,
  CONTACT_SUBJECT_MAX_LENGTH,
  CONTACT_SUBJECT_MIN_LENGTH,
} from './constants'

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

const optionalRelatedCodeSchema = z.preprocess(
  (value) => {
    if (value === undefined || value === null) {
      return undefined
    }
    if (typeof value === 'string') {
      const trimmed = value.trim().toUpperCase()
      return trimmed.length > 0 ? trimmed : undefined
    }
    return value
  },
  z
    .string()
    .max(
      CONTACT_RELATED_CODE_MAX_LENGTH,
      `Mã phiếu đăng ký không được vượt quá ${CONTACT_RELATED_CODE_MAX_LENGTH} ký tự.`,
    )
    .optional(),
)

/**
 * Pure server-authoritative Zod schema for public Contact & Complaint submissions (`POST /api/contact-requests`).
 */
export const publicContactRequestSchema = z
  .object({
    type: z.enum(CONTACT_REQUEST_TYPES, { message: 'Loại yêu cầu không hợp lệ.' }),
    fullName: z
      .string({ message: 'Vui lòng nhập họ và tên.' })
      .trim()
      .min(
        CONTACT_FULL_NAME_MIN_LENGTH,
        `Họ và tên phải có ít nhất ${CONTACT_FULL_NAME_MIN_LENGTH} ký tự.`,
      )
      .max(
        CONTACT_FULL_NAME_MAX_LENGTH,
        `Họ và tên không được vượt quá ${CONTACT_FULL_NAME_MAX_LENGTH} ký tự.`,
      ),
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
    subject: z
      .string({ message: 'Vui lòng nhập tiêu đề yêu cầu.' })
      .trim()
      .min(
        CONTACT_SUBJECT_MIN_LENGTH,
        `Tiêu đề phải có ít nhất ${CONTACT_SUBJECT_MIN_LENGTH} ký tự.`,
      )
      .max(
        CONTACT_SUBJECT_MAX_LENGTH,
        `Tiêu đề không được vượt quá ${CONTACT_SUBJECT_MAX_LENGTH} ký tự.`,
      ),
    message: z
      .string({ message: 'Vui lòng nhập nội dung.' })
      .trim()
      .min(
        CONTACT_MESSAGE_MIN_LENGTH,
        `Nội dung phải có ít nhất ${CONTACT_MESSAGE_MIN_LENGTH} ký tự.`,
      )
      .max(
        CONTACT_MESSAGE_MAX_LENGTH,
        `Nội dung không được vượt quá ${CONTACT_MESSAGE_MAX_LENGTH.toLocaleString('vi-VN')} ký tự.`,
      ),
    relatedRegistrationCode: optionalRelatedCodeSchema,
    consentConfirmed: z
      .boolean({ message: 'Vui lòng đồng ý xử lý thông tin cá nhân để tiếp tục.' })
      .refine((val) => val === true, {
        message: 'Vui lòng đồng ý xử lý thông tin cá nhân để tiếp tục.',
      }),
    utm: optionalUtmSchema,
  })
  .transform((data) => ({
    ...data,
    // `relatedRegistrationCode` is strictly allowed only for complaints
    relatedRegistrationCode: data.type === 'complaint' ? data.relatedRegistrationCode : undefined,
  }))

export type ValidatedPublicContactRequest = z.infer<typeof publicContactRequestSchema>

export type { ContactRequestFieldName }

export interface PublicContactRequestInput {
  type?: ContactRequestType | string
  fullName?: string
  phone?: string
  email?: string | null
  subject?: string
  message?: string
  relatedRegistrationCode?: string | null
  consentConfirmed?: boolean
  honeypot?: string | null
  startedAt?: number | string | null
  utm?: {
    source?: string
    medium?: string
    campaign?: string
  } | null
}

export interface ContactSubmissionSuccessResult {
  ok: true
  statusCode: 201
  code: string
  type: ContactRequestType
  message: string
}

export interface ContactSubmissionErrorResult {
  ok: false
  statusCode: 400 | 429 | 500
  error: string
  fieldErrors?: Partial<Record<ContactRequestFieldName, string>>
}

export type ContactSubmissionResult = ContactSubmissionSuccessResult | ContactSubmissionErrorResult
