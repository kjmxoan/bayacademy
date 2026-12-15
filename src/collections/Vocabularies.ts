import { APIError, type CollectionConfig, ValidationError } from 'payload'

import { taxonomyAccess } from '@/access'
import { ADMIN_GROUPS, hideUnlessEditorOrAdmin } from '@/collections/admin-groups'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'
import { isValidSlug, slugifyVi } from '@/lib/slug'

export const VOCABULARY_APPLIES_TO_OPTIONS = [
  { label: 'Khóa học', value: 'courses' },
  { label: 'Bài viết', value: 'posts' },
  { label: 'Dự án thực tế', value: 'projects' },
  { label: 'Dịch vụ', value: 'services' },
  { label: 'Sản phẩm BAY Store', value: 'products' },
]

export const Vocabularies: CollectionConfig = {
  slug: 'vocabularies',
  labels: {
    singular: 'Bộ phân loại',
    plural: 'Bộ phân loại',
  },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'appliesTo', 'hierarchical', 'multiple', 'visible'],
    group: ADMIN_GROUPS.ADVANCED,
    hidden: hideUnlessEditorOrAdmin,
    description:
      'Định nghĩa các bộ phân loại động (Lĩnh vực, Đối tượng, Loại dự án...) áp dụng cho nội dung.',
  },
  access: taxonomyAccess,
  hooks: {
    beforeValidate: [
      ({ collection, data, operation, originalDoc, req }) => {
        if (!data) {
          return data
        }

        const originalRecord =
          originalDoc && typeof originalDoc === 'object'
            ? (originalDoc as Record<string, unknown>)
            : undefined
        const currentKey = typeof originalRecord?.key === 'string' ? originalRecord.key : undefined
        const rawKey = typeof data.key === 'string' ? data.key.trim() : undefined

        let resolvedKey = rawKey
        if (!resolvedKey) {
          if (operation === 'update' && currentKey) {
            resolvedKey = currentKey
          } else if (typeof data.name === 'string' && data.name.trim().length > 0) {
            resolvedKey = slugifyVi(data.name)
          }
        }

        if (resolvedKey !== undefined) {
          if (!isValidSlug(resolvedKey)) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [
                {
                  message:
                    'Mã bộ phân loại (key) chỉ gồm chữ thường không dấu, chữ số và dấu gạch ngang (ví dụ: linh-vuc).',
                  path: 'key',
                },
              ],
              req,
            })
          }
          data.key = resolvedKey
        }

        return data
      },
    ],
    afterChange: [createRevalidateAfterChangeHook('vocabularies')],
    afterDelete: [createRevalidateAfterDeleteHook('vocabularies')],
    beforeDelete: [
      async ({ id, req }) => {
        const termCount = await req.payload.count({
          collection: 'terms',
          where: {
            vocabulary: {
              equals: id,
            },
          },
          overrideAccess: true,
          req,
        })

        if (termCount.totalDocs > 0) {
          throw new APIError(
            `Không thể xóa bộ phân loại vì còn ${termCount.totalDocs} mục phân loại bên trong. Hãy tắt "Hiển thị" để ẩn hoặc xóa các mục không dùng trước.`,
            400,
          )
        }
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      label: 'Tên bộ phân loại',
      required: true,
      admin: {
        description: 'Tên hiển thị của nhóm phân loại (ví dụ: Lĩnh vực, Đối tượng, Loại job).',
      },
    },
    {
      name: 'key',
      type: 'text',
      label: 'Mã bộ phân loại',
      required: true,
      unique: true,
      index: true,
      admin: {
        description:
          'Mã duy nhất dùng cho bộ lọc trên website (ví dụ: linh-vuc). Tự tạo từ tên nếu để trống.',
      },
    },
    {
      name: 'appliesTo',
      type: 'select',
      label: 'Áp dụng cho loại nội dung',
      hasMany: true,
      required: true,
      options: VOCABULARY_APPLIES_TO_OPTIONS,
      admin: {
        description: 'Chọn các loại nội dung được phép gắn mục phân loại từ bộ này.',
      },
    },
    {
      name: 'hierarchical',
      type: 'checkbox',
      label: 'Cho phép phân cấp cha – con',
      required: true,
      defaultValue: true,
      admin: {
        description:
          'Bật để tổ chức mục phân loại theo dạng cây cha – con (ví dụ: Chứng chỉ UAV → Hạng A, Hạng B).',
      },
    },
    {
      name: 'multiple',
      type: 'checkbox',
      label: 'Cho phép chọn nhiều mục',
      required: true,
      defaultValue: true,
      admin: {
        description: 'Tắt nếu mỗi nội dung chỉ được chọn tối đa 1 mục thuộc bộ phân loại này.',
      },
    },
    {
      name: 'visible',
      type: 'checkbox',
      label: 'Hiển thị công khai',
      required: true,
      defaultValue: true,
      admin: {
        description: 'Tắt để ẩn bộ phân loại khỏi bộ lọc công khai mà không làm mất dữ liệu cũ.',
      },
    },
  ],
}
