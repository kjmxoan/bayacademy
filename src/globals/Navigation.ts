import { type Field, type GlobalConfig, ValidationError } from 'payload'

import { isAdminUser, navigationGlobalAccess } from '@/access'
import { ADMIN_GROUPS, hideUnlessEditorOrAdmin } from '@/collections/admin-groups'
import { isSafeNavigationUrl, NAVIGATION_CONTENT_COLLECTIONS } from '@/domain/navigation'
import { createGlobalRevalidateAfterChangeHook } from '@/hooks/revalidate'
import {
  BAY_WORLD_DISTANCE_MAX_M,
  BAY_WORLD_DISTANCE_MIN_M,
  BAY_WORLD_DISTANCE_STEP_M,
  BAY_WORLD_HEADING_MAX_DEG,
  BAY_WORLD_HEADING_MIN_DEG,
  BAY_WORLD_HOME_LABEL_DEFAULT,
  BAY_WORLD_ZONE_CODE_MAX_LENGTH,
  normalizeAndValidateHeaderZones,
} from '@/lib/bay-world'

const NAVIGATION_LINK_TYPE_OPTIONS = [
  { label: 'Phân loại', value: 'term' },
  { label: 'Nội dung (Khóa học / Dự án / Bài viết...)', value: 'content' },
  { label: 'Trang tĩnh', value: 'page' },
  { label: 'Đường dẫn tùy chỉnh / liên kết ngoài', value: 'url' },
]

const NAVIGATION_FEATURE_FLAG_OPTIONS = [
  { label: 'BAY Store', value: 'store' },
  { label: 'Tài khoản học viên', value: 'accounts' },
  { label: 'Thanh toán trực tuyến', value: 'onlinePayment' },
]

const BAY_WORLD_MAP_LABEL_SIDE_OPTIONS = [
  { label: 'Bên phải', value: 'right' },
  { label: 'Bên trái', value: 'left' },
  { label: 'Bên dưới', value: 'below' },
]

