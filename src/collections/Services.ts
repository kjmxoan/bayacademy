import type { CollectionConfig } from 'payload'

import { contentAccess } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import {
  createDocumentMetaSidebarField,
  createPublishedSlugWarningField,
  createTabHintField,
  VIEW_ON_WEB_EDIT_COMPONENTS,
} from '@/fields/form-helpers'
import { createPlacementDrawerField } from '@/fields/placement-drawer'
import {
  createTermsAfterChangeHook,
  createTermsBeforeValidateHook,
  createTermsField,
} from '@/fields/terms'
import { createSlugRedirectAfterChangeHook } from '@/hooks/redirects'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'
import { createSeoFallbackBeforeValidateHook } from '@/hooks/seo'
import {
  createAllowSlugChangeField,
  createSlugBeforeValidateHook,
  createSlugLockedField,
} from '@/hooks/slug'
import { buildAdminPreviewUrl } from '@/lib/preview'

export const SERVICE_CTA_TYPE_OPTIONS = [
  { label: 'Liên hệ trực tiếp (Zalo / Hotline)', value: 'contact' },
  { label: 'Gửi biểu mẫu tư vấn', value: 'form' },
]

export const Services: CollectionConfig = {
  slug: 'services',
  labels: {
    singular: 'Dịch vụ',
    plural: 'Dịch vụ',
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'priceNote', 'ctaType', '_status'],
    group: ADMIN_GROUPS.WEBSITE_CONTENT,
    description:
      'Quản lý các dịch vụ của BAY Academy (xin giấy phép bay, cung cấp phi công, quay phim UAV...).',
    preview: (doc) => buildAdminPreviewUrl('services', doc),
    components: {
      edit: VIEW_ON_WEB_EDIT_COMPONENTS,
    },
  },
  versions: {
    drafts: true,
  },
  access: contentAccess,
  hooks: {
    beforeValidate: [
      createSlugBeforeValidateHook({
        sourceField: 'title',
        shouldLockSlug: (data) => data._status === 'published',
        urlCollection: 'services',
      }),
      createSeoFallbackBeforeValidateHook({
        titleField: 'title',
        descriptionField: 'summary',
      }),
      createTermsBeforeValidateHook(),
    ],
    afterChange: [
      createTermsAfterChangeHook(),
      createSlugRedirectAfterChangeHook('services'),
      createRevalidateAfterChangeHook('services'),
    ],
    afterDelete: [createRevalidateAfterDeleteHook('services')],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Thông tin chính',
          fields: [
            {
              name: 'title',
              type: 'text',
              label: 'Tên dịch vụ',
              required: true,
              admin: {
                description: 'Tên dịch vụ hiển thị trên danh sách và đầu trang dịch vụ.',
              },
            },
            createTermsField(),
            {
              name: 'summary',
              type: 'textarea',
              label: 'Mô tả ngắn',
              admin: {
                description: 'Tóm tắt 1–2 câu hiển thị trên thẻ dịch vụ và làm mô tả SEO mặc định.',
              },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'priceNote',
                  type: 'text',
                  label: 'Ghi chú chi phí',
                  admin: {
                    width: '50%',
                    description: 'Ví dụ: "Từ 3.500.000 ₫ / hồ sơ" hoặc "Báo giá theo dự án".',
                  },
                },
                {
                  name: 'ctaType',
                  type: 'select',
                  label: 'Kiểu nút hành động chính',
                  required: true,
                  defaultValue: 'contact',
                  options: SERVICE_CTA_TYPE_OPTIONS,
                  admin: {
                    width: '50%',
                    description: 'Chọn kiểu nút liên hệ hiển thị cuối trang dịch vụ.',
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Nội dung chi tiết',
          fields: [
            {
              name: 'body',
              type: 'richText',
              label: 'Nội dung chi tiết',
              admin: {
                description: 'Mô tả quy trình, phạm vi công việc và cam kết của dịch vụ.',
              },
            },
          ],
        },
        {
          label: 'Hiển thị & SEO',
          fields: [],
        },
        {
          label: 'Nâng cao',
          fields: [
            createTabHintField({
              name: 'serviceAdvancedHint',
              title: 'Gắn hiển thị & quản lý đường dẫn',
              description:
                'Dùng khu "Hiển thị ở đâu" ở cột bên phải để đưa dịch vụ lên trang chủ. Đường dẫn được khóa sau khi xuất bản để bảo toàn liên kết đã chia sẻ.',
            }),
            createSlugLockedField(),
          ],
        },
      ],
    },
    createDocumentMetaSidebarField(),
    {
      name: 'slug',
      type: 'text',
      label: 'Đường dẫn',
      required: true,
      unique: true,
      index: true,
      admin: {
        position: 'sidebar',
        description: 'Đường dẫn trang dịch vụ (/service/...), tự tạo từ tên dịch vụ.',
      },
    },
    createPublishedSlugWarningField(),
    createAllowSlugChangeField({ sidebar: true }),
    createPlacementDrawerField(),
  ],
}
