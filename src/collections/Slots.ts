import { type CollectionConfig, ValidationError } from 'payload'

import { placementAccess } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'

export const SLOT_CONTENT_TYPE_OPTIONS = [
  { label: 'Khóa học', value: 'courses' },
  { label: 'Lớp học', value: 'classes' },
  { label: 'Bài viết', value: 'posts' },
  { label: 'Dự án thực tế', value: 'projects' },
  { label: 'Câu chuyện học viên', value: 'student-stories' },
  { label: 'Dịch vụ', value: 'services' },
  { label: 'Cảm nhận học viên', value: 'testimonials' },
  { label: 'Đội ngũ & Nhân sự', value: 'people' },
  { label: 'Trang tĩnh', value: 'pages' },
  { label: 'Sản phẩm BAY Store (GĐ2)', value: 'products' },
]

export const SLOT_MODE_OPTIONS = [
  { label: 'Thủ công (Manual)', value: 'manual' },
  { label: 'Tự động (Auto)', value: 'auto' },
  { label: 'Kết hợp — Thủ công trước, tự động bù (Mixed)', value: 'mixed' },
]

export const SLOT_EMPTY_BEHAVIOR_OPTIONS = [
  { label: 'Tự ẩn khối khi không có nội dung hợp lệ', value: 'hide' },
]

export const SLOT_AUTO_STATUS_FILTER_OPTIONS = [
  { label: 'Nội dung đã xuất bản', value: 'published' },
  { label: 'Lớp sắp khai giảng (còn chỗ / sắp đủ / đầy)', value: 'upcoming_classes' },
  { label: 'Nội dung có video nổi bật', value: 'featured_video' },
]

export const SLOT_AUTO_SORT_OPTIONS = [
  { label: 'Mới nhất trước', value: 'newest' },
  { label: 'Ngày khai giảng gần nhất trước', value: 'startDateAsc' },
  { label: 'Theo tên A → Z', value: 'titleAsc' },
]

const SLOT_KEY_REGEX = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/

function validatePositiveLimit(value: number | null | undefined): true | string {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return 'Giới hạn số mục phải là số nguyên dương lớn hơn hoặc bằng 1.'
  }
  return true
}

