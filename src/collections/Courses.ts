import type { CollectionConfig } from 'payload'

import { contentAccess, isAdminField } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import {
  createDocumentMetaSidebarField,
  createPublishedSlugWarningField,
  VIEW_ON_WEB_EDIT_COMPONENTS,
} from '@/fields/form-helpers'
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
import { isValidVnd } from '@/lib/money'
import { buildAdminPreviewUrl } from '@/lib/preview'

export const LEARNING_MODE_OPTIONS = [
  { label: 'Trực tiếp', value: 'offline' },
  { label: 'Trực tuyến', value: 'online' },
  { label: 'Kết hợp', value: 'hybrid' },
]

export const COURSE_LEVEL_OPTIONS = [
  { label: 'Cơ bản (Người mới)', value: 'beginner' },
  { label: 'Trung cấp', value: 'intermediate' },
  { label: 'Chuyên sâu', value: 'advanced' },
]

function validateOptionalVnd(value: number | null | undefined): true | string {
  if (value === null || value === undefined) {
    return true
  }
  if (!isValidVnd(value)) {
    return 'Học phí tham khảo phải là số nguyên VND không âm.'
  }
  return true
}

function validateOptionalPositiveInteger(value: number | null | undefined): true | string {
  if (value === null || value === undefined) {
    return true
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return 'Ngưỡng gom lớp phải là số nguyên dương lớn hơn hoặc bằng 1.'
  }
  return true
}

