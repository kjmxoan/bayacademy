import { type CollectionConfig, ValidationError } from 'payload'

import { contentAccess } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import { createPlacementDrawerField } from '@/fields/placement-drawer'
import {
  createTermsAfterChangeHook,
  createTermsBeforeValidateHook,
  createTermsField,
} from '@/fields/terms'
import { createVideosField } from '@/fields/videos'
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
import { type DateInput, toUtcIso } from '@/lib/time'

function isDateInput(value: unknown): value is DateInput {
  return value instanceof Date || typeof value === 'string' || typeof value === 'number'
}

export const Posts: CollectionConfig = {
  slug: 'posts',
  labels: {
    singular: 'Bài viết',
    plural: 'Bài viết',
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'author', 'publishedAt', '_status'],
    group: ADMIN_GROUPS.CONTENT,
    description: 'Quản lý bài viết blog, kiến thức bay UAV và tin tức của BAY Academy.',
    preview: (doc) => buildAdminPreviewUrl('posts', doc),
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
        urlCollection: 'posts',
      }),
      createSeoFallbackBeforeValidateHook({
        titleField: 'title',
        descriptionField: 'excerpt',
        imageField: 'cover',
      }),
      ({ collection, data, originalDoc, req }) => {
        if (!data) {
          return data
        }

        const originalRecord =
          originalDoc && typeof originalDoc === 'object'
            ? (originalDoc as Record<string, unknown>)
            : undefined

        if (
          data.publishedAt !== undefined &&
          data.publishedAt !== null &&
          data.publishedAt !== ''
        ) {
          if (!isDateInput(data.publishedAt)) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [{ message: 'Thời điểm xuất bản không hợp lệ.', path: 'publishedAt' }],
              req,
            })
          }
          try {
            data.publishedAt = toUtcIso(data.publishedAt)
          } catch {
            throw new ValidationError({
              collection: collection.slug,
              errors: [{ message: 'Thời điểm xuất bản không hợp lệ.', path: 'publishedAt' }],
              req,
            })
          }
        } else if (
          data._status === 'published' &&
          !originalRecord?.publishedAt &&
          (data.publishedAt === undefined || data.publishedAt === null || data.publishedAt === '')
        ) {
          data.publishedAt = toUtcIso(new Date())
        }

        return data
      },
      createTermsBeforeValidateHook(),
    ],
    afterChange: [
      createTermsAfterChangeHook(),
      createSlugRedirectAfterChangeHook('posts'),
      createRevalidateAfterChangeHook('posts'),
    ],
    afterDelete: [createRevalidateAfterDeleteHook('posts')],
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Tiêu đề bài viết',
      required: true,
      admin: {
        description: 'Tiêu đề chính của bài viết hiển thị trên trang blog và thẻ bài viết.',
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
          'URL công khai /blog/{slug}/. Tự sinh từ tiêu đề; khóa vĩnh viễn sau lần đầu xuất bản.',
      },
    },
    createSlugLockedField(),
    createAllowSlugChangeField(),
    {
      name: 'excerpt',
      type: 'textarea',
      label: 'Tóm tắt ngắn',
      admin: {
        description:
          'Đoạn mô tả 1–2 câu hiển thị trên danh sách bài viết và làm mô tả SEO mặc định.',
      },
    },
    {
      name: 'cover',
      type: 'upload',
      relationTo: 'media',
      label: 'Ảnh bìa bài viết',
      admin: {
        description: 'Ảnh đại diện bài viết và dùng làm ảnh chia sẻ SEO mặc định.',
      },
    },
    {
      name: 'body',
      type: 'richText',
      label: 'Nội dung bài viết',
      admin: {
        description: 'Nội dung chi tiết của bài viết.',
      },
    },
    createVideosField(),
    {
      name: 'author',
      type: 'relationship',
      relationTo: 'people',
      label: 'Tác giả',
      admin: {
        description: 'Chọn tác giả từ danh sách Đội ngũ & Nhân sự.',
      },
    },
    createTermsField(),
    {
      name: 'publishedAt',
      type: 'date',
      label: 'Thời điểm xuất bản',
      index: true,
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'HH:mm dd/MM/yyyy',
        },
        description: 'Lưu theo chuẩn UTC. Tự động điền thời điểm xuất bản lần đầu nếu để trống.',
      },
    },
    createPlacementDrawerField(),
  ],
}
