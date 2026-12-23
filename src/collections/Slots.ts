import { type CollectionConfig, ValidationError } from 'payload'

import { placementAccess } from '@/access'
import { ADMIN_GROUPS, hideUnlessAdmin } from '@/collections/admin-groups'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'
import { extractRelationId } from '@/lib/seo'

export const SLOT_CONTENT_TYPE_OPTIONS = [
  { label: 'Khóa học', value: 'courses' },
  { label: 'Lớp học', value: 'classes' },
  { label: 'Bài viết', value: 'posts' },
  { label: 'Dự án thực tế', value: 'projects' },
  { label: 'Câu chuyện học viên', value: 'student-stories' },
  { label: 'Dịch vụ', value: 'services' },
  { label: 'Trích dẫn ngắn', value: 'testimonials' },
  { label: 'Đội ngũ', value: 'people' },
  { label: 'Trang tĩnh', value: 'pages' },
  { label: 'Sản phẩm BAY Store', value: 'products' },
]

export const SLOT_MODE_OPTIONS = [
  { label: 'Chọn tay', value: 'manual' },
  { label: 'Tự động', value: 'auto' },
  { label: 'Kết hợp', value: 'mixed' },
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

export const HERO_SECONDARY_CTA_OPTIONS = [
  {
    label: 'Tự động: Mở bản đồ khi BAY World bật, ngược lại Xem showreel',
    value: 'auto',
  },
  { label: 'Mở bản đồ BAY World', value: 'map' },
  { label: 'Xem showreel', value: 'showreel' },
  { label: 'Không hiện nút phụ', value: 'none' },
]

const SLOT_KEY_REGEX = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/

function validatePositiveLimit(value: number | null | undefined): true | string {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return 'Giới hạn số mục phải là số nguyên dương lớn hơn hoặc bằng 1.'
  }
  return true
}

function validateInternalPath(value: string | null | undefined): true | string {
  if (typeof value !== 'string' || !value.trim()) {
    return 'Vui lòng nhập đường dẫn nội bộ (ví dụ: /courses/).'
  }
  const trimmed = value.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return 'Đường dẫn nội bộ phải bắt đầu bằng dấu "/" và không trỏ ra tên miền ngoài.'
  }
  return true
}