export const Courses: CollectionConfig = {
  slug: 'courses',
  labels: {
    singular: 'Khóa học',
    plural: 'Khóa học',
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'learningMode', 'referencePriceVnd', '_status', 'updatedAt'],
    group: ADMIN_GROUPS.COURSES_CLASSES,
    description: 'Danh mục khóa học đào tạo UAV, Flycam, FPV và Dù lượn của BAY Academy.',
    preview: (doc) => buildAdminPreviewUrl('courses', doc),
    components: {
      beforeListTable: ['./components/admin/CoursesEmptyGuide#CoursesEmptyGuide'],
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
        urlCollection: 'courses',
      }),
      createSeoFallbackBeforeValidateHook({
        titleField: 'title',
        descriptionField: 'summary',
        imageField: 'heroImage',
      }),
      createTermsBeforeValidateHook(),
    ],
    afterChange: [
      createTermsAfterChangeHook(),
      createSlugRedirectAfterChangeHook('courses'),
      createRevalidateAfterChangeHook('courses'),
    ],
    afterDelete: [createRevalidateAfterDeleteHook('courses')],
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
              label: 'Tên khóa học',
              required: true,
              admin: {
                description: 'Tên khóa học hiển thị trên thẻ khóa và đầu trang chi tiết.',
              },
            },
            createTermsField(),
            {
              name: 'summary',
              type: 'textarea',
              label: 'Mô tả ngắn',
              admin: {
                description: '1–2 câu hiển thị trên thẻ khóa học và làm mô tả SEO mặc định.',
              },
            },
            {
              name: 'heroImage',
              type: 'upload',
              relationTo: 'media',
              label: 'Ảnh bìa khóa học',
              admin: {
                description:
                  'Ảnh chính trên đầu trang khóa học và dùng làm ảnh chia sẻ SEO mặc định.',
              },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'referencePriceVnd',
                  type: 'number',
                  label: 'Học phí tham khảo (VNĐ)',
                  min: 0,
                  validate: validateOptionalVnd,
                  admin: {
                    width: '50%',
                    description: 'Nhập số tiền VNĐ; hiện khi chưa có lớp đang tuyển sinh.',
                  },
                },
                {
                  name: 'durationLabel',
                  type: 'text',
                  label: 'Thời lượng khóa học',
                  admin: {
                    width: '50%',
                    description: 'Ví dụ: 3 ngày thực chiến (24 giờ); hiện trên thẻ học phí.',
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'learningMode',
                  type: 'select',
                  label: 'Hình thức học',
                  options: LEARNING_MODE_OPTIONS,
                  admin: {
                    width: '50%',
                    description: 'Chọn Trực tiếp, Trực tuyến hoặc Kết hợp; hiện trên thẻ khóa.',
                  },
                },
                {
                  name: 'level',
                  type: 'select',
                  label: 'Trình độ',
                  options: COURSE_LEVEL_OPTIONS,
                  admin: {
                    width: '50%',
                    description: 'Trình độ mục tiêu, hiển thị trên thẻ học phí và bộ lọc.',
                  },
                },
              ],
            },
            {
              name: 'instructors',
              type: 'relationship',
              relationTo: 'people',
              hasMany: true,
              label: 'Giảng viên',
              admin: {
                description: 'Danh sách giảng viên chính hiển thị ở mục Giảng viên trang khóa.',
              },
            },
          ],
        },
        {
          label: 'Nội dung chi tiết',
          fields: [
            {
              name: 'intro',
              type: 'richText',
              label: 'Giới thiệu',
              admin: {
                description: 'Tổng quan điểm nổi bật và mục tiêu của khóa học.',
              },
            },
            {
              name: 'outcomes',
              type: 'richText',
              label: 'Đầu ra sau khóa học',
              admin: {
                description: 'Kỹ năng, chứng chỉ hoặc sản phẩm học viên đạt được sau khóa học.',
              },
            },
            {
              name: 'prerequisites',
              type: 'richText',
              label: 'Điều kiện đầu vào',
              admin: {
                description: 'Yêu cầu về độ tuổi, thiết bị hoặc kinh nghiệm bay trước đó.',
              },
            },
            {
              name: 'curriculum',
              type: 'richText',
              label: 'Nội dung chương trình',
              admin: {
                description: 'Lộ trình học theo từng buổi lý thuyết, mô phỏng và thực hành.',
              },
            },
            {
              name: 'audienceNote',
              type: 'richText',
              label: 'Đối tượng phù hợp',
              admin: {
                description: 'Nhóm học viên được khuyến nghị tham gia khóa học này.',
              },
            },
            {
              name: 'faq',
              type: 'array',
              label: 'Câu hỏi thường gặp',
              admin: {
                description: 'Các thắc mắc phổ biến hiển thị ở mục Hỏi đáp cuối trang khóa.',
              },
              fields: [
                {
                  name: 'question',
                  type: 'text',
                  label: 'Câu hỏi',
                  required: true,
                  admin: {
                    description: 'Câu hỏi học viên thường gặp, hiện ở mục Hỏi đáp cuối trang.',
                  },
                },
                {
                  name: 'answer',
                  type: 'textarea',
                  label: 'Trả lời',
                  required: true,
                  admin: {
                    description: 'Câu trả lời chi tiết hiện khi học viên mở câu hỏi trên web.',
                  },
                },
              ],
            },
            createVideosField(),
          ],
        },
        {
          label: 'Hiển thị & SEO',
          fields: [],
        },
        {
          label: 'Nâng cao',
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'acceptsWaitlist',
                  type: 'checkbox',
                  label: 'Cho phép đăng ký sớm / gom lớp chờ',
                  defaultValue: true,
                  required: true,
                  admin: {
                    width: '50%',
                    description: 'Bật để hiện form đăng ký sớm trên trang khóa khi chưa có lớp.',
                  },
                },
                {
                  name: 'waitlistThreshold',
                  type: 'number',
                  label: 'Ngưỡng gom lớp riêng',
                  min: 1,
                  validate: validateOptionalPositiveInteger,
                  access: {
                    create: isAdminField,
                    update: isAdminField,
                  },
                  admin: {
                    width: '50%',
                    description: 'Để trống để dùng ngưỡng mặc định trong Cài đặt hệ thống.',
                  },
                },
              ],
            },
            {
              name: 'availableLocations',
              type: 'relationship',
              relationTo: 'locations',
              hasMany: true,
              label: 'Địa điểm tổ chức (cho form chờ)',
              admin: {
                description: 'Các địa điểm dự kiến mở lớp để học viên chọn khi gửi form chờ.',
              },
            },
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
        description: 'Đường dẫn trang khóa học (/courses/...), tự tạo từ tên khóa.',
      },
    },
    createPublishedSlugWarningField(),
    createAllowSlugChangeField({ sidebar: true }),
    createPlacementDrawerField(),
  ],
}
