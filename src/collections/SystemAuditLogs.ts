import { type CollectionConfig, ValidationError } from 'payload'

import { nobodyField, systemAuditLogAccess } from '@/access'
import { ADMIN_GROUPS, hideUnlessAdmin } from '@/collections/admin-groups'
import { type DateInput, toUtcIso } from '@/lib/time'

export const SYSTEM_AUDIT_ACTION_OPTIONS = [
  { label: 'Nạp nội dung khởi tạo', value: 'starter_content_seed' },
  { label: 'Chốt hoàn thành lớp học', value: 'class_complete' },
] as const

export type SystemAuditAction = (typeof SYSTEM_AUDIT_ACTION_OPTIONS)[number]['value']

function isDateInput(value: unknown): value is DateInput {
  return value instanceof Date || typeof value === 'string' || typeof value === 'number'
}

export const SystemAuditLogs: CollectionConfig = {
  slug: 'system-audit-logs',
  labels: {
    singular: 'Nhật ký hệ thống',
    plural: 'Nhật ký hệ thống',
  },
  admin: {
    useAsTitle: 'summary',
    defaultColumns: ['action', 'actorName', 'totalCreated', 'at'],
    group: ADMIN_GROUPS.ADVANCED,
    hidden: hideUnlessAdmin,
    description:
      'Nhật ký bất biến cho các thao tác quản trị hệ thống quan trọng (ví dụ: nạp nội dung khởi tạo). Chỉ Quản trị viên được xem.',
  },
  defaultSort: '-at',
  access: systemAuditLogAccess,
  hooks: {
    beforeValidate: [
      ({ collection, data, req }) => {
        if (!data) {
          return data
        }

        const errors: Array<{ message: string; path: string }> = []

        const rawActorName = typeof data.actorName === 'string' ? data.actorName.trim() : ''
        if (!rawActorName) {
          errors.push({
            message: 'Thiếu thông tin người thực hiện thao tác hệ thống.',
            path: 'actorName',
          })
        } else {
          data.actorName = rawActorName
        }

        const rawSummary = typeof data.summary === 'string' ? data.summary.trim() : ''
        if (!rawSummary) {
          errors.push({
            message: 'Thiếu tóm tắt kết quả thao tác hệ thống.',
            path: 'summary',
          })
        } else {
          data.summary = rawSummary
        }

        if (data.at === undefined || data.at === null || data.at === '') {
          data.at = toUtcIso(new Date())
        } else if (!isDateInput(data.at)) {
          errors.push({ message: 'Thời điểm thực hiện không hợp lệ.', path: 'at' })
        } else {
          try {
            data.at = toUtcIso(data.at)
          } catch {
            errors.push({ message: 'Thời điểm thực hiện không hợp lệ.', path: 'at' })
          }
        }

        if (errors.length > 0) {
          throw new ValidationError({
            collection: collection.slug,
            errors,
            req,
          })
        }

        return data
      },
    ],
  },
  fields: [
    {
      name: 'action',
      type: 'select',
      label: 'Loại thao tác',
      required: true,
      index: true,
      options: [...SYSTEM_AUDIT_ACTION_OPTIONS],
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Thao tác quản trị hệ thống đã được thực hiện.',
      },
    },
    {
      name: 'actor',
      type: 'relationship',
      relationTo: 'users',
      label: 'Người thực hiện',
      index: true,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Tài khoản Quản trị viên đã kích hoạt thao tác này.',
      },
    },
    {
      name: 'actorName',
      type: 'text',
      label: 'Tên người thực hiện',
      required: true,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description:
          'Tên hiển thị và email của Quản trị viên tại thời điểm thực hiện thao tác (lưu cố định).',
      },
    },
    {
      name: 'at',
      type: 'date',
      label: 'Thời điểm thực hiện',
      required: true,
      index: true,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'dd/MM/yyyy HH:mm',
        },
        description: 'Thời điểm ghi nhận thao tác theo giờ Việt Nam.',
      },
    },
    {
      name: 'totalCreated',
      type: 'number',
      label: 'Tổng số bản ghi đã tạo',
      required: true,
      defaultValue: 0,
      min: 0,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Tổng số bản ghi dữ liệu được tạo mới trong lượt thực hiện này.',
      },
    },
    {
      name: 'summary',
      type: 'textarea',
      label: 'Tóm tắt kết quả',
      required: true,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Mô tả ngắn kết quả thao tác (tuyệt đối không chứa biến môi trường bí mật).',
      },
    },
    {
      name: 'counts',
      type: 'json',
      label: 'Chi tiết số lượng theo loại',
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Số lượng bản ghi đã tạo chi tiết cho từng loại dữ liệu.',
      },
    },
  ],
}
