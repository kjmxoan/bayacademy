import type { CollectionConfig } from 'payload'

import { contentAccess, isAdminField } from '@/access'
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
      name: 'title',
      type: 'text',
      label: 'Tên khóa học',
      required: true,
      admin: {
        description: 'Tên khóa học hiển thị trên website và làm tiêu đề SEO mặc định.',
      },
    },
    {
      name: 'slug',
      type: 'text',
      label: 'Đường dẫn',
      required: true,
      unique: true,
      index: true,
      admin: {
        description:
          'Đường dẫn công khai trên website (/courses/...). Tự tạo lần đầu từ tên khóa học; không nên đổi sau khi đã xuất bản.',
      },
    },
    createSlugLockedField(),
    createAllowSlugChangeField(),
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
        description: 'Ảnh chính trên đầu trang khóa học và dùng làm ảnh chia sẻ SEO mặc định.',
      },
    },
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
        description: 'Kỹ năng, chứng chỉ hoặc sản phẩm học viên đạt được sau khi hoàn thành.',
      },
    },
    {
      name: 'prerequisites',
      type: 'richText',
      label: 'Điều kiện đầu vào',
      admin: {
        description:
          'Yêu cầu về độ tuổi, thiết bị, sức khỏe hoặc kinh nghiệm bay trước đó (nếu có).',
      },
    },
    {
      name: 'curriculum',
      type: 'richText',
      label: 'Nội dung chương trình',
      admin: {
        description: 'Lộ trình học theo từng buổi lý thuyết, mô phỏng và thực hành sân bay.',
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
      name: 'learningMode',
      type: 'select',
      label: 'Hình thức học',
      options: LEARNING_MODE_OPTIONS,
      admin: {
        description:
          'Chọn hình thức giảng dạy chính của khóa học (Trực tiếp, Trực tuyến hoặc Kết hợp).',
      },
    },
    {
      name: 'level',
      type: 'select',
      label: 'Trình độ',
      options: COURSE_LEVEL_OPTIONS,
      admin: {
        description:
          'Trình độ mục tiêu của khóa học, dùng hiển thị trên thẻ học phí và bộ lọc trang danh sách khóa.',
      },
    },
    {
      name: 'durationLabel',
      type: 'text',
      label: 'Thời lượng khóa học',
      admin: {
        description:
          'Ví dụ: 3 ngày thực chiến (24 giờ) hoặc 2 ngày cuối tuần. Để trống sẽ tự ước tính từ lịch lớp nếu có.',
      },
    },
    {
      name: 'instructors',
      type: 'relationship',
      relationTo: 'people',
      hasMany: true,
      label: 'Giảng viên',
      admin: {
        description: 'Danh sách giảng viên chính giảng dạy khóa học này.',
      },
    },
    {
      name: 'referencePriceVnd',
      type: 'number',
      label: 'Học phí tham khảo (VNĐ)',
      min: 0,
      validate: validateOptionalVnd,
      admin: {
        description:
          'Nhập số tiền VNĐ (ví dụ: 7500000). Dùng hiển thị khi chưa có lớp đang tuyển sinh.',
      },
    },
    {
      name: 'faq',
      type: 'array',
      label: 'Câu hỏi thường gặp',
      admin: {
        description: 'Các thắc mắc phổ biến của học viên về khóa học này.',
      },
      fields: [
        {
          name: 'question',
          type: 'text',
          label: 'Câu hỏi',
          required: true,
          admin: {
            description: 'Câu hỏi ngắn gọn thường gặp của học viên.',
          },
        },
        {
          name: 'answer',
          type: 'textarea',
          label: 'Trả lời',
          required: true,
          admin: {
            description: 'Câu trả lời rõ ràng, đầy đủ thông tin.',
          },
        },
      ],
    },
    {
      name: 'acceptsWaitlist',
      type: 'checkbox',
      label: 'Cho phép đăng ký sớm / gom lớp chờ',
      defaultValue: true,
      required: true,
      admin: {
        description: 'Bật để hiện form đăng ký sớm khi khóa chưa có lớp mở.',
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
        description:
          'Chỉ Quản trị viên được sửa. Để trống để dùng ngưỡng mặc định trong Cài đặt hệ thống.',
      },
    },
    {
      name: 'availableLocations',
      type: 'relationship',
      relationTo: 'locations',
      hasMany: true,
      label: 'Địa điểm tổ chức (cho form chờ)',
      admin: {
        description: 'Các địa điểm dự kiến mở lớp để học viên chọn khi gửi form đăng ký chờ.',
      },
    },
    createTermsField(),
    createVideosField(),
    createPlacementDrawerField(),
  ],
}
