import type { CollectionConfig } from 'payload'

import { classAccess, isAdminField, isStaffField, nobodyField } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import {
  CLASS_PUBLISH_STATUS_LABELS,
  validateClassCapacity,
  validateClassPriceVnd,
} from '@/domain/class'
import {
  createClassStudentsPanelField,
  createDocumentMetaSidebarField,
  createTabHintField,
} from '@/fields/form-helpers'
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
    group: ADMIN_GROUPS.COURSES_CLASSES,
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
      type: 'tabs',
      tabs: [
        {
          label: 'Thông tin chính',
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
              name: 'name',
              type: 'text',
              label: 'Tên lớp học',
              required: true,
              admin: {
                description: 'Tên đợt học hiển thị trong danh sách lớp trên trang khóa.',
              },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'course',
                  type: 'relationship',
                  relationTo: 'courses',
                  label: 'Khóa học',
                  required: true,
                  index: true,
                  admin: {
                    width: '50%',
                    description: 'Chọn khóa học gốc để gắn lớp vào đúng lịch khai giảng.',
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
                    width: '50%',
                    description: 'Chọn sân bay hoặc cơ sở tổ chức, hiện trên thẻ lớp.',
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'startDate',
                  type: 'date',
                  label: 'Ngày khai giảng',
                  required: true,
                  index: true,
                  admin: {
                    width: '50%',
                    date: {
                      pickerAppearance: 'dayOnly',
                      displayFormat: 'dd/MM/yyyy',
                    },
                    description: 'Ngày khai giảng theo giờ Việt Nam, hiện ở ô ngày thẻ lớp.',
                  },
                },
                {
                  name: 'endDate',
                  type: 'date',
                  label: 'Ngày kết thúc',
                  admin: {
                    width: '50%',
                    date: {
                      pickerAppearance: 'dayOnly',
                      displayFormat: 'dd/MM/yyyy',
                    },
                    description: 'Lớn hơn hoặc bằng ngày khai giảng; bỏ trống nếu học 1 ngày.',
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'priceVnd',
                  type: 'number',
                  label: 'Học phí thực tế (VNĐ)',
                  required: true,
                  min: 0,
                  validate: validatePriceVndField,
                  admin: {
                    width: '50%',
                    description: 'Học phí nguyên VNĐ hiển thị trên thẻ lớp và form đăng ký.',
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
                    width: '50%',
                    description: 'Tổng số học viên tối đa, dùng tính số chỗ còn trống trên web.',
                  },
                },
              ],
            },
            createClassStudentsPanelField(),
          ],
        },
        {
          label: 'Nội dung chi tiết',
          fields: [
            {
              name: 'scheduleNote',
              type: 'textarea',
              label: 'Lịch học chi tiết',
              admin: {
                description: 'Ví dụ: Thứ 7–CN, 8:00–11:30; hiển thị ngay trên thẻ lớp.',
              },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'registrationDeadline',
                  type: 'date',
                  label: 'Hạn chót đăng ký',
                  admin: {
                    width: '50%',
                    date: {
                      pickerAppearance: 'dayOnly',
                      displayFormat: 'dd/MM/yyyy',
                    },
                    description: 'Sau ngày này (giờ Việt Nam) lớp tự chuyển sang Đóng đăng ký.',
                  },
                },
                {
                  name: 'instructors',
                  type: 'relationship',
                  relationTo: 'people',
                  hasMany: true,
                  label: 'Giảng viên',
                  admin: {
                    width: '50%',
                    description: 'Chọn giảng viên trực tiếp đứng lớp cho đợt học này (tùy chọn).',
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Hiển thị & SEO',
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'manuallyClosed',
                  type: 'checkbox',
                  label: 'Đóng đăng ký thủ công',
                  defaultValue: false,
                  admin: {
                    width: '50%',
                    description: 'Bật để đóng nhận đăng ký sớm dù còn chỗ và chưa quá hạn.',
                  },
                },
                {
                  name: 'postponed',
                  type: 'checkbox',
                  label: 'Tạm hoãn lớp',
                  defaultValue: false,
                  admin: {
                    width: '50%',
                    description: 'Bật sẽ hiển thị nhãn "Tạm hoãn" và coi lớp là đã đóng đăng ký.',
                  },
                },
              ],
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
            createTabHintField({
              name: 'classDisplaySeoHint',
              title: 'Cách lớp học hiển thị trên website',
              description:
                'Lớp học không có đường dẫn riêng mà tự động hiển thị trong mục Lịch khai giảng trên trang Khóa học gốc và khối Lịch khai giảng trang chủ.',
            }),
          ],
        },
        {
          label: 'Nâng cao',
          fields: [
            createTabHintField({
              name: 'classAdvancedHint',
              title: 'Thông tin hệ thống tự ghi nhận',
              description:
                'Các trường bên dưới chỉ xuất hiện khi lớp được tạo từ nhóm gom lớp chờ hoặc sau khi Quản trị viên xác nhận hủy lớp.',
            }),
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
                  displayFormat: 'dd/MM/yyyy HH:mm',
                },
                description: 'Tự động ghi nhận khi Quản trị viên xác nhận hủy lớp.',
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
                description: 'Lý do hủy lớp do Quản trị viên ghi nhận khi xác nhận hủy lớp.',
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
                  'Tự động ghi nhận khi Quản trị viên tạo lớp từ khối "Đủ ngưỡng mở lớp" trên Bảng điều khiển.',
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
                    description:
                      'Tháng mong muốn của nhóm chờ (để trống nếu tạo từ nhóm "Bất kỳ tháng").',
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
                      displayFormat: 'dd/MM/yyyy HH:mm',
                    },
                    description: 'Tự động ghi nhận khi lớp được tạo từ khối Đủ ngưỡng mở lớp.',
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
        },
      ],
    },
    createDocumentMetaSidebarField(),
    {
      name: 'publishStatus',
      type: 'select',
      label: 'Trạng thái hiển thị lớp',
      index: true,
      options: CLASS_PUBLISH_STATUS_OPTIONS,
      admin: {
        position: 'sidebar',
        description:
          'Đồng bộ theo trạng thái xuất bản. Để hủy lớp có học viên, dùng nút "Hủy lớp" bên dưới.',
        components: {
          Field: './components/admin/ClassPublishStatusField#ClassPublishStatusField',
          Cell: './components/admin/cells/StatusPillCell#StatusPillCell',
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
  ],
}
