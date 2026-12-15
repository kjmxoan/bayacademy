import { type CollectionConfig, ValidationError } from 'payload'

import { nobodyField, privacyAuditLogAccess } from '@/access'
import { ADMIN_GROUPS, hideUnlessAdmin } from '@/collections/admin-groups'
import {
  isMaskedAuditPhone,
  PRIVACY_AUDIT_ACTION_OPTIONS,
  redactPhonesInText,
} from '@/domain/privacy/types'
import { type DateInput, toUtcIso } from '@/lib/time'

function isDateInput(value: unknown): value is DateInput {
  return value instanceof Date || typeof value === 'string' || typeof value === 'number'
}

export const PrivacyAuditLogs: CollectionConfig = {
  slug: 'privacy-audit-logs',
  labels: {
    singular: 'Nhật ký dữ liệu cá nhân',
    plural: 'Nhật ký dữ liệu cá nhân',
  },
  admin: {
    useAsTitle: 'maskedPhone',
    defaultColumns: ['action', 'maskedPhone', 'actor', 'affectedTotal', 'reason', 'at'],
    group: ADMIN_GROUPS.ADVANCED,
    hidden: hideUnlessAdmin,
    description:
      'Nhật ký bất biến cho mọi thao tác tra cứu, xuất, ẩn danh và xóa dữ liệu cá nhân theo SĐT. Chỉ Quản trị viên được xem; không thể tạo tay, sửa hoặc xóa.',
  },
  defaultSort: '-at',
  access: privacyAuditLogAccess,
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
            message: 'Thiếu thông tin người thực hiện thao tác.',
            path: 'actorName',
          })
        } else {
          data.actorName = rawActorName
        }

        const rawMaskedPhone = typeof data.maskedPhone === 'string' ? data.maskedPhone.trim() : ''
        if (!isMaskedAuditPhone(rawMaskedPhone)) {
          errors.push({
            message:
              'Nhật ký kiểm toán chỉ được lưu số điện thoại dạng che (09xx xxx 123), tuyệt đối không lưu SĐT đầy đủ.',
            path: 'maskedPhone',
          })
        } else {
          data.maskedPhone = rawMaskedPhone
        }

        if (typeof data.reason === 'string') {
          data.reason = redactPhonesInText(data.reason.trim())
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
        description: 'Tài khoản Quản trị viên đã thực hiện thao tác dữ liệu cá nhân.',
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
          'Tên hiển thị của Quản trị viên tại thời điểm thực hiện thao tác (lưu cố định).',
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
      name: 'action',
      type: 'select',
      label: 'Loại thao tác',
      required: true,
      index: true,
      options: [...PRIVACY_AUDIT_ACTION_OPTIONS],
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Hành động đã thực hiện: tra cứu, xuất JSON/CSV, ẩn danh hoặc xóa vĩnh viễn.',
      },
    },
    {
      name: 'maskedPhone',
      type: 'text',
      label: 'Số điện thoại (đã che)',
      required: true,
      index: true,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Số điện thoại dạng che (ví dụ: 09xx xxx 123); không lưu số đầy đủ.',
      },
    },
    {
      name: 'reason',
      type: 'textarea',
      label: 'Lý do thực hiện',
      required: true,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Lý do xử lý yêu cầu quyền dữ liệu cá nhân (tự động che nếu có SĐT).',
      },
    },
    {
      name: 'affectedRegistrations',
      type: 'number',
      label: 'Số phiếu đăng ký bị ảnh hưởng',
      required: true,
      defaultValue: 0,
      min: 0,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Số lượng phiếu đăng ký liên quan trong thao tác này.',
      },
    },
    {
      name: 'affectedActivities',
      type: 'number',
      label: 'Số nhật ký phiếu bị ảnh hưởng',
      required: true,
      defaultValue: 0,
      min: 0,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Số bản ghi nhật ký chăm sóc phiếu được tra cứu, che PII hoặc xóa.',
      },
    },
    {
      name: 'affectedPayments',
      type: 'number',
      label: 'Số khoản thu liên quan',
      required: true,
      defaultValue: 0,
      min: 0,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Số khoản thu học phí gắn với các phiếu liên quan (luôn giữ nguyên sổ sách).',
      },
    },
    {
      name: 'affectedStudentStories',
      type: 'number',
      label: 'Số câu chuyện học viên bị ảnh hưởng',
      required: true,
      defaultValue: 0,
      min: 0,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Số câu chuyện học viên liên quan được tra cứu hoặc chuyển về bản nháp.',
      },
    },
    {
      name: 'affectedTotal',
      type: 'number',
      label: 'Tổng số bản ghi bị ảnh hưởng',
      required: true,
      defaultValue: 0,
      min: 0,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Tổng số bản ghi (phiếu, nhật ký, khoản thu, câu chuyện) trong thao tác.',
      },
    },
    {
      name: 'affectedCodes',
      type: 'textarea',
      label: 'Mã phiếu liên quan',
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description:
          'Danh sách mã phiếu đăng ký liên quan (chỉ mã phiếu, không chứa thông tin cá nhân).',
      },
    },
  ],
}
