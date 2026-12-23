import { APIError, type CollectionConfig, ValidationError } from 'payload'

import { isAdminField, isAdminUser, studentAccess } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import {
  normalizeStudentEmail,
  STUDENT_AUTH_PROVIDER_OPTIONS,
  STUDENT_LOCK_TIME_MS,
  STUDENT_MAX_LOGIN_ATTEMPTS,
  STUDENT_TOKEN_EXPIRATION_SECONDS,
} from '@/domain/student/shared'
import { validateStudentPasswordStrength } from '@/domain/student/validation'
import { tryNormalizePhone } from '@/lib/phone'
import { studentCookieJwtStrategy } from '@/lib/student-auth-cookie'
import { toUtcIso } from '@/lib/time'

export const Students: CollectionConfig = {
  slug: 'students',
  labels: {
    singular: 'Tài khoản học viên',
    plural: 'Tài khoản học viên',
  },
  admin: {
    useAsTitle: 'fullName',
    defaultColumns: ['fullName', 'email', 'phone', 'authProvider', 'emailVerified', 'createdAt'],
    group: ADMIN_GROUPS.STUDENTS,
    description:
      'Quản lý tài khoản học viên đăng ký trên website công khai, tách riêng khỏi tài khoản quản trị.',
  },
  auth: {
    maxLoginAttempts: STUDENT_MAX_LOGIN_ATTEMPTS,
    lockTime: STUDENT_LOCK_TIME_MS,
    tokenExpiration: STUDENT_TOKEN_EXPIRATION_SECONDS,
    cookies: {
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Lax',
    },
    strategies: [studentCookieJwtStrategy],
  },
  access: studentAccess,
  hooks: {
    beforeValidate: [
      ({ data, operation, originalDoc, req }) => {
        if (!data) {
          return data
        }

        const errors: Array<{ message: string; path: string }> = []

        if (typeof data.fullName === 'string') {
          data.fullName = data.fullName.trim()
          if (data.fullName.length < 2 || data.fullName.length > 80) {
            errors.push({
              message: 'Họ và tên phải có từ 2 đến 80 ký tự.',
              path: 'fullName',
            })
          }
        }

        if (typeof data.email === 'string') {
          data.email = normalizeStudentEmail(data.email)
          if (
            operation === 'update' &&
            !isAdminUser(req.user) &&
            originalDoc &&
            typeof originalDoc.email === 'string' &&
            data.email !== normalizeStudentEmail(originalDoc.email)
          ) {
            errors.push({
              message: 'Không thể tự thay đổi địa chỉ email tài khoản.',
              path: 'email',
            })
          }
        }

        if (data.phone !== undefined && data.phone !== null && String(data.phone).trim() !== '') {
          const normalized = tryNormalizePhone(String(data.phone))
          if (!normalized) {
            errors.push({
              message: 'Số điện thoại di động Việt Nam không hợp lệ (ví dụ: 0912345678).',
              path: 'phone',
            })
          } else {
            data.phone = normalized
          }
        } else if (data.phone === '') {
          data.phone = null
        }

        if (typeof data.googleSub === 'string') {
          const trimmedSub = data.googleSub.trim()
          data.googleSub = trimmedSub.length > 0 ? trimmedSub : null
        }

        if (typeof data.password === 'string') {
          const check = validateStudentPasswordStrength(data.password)
          if (!check.valid) {
            errors.push({
              message: check.message,
              path: 'password',
            })
          }
        }

        if (operation === 'create') {
          if (data.emailVerified === undefined) {
            data.emailVerified = false
          }
          if (data.active === undefined) {
            data.active = true
          }
          if (!data.authProvider) {
            data.authProvider = 'password'
          }
        }

        if (data.consentAt !== undefined && data.consentAt !== null && data.consentAt !== '') {
          try {
            data.consentAt = toUtcIso(data.consentAt as string | Date | number)
          } catch {
            errors.push({
              message: 'Thời điểm đồng ý chính sách không hợp lệ.',
              path: 'consentAt',
            })
          }
        }

        if (errors.length > 0) {
          throw new ValidationError({
            collection: 'students',
            errors,
            req,
          })
        }

        return data
      },
    ],
    beforeLogin: [
      ({ user }) => {
        if (user && user.active === false) {
          throw new APIError('Tài khoản đã bị vô hiệu hóa.', 403)
        }
        return user
      },
    ],
  },
  fields: [
    {
      name: 'fullName',
      type: 'text',
      label: 'Họ và tên',
      required: true,
      admin: {
        description: 'Họ tên hiển thị của học viên trên hồ sơ và trang Tài khoản của tôi.',
      },
    },
    {
      name: 'phone',
      type: 'text',
      label: 'Số điện thoại',
      index: true,
      admin: {
        description: 'Số điện thoại di động Việt Nam, tự chuẩn hóa về dạng 0xxxxxxxxx.',
      },
    },
    {
      name: 'emailVerified',
      type: 'checkbox',
      label: 'Đã xác thực email',
      defaultValue: false,
      admin: {
        description:
          'Đánh dấu địa chỉ email của học viên đã được xác thực. Chỉ Quản trị viên được sửa.',
      },
      access: {
        create: isAdminField,
        update: isAdminField,
      },
    },
    {
      name: 'consentAt',
      type: 'date',
      label: 'Thời điểm đồng ý chính sách',
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'dd/MM/yyyy HH:mm',
        },
        description: 'Ngày giờ học viên đồng ý Chính sách bảo mật khi tạo tài khoản.',
      },
      access: {
        create: isAdminField,
        update: isAdminField,
      },
    },
    {
      name: 'active',
      type: 'checkbox',
      label: 'Đang hoạt động',
      defaultValue: true,
      saveToJWT: true,
      admin: {
        description: 'Tắt để tạm khóa quyền đăng nhập của tài khoản học viên mà không xóa lịch sử.',
      },
      access: {
        create: isAdminField,
        update: isAdminField,
      },
    },
    {
      name: 'authProvider',
      type: 'select',
      label: 'Phương thức đăng nhập',
      defaultValue: 'password',
      options: STUDENT_AUTH_PROVIDER_OPTIONS,
      admin: {
        description: 'Nguồn xác thực của tài khoản học viên (Email & Mật khẩu hoặc Google).',
      },
      access: {
        create: isAdminField,
        update: isAdminField,
      },
    },
    {
      name: 'googleSub',
      type: 'text',
      label: 'Google Subject ID (sub)',
      unique: true,
      index: true,
      admin: {
        readOnly: true,
        description:
          'Mã định danh duy nhất từ tài khoản Google đã liên kết (chỉ Quản trị viên xem, không chỉnh sửa tay).',
      },
      access: {
        read: isAdminField,
        create: isAdminField,
        update: isAdminField,
      },
    },
  ],
}
