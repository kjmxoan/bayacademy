import type { CollectionConfig } from 'payload'

import { locationAccess } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import { createDocumentMetaSidebarField } from '@/fields/form-helpers'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'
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
    defaultColumns: ['name', 'city', 'active', 'updatedAt'],
    group: ADMIN_GROUPS.COURSES_CLASSES,
    description: 'Quản lý các cơ sở, sân bay thực hành và địa điểm tổ chức lớp học.',
  },
  access: locationAccess,
  hooks: {
    beforeValidate: [
      createSlugBeforeValidateHook({
        sourceField: 'name',
        shouldLockSlug: (data) => data.active === true,
      }),
    ],
    afterChange: [createRevalidateAfterChangeHook('locations')],
    afterDelete: [createRevalidateAfterDeleteHook('locations')],
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'name',
          type: 'text',
          label: 'Tên địa điểm',
          required: true,
          admin: {
            width: '50%',
            description: 'Tên cơ sở hoặc sân bay, hiển thị trên thẻ lớp học.',
          },
        },
        {
          name: 'city',
          type: 'text',
          label: 'Tỉnh / Thành phố',
          required: true,
          admin: {
            width: '50%',
            description: 'Tỉnh hoặc thành phố hiển thị ở bộ lọc danh sách khóa.',
          },
        },
      ],
    },
    {
      name: 'address',
      type: 'textarea',
      label: 'Địa chỉ chi tiết',
      admin: {
        description: 'Địa chỉ cụ thể gửi cho học viên trước ngày khai giảng.',
      },
    },
    {
      name: 'mapUrl',
      type: 'text',
      label: 'Liên kết bản đồ (Google Maps)',
      validate: validateOptionalHttpUrl,
      admin: {
        description:
          'Đường dẫn Google Maps (http:// hoặc https://) giúp học viên tra cứu chỉ đường.',
      },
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
        description: 'Mã đường dẫn địa điểm, tự tạo từ tên khi tạo mới.',
      },
    },
    createSlugLockedField(),
    {
      name: 'active',
      type: 'checkbox',
      label: 'Đang hoạt động',
      required: true,
      defaultValue: true,
      admin: {
        position: 'sidebar',
        description: 'Tắt để ẩn địa điểm khỏi website mà không mất dữ liệu cũ.',
      },
    },
  ],
}
