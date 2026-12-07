import type { CollectionConfig } from 'payload'

import { contentAccess } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'

function validateOptionalHttpUrl(value: string | null | undefined): true | string {
  if (!value || value.trim() === '') {
    return true
  }
  try {
    const parsed = new URL(value.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'Liên kết video phải bắt đầu bằng http:// hoặc https://.'
    }
    return true
  } catch {
    return 'Liên kết video không hợp lệ.'
  }
}

function validateOptionalRating(value: number | null | undefined): true | string {
  if (value === null || value === undefined) {
    return true
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) {
    return 'Đánh giá sao phải là số nguyên từ 1 đến 5.'
  }
  return true
}

export const Testimonials: CollectionConfig = {
  slug: 'testimonials',
  labels: {
    singular: 'Cảm nhận học viên',
    plural: 'Cảm nhận học viên',
  },
  admin: {
    useAsTitle: 'authorName',
    defaultColumns: ['authorName', 'course', 'class', 'rating', '_status'],
    group: ADMIN_GROUPS.CONTENT,
    description:
      'Lời chia sẻ, đánh giá thực tế của học viên (chỉ hiển thị công khai khi đã xuất bản).',
  },
  versions: {
    drafts: true,
  },
  access: contentAccess,
  fields: [
    {
      name: 'quote',
      type: 'textarea',
      label: 'Nội dung cảm nhận',
      required: true,
      admin: {
        description: 'Trích dẫn lời chia sẻ của học viên về khóa học hoặc trải nghiệm bay.',
      },
    },
    {
      name: 'authorName',
      type: 'text',
      label: 'Tên người chia sẻ',
      required: true,
      admin: {
        description: 'Họ tên học viên hoặc khách hàng hiển thị dưới trích dẫn.',
      },
    },
    {
      name: 'author',
      type: 'relationship',
      relationTo: 'people',
      label: 'Hồ sơ nhân sự / Cựu học viên',
      admin: {
        description: 'Tùy chọn liên kết tới hồ sơ chi tiết trong Đội ngũ & Nhân sự.',
      },
    },
    {
      name: 'avatar',
      type: 'upload',
      relationTo: 'media',
      label: 'Ảnh đại diện người chia sẻ',
      admin: {
        description: 'Chọn từ Thư viện media (bắt buộc có mô tả alt tiếng Việt).',
      },
    },
    {
      name: 'course',
      type: 'relationship',
      relationTo: 'courses',
      label: 'Khóa học liên quan',
      admin: {
        description: 'Tùy chọn gắn với khóa học để hiển thị trên trang chi tiết khóa học.',
      },
    },
    {
      name: 'class',
      type: 'relationship',
      relationTo: 'classes',
      label: 'Lớp học liên quan',
      admin: {
        description: 'Tùy chọn gắn với đợt/lớp học cụ thể mà học viên đã tham gia.',
      },
    },
    {
      name: 'photo',
      type: 'upload',
      relationTo: 'media',
      label: 'Ảnh thực tế đính kèm',
      admin: {
        description: 'Ảnh học viên thực hành hoặc tốt nghiệp (tùy chọn, có alt tiếng Việt).',
      },
    },
    {
      name: 'videoUrl',
      type: 'text',
      label: 'Liên kết video cảm nhận',
      validate: validateOptionalHttpUrl,
      admin: {
        description: 'Đường dẫn YouTube/Facebook/TikTok hợp lệ (http:// hoặc https://, tùy chọn).',
      },
    },
    {
      name: 'rating',
      type: 'number',
      label: 'Đánh giá (1–5 sao)',
      min: 1,
      max: 5,
      validate: validateOptionalRating,
      admin: {
        description: 'Số nguyên từ 1 đến 5 sao (tùy chọn).',
      },
    },
  ],
}