export const Slots: CollectionConfig = {
  slug: 'slots',
  labels: {
    singular: 'Khối hiển thị (nâng cao)',
    plural: 'Khối hiển thị (nâng cao)',
  },
  admin: {
    useAsTitle: 'label',
    defaultColumns: ['label', 'mode', 'limit', 'enabled'],
    group: ADMIN_GROUPS.ADVANCED,
    hidden: hideUnlessAdmin,
    description: 'Khối trang chủ sửa ở màn Trang chủ. Ở đây chỉ dùng cho khối trang khóa học.',
  },
  access: placementAccess,
  hooks: {
    beforeValidate: [
      async ({ collection, data, originalDoc, req }) => {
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

        const effectiveKey =
          typeof data.key === 'string'
            ? data.key
            : typeof (originalDoc as { key?: unknown } | undefined)?.key === 'string'
              ? String((originalDoc as { key: string }).key)
              : ''

        // HOME-01: Validate campaignConfig courses (max 2)
        if (effectiveKey === 'home.campaign' && data.campaignConfig) {
          const cfg = data.campaignConfig as Record<string, unknown>
          if (Array.isArray(cfg.courses) && cfg.courses.length > 2) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [
                {
                  message: 'Khối Tuyển sinh chứng chỉ chỉ chọn tối đa 2 khóa học.',
                  path: 'campaignConfig.courses',
                },
              ],
              req,
            })
          }
        }

        // HOME-01: Validate exploreItems (max 4, safe internal href)
        if (effectiveKey === 'home.explore' && Array.isArray(data.exploreItems)) {
          if (data.exploreItems.length > 4) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [
                {
                  message: 'Khối Khám phá chỉ hỗ trợ tối đa 4 ô.',
                  path: 'exploreItems',
                },
              ],
              req,
            })
          }
          for (let i = 0; i < data.exploreItems.length; i += 1) {
            const row = data.exploreItems[i] as Record<string, unknown> | null
            const hrefCheck = validateInternalPath(
              typeof row?.href === 'string' ? row.href : undefined,
            )
            if (hrefCheck !== true) {
              throw new ValidationError({
                collection: collection.slug,
                errors: [{ message: hrefCheck, path: `exploreItems.${i}.href` }],
                req,
              })
            }
          }
        }

        // HOME-01: Validate proofConfig (story MUST be published AND consentConfirmed = true; person published)
        if (effectiveKey === 'home.proof' && data.proofConfig && req?.payload) {
          const cfg = data.proofConfig as Record<string, unknown>
          const storyId = extractRelationId(cfg.story)
          if (storyId !== undefined) {
            const storyDoc = await req.payload
              .findByID({
                collection: 'student-stories',
                id: storyId,
                depth: 0,
                overrideAccess: true,
                req,
              })
              .catch(() => null)
            if (
              !storyDoc ||
              storyDoc._status !== 'published' ||
              storyDoc.consentConfirmed !== true
            ) {
              throw new ValidationError({
                collection: collection.slug,
                errors: [
                  {
                    message:
                      'Chỉ được chọn câu chuyện học viên đã xuất bản và đã có xác nhận đồng ý hiển thị.',
                    path: 'proofConfig.story',
                  },
                ],
                req,
              })
            }
          }
          const personId = extractRelationId(cfg.person)
          if (personId !== undefined) {
            const personDoc = await req.payload
              .findByID({
                collection: 'people',
                id: personId,
                depth: 0,
                overrideAccess: true,
                req,
              })
              .catch(() => null)
            if (!personDoc || personDoc._status !== 'published') {
              throw new ValidationError({
                collection: collection.slug,
                errors: [
                  {
                    message: 'Chỉ được chọn thành viên đội ngũ đã xuất bản.',
                    path: 'proofConfig.person',
                  },
                ],
                req,
              })
            }
          }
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
      label: 'Mã khối hiển thị',
      required: true,
      unique: true,
      index: true,
      admin: {
        description:
          'Mã định danh duy nhất dùng để gắn với khu vực trên website (ví dụ: home.hot_trend, course.stories).',
      },
    },
    {
      name: 'label',
      type: 'text',
      label: 'Tên khối hiển thị',
      required: true,
      admin: {
        description: 'Tên dễ nhớ cho biên tập viên nhận biết trong trang quản trị.',
      },
    },
    {
      name: 'enabled',
      type: 'checkbox',
      label: 'Bật hiển thị khối',
      required: true,
      defaultValue: true,
      admin: {
        description: 'Tắt để ẩn toàn bộ khối này trên website công khai.',
      },
    },
    {
      name: 'showBackdropMedia',
      type: 'checkbox',
      label: 'Hiện ảnh/video nền ở Hero',
      defaultValue: true,
      admin: {
        condition: (data) => data?.key === 'home.hero',
        description:
          'Bật để hiển thị ảnh bìa hoặc video nền phía sau phần mở đầu trang chủ. Tắt để chỉ dùng nền FPV Horizon đầy đủ độ sáng.',
      },
    },
    {
      name: 'heroSecondaryCta',
      type: 'select',
      label: 'Nút phụ của hero',
      defaultValue: 'auto',
      options: HERO_SECONDARY_CTA_OPTIONS,
      admin: {
        condition: (data) => data?.key === 'home.hero',
        description:
          'Chọn nút phụ hiển thị cạnh nút chính ở đầu trang chủ (Mở bản đồ BAY World, Xem showreel hoặc ẩn).',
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
          'Chọn tay: chỉ lấy các mục bạn gắn vào khối. Tự động: lấy theo quy tắc bên dưới. Kết hợp: ưu tiên mục chọn tay trước rồi tự động bù thêm cho đủ số lượng.',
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
        description: 'Chỉ các loại nội dung được chọn mới hợp lệ khi gắn vào khối hiển thị này.',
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
        description: 'Mặc định tự ẩn khối để không tạo khung trống trên trang công khai.',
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
    {
      name: 'displayOrder',
      type: 'number',
      label: 'Thứ tự hiển thị trên trang chủ',
      min: 0,
      index: true,
      admin: {
        description:
          'Thứ tự sắp xếp khối từ trên xuống dưới trên trang chủ (kéo thả ở màn Trang chủ).',
      },
    },
    {
      name: 'campaignConfig',
      type: 'group',
      label: 'Cấu hình khối Tuyển sinh chứng chỉ',
      admin: {
        condition: (data) => data?.key === 'home.campaign',
        description: 'Chọn 1–2 khóa học tuyển sinh nổi bật, nút phụ và dòng chú thích pháp lý.',
      },
      fields: [
        {
          name: 'eyebrow',
          type: 'text',
          label: 'Nhãn nhỏ phía trên tiêu đề (Eyebrow)',
          defaultValue: 'Đang tuyển sinh',
          admin: {
            description: 'Dòng nhãn kỹ thuật ngắn hiển thị ngay phía trên tiêu đề khối tuyển sinh.',
          },
        },
        {
          name: 'secondaryCtaLabel',
          type: 'text',
          label: 'Nhãn nút phụ',
          defaultValue: 'So sánh các hạng',
          admin: {
            description:
              'Chữ hiển thị trên nút nền đen cạnh tiêu đề khối (ví dụ: So sánh các hạng).',
          },
        },
        {
          name: 'secondaryCtaHref',
          type: 'text',
          label: 'Đường dẫn nút phụ',
          defaultValue: '/courses/?linh-vuc=chung-chi-uav',
          admin: {
            description:
              'Đường dẫn nội bộ tới trang nhóm Chứng chỉ UAV (ví dụ: /courses/?linh-vuc=chung-chi-uav).',
          },
        },
        {
          name: 'courses',
          type: 'relationship',
          relationTo: 'courses',
          hasMany: true,
          maxRows: 2,
          label: 'Khóa học tuyển sinh (1–2 khóa)',
          filterOptions: {
            _status: {
              equals: 'published',
            },
          },
          admin: {
            description:
              'Chọn 1 đến 2 khóa học đã xuất bản. Khi khối này bật, Lịch khai giảng sẽ tự ẩn các lớp thuộc những khóa này để tránh lặp.',
          },
        },
        {
          name: 'footnote',
          type: 'text',
          label: 'Dòng chú thích nhỏ cuối khối',
          defaultValue: 'Sát hạch theo quy định hiện hành, chứng chỉ do đơn vị có thẩm quyền cấp.',
          admin: {
            description: 'Dòng ghi chú pháp lý hoặc lưu ý ngắn hiển thị ở chân khối tuyển sinh.',
          },
        },
      ],
    },
    {
      name: 'exploreItems',
      type: 'array',
      label: 'Các ô khám phá (3–4 ô)',
      maxRows: 4,
      admin: {
        condition: (data) => data?.key === 'home.explore',
        description: 'Nhập từ 3 đến 4 ô ảnh dọc (tỉ lệ 3:4). Khối tự ẩn nếu có ít hơn 3 ô hợp lệ.',
      },
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
          required: true,
          label: 'Ảnh nền ô',
          admin: {
            description: 'Chọn ảnh dọc hoặc ảnh chất lượng cao từ Thư viện ảnh cho ô khám phá.',
          },
        },
        {
          name: 'title',
          type: 'text',
          required: true,
          label: 'Tiêu đề',
          admin: {
            description: 'Tên ngắn gọn của chuyên mục hoặc nhóm nội dung (ví dụ: Khóa học).',
          },
        },
        {
          name: 'description',
          type: 'text',
          required: true,
          label: 'Mô tả ngắn (1 câu)',
          admin: {
            description: 'Một câu ngắn gọn mô tả nội dung sẽ thấy khi bấm vào ô này.',
          },
        },
        {
          name: 'href',
          type: 'text',
          required: true,
          label: 'Đường dẫn nội bộ',
          validate: validateInternalPath,
          admin: {
            description: 'Ví dụ: /courses/, /projects/, /blog/, /about/.',
          },
        },
      ],
    },
    {
      name: 'proofConfig',
      type: 'group',
      label: 'Cấu hình khối Bay thật. Người thật.',
      admin: {
        condition: (data) => data?.key === 'home.proof',
        description:
          'Chọn 1 câu chuyện học viên (đã xuất bản và đã có đồng ý hiển thị) cùng 1 giảng viên trong đội ngũ.',
      },
      fields: [
        {
          name: 'story',
          type: 'relationship',
          relationTo: 'student-stories',
          label: 'Câu chuyện học viên',
          filterOptions: {
            and: [{ _status: { equals: 'published' } }, { consentConfirmed: { equals: true } }],
          },
          admin: {
            description:
              'Chỉ cho chọn câu chuyện học viên đã xuất bản và đã xác nhận đồng ý hiển thị.',
          },
        },
        {
          name: 'person',
          type: 'relationship',
          relationTo: 'people',
          label: 'Giảng viên / Đội ngũ',
          filterOptions: {
            _status: { equals: 'published' },
          },
          admin: {
            description: 'Chọn một thành viên đội ngũ đã xuất bản để giới thiệu ở thẻ giảng viên.',
          },
        },
      ],
    },
  ],
}
