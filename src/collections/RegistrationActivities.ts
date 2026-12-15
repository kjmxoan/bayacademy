import { type CollectionConfig, Forbidden, ValidationError } from 'payload'

import { isAdminUser, nobodyField, registrationActivityAccess } from '@/access'
import { ADMIN_GROUPS, hideUnlessAdmin } from '@/collections/admin-groups'
import { REGISTRATION_STATUS_OPTIONS } from '@/collections/Registrations'
import { extractRelationId } from '@/lib/seo'
import { type DateInput, toUtcIso } from '@/lib/time'

export const ACTIVITY_KIND_OPTIONS = [
  { label: 'Chuyển trạng thái phiếu', value: 'status_change' },
  { label: 'Cuộc gọi tư vấn', value: 'call' },
  { label: 'Ghi chú chăm sóc', value: 'note' },
  { label: 'Khách gửi lại biểu mẫu', value: 'resubmit' },
  { label: 'Phân công phụ trách', value: 'assign' },
  { label: 'Ghi nhận thanh toán', value: 'payment' },
]

function isDateInput(value: unknown): value is DateInput {
  return value instanceof Date || typeof value === 'string' || typeof value === 'number'
}

export const RegistrationActivities: CollectionConfig = {
  slug: 'registration-activities',
  labels: {
    singular: 'Nhật ký phiếu đăng ký',
    plural: 'Nhật ký phiếu đăng ký',
  },
  admin: {
    useAsTitle: 'kind',
    defaultColumns: ['registration', 'kind', 'fromStatus', 'toStatus', 'actor', 'at'],
    group: ADMIN_GROUPS.ADVANCED,
    hidden: hideUnlessAdmin,
    description:
      'Lịch sử mọi thao tác trên phiếu đăng ký (chỉ thêm mới, không cho phép sửa hoặc xóa để bảo toàn dấu vết).',
  },
  access: registrationActivityAccess,
  hooks: {
    beforeValidate: [
      async ({ collection, data, operation, req }) => {
        if (!data || operation !== 'create') {
          return data
        }

        const errors: Array<{ message: string; path: string }> = []

        const isSystemActivity = req.context?.systemActivity === true

        if (isSystemActivity) {
          if (data.at === undefined || data.at === null || data.at === '') {
            data.at = toUtcIso(new Date())
          } else if (!isDateInput(data.at)) {
            errors.push({ message: 'Thời điểm hoạt động không hợp lệ.', path: 'at' })
          } else {
            try {
              data.at = toUtcIso(data.at)
            } catch {
              errors.push({ message: 'Thời điểm hoạt động không hợp lệ.', path: 'at' })
            }
          }
        } else {
          data.actor = req.user?.id ?? null
          data.at = toUtcIso(new Date())
        }

        if (typeof data.note === 'string') {
          data.note = data.note.trim()
        }

        // E5-06 / BR-REG-07: Consultants may only append activities to registrations assigned to themselves
        // (unassigned tickets must be claimed via "Nhận phiếu" first). System activities are unaffected.
        if (!isSystemActivity && req.user && !isAdminUser(req.user)) {
          const registrationId = extractRelationId(data.registration)
          if (registrationId !== undefined) {
            const targetReg = await req.payload
              .findByID({
                collection: 'registrations',
                id: registrationId,
                depth: 0,
                overrideAccess: true,
                req,
              })
              .catch(() => null)
            if (!targetReg) {
              errors.push({
                message: 'Không tìm thấy phiếu đăng ký tương ứng.',
                path: 'registration',
              })
            } else {
              const assigneeId = extractRelationId(targetReg.assignedTo)
              if (assigneeId === undefined || String(assigneeId) !== String(req.user.id)) {
                throw new Forbidden(req.t)
              }
            }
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
      name: 'registration',
      type: 'relationship',
      relationTo: 'registrations',
      label: 'Phiếu đăng ký',
      required: true,
      index: true,
      admin: {
        description: 'Phiếu đăng ký gắn với bản ghi nhật ký hoạt động này.',
      },
    },
    {
      name: 'actor',
      type: 'relationship',
      relationTo: 'users',
      label: 'Người thực hiện',
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description:
          'Tự động ghi nhận tài khoản đang đăng nhập (chỉ để trống hoặc ghi khác qua ngữ cảnh hệ thống).',
      },
    },
    {
      name: 'kind',
      type: 'select',
      label: 'Loại hoạt động',
      required: true,
      defaultValue: 'note',
      options: ACTIVITY_KIND_OPTIONS,
      admin: {
        description: 'Phân loại sự kiện được ghi nhận trong lịch sử chăm sóc phiếu.',
      },
    },
    {
      name: 'fromStatus',
      type: 'select',
      label: 'Trạng thái trước khi đổi',
      options: REGISTRATION_STATUS_OPTIONS,
      admin: {
        description: 'Trạng thái cũ của phiếu (áp dụng với sự kiện chuyển trạng thái).',
      },
    },
    {
      name: 'toStatus',
      type: 'select',
      label: 'Trạng thái sau khi đổi',
      index: true,
      options: REGISTRATION_STATUS_OPTIONS,
      admin: {
        description: 'Trạng thái mới của phiếu (áp dụng với sự kiện chuyển trạng thái).',
      },
    },
    {
      name: 'note',
      type: 'textarea',
      label: 'Nội dung hoạt động / Lý do',
      required: true,
      admin: {
        description: 'Chi tiết cuộc gọi, ghi chú chăm sóc hoặc lý do chuyển trạng thái.',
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
        description:
          'Hệ thống luôn tự ghi thời điểm hiện tại theo giờ Việt Nam khi nhân sự thêm nhật ký.',
      },
    },
  ],
}
