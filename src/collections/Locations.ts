import type { CollectionConfig } from 'payload'

import { locationAccess } from '@/access'
import { createSlugBeforeValidateHook, createSlugLockedField } from '@/hooks/slug'

function validateOptionalHttpUrl(value: string | null | undefined): true | string {
  if (!value || value.trim() === '') {
    return true
  }
  try {
    const parsed = new URL(value.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'Liên kết bản đồ phải bắt đầu bằng http:// hoặc https://.'
    }
    return true
  } catch {
    return 'Liên kết bản đồ không hợp lệ.'
  }
}

export const Locations: CollectionConfig = {
  slug: 'locations',
  labels: {
    singular: 'Địa điểm',
    plural: 'Địa điểm',
  },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'city', 'slug', 'active'],
    group: 'Nội dung',
  },
  access: locationAccess,
  hooks: {
    beforeValidate: [
      createSlugBeforeValidateHook({
        sourceField: 'name',
        shouldLockSlug: (data) => data.active === true,
      }),
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      label: 'Tên địa điểm',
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
          'Tự động sinh từ tên khi tạo mới. Không thể thay đổi sau khi địa điểm đang hoạt động.',
      },
    },
    createSlugLockedField(),
    {
      name: 'city',
      type: 'text',
      label: 'Tỉnh / Thành phố',
      required: true,
    },
    {
      name: 'address',
      type: 'textarea',
      label: 'Địa chỉ chi tiết',
    },
    {
      name: 'mapUrl',
      type: 'text',
      label: 'Liên kết bản đồ (Google Maps)',
      validate: validateOptionalHttpUrl,
    },
    {
      name: 'active',
      type: 'checkbox',
      label: 'Đang hoạt động',
      required: true,
      defaultValue: true,
      admin: {
        description: 'Tắt để ẩn địa điểm khỏi website công khai mà không ảnh hưởng dữ liệu cũ.',
      },
    },
  ],
}
