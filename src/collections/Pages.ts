import type { CollectionConfig } from 'payload'

import { contentAccess } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import { createPlacementDrawerField } from '@/fields/placement-drawer'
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

export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: {
    singular: 'Trang tĩnh',
    plural: 'Trang tĩnh',
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', '_status', 'updatedAt'],
    group: ADMIN_GROUPS.CONTENT,
    description:
      'Quản lý các trang độc lập (Giới thiệu, Chính sách bảo mật, Điều khoản...) tại /p/{slug}/.',
    preview: (doc) => buildAdminPreviewUrl('pages', doc),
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
        urlCollection: 'pages',
      }),
      createSeoFallbackBeforeValidateHook({
        titleField: 'title',
        descriptionField: 'summary',
      }),
    ],
    afterChange: [
      createSlugRedirectAfterChangeHook('pages'),
      createRevalidateAfterChangeHook('pages'),
    ],
    afterDelete: [createRevalidateAfterDeleteHook('pages')],
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Tiêu đề trang',
      required: true,
      admin: {
        description: 'Tiêu đề chính hiển thị trên trang và làm tiêu đề SEO mặc định.',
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
          'URL công khai /p/{slug}/. Tự sinh từ tiêu đề; khóa vĩnh viễn sau lần đầu xuất bản.',
      },
    },
    createSlugLockedField(),
    createAllowSlugChangeField(),
    {
      name: 'summary',
      type: 'textarea',
      label: 'Mô tả ngắn',
      admin: {
        description: 'Mô tả tóm tắt nội dung trang và dùng làm mô tả SEO mặc định.',
      },
    },
    {
      name: 'body',
      type: 'richText',
      label: 'Nội dung trang',
      admin: {
        description: 'Nội dung chi tiết của trang tĩnh (các slot hiển thị động sẽ gắn thêm ở E3).',
      },
    },
    createPlacementDrawerField(),
  ],
}
