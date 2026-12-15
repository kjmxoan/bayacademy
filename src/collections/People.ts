import type { CollectionConfig } from 'payload'

import { contentAccess } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import { createSlugRedirectAfterChangeHook } from '@/hooks/redirects'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'
import {
  createAllowSlugChangeField,
  createSlugBeforeValidateHook,
  createSlugLockedField,
} from '@/hooks/slug'

export const PERSON_KIND_OPTIONS = [
  { label: 'Giảng viên', value: 'instructor' },
  { label: 'Nhân sự', value: 'staff' },
  { label: 'Phi công', value: 'pilot' },
  { label: 'Chuyên gia', value: 'expert' },
  { label: 'Cựu học viên', value: 'alumni' },
]

export const People: CollectionConfig = {
  slug: 'people',
  labels: {
    singular: 'Thành viên đội ngũ',
    plural: 'Đội ngũ',
  },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'roleTitle', 'kind', '_status'],
    group: ADMIN_GROUPS.COURSES_CLASSES,
    description: 'Hồ sơ giảng viên, phi công, chuyên gia, nhân sự và cựu học viên tiêu biểu.',
  },
  versions: {
    drafts: true,
  },
  access: contentAccess,
  hooks: {
    beforeValidate: [
      createSlugBeforeValidateHook({
        sourceField: 'name',
        shouldLockSlug: (data) => data._status === 'published',
        urlCollection: 'people',
      }),
    ],
    afterChange: [
      createSlugRedirectAfterChangeHook('people'),
      createRevalidateAfterChangeHook('people'),
    ],
    afterDelete: [createRevalidateAfterDeleteHook('people')],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      label: 'Họ và tên',
      required: true,
      admin: {
        description: 'Họ và tên đầy đủ hiển thị trên trang đội ngũ và trang khóa học.',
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
          'Đường dẫn công khai trên website (/team/...). Tự tạo lần đầu; không nên sửa sau khi đã xuất bản.',
      },
    },
    createSlugLockedField(),
    createAllowSlugChangeField(),
    {
      name: 'roleTitle',
      type: 'text',
      label: 'Chức danh / Vai trò',
      admin: {
        description: 'Ví dụ: Giảng viên trưởng FPV, Phi công UAV thương mại.',
      },
    },
    {
      name: 'avatar',
      type: 'upload',
      relationTo: 'media',
      label: 'Ảnh đại diện',
      admin: {
        description: 'Ảnh chân dung chọn từ Thư viện media (bắt buộc có mô tả ảnh).',
      },
    },
    {
      name: 'bio',
      type: 'richText',
      label: 'Tiểu sử / Giới thiệu',
      admin: {
        description: 'Kinh nghiệm bay, chứng chỉ chuyên môn và thành tích nổi bật.',
      },
    },
    {
      name: 'kind',
      type: 'select',
      label: 'Phân loại nhân sự',
      hasMany: true,
      required: true,
      options: PERSON_KIND_OPTIONS,
      admin: {
        description: 'Có thể chọn nhiều vai trò (ví dụ vừa là Giảng viên vừa là Phi công).',
      },
    },
  ],
}
