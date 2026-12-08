import { type CollectionConfig, ValidationError } from 'payload'

import { placementAccess } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'
import { extractRelationId } from '@/lib/seo'
import { type DateInput, toDate, toUtcIso } from '@/lib/time'

export const PLACEMENT_POLYMORPHIC_COLLECTIONS = [
  'courses',
  'classes',
  'posts',
  'projects',
  'student-stories',
  'services',
  'testimonials',
  'people',
  'pages',
] as const

function isDateInput(value: unknown): value is DateInput {
  return value instanceof Date || typeof value === 'string' || typeof value === 'number'
}

function validateOrderInteger(value: number | null | undefined): true | string {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return 'Thứ tự hiển thị phải là số nguyên.'
  }
  return true
}

export const PlacementItems: CollectionConfig = {
  slug: 'placement-items',
  labels: {
    singular: 'Mục hiển thị (Placement Item)',
    plural: 'Mục hiển thị (Placement Items)',
  },
  admin: {
    useAsTitle: 'note',
    defaultColumns: ['slot', 'content', 'order', 'enabled', 'startAt', 'endAt'],
    group: ADMIN_GROUPS.PLACEMENT,
    description:
      'Gắn nội dung vào một vị trí hiển thị kèm thứ tự và khung thời gian hẹn giờ (nhập giờ Việt Nam, lưu UTC theo BR-PLC-01).',
  },
  access: placementAccess,
  hooks: {
    beforeValidate: [
      async ({ collection, data, originalDoc, req }) => {
        if (!data) {
          return data
        }

        const originalRecord =
          originalDoc && typeof originalDoc === 'object'
            ? (originalDoc as Record<string, unknown>)
            : undefined

        // Normalize startAt / endAt to UTC ISO
        for (const fieldName of ['startAt', 'endAt'] as const) {
          const rawVal = data[fieldName]
          if (rawVal !== undefined && rawVal !== null && rawVal !== '') {
            if (!isDateInput(rawVal)) {
              throw new ValidationError({
                collection: collection.slug,
                errors: [
                  {
                    message: 'Thời điểm hiển thị không hợp lệ.',
                    path: fieldName,
                  },
                ],
                req,
              })
            }
            try {
              data[fieldName] = toUtcIso(rawVal)
            } catch {
              throw new ValidationError({
                collection: collection.slug,
                errors: [
                  {
                    message: 'Thời điểm hiển thị không hợp lệ.',
                    path: fieldName,
                  },
                ],
                req,
              })
            }
          }
        }

        const effectiveStartAt = data.startAt !== undefined ? data.startAt : originalRecord?.startAt
        const effectiveEndAt = data.endAt !== undefined ? data.endAt : originalRecord?.endAt

        if (
          effectiveStartAt &&
          effectiveEndAt &&
          isDateInput(effectiveStartAt) &&
          isDateInput(effectiveEndAt)
        ) {
          if (toDate(effectiveEndAt).getTime() <= toDate(effectiveStartAt).getTime()) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [
                {
                  message:
                    'PLACEMENT_INVALID_SCHEDULE: Thời điểm kết thúc (endAt) phải sau thời điểm bắt đầu (startAt).',
                  path: 'endAt',
                },
              ],
              req,
            })
          }
        }

        // Validate content relationTo against slot.allowedTypes
        const effectiveSlot = data.slot !== undefined ? data.slot : originalRecord?.slot
        const effectiveContent = data.content !== undefined ? data.content : originalRecord?.content
        const slotId = extractRelationId(effectiveSlot)
        const contentType =
          effectiveContent &&
          typeof effectiveContent === 'object' &&
          'relationTo' in effectiveContent
            ? (effectiveContent as { relationTo?: unknown }).relationTo
            : undefined

        if (slotId !== undefined && typeof contentType === 'string') {
          const slotDoc = await req.payload
            .findByID({
              collection: 'slots',
              id: slotId,
              depth: 0,
              overrideAccess: true,
              req,
            })
            .catch(() => null)

          if (slotDoc && Array.isArray(slotDoc.allowedTypes)) {
            const allowed: readonly string[] = slotDoc.allowedTypes
            if (!allowed.includes(contentType)) {
              throw new ValidationError({
                collection: collection.slug,
                errors: [
                  {
                    message: `PLACEMENT_DISALLOWED_TYPE: Vị trí "${slotDoc.label}" (${slotDoc.key}) không cho phép loại nội dung "${contentType}".`,
                    path: 'content',
                  },
                ],
                req,
              })
            }
          }
        }

        return data
      },
    ],
    afterChange: [createRevalidateAfterChangeHook('placement-items')],
    afterDelete: [createRevalidateAfterDeleteHook('placement-items')],
  },
  fields: [
    {
      name: 'slot',
      type: 'relationship',
      relationTo: 'slots',
      label: 'Vị trí hiển thị (Slot)',
      required: true,
      index: true,
      admin: {
        description: 'Chọn vị trí trên trang chủ hoặc trang khóa học muốn gắn nội dung này vào.',
      },
    },
    {
      name: 'content',
      type: 'relationship',
      relationTo: [...PLACEMENT_POLYMORPHIC_COLLECTIONS],
      label: 'Nội dung hiển thị',
      required: true,
      admin: {
        description:
          'Chọn 1 bản ghi gốc (khóa học, lớp học, dự án, câu chuyện, bài viết...). Một nội dung có thể xuất hiện ở nhiều vị trí khác nhau.',
      },
    },
    {
      name: 'order',
      type: 'number',
      label: 'Thứ tự ưu tiên',
      required: true,
      defaultValue: 0,
      validate: validateOrderInteger,
      admin: {
        description:
          'Số nhỏ hơn đứng trước; cùng thứ tự thì mục tạo mới hơn đứng trước (BR-PLC-02).',
      },
    },
    {
      name: 'enabled',
      type: 'checkbox',
      label: 'Đang bật hiển thị',
      required: true,
      defaultValue: true,
      index: true,
      admin: {
        description:
          'Tắt để tạm ẩn mục này khỏi vị trí hiển thị mà không cần xóa cấu hình thứ tự hay lịch hẹn giờ (BR-PLC-01, BR-PLC-05).',
      },
    },
    {
      name: 'startAt',
      type: 'date',
      label: 'Bắt đầu hiển thị (giờ VN)',
      index: true,
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'HH:mm dd/MM/yyyy',
        },
        description:
          'Để trống để hiển thị ngay. Nhập theo giờ Việt Nam (Asia/Ho_Chi_Minh), hệ thống tự chuẩn hóa và lưu UTC.',
      },
    },
    {
      name: 'endAt',
      type: 'date',
      label: 'Kết thúc hiển thị (giờ VN)',
      index: true,
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'HH:mm dd/MM/yyyy',
        },
        description:
          'Để trống để không tự hết hạn. Sau mốc này (giờ VN) mục tự động ngừng hiển thị (BR-PLC-01).',
      },
    },
    {
      name: 'note',
      type: 'textarea',
      label: 'Ghi chú nội bộ',
      admin: {
        description: 'Ghi chú cho đội biên tập về chiến dịch hoặc lý do ghim mục này (tùy chọn).',
      },
    },
  ],
}