function createMenuItemFields(options: {
  includeChildren: boolean
  includeBayWorldZone?: boolean
}): Field[] {
  const fields: Field[] = [
    {
      name: 'label',
      type: 'text',
      label: 'Nhãn hiển thị',
      required: true,
      admin: {
        description: 'Tên mục menu hiển thị cho khách truy cập trên website.',
      },
    },
    {
      name: 'linkType',
      type: 'select',
      label: 'Loại đích liên kết',
      required: true,
      defaultValue: 'url',
      options: NAVIGATION_LINK_TYPE_OPTIONS,
      admin: {
        description:
          'Chọn kiểu đích đến. Mục trỏ tới nội dung chưa xuất bản hoặc phân loại đang tắt sẽ tự động ẩn trên website.',
      },
    },
    {
      name: 'termTarget',
      type: 'relationship',
      relationTo: 'terms',
      label: 'Mục phân loại đích',
      admin: {
        condition: (_, siblingData) => siblingData?.linkType === 'term',
        description: 'Trỏ tới danh sách lọc theo mục phân loại (và toàn bộ mục con của nó).',
      },
    },
    {
      name: 'contentTarget',
      type: 'relationship',
      relationTo: [...NAVIGATION_CONTENT_COLLECTIONS],
      label: 'Nội dung đích',
      admin: {
        condition: (_, siblingData) => siblingData?.linkType === 'content',
        description:
          'Trỏ tới khóa học, dự án, bài viết, dịch vụ, giảng viên hoặc câu chuyện học viên.',
      },
    },
    {
      name: 'pageTarget',
      type: 'relationship',
      relationTo: 'pages',
      label: 'Trang tĩnh đích',
      admin: {
        condition: (_, siblingData) => siblingData?.linkType === 'page',
        description: 'Trỏ tới một trang tĩnh đã xuất bản (ví dụ: Giới thiệu, Chính sách bảo mật).',
      },
    },
    {
      name: 'url',
      type: 'text',
      label: 'Đường dẫn tùy chỉnh (URL)',
      admin: {
        condition: (_, siblingData) => siblingData?.linkType === 'url',
        description:
          'Đường dẫn nội bộ bắt đầu bằng "/" (ví dụ: /courses/) hoặc liên kết ngoài http(s)://.',
      },
    },
    {
      name: 'openInNewTab',
      type: 'checkbox',
      label: 'Mở trong tab mới',
      defaultValue: false,
      admin: {
        description: 'Bật nếu muốn liên kết mở ở tab trình duyệt mới (thường dùng cho URL ngoài).',
      },
    },
    {
      name: 'visible',
      type: 'checkbox',
      label: 'Hiển thị mục menu',
      required: true,
      defaultValue: true,
      admin: {
        description: 'Tắt để tạm ẩn mục này khỏi thanh điều hướng công khai.',
      },
    },
    {
      name: 'featureFlag',
      type: 'select',
      label: 'Phụ thuộc cờ tính năng',
      options: NAVIGATION_FEATURE_FLAG_OPTIONS,
      admin: {
        description:
          'Để trống nếu luôn hiển thị; chọn cờ tính năng để chỉ hiện mục này khi cờ được bật trong Cài đặt hệ thống.',
      },
    },
  ]

  if (options.includeBayWorldZone) {
    fields.push({
      type: 'collapsible',
      label: 'Khu vực BAY World',
      admin: {
        initCollapsed: true,
        description:
          'Gán mã khu vực, khoảng cách D và hướng cho mục menu cấp 1 trên lớp điều hướng BAY World.',
      },
      fields: [
        {
          name: 'zoneCode',
          type: 'text',
          label: 'Mã khu vực BAY World',
          maxLength: BAY_WORLD_ZONE_CODE_MAX_LENGTH,
          admin: {
            description:
              'Tự chuyển IN HOA, tối đa 24 ký tự (ví dụ: TRAINING ZONE). Để trống = mục này không phải khu vực.',
          },
        },
        {
          type: 'row',
          fields: [
            {
              name: 'distanceM',
              type: 'number',
              label: 'Khoảng cách D (mét)',
              min: BAY_WORLD_DISTANCE_MIN_M,
              max: BAY_WORLD_DISTANCE_MAX_M,
              admin: {
                width: '50%',
                step: BAY_WORLD_DISTANCE_STEP_M,
                description: 'Khoảng cách từ Homepoint tính bằng mét (50–5000, bước 50).',
              },
            },
            {
              name: 'headingDeg',
              type: 'number',
              label: 'Hướng (độ)',
              min: BAY_WORLD_HEADING_MIN_DEG,
              max: BAY_WORLD_HEADING_MAX_DEG,
              admin: {
                width: '50%',
                step: 1,
                description: 'Góc phương vị từ Homepoint (0–359°, 0° = Bắc).',
              },
            },
          ],
        },
        {
          name: 'mapLabelSide',
          type: 'select',
          label: 'Vị trí nhãn trên bản đồ',
          defaultValue: 'right',
          options: BAY_WORLD_MAP_LABEL_SIDE_OPTIONS,
          admin: {
            description: 'Hướng đặt nhãn khu vực so với điểm mốc trên bản đồ BAY World.',
          },
        },
      ],
    })
  }

  if (options.includeChildren) {
    fields.push({
      name: 'children',
      type: 'array',
      label: 'Mục menu con (cấp 2)',
      admin: {
        description: 'Danh sách mục con xổ xuống dưới mục này (tối đa 2 cấp).',
      },
      fields: createMenuItemFields({ includeChildren: false, includeBayWorldZone: false }),
    })
  }

  return fields
}

function validateMenuItemsRecursive(
  items: unknown,
  pathPrefix: string,
  errors: Array<{ message: string; path: string }>,
): void {
  if (!Array.isArray(items)) {
    return
  }

  for (let index = 0; index < items.length; index += 1) {
    const raw = items[index]
    if (!raw || typeof raw !== 'object') {
      continue
    }
    const item = raw as Record<string, unknown>
    const itemPath = `${pathPrefix}.${index}`
    const linkType = item.linkType

    if (linkType === 'term' && !item.termTarget) {
      errors.push({
        message: 'Vui lòng chọn mục phân loại đích.',
        path: `${itemPath}.termTarget`,
      })
    } else if (linkType === 'content' && !item.contentTarget) {
      errors.push({
        message: 'Vui lòng chọn nội dung đích.',
        path: `${itemPath}.contentTarget`,
      })
    } else if (linkType === 'page' && !item.pageTarget) {
      errors.push({
        message: 'Vui lòng chọn trang tĩnh đích.',
        path: `${itemPath}.pageTarget`,
      })
    } else if (linkType === 'url') {
      const urlVal = typeof item.url === 'string' ? item.url : ''
      if (!isSafeNavigationUrl(urlVal)) {
        errors.push({
          message:
            'Đường dẫn tùy chỉnh không hợp lệ (chỉ chấp nhận đường dẫn bắt đầu bằng "/" hoặc http(s)://).',
          path: `${itemPath}.url`,
        })
      }
    }

    if (Array.isArray(item.children)) {
      validateMenuItemsRecursive(item.children, `${itemPath}.children`, errors)
    }
  }
}

