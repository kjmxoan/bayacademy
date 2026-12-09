import { z } from 'zod'

import {
  MANUAL_REGISTRATION_SOURCES,
  type ManualRegistrationSource,
  type RegistrationType,
} from './constants'
import { createBaseRegistrationFieldSchemas, optionalPositiveIntIdSchema } from './public-form'

export const MANUAL_REGISTRATION_SOURCE_LABELS: Record<ManualRegistrationSource, string> = {
  phone: 'Gọi điện',
  zalo: 'Zalo',
  facebook: 'Facebook',
  walk_in: 'Trực tiếp',
  other: 'Khác',
}

export type ManualRegistrationFieldName =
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
  | 'source'
  | 'assignedToId'
  | 'note'
  | 'consentConfirmed'

export interface ManualRegistrationInput {
  type: RegistrationType
  courseId: number | string
  classId?: number | string | null
  fullName: string
  phone: string
  email?: string | null
  zalo?: string | null
  preferredLocationId?: number | string | null
  preferredMonth?: string | null
  preferredSlot?: string | null
  source: ManualRegistrationSource
  assignedToId?: number | string | null
  note?: string | null
  consentConfirmed: boolean
}

export interface ManualRegistrationSuccessResult {
  ok: true
  id: number
  code: string
  status: 'NEW'
  type: RegistrationType
  source: ManualRegistrationSource
  sourceLabel: string
  courseTitle: string
  className: string | null
  assignedToId: number | null
  assigneeName: string | null
}

export interface ManualRegistrationDuplicateResult {
  ok: false
  errorCode: 'DUPLICATE_OPEN_REGISTRATION'
  error: string
  existingRegistrationId: number
  existingCode: string
  canViewExisting: boolean
}

export interface ManualRegistrationErrorResult {
  ok: false
  errorCode: 'FORBIDDEN' | 'VALIDATION_ERROR' | 'NOT_FOUND' | 'LOCK_UNAVAILABLE' | 'UNKNOWN'
  error: string
  fieldErrors?: Partial<Record<ManualRegistrationFieldName, string>>
}

export type ManualRegistrationResult =
  | ManualRegistrationSuccessResult
  | ManualRegistrationDuplicateResult
  | ManualRegistrationErrorResult

const MANUAL_SOURCE_SET = new Set<string>(MANUAL_REGISTRATION_SOURCES)

const manualSourceSchema = z
  .string({ message: 'Vui lòng chọn nguồn tiếp nhận.' })
  .trim()
  .min(1, 'Vui lòng chọn nguồn tiếp nhận.')
  .transform((raw, ctx): ManualRegistrationSource => {
    if (raw === 'web') {
      ctx.addIssue({
        code: 'custom',
        message: 'Nguồn tiếp nhận của phiếu nhập thủ công phải khác Website.',
      })
      return z.NEVER
    }
    if (!MANUAL_SOURCE_SET.has(raw)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Nguồn tiếp nhận không hợp lệ (chọn: Gọi điện, Zalo, Facebook, Trực tiếp, Khác).',
      })
      return z.NEVER
    }
    return raw as ManualRegistrationSource
  })

/**
 * E5-10 / BR-REG-10:
 * Pure server-authoritative Zod schema for manual staff registration creation.
 * Shares base validation and VN phone normalization with `createPublicRegistrationSchema`.
 */
export function createManualRegistrationSchema(now: Date = new Date()) {
  const baseFields = createBaseRegistrationFieldSchemas(now)

  return z
    .object({
      ...baseFields,
      source: manualSourceSchema,
      assignedToId: optionalPositiveIntIdSchema,
      consentConfirmed: z
        .boolean({
          message:
            'Vui lòng xác nhận khách đã đồng ý cho lưu thông tin qua điện thoại/tin nhắn để tiếp tục.',
        })
        .refine((val) => val === true, {
          message:
            'Vui lòng xác nhận khách đã đồng ý cho lưu thông tin qua điện thoại/tin nhắn để tiếp tục.',
        }),
    })
    .superRefine((data, ctx) => {
      if (data.type === 'class' && data.classId === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['classId'],
          message: 'Vui lòng chọn đợt khai giảng cho phiếu đăng ký lớp.',
        })
      }
    })
}

export type ValidatedManualRegistration = z.infer<ReturnType<typeof createManualRegistrationSchema>>

const TYPE_ACTIVITY_LABELS: Record<RegistrationType, string> = {
  class: 'đăng ký lớp',
  waitlist: 'chờ đợt sau',
  early_bird: 'đăng ký sớm',
}

/**
 * Builds the PII-free initial activity note for a staff-created manual registration (BR-REG-10).
 */
export function buildManualRegistrationActivityNote(params: {
  sourceLabel: string
  type: RegistrationType
  courseTitle: string
  className?: string | null
}): string {
  const typeLabel = TYPE_ACTIVITY_LABELS[params.type]
  const classSuffix = params.className ? ` — lớp ${params.className}` : ''
  return `Nhân viên tạo phiếu thủ công (nguồn: ${params.sourceLabel}) — ${typeLabel} khóa ${params.courseTitle}${classSuffix}.`
}
