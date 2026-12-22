import { z } from 'zod'

import { tryNormalizePhone } from '@/lib/phone'

import {
  normalizeStudentEmail,
  STUDENT_MAX_PASSWORD_LENGTH,
  STUDENT_MIN_PASSWORD_LENGTH,
} from './shared'

export type StudentPasswordValidationResult = { valid: true } | { valid: false; message: string }

export function validateStudentPasswordStrength(password: string): StudentPasswordValidationResult {
  if (typeof password !== 'string' || password.length < STUDENT_MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Mật khẩu phải có ít nhất ${STUDENT_MIN_PASSWORD_LENGTH} ký tự.`,
    }
  }
  if (password.length > STUDENT_MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Mật khẩu tối đa ${STUDENT_MAX_PASSWORD_LENGTH} ký tự.`,
    }
  }
  return { valid: true }
}

const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Vui lòng nhập họ và tên từ 2 đến 80 ký tự.')
  .max(80, 'Vui lòng nhập họ và tên từ 2 đến 80 ký tự.')

const normalizedEmailSchema = z
  .string()
  .trim()
  .min(1, 'Vui lòng nhập địa chỉ email.')
  .max(254, 'Địa chỉ email quá dài.')
  .email('Vui lòng nhập địa chỉ email hợp lệ.')
  .transform(normalizeStudentEmail)

const normalizedVnPhoneSchema = z
  .string()
  .trim()
  .min(1, 'Vui lòng nhập số điện thoại.')
  .transform((raw, ctx) => {
    const normalized = tryNormalizePhone(raw)
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Số điện thoại di động Việt Nam không hợp lệ (ví dụ: 0912345678).',
      })
      return z.NEVER
    }
    return normalized
  })

const studentPasswordSchema = z
  .string()
  .min(
    STUDENT_MIN_PASSWORD_LENGTH,
    `Mật khẩu phải có ít nhất ${STUDENT_MIN_PASSWORD_LENGTH} ký tự.`,
  )
  .max(STUDENT_MAX_PASSWORD_LENGTH, `Mật khẩu tối đa ${STUDENT_MAX_PASSWORD_LENGTH} ký tự.`)

export const studentRegisterSchema = z
  .object({
    fullName: fullNameSchema,
    email: normalizedEmailSchema,
    phone: normalizedVnPhoneSchema,
    password: studentPasswordSchema,
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu.'),
    consentConfirmed: z.literal(true, {
      error: 'Bạn cần đồng ý với Chính sách bảo mật để đăng ký tài khoản.',
    }),
  })
  .superRefine((data, ctx) => {
    if (data.password !== data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirmPassword'],
        message: 'Mật khẩu nhập lại không khớp.',
      })
    }
  })

export type StudentRegisterInput = z.input<typeof studentRegisterSchema>
export type StudentRegisterParsed = z.output<typeof studentRegisterSchema>

export const studentLoginSchema = z.object({
  email: normalizedEmailSchema,
  password: z
    .string()
    .min(1, 'Vui lòng nhập mật khẩu.')
    .max(STUDENT_MAX_PASSWORD_LENGTH, 'Mật khẩu không hợp lệ.'),
})

export type StudentLoginInput = z.input<typeof studentLoginSchema>
export type StudentLoginParsed = z.output<typeof studentLoginSchema>

export const studentProfileUpdateSchema = z.object({
  fullName: fullNameSchema,
  phone: normalizedVnPhoneSchema,
})

export type StudentProfileUpdateInput = z.input<typeof studentProfileUpdateSchema>

export const studentPasswordChangeSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Vui lòng nhập mật khẩu hiện tại.')
      .max(STUDENT_MAX_PASSWORD_LENGTH, 'Mật khẩu hiện tại không hợp lệ.'),
    newPassword: studentPasswordSchema,
    confirmNewPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu mới.'),
  })
  .superRefine((data, ctx) => {
    if (data.newPassword !== data.confirmNewPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirmNewPassword'],
        message: 'Mật khẩu mới nhập lại không khớp.',
      })
    }
  })

export type StudentPasswordChangeInput = z.input<typeof studentPasswordChangeSchema>
