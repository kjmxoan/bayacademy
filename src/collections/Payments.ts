import { type CollectionConfig, Forbidden, ValidationError } from 'payload'

import { isAdminField, isAdminUser, nobodyField, paymentAccess } from '@/access'
import { ADMIN_GROUPS, hideUnlessConsultantOrAdmin } from '@/collections/admin-groups'
import { validatePaymentAmountVnd, validatePaymentCancellation } from '@/domain/registration'
import { extractRelationId } from '@/lib/seo'
import { type DateInput, toUtcIso } from '@/lib/time'

export const PAYMENT_METHOD_OPTIONS = [
  { label: 'Chuyển khoản ngân hàng', value: 'bank_transfer' },
  { label: 'Tiền mặt tại cơ sở', value: 'cash' },
]

export const PAYMENT_STATUS_OPTIONS = [
  { label: 'Đã ghi nhận', value: 'recorded' },
  { label: 'Đã hủy khoản thu', value: 'cancelled' },
]

function isDateInput(value: unknown): value is DateInput {
  return value instanceof Date || typeof value === 'string' || typeof value === 'number'
}

export const Payments: CollectionConfig = {
  slug: 'payments',
  labels: {
    singular: 'Khoản thu học phí',
    plural: 'Khoản thu học phí',
  },
  admin: {
    useAsTitle: 'bankRef',
    defaultColumns: ['registration', 'amountVnd', 'method', 'status', 'paidAt', 'recordedBy'],
    group: ADMIN_GROUPS.ENROLLMENT,
    hidden: hideUnlessConsultantOrAdmin,
    description:
      'Ghi nhận từng khoản thu học phí theo phiếu đăng ký. Không cho phép xóa; Quản trị viên chỉ có thể hủy kèm lý do.',
  },
  access: paymentAccess,
  hooks: {
    beforeValidate: [
      async ({ collection, data, operation, originalDoc, req }) => {
        if (!data) {
          return data
        }

        const errors: Array<{ message: string; path: string }> = []
        const originalRecord =
          originalDoc && typeof originalDoc === 'object'
            ? (originalDoc as Record<string, unknown>)
            : undefined

        if (operation === 'create') {
          if (req.user?.id !== undefined) {
            data.recordedBy = req.user.id
          }

          if (req.context?.allowInitialPaymentStatus !== true) {
            data.status = 'recorded'
          }

          // E5-06 / BR-REG-07: Consultants may only record payments on registrations assigned to themselves
          // (unassigned tickets must be claimed via "Nhận phiếu" first).
          if (req.user && !isAdminUser(req.user)) {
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
        }

        if (data.paidAt !== undefined && data.paidAt !== null && data.paidAt !== '') {
          if (!isDateInput(data.paidAt)) {
            errors.push({ message: 'Ngày giờ nhận tiền không hợp lệ.', path: 'paidAt' })
          } else {
            try {
              data.paidAt = toUtcIso(data.paidAt)
            } catch {
              errors.push({ message: 'Ngày giờ nhận tiền không hợp lệ.', path: 'paidAt' })
            }
          }
        }

        const effectiveStatus = data.status ?? originalRecord?.status ?? 'recorded'
        const effectiveReason =
          data.cancelReason !== undefined ? data.cancelReason : originalRecord?.cancelReason

        const cancellationCheck = validatePaymentCancellation({
          status: effectiveStatus,
          cancelReason: effectiveReason,
        })
        if (cancellationCheck !== true) {
          errors.push({
            message: cancellationCheck,
            path: 'cancelReason',
          })
        }

        if (effectiveStatus === 'cancelled') {
          const existingCancelledAt = data.cancelledAt ?? originalRecord?.cancelledAt
          if (!existingCancelledAt) {
            data.cancelledAt = toUtcIso(new Date())
          } else if (data.cancelledAt && isDateInput(data.cancelledAt)) {
            try {
              data.cancelledAt = toUtcIso(data.cancelledAt)
            } catch {
              errors.push({ message: 'Thời điểm hủy khoản thu không hợp lệ.', path: 'cancelledAt' })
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
        description: 'Phiếu đăng ký tương ứng với khoản thu học phí này.',
      },
    },
    {
      name: 'amountVnd',
      type: 'number',
      label: 'Số tiền thực thu (VNĐ)',
      required: true,
      min: 1,
      validate: validatePaymentAmountVnd,
      admin: {
        description: 'Số tiền nguyên dương tính bằng VNĐ (không nhập số thập phân).',
      },
    },
    {
      name: 'method',
      type: 'select',
      label: 'Phương thức thanh toán',
      required: true,
      defaultValue: 'bank_transfer',
      options: PAYMENT_METHOD_OPTIONS,
      admin: {
        description: 'Hình thức khách hàng nộp học phí (chuyển khoản ngân hàng hoặc tiền mặt).',
      },
    },
    {
      name: 'paidAt',
      type: 'date',
      label: 'Thời điểm nhận tiền',
      required: true,
      index: true,
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'dd/MM/yyyy HH:mm',
        },
        description: 'Ngày giờ tiền vào tài khoản hoặc thu tiền mặt theo giờ Việt Nam.',
      },
    },
    {
      name: 'bankRef',
      type: 'text',
      label: 'Mã giao dịch ngân hàng',
      admin: {
        description: 'Mã tham chiếu sao kê ngân hàng (tùy chọn, giúp đối soát nhanh).',
      },
    },
    {
      name: 'receiptImage',
      type: 'upload',
      relationTo: 'media',
      label: 'Ảnh chứng từ / Biên lai',
      admin: {
        description: 'Ảnh chụp màn hình chuyển khoản hoặc phiếu thu có chữ ký (tùy chọn).',
      },
    },
    {
      name: 'recordedBy',
      type: 'relationship',
      relationTo: 'users',
      label: 'Người ghi nhận',
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Tự động ghi nhận tài khoản đã nhập khoản thu này (không thể chỉnh sửa).',
      },
    },
    {
      name: 'note',
      type: 'textarea',
      label: 'Ghi chú khoản thu',
      admin: {
        description: 'Thông tin bổ sung (ví dụ: đặt cọc đợt 1, đóng phần còn lại).',
      },
    },
    {
      name: 'status',
      type: 'select',
      label: 'Trạng thái khoản thu',
      required: true,
      defaultValue: 'recorded',
      index: true,
      options: PAYMENT_STATUS_OPTIONS,
      access: {
        update: isAdminField,
      },
      admin: {
        description:
          'Khoản thu không thể xóa để bảo toàn sổ sách; chỉ Quản trị viên được chuyển sang Đã hủy kèm lý do.',
      },
    },
    {
      name: 'cancelledAt',
      type: 'date',
      label: 'Thời điểm hủy khoản thu',
      admin: {
        readOnly: true,
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'dd/MM/yyyy HH:mm',
        },
        description: 'Tự động điền khi Quản trị viên hủy khoản thu.',
      },
    },
    {
      name: 'cancelReason',
      type: 'textarea',
      label: 'Lý do hủy khoản thu',
      access: {
        update: isAdminField,
      },
      admin: {
        description: 'Bắt buộc nhập rõ nguyên nhân khi chuyển khoản thu sang trạng thái Đã hủy.',
      },
    },
  ],
}
