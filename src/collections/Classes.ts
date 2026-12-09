import type { CollectionConfig } from 'payload'

import { classAccess, isAdminField, isStaffField, nobodyField } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import {
  CLASS_PUBLISH_STATUS_LABELS,
  validateClassCapacity,
  validateClassPriceVnd,
} from '@/domain/class'
import { createClassBeforeValidateHook } from '@/hooks/class'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'

export const CLASS_PUBLISH_STATUS_OPTIONS = [
  { label: CLASS_PUBLISH_STATUS_LABELS.draft, value: 'draft' },
  { label: CLASS_PUBLISH_STATUS_LABELS.published, value: 'published' },
  { label: CLASS_PUBLISH_STATUS_LABELS.hidden, value: 'hidden' },
  { label: CLASS_PUBLISH_STATUS_LABELS.cancelled, value: 'cancelled' },
]

function validateCapacityField(value: number | null | undefined): true | string {
  const result = validateClassCapacity({ capacity: value, seatsTaken: 0 })
  return result.valid ? true : result.message
}

function validatePriceVndField(value: number | null | undefined): true | string {
  const result = validateClassPriceVnd(value)
  return result.valid ? true : result.message
}

export const Classes: CollectionConfig = {
  slug: 'classes',
  labels: {
    singular: 'Lớp học',
    plural: 'Lớp học',
  },
  admin: {
    useAsTitle: 'name',
    defaultColumns: [
      'name',
      'course',
      'location',
      'startDate',
      'capacity',
      'priceVnd',
      'publishStatus',
      '_status',
    ],
    group: ADMIN_GROUPS.CONTENT,
    description: 'Quản lý từng đợt khai giảng, lịch học, sức chứa và học phí thực tế của khóa học.',
    components: {
      views: {
        list: {
          Component: './components/admin/ClassListView#ClassListView',
        },
      },
    },
  },
  versions: {
    drafts: true,
  },
  access: classAccess,
  hooks: {
    beforeValidate: [createClassBeforeValidateHook()],
    afterChange: [createRevalidateAfterChangeHook('classes')],
    afterDelete: [createRevalidateAfterDeleteHook('classes')],
  },
  fields: [
    {
      name: 'waitlistPanel',
      type: 'ui',
      label: 'Gom lớp chờ & Danh sách gọi',
      admin: {
        components: {
          Field: './components/admin/ClassWaitlistField#ClassWaitlistField',
        },
      },
    },
    {
      name: 'cancelClassPanel',
      type: 'ui',
      label: 'Hủy lớp học',
      admin: {
        position: 'sidebar',
        components: {
          Field: './components/admin/ClassCancelField#ClassCancelField',
        },
      },
    },
    {
      name: 'course',
      type: 'relationship',
      relationTo: 'courses',
      label: 'Khóa học',
      required: true,
      index: true,
      admin: {
        description: 'Chọn khóa học gốc mà lớp này thuộc về.',
      },
    },
    {
      name: 'name',
      type: 'text',
      label: 'Tên lớp học',
      required: true,
      admin: {
        description: 'Để trống sẽ tự gợi ý theo mẫu "{Khóa học} – {Địa điểm} – {MM/YYYY}".',
      },
    },
    {
      name: 'location',
      type: 'relationship',
      relationTo: 'locations',
      label: 'Địa điểm tổ chức',
      required: true,
      index: true,
      admin: {
        description: 'Cơ sở hoặc sân bay nơi tổ chức đợt học này.',
      },
    },
    {
      name: 'startDate',
      type: 'date',
      label: 'Ngày khai giảng',
      required: true,
      index: true,
      admin: {
        date: {
          pickerAppearance: 'dayOnly',
          displayFormat: 'dd/MM/yyyy',
        },
        description: 'Lưu UTC; ranh giới ngày tính theo giờ Việt Nam (Asia/Ho_Chi_Minh).',
      },
    },
    {
      name: 'endDate',
      type: 'date',
      label: 'Ngày kết thúc',
      admin: {
        date: {
          pickerAppearance: 'dayOnly',
          displayFormat: 'dd/MM/yyyy',
        },
        description: 'Phải lớn hơn hoặc bằng ngày khai giảng. Để trống nếu học trong 1 ngày.',
      },
    },
    {
      name: 'scheduleNote',
      type: 'textarea',
      label: 'Lịch học chi tiết',
      admin: {
        description: 'Ví dụ: Thứ 7–CN, 8:00–11:30.',
      },
    },
    {
      name: 'instructors',
      type: 'relationship',
      relationTo: 'people',
      hasMany: true,
      label: 'Giảng viên',
      admin: {
        description: 'Chọn giảng viên trực tiếp đứng lớp cho đợt học này (tùy chọn).',
      },
    },
    {
      name: 'capacity',
      type: 'number',
      label: 'Sức chứa (chỗ)',
      required: true,
      min: 1,
      validate: validateCapacityField,
      admin: {
        description: 'Số nguyên dương ≥ 1; không được giảm xuống dưới số chỗ đã giữ.',
      },
    },
    {
      name: 'priceVnd',
      type: 'number',
      label: 'Học phí thực tế (VND)',
      required: true,
      min: 0,
      validate: validatePriceVndField,
      admin: {
        description: 'Số nguyên VND không âm (ví dụ: 7500000).',
      },
    },
    {
      name: 'registrationDeadline',
      type: 'date',
      label: 'Hạn chót đăng ký',
      admin: {
        date: {
          pickerAppearance: 'dayOnly',
          displayFormat: 'dd/MM/yyyy',
        },
        description: 'Sau ngày này (giờ Việt Nam) lớp tự chuyển sang Đóng đăng ký.',
      },
    },
    {
      name: 'manuallyClosed',
      type: 'checkbox',
      label: 'Đóng đăng ký thủ công',
      defaultValue: false,
      admin: {
        description: 'Bật để đóng nhận đăng ký sớm dù còn chỗ và chưa quá hạn.',
      },
    },
    {
      name: 'postponed',
      type: 'checkbox',
      label: 'Tạm hoãn lớp',
      defaultValue: false,
      admin: {
        description: 'Bật sẽ hiển thị nhãn "Tạm hoãn" và coi lớp là đã đóng đăng ký.',
      },
    },
    {
      name: 'postponedNote',
      type: 'textarea',
      label: 'Ghi chú tạm hoãn',
      admin: {
        condition: (data) => Boolean(data?.postponed),
        description: 'Thông báo lý do hoặc lịch dự kiến mới khi tạm hoãn lớp.',
      },
    },
    {
      name: 'publishStatus',
      type: 'select',
      label: 'Trạng thái hiển thị lớp',
      index: true,
      options: CLASS_PUBLISH_STATUS_OPTIONS,
      admin: {
        description:
          'Trạng thái hiển thị theo BR-CLS-01 (để trống sẽ tự đồng bộ theo trạng thái xuất bản). Để hủy lớp đang có học viên giữ chỗ hoặc đã thanh toán, Quản trị viên phải xác nhận qua nút "Hủy lớp" ở cột phải (BR-CLS-06).',
      },
    },
    {
      name: 'cancelledAt',
      type: 'date',
      label: 'Thời điểm hủy lớp',
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        condition: (data) => data?.publishStatus === 'cancelled',
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'HH:mm dd/MM/yyyy',
        },
        description: 'Tự động ghi nhận (UTC) khi Quản trị viên xác nhận hủy lớp.',
      },
    },
    {
      name: 'cancelReason',
      type: 'textarea',
      label: 'Lý do hủy lớp',
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        condition: (data) => data?.publishStatus === 'cancelled',
        description: 'Lý do hủy lớp do Quản trị viên ghi nhận khi xác nhận hủy lớp (BR-CLS-06).',
      },
    },
    {
      name: 'waitlistOrigin',
      type: 'group',
      label: 'Nguồn gom lớp chờ',
      access: {
        read: isStaffField,
        create: nobodyField,
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        condition: (data) => Boolean(data?.waitlistOrigin?.createdFromGroupAt),
        description:
          'Chỉ hệ thống ghi nhận khi Quản trị viên tạo lớp từ khối "Đủ ngưỡng mở lớp" trên Dashboard (BR-WL-03).',
      },
      fields: [
        {
          name: 'month',
          type: 'text',
          label: 'Tháng nhóm chờ (YYYY-MM)',
          access: {
            read: isStaffField,
            create: nobodyField,
            update: nobodyField,
          },
          admin: {
            readOnly: true,
            description: 'Tháng mong muốn của nhóm chờ (để trống nếu tạo từ nhóm "Bất kỳ tháng").',
          },
        },
        {
          name: 'fromUnspecifiedLocation',
          type: 'checkbox',
          label: 'Tạo từ nhóm chưa chọn địa điểm',
          defaultValue: false,
          access: {
            read: isStaffField,
            create: nobodyField,
            update: nobodyField,
          },
          admin: {
            hidden: true,
            readOnly: true,
            description:
              'Đánh dấu lớp được tạo từ nhóm chờ "Chưa chọn địa điểm" để giữ đúng danh sách gọi.',
          },
        },
        {
          name: 'createdFromGroupAt',
          type: 'date',
          label: 'Thời điểm tạo từ nhóm chờ',
          index: true,
          access: {
            read: isStaffField,
            create: nobodyField,
            update: nobodyField,
          },
          admin: {
            readOnly: true,
            date: {
              pickerAppearance: 'dayAndTime',
              displayFormat: 'HH:mm dd/MM/yyyy',
            },
            description: 'Lưu UTC; tự ghi khi lớp được tạo từ khối Đủ ngưỡng mở lớp.',
          },
        },
      ],
    },
    {
      name: 'waitlistOriginToken',
      type: 'text',
      label: 'Mã xác thực nguồn nhóm chờ',
      virtual: true,
      access: {
        read: nobodyField,
        create: isAdminField,
        update: nobodyField,
      },
      admin: {
        hidden: true,
        description:
          'Mã ký số ngắn hạn phía máy chủ để xác thực thao tác tạo lớp từ khối Đủ ngưỡng mở lớp.',
      },
    },
  ],
}
