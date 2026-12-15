import { APIError, type CollectionConfig, ValidationError } from 'payload'

import { isAdminField, USER_ROLE_OPTIONS, userAccess, validatePasswordStrength } from '@/access'
import { ADMIN_GROUPS, hideUnlessAdmin } from '@/collections/admin-groups'

const LOCK_TIME_MS = 15 * 60 * 1000

export const Users: CollectionConfig = {
  slug: 'users',
  labels: {
    singular: 'Người dùng',
    plural: 'Người dùng',
  },
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['name', 'email', 'roles', 'active'],
    group: ADMIN_GROUPS.ADVANCED,
    hidden: hideUnlessAdmin,
    description: 'Quản lý tài khoản nhân sự đăng nhập trang quản trị và phân quyền theo vai trò.',
  },
  auth: {
    maxLoginAttempts: 5,
    lockTime: LOCK_TIME_MS,
    cookies: {
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Lax',
    },
  },
  access: userAccess,
  hooks: {
    beforeValidate: [
      async ({ data, operation, req }) => {
        if (!data) {
          return data
        }

        if (typeof data.password === 'string') {
          const check = validatePasswordStrength(data.password)
          if (!check.valid) {
            throw new ValidationError({
              collection: 'users',
              errors: [{ message: check.message, path: 'password' }],
              req,
            })
          }
        }

        if (operation === 'create') {
          const hasRoles = Array.isArray(data.roles) && data.roles.length > 0
          if (!hasRoles) {
            const existing = await req.payload.count({
              collection: 'users',
              req,
            })
            if (existing.totalDocs === 0) {
              return {
                ...data,
                roles: ['admin'],
                active: true,
              }
            }
          }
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
      name: 'name',
      type: 'text',
      label: 'Họ tên',
      required: true,
      admin: {
        description: 'Tên hiển thị của nhân sự trong hệ thống quản trị và nhật ký xử lý phiếu.',
      },
    },
    {
      name: 'roles',
      type: 'select',
      label: 'Vai trò',
      hasMany: true,
      required: true,
      saveToJWT: true,
      options: USER_ROLE_OPTIONS,
      admin: {
        description: 'Một người dùng có thể có nhiều vai trò theo ma trận quyền.',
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
      required: true,
      saveToJWT: true,
      admin: {
        description: 'Tắt để khóa quyền đăng nhập và thao tác mà không xóa lịch sử.',
      },
      access: {
        create: isAdminField,
        update: isAdminField,
      },
    },
  ],
}