export const Navigation: GlobalConfig = {
  slug: 'navigation',
  label: 'Menu điều hướng',
  admin: {
    group: ADMIN_GROUPS.SETTINGS,
    hidden: hideUnlessEditorOrAdmin,
    description:
      'Sắp xếp menu đầu trang (tối đa 2 cấp) và các cột liên kết ở chân trang. Mục không hợp lệ hoặc tính năng đang tắt sẽ tự ẩn.',
    components: {
      views: {
        edit: {
          default: {
            Component: './components/admin/NavigationEditorView#NavigationEditorView',
            tab: {
              label: 'Trình sửa dạng cây',
            },
          },
          advanced: {
            Component: './components/admin/NavigationAdvancedFormView#NavigationAdvancedFormView',
            path: '/form',
            tab: {
              label: 'Chế độ nâng cao',
              href: '/form',
              order: 100,
              condition: ({ req }) => isAdminUser(req.user),
            },
          },
        },
      },
    },
  },
  access: navigationGlobalAccess,
  hooks: {
    beforeValidate: [
      ({ data, req }) => {
        if (!data) {
          return data
        }

        const rawBayWorld = (data as { bayWorld?: Record<string, unknown> }).bayWorld
        if (rawBayWorld && typeof rawBayWorld === 'object') {
          if (typeof rawBayWorld.homeLabel === 'string') {
            const trimmed = rawBayWorld.homeLabel.trim()
            rawBayWorld.homeLabel = trimmed.length > 0 ? trimmed : BAY_WORLD_HOME_LABEL_DEFAULT
          }
        }

        const errors: Array<{ message: string; path: string }> = []
        validateMenuItemsRecursive(data.header, 'header', errors)
        normalizeAndValidateHeaderZones(data.header, errors)

        if (Array.isArray(data.footer)) {
          for (let colIndex = 0; colIndex < data.footer.length; colIndex += 1) {
            const col = data.footer[colIndex]
            if (col && typeof col === 'object') {
              validateMenuItemsRecursive(
                (col as Record<string, unknown>).items,
                `footer.${colIndex}.items`,
                errors,
              )
            }
          }
        }

        if (errors.length > 0) {
          throw new ValidationError({
            global: 'navigation',
            errors,
            req,
          })
        }

        return data
      },
    ],
    afterChange: [createGlobalRevalidateAfterChangeHook('navigation')],
  },
  fields: [
    {
      name: 'bayWorld',
      type: 'group',
      label: 'BAY World',
      admin: {
        description:
          'Cấu hình lớp điều hướng BAY World hiển thị khoảng cách D và mã khu vực trên thanh đầu trang.',
      },
      fields: [
        {
          name: 'enabled',
          type: 'checkbox',
          label: 'Bật BAY World',
          defaultValue: false,
          admin: {
            description: 'Bật lớp điều hướng BAY World trên web',
          },
        },
        {
          name: 'homeLabel',
          type: 'text',
          label: 'Nhãn điểm xuất phát (Homepoint)',
          defaultValue: BAY_WORLD_HOME_LABEL_DEFAULT,
          admin: {
            description: 'Tên khu vực hiển thị tại trang chủ (mặc định: HOMEPOINT).',
          },
        },
      ],
    },
    {
      name: 'header',
      type: 'array',
      label: 'Menu đầu trang',
      admin: {
        description:
          'Kéo thả để sắp xếp thứ tự mục menu đầu trang. Hỗ trợ tối đa 2 cấp (mục chính và mục con).',
      },
      fields: createMenuItemFields({ includeChildren: true, includeBayWorldZone: true }),
    },
    {
      name: 'footer',
      type: 'array',
      label: 'Các cột menu chân trang',
      admin: {
        description:
          'Tổ chức các cột liên kết ở chân trang. Cột bị ẩn hoặc không còn liên kết hợp lệ sẽ tự động ẩn.',
      },
      fields: [
        {
          name: 'title',
          type: 'text',
          label: 'Tiêu đề cột',
          required: true,
          admin: {
            description:
              'Tên nhóm liên kết hiển thị ở đầu cột chân trang (ví dụ: Khóa học, Hỗ trợ).',
          },
        },
        {
          name: 'visible',
          type: 'checkbox',
          label: 'Hiển thị cột',
          required: true,
          defaultValue: true,
          admin: {
            description: 'Tắt để tạm ẩn toàn bộ cột này ở chân trang.',
          },
        },
        {
          name: 'featureFlag',
          type: 'select',
          label: 'Phụ thuộc cờ tính năng',
          options: NAVIGATION_FEATURE_FLAG_OPTIONS,
          admin: {
            description: 'Tùy chọn gắn cờ tính năng để chỉ hiện cột này khi phân hệ được bật.',
          },
        },
        {
          name: 'items',
          type: 'array',
          label: 'Danh sách liên kết trong cột',
          admin: {
            description: 'Các mục liên kết hiển thị bên dưới tiêu đề cột chân trang.',
          },
          fields: createMenuItemFields({ includeChildren: false }),
        },
      ],
    },
  ],
}