export const Slots: CollectionConfig = {
  slug: 'slots',
  labels: {
    singular: 'Vị trí hiển thị (Slot)',
    plural: 'Vị trí hiển thị (Slots)',
  },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['key', 'label', 'mode', 'limit', 'enabled'],
    group: ADMIN_GROUPS.PLACEMENT,
    description:
      'Quản lý các vị trí hiển thị động trên trang chủ và trang khóa học (BR-PLC-01 → BR-PLC-05).',
  },
  access: placementAccess,
  hooks: {
    beforeValidate: [
      ({ collection, data, req }) => {
        if (!data) {
          return data
        }
        if (typeof data.key === 'string') {
          const normalized = data.key.trim().toLowerCase()
          if (!SLOT_KEY_REGEX.test(normalized)) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [
                {
                  message:
                    'Mã vị trí (key) chỉ gồm chữ thường, chữ số và dấu chấm/gạch dưới/gạch ngang (ví dụ: home.hot_trend).',
                  path: 'key',
                },
              ],
              req,
            })
          }
          data.key = normalized
        }
        return data
      },
    ],
    afterChange: [createRevalidateAfterChangeHook('slots')],
    afterDelete: [createRevalidateAfterDeleteHook('slots')],
  },
  fields: [
    {
      name: 'key',
      type: 'text',
      label: 'Mã vị trí (Key)',
      required: true,
      unique: true,
      index: true,
      admin: {
        description:
          'Mã định danh duy nhất dùng để gắn với khối giao diện (ví dụ: home.hot_trend, course.stories).',
      },
    },
    {
      name: 'label',
      type: 'text',
      label: 'Tên vị trí hiển thị',
      required: true,
      admin: {
        description: 'Tên dễ nhớ cho biên tập viên nhận biết trong trang quản trị.',
      },
    },
    {
      name: 'enabled',
      type: 'checkbox',
      label: 'Bật vị trí hiển thị',
      required: true,
      defaultValue: true,
      admin: {
        description: 'Tắt để ẩn toàn bộ khối này trên website công khai (BR-PLC-03).',
      },
    },
    {
      name: 'mode',
      type: 'select',
      label: 'Chế độ chọn nội dung',
      required: true,
      defaultValue: 'manual',
      options: SLOT_MODE_OPTIONS,
      admin: {
        description:
          'Thủ công: chỉ lấy mục đặt tay. Tự động: lấy theo quy tắc. Kết hợp: lấy mục đặt tay trước rồi bù tự động (BR-PLC-02).',
      },
    },
    {
      name: 'allowedTypes',
      type: 'select',
      label: 'Loại nội dung được phép',
      hasMany: true,
      required: true,
      options: SLOT_CONTENT_TYPE_OPTIONS,
      admin: {
        description:
          'Chỉ các loại nội dung được chọn mới hợp lệ khi gắn vào vị trí này (BR-PLC-01).',
      },
    },
    {
      name: 'limit',
      type: 'number',
      label: 'Số lượng hiển thị tối đa',
      required: true,
      defaultValue: 6,
      min: 1,
      validate: validatePositiveLimit,
      admin: {
        description: 'Số lượng mục tối đa hiển thị trong khối (số nguyên dương ≥ 1).',
      },
    },
    {
      name: 'autoRule',
      type: 'group',
      label: 'Quy tắc lấy nội dung tự động',
      admin: {
        condition: (data) => data?.mode === 'auto' || data?.mode === 'mixed',
        description: 'Cấu hình nguồn dữ liệu, bộ lọc và thứ tự khi chế độ là Tự động hoặc Kết hợp.',
      },
      fields: [
        {
          name: 'sourceType',
          type: 'select',
          label: 'Nguồn dữ liệu tự động',
          options: SLOT_CONTENT_TYPE_OPTIONS,
          admin: {
            description:
              'Loại nội dung truy vấn tự động (phải thuộc danh sách Loại nội dung được phép).',
          },
        },
        {
          name: 'term',
          type: 'relationship',
          relationTo: 'terms',
          label: 'Lọc theo mục phân loại (tùy chọn)',
          admin: {
            description: 'Chỉ lấy nội dung thuộc mục phân loại này và toàn bộ mục con của nó.',
          },
        },
        {
          name: 'statusFilter',
          type: 'select',
          label: 'Điều kiện lọc trạng thái',
          defaultValue: 'published',
          options: SLOT_AUTO_STATUS_FILTER_OPTIONS,
          admin: {
            description: 'Tiêu chí lọc bổ sung khi truy vấn dữ liệu tự động.',
          },
        },
        {
          name: 'sortBy',
          type: 'select',
          label: 'Thứ tự sắp xếp tự động',
          defaultValue: 'newest',
          options: SLOT_AUTO_SORT_OPTIONS,
          admin: {
            description: 'Cách sắp xếp danh sách nội dung tự động trước khi cắt theo giới hạn.',
          },
        },
      ],
    },
    {
      name: 'emptyBehavior',
      type: 'select',
      label: 'Hành vi khi rỗng',
      required: true,
      defaultValue: 'hide',
      options: SLOT_EMPTY_BEHAVIOR_OPTIONS,
      admin: {
        description:
          'Mặc định tự ẩn khối để không tạo khung trống trên trang công khai (BR-PLC-03).',
      },
    },
    {
      name: 'title',
      type: 'text',
      label: 'Tiêu đề hiển thị trên web',
      admin: {
        description:
          'Tiêu đề khối hiển thị cho khách truy cập (tùy chọn, có thể sửa bất kỳ lúc nào).',
      },
    },
    {
      name: 'subtitle',
      type: 'textarea',
      label: 'Mô tả phụ hiển thị trên web',
      admin: {
        description: 'Dòng mô tả ngắn phía dưới tiêu đề khối (tùy chọn).',
      },
    },
  ],
}
