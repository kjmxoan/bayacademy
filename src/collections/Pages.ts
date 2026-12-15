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
    defaultColumns: ['title', '_status', 'updatedAt'],
    group: ADMIN_GROUPS.WEBSITE_CONTENT,
    description:
      'Quản lý các trang độc lập như Giới thiệu, Chính sách bảo mật, Điều khoản sử dụng.',
    preview: (doc) => buildAdminPreviewUrl('pages', doc),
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
      type: 'tabs',
      tabs: [
        {
          label: 'Thông tin chính',
          fields: [
            {
              name: 'title',
              type: 'text',
              label: 'Tiêu đề trang',
              required: true,
              admin: {
                description: 'Tiêu đề hiển thị ở đầu trang tĩnh và trên tab trình duyệt.',
              },
            },
            {
              name: 'summary',
              type: 'textarea',
              label: 'Mô tả ngắn',
              admin: {
                description: 'Mô tả tóm tắt nội dung trang và dùng làm mô tả SEO mặc định.',
              },
            },
          ],
        },
        {
          label: 'Nội dung chi tiết',
          fields: [
            {
              name: 'body',
              type: 'richText',
              label: 'Nội dung trang',
              admin: {
                description: 'Nội dung chi tiết hiển thị trên trang tĩnh.',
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
              name: 'pageAdvancedHint',
              title: 'Gắn hiển thị & trang pháp lý',
              description:
                'Trang tĩnh hiển thị tại địa chỉ /p/<đường-dẫn>/. Dùng khu "Hiển thị ở đâu" ở cột phải để gắn vào trang chủ hoặc chỉnh Menu điều hướng để gắn lên thanh đầu/chân trang.',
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
        description: 'Đường dẫn trang tĩnh (/p/...), tự tạo từ tiêu đề trang.',
      },
    },
    createPublishedSlugWarningField(),
    createAllowSlugChangeField({ sidebar: true }),
    createPlacementDrawerField(),
  ],
}
