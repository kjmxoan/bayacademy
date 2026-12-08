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
import { type DateInput, toUtcIso } from '@/lib/time'

function isDateInput(value: unknown): value is DateInput {
  return value instanceof Date || typeof value === 'string' || typeof value === 'number'
}

export const Projects: CollectionConfig = {
  slug: 'projects',
  labels: {
    singular: 'Dự án thực tế',
    plural: 'Dự án thực tế',
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'clientName', 'projectDate', '_status'],
    group: ADMIN_GROUPS.CONTENT,
    description:
      'Lưu trữ video và hình ảnh các dự án bay thực tế BAY đã triển khai (cinematic, sự kiện, khảo sát, nông nghiệp...).',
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
        urlCollection: 'projects',
      }),
      createSeoFallbackBeforeValidateHook({
        titleField: 'title',
        descriptionField: 'summary',
        imageField: 'cover',
      }),
      ({ collection, data, req }) => {
        if (!data) {
          return data
        }
        if (
          data.projectDate !== undefined &&
          data.projectDate !== null &&
          data.projectDate !== ''
        ) {
          if (!isDateInput(data.projectDate)) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [{ message: 'Ngày thực hiện dự án không hợp lệ.', path: 'projectDate' }],
              req,
            })
          }
          try {
            data.projectDate = toUtcIso(data.projectDate)
          } catch {
            throw new ValidationError({
              collection: collection.slug,
              errors: [{ message: 'Ngày thực hiện dự án không hợp lệ.', path: 'projectDate' }],
              req,
            })
          }
        }
        return data
      },
      createTermsBeforeValidateHook(),
    ],
    afterChange: [
      createTermsAfterChangeHook(),
      createSlugRedirectAfterChangeHook('projects'),
      createRevalidateAfterChangeHook('projects'),
    ],
    afterDelete: [createRevalidateAfterDeleteHook('projects')],
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Tên dự án',
      required: true,
      admin: {
        description: 'Tiêu đề dự án thực tế hiển thị trên trang chủ, danh sách dự án và SEO.',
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
          'URL công khai /projects/{slug}/. Tự sinh từ tên dự án; khóa vĩnh viễn sau lần đầu xuất bản.',
      },
    },
    createSlugLockedField(),
    createAllowSlugChangeField(),
    {
      name: 'summary',
      type: 'textarea',
      label: 'Mô tả ngắn',
      admin: {
        description: 'Tóm tắt 1–2 câu hiển thị trên thẻ dự án và dùng làm mô tả SEO mặc định.',
      },
    },
    {
      name: 'clientName',
      type: 'text',
      label: 'Khách hàng / Đối tác',
      admin: {
        description: 'Tên doanh nghiệp hoặc đơn vị phối hợp thực hiện dự án (tùy chọn).',
      },
    },
    {
      name: 'projectDate',
      type: 'date',
      label: 'Thời gian thực hiện',
      index: true,
      admin: {
        date: {
          pickerAppearance: 'dayOnly',
          displayFormat: 'dd/MM/yyyy',
        },
        description: 'Ngày triển khai dự án (lưu UTC, hiển thị theo giờ Việt Nam).',
      },
    },
    {
      name: 'cover',
      type: 'upload',
      relationTo: 'media',
      label: 'Ảnh bìa dự án',
      required: true,
      admin: {
        description:
          'Ảnh chính hiển thị trên thẻ dự án và làm ảnh chia sẻ SEO mặc định (bắt buộc có alt tiếng Việt).',
      },
    },
    createVideosField(),
    {
      name: 'gallery',
      type: 'array',
      label: 'Bộ ảnh thực tế',
      admin: {
        description: 'Các hình ảnh hậu trường và thành phẩm của dự án.',
      },
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
          label: 'Hình ảnh',
          required: true,
          admin: {
            description: 'Chọn từ Thư viện media (bắt buộc có mô tả alt tiếng Việt).',
          },
        },
        {
          name: 'caption',
          type: 'text',
          label: 'Chú thích ảnh',
          admin: {
            description: 'Mô tả ngắn cho bức ảnh (tùy chọn).',
          },
        },
      ],
    },
    {
      name: 'body',
      type: 'richText',
      label: 'Nội dung chi tiết dự án',
      admin: {
        description: 'Bối cảnh triển khai, thiết bị bay sử dụng, thách thức và kết quả đạt được.',
      },
    },
    createTermsField(),
    {
      name: 'relatedCourses',
      type: 'relationship',
      relationTo: 'courses',
      hasMany: true,
      label: 'Khóa học liên quan',
      admin: {
        description: 'Gắn các khóa học đào tạo kỹ năng để thực hiện dạng dự án này.',
      },
    },
    {
      name: 'crew',
      type: 'relationship',
      relationTo: 'people',
      hasMany: true,
      label: 'Phi công / Ekip thực hiện',
      admin: {
        description: 'Chọn phi công và thành viên tham gia thực hiện dự án.',
      },
    },
    createPlacementDrawerField(),
  ],
}
