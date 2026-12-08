import type { CollectionConfig } from 'payload'

import { contentAccess } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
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
    defaultColumns: ['title', 'slug', 'priceNote', 'ctaType', '_status'],
    group: ADMIN_GROUPS.CONTENT,
    description:
      'Quản lý các dịch vụ của BAY Academy (xin giấy phép bay, cung cấp pilot, quay phim UAV...).',
    preview: (doc) => buildAdminPreviewUrl('services', doc),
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
      name: 'title',
      type: 'text',
      label: 'Tên dịch vụ',
      required: true,
      admin: {
        description: 'Tên gói dịch vụ hiển thị trên website.',
      },
    },
    {
      name: 'slug',
      type: 'text',
      label: 'Đường dẫn (Slug)',
      required: true,
      unique: true,
      index: true,
      admin: {
        description:
          'URL công khai /service/{slug}/. Tự sinh từ tên dịch vụ; khóa vĩnh viễn sau lần đầu xuất bản.',
      },
    },
    createSlugLockedField(),
    createAllowSlugChangeField(),
    {
      name: 'summary',
      type: 'textarea',
      label: 'Mô tả ngắn',
      admin: {
        description: 'Tóm tắt 1–2 câu hiển thị trên thẻ dịch vụ và làm mô tả SEO mặc định.',
      },
    },
    {
      name: 'body',
      type: 'richText',
      label: 'Nội dung chi tiết',
      admin: {
        description: 'Mô tả quy trình, phạm vi công việc và cam kết của dịch vụ.',
      },
    },
    {
      name: 'priceNote',
      type: 'text',
      label: 'Ghi chú chi phí',
      admin: {
        description: 'Ví dụ: "Từ 3.500.000 ₫ / hồ sơ" hoặc "Báo giá theo dự án".',
      },
    },
    {
      name: 'ctaType',
      type: 'select',
      label: 'Kiểu nút kêu gọi hành động (CTA)',
      required: true,
      defaultValue: 'contact',
      options: SERVICE_CTA_TYPE_OPTIONS,
      admin: {
        description: 'Chọn hành động chính cho khách hàng trên trang dịch vụ.',
      },
    },
    createTermsField(),
    createPlacementDrawerField(),
  ],
}
