import type { CollectionConfig } from 'payload'

import { contentAccess } from '@/access'
import { createSlugBeforeValidateHook, createSlugLockedField } from '@/hooks/slug'

export const PERSON_KIND_OPTIONS = [
  { label: 'Giảng viên', value: 'instructor' },
  { label: 'Nhân sự', value: 'staff' },
  { label: 'Phi công / Pilot', value: 'pilot' },
  { label: 'Chuyên gia', value: 'expert' },
  { label: 'Cựu học viên', value: 'alumni' },
]

export const People: CollectionConfig = {
  slug: 'people',
  labels: {
    singular: 'Nhân sự',
    plural: 'Đội ngũ & Nhân sự',
  },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'roleTitle', 'kind', '_status'],
    group: 'Nội dung',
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
      }),
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      label: 'Họ và tên',
      required: true,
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
          'URL công khai /team/{slug}/. Tự sinh lần đầu; không được sửa sau khi đã xuất bản.',
      },
    },
    createSlugLockedField(),
    {
      name: 'roleTitle',
      type: 'text',
      label: 'Chức danh / Vai trò',
    },
    {
      name: 'avatar',
      type: 'upload',
      relationTo: 'media',
      label: 'Ảnh đại diện',
    },
    {
      name: 'bio',
      type: 'richText',
      label: 'Tiểu sử / Giới thiệu',
    },
    {
      name: 'kind',
      type: 'select',
      label: 'Phân loại nhân sự',
      hasMany: true,
      required: true,
      options: PERSON_KIND_OPTIONS,
    },
  ],
}
