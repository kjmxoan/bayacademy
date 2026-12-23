import { type GlobalConfig, type Validate, ValidationError } from 'payload'

import { isAdminField, isAdminUser, siteSettingsAccess } from '@/access'
import { ADMIN_GROUPS, hideUnlessConsultantOrAdmin } from '@/collections/admin-groups'
import { createTabHintField } from '@/fields/form-helpers'
import { createGlobalRevalidateAfterChangeHook } from '@/hooks/revalidate'
import {
  type BrandAssetKind,
  type BrandAssetValidationInput,
  validateBrandAsset,
} from '@/lib/branding'
import {
  DEFAULT_FOOTER_MAP_TITLE,
  normalizeSocialUrl,
  validateAmendmentCount,
  validateGoogleMapsEmbedUrl,
  validateLastAmendedDate,
  validateMessengerUrl,
  validateMoitNoticeUrl,
} from '@/lib/footer-business'
import { extractRelationId } from '@/lib/seo'
import type { DateInput } from '@/lib/time'

const SOCIAL_URL_FIELDS = ['zaloUrl', 'fanpageUrl', 'youtubeUrl', 'tiktokUrl'] as const
const STRICT_HTTPS_CONTACT_FIELDS = ['messengerUrl', 'moitNoticeUrl'] as const

function createBrandMediaValidator(kind: BrandAssetKind): Validate<unknown, unknown, unknown> {
  return async (value, { req }) => {
    if (value === null || value === undefined || value === '') {
      return true
    }

    let mediaDoc: BrandAssetValidationInput | null = null
    if (typeof value === 'object' && value !== null && 'mimeType' in value) {
      mediaDoc = value as BrandAssetValidationInput
    } else if (req?.payload) {
      const mediaId = extractRelationId(value)
      if (mediaId === undefined) {
        return 'Không xác định được tệp ảnh đã chọn.'
      }
      try {
        const fetched = await req.payload.findByID({
          collection: 'media',
          id: mediaId,
          depth: 0,
          overrideAccess: true,
        })
        mediaDoc = fetched as unknown as BrandAssetValidationInput
      } catch {
        return 'Không tìm thấy tệp ảnh đã chọn trong Thư viện media.'
      }
    } else {
      return true
    }

    const result = validateBrandAsset(kind, mediaDoc)
    return result.valid ? true : result.message
  }
}

function validatePositiveInteger(value: number | null | undefined): true | string {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return 'Giá trị phải là số nguyên dương lớn hơn hoặc bằng 1.'
  }
  return true
}

function validateBankBin(value: string | null | undefined): true | string {
  if (!value || value.trim() === '') {
    return true
  }
  if (!/^\d{6}$/.test(value.trim())) {
    return 'Mã BIN ngân hàng phải gồm đúng 6 chữ số theo chuẩn NAPAS.'
  }
  return true
}

function validateAccountNumber(value: string | null | undefined): true | string {
  if (!value || value.trim() === '') {
    return true
  }
  if (!/^[A-Za-z0-9]{4,25}$/.test(value.trim())) {
    return 'Số tài khoản chỉ gồm 4–25 ký tự chữ hoặc số, không chứa khoảng trắng.'
  }
  return true
}

function validateSocialUrlField(value: string | null | undefined): true | string {
  const result = normalizeSocialUrl(value)
  return result.ok ? true : result.message
}

const isAdminTabCondition = (
  _data: Partial<Record<string, unknown>>,
  _siblingData: Partial<Record<string, unknown>>,
  ctx: { user?: unknown },
): boolean => isAdminUser(ctx.user)

export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: 'Cài đặt hệ thống',
  admin: {
    group: ADMIN_GROUPS.SETTINGS,
    hidden: hideUnlessConsultantOrAdmin,
    description:
      'Cấu hình chung toàn hệ thống: thương hiệu, chân trang, bản đồ, số liệu, tài khoản nhận chuyển khoản và vận hành.',
  },
  access: siteSettingsAccess,
  hooks: {
    beforeValidate: [
      ({ data, req }) => {
        if (!data || typeof data !== 'object') {
          return data
        }

        const contact = (data as { contact?: Record<string, unknown> }).contact
        if (contact && typeof contact === 'object') {
          const errors: Array<{ message: string; path: string }> = []
          for (const key of SOCIAL_URL_FIELDS) {
            if (!(key in contact)) {
              continue
            }
            const normalized = normalizeSocialUrl(contact[key])
            if (normalized.ok) {
              contact[key] = normalized.value
            } else {
              errors.push({
                path: `contact.${key}`,
                message: normalized.message,
              })
            }
          }
          for (const key of STRICT_HTTPS_CONTACT_FIELDS) {
            if (typeof contact[key] === 'string') {
              contact[key] = contact[key].trim()
            }
          }
          if (errors.length > 0) {
            throw new ValidationError({
              errors,
              global: 'site-settings',
              req,
            })
          }
        }

        return data
      },
    ],
    afterChange: [createGlobalRevalidateAfterChangeHook('site-settings')],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Thương hiệu & SEO',
          fields: [
            {
              name: 'siteName',
              type: 'text',
              label: 'Tên website',
              required: true,
              defaultValue: 'BAY Academy',
              admin: {
                description:
                  'Tên thương hiệu hiển thị trên tiêu đề trang, chân trang và siêu dữ liệu SEO.',
              },
            },
            {
              name: 'seo',
              type: 'group',
              label: 'Cấu hình SEO & Thương hiệu',
              access: {
                update: isAdminField,
              },
              admin: {
                description:
                  'Logo chính (nền sáng), logo nền tối, favicon, mô tả SEO mặc định và ảnh chia sẻ mạng xã hội mặc định (1200×630). Chỉ Quản trị viên được sửa.',
              },
              fields: [
                {
                  name: 'logo',
                  type: 'upload',
                  relationTo: 'media',
                  label: 'Logo thương hiệu (nền sáng)',
                  validate: createBrandMediaValidator('logo'),
                  admin: {
                    description:
                      'Logo hiển thị trên thanh đầu trang công khai và trang đăng nhập quản trị. Chỉ nhận PNG, SVG hoặc WebP nền trong suốt, tối đa 1 MB (khuyến nghị ngang 240–400 px × cao 64–96 px), bắt buộc có mô tả ảnh (alt). Bỏ trống sẽ hiển thị biểu tượng và tên website mặc định.',
                  },
                },
                {
                  name: 'logoOnDark',
                  type: 'upload',
                  relationTo: 'media',
                  label: 'Logo nền tối (tùy chọn)',
                  validate: createBrandMediaValidator('logoOnDark'),
                  admin: {
                    description:
                      'Phiên bản logo màu sáng dùng cho chân trang và các vùng nền tối. Chỉ nhận PNG, SVG hoặc WebP nền trong suốt, tối đa 1 MB (khuyến nghị ngang 240–400 px × cao 64–96 px), bắt buộc có alt. Bỏ trống sẽ dùng lại Logo thương hiệu chính.',
                  },
                },
                {
                  name: 'favicon',
                  type: 'upload',
                  relationTo: 'media',
                  label: 'Biểu tượng trang (Favicon)',
                  validate: createBrandMediaValidator('favicon'),
                  admin: {
                    description:
                      'Ảnh hình vuông hiển thị trên tab trình duyệt, Apple Touch Icon và trang quản trị. Chỉ nhận PNG (tối thiểu 512×512 px) hoặc SVG hình vuông nền trong suốt, tối đa 1 MB, bắt buộc có alt. Bỏ trống sẽ dùng biểu tượng BAY mặc định.',
                  },
                },
                {
                  name: 'defaultDescription',
                  type: 'textarea',
                  label: 'Mô tả SEO mặc định',
                  admin: {
                    description:
                      'Mô tả ngắn mặc định cho trang chủ và các trang chưa nhập mô tả SEO riêng (khuyến nghị 120–160 ký tự).',
                  },
                },
                {
                  name: 'defaultOgImage',
                  type: 'upload',
                  relationTo: 'media',
                  label: 'Ảnh khi chia sẻ lên mạng xã hội',
                  admin: {
                    description:
                      'Ảnh mặc định hiển thị khi chia sẻ liên kết lên Facebook, Zalo (khuyến nghị 1200×630 px) nếu trang không có ảnh riêng.',
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Chân trang · Doanh nghiệp',
          fields: [
            createTabHintField({
              name: 'footerCompanyTabHint',
              description: 'Hiển thị ở khối Doanh nghiệp của chân trang.',
              linkHref: '/#footer',
              linkLabel: 'Xem trên web',
            }),
            {
              name: 'company',
              type: 'group',
              label: 'Thông tin doanh nghiệp (chân trang)',
              access: {
                update: isAdminField,
              },
              admin: {
                description:
                  'Tên pháp nhân, câu khẩu hiệu và thông tin Giấy chứng nhận ĐKKD hiển thị ở chân trang. Các mục để trống sẽ tự ẩn.',
              },
              fields: [
                {
                  name: 'companyName',
                  type: 'text',
                  label: 'Tên công ty',
                  admin: {
                    description:
                      'Tên đầy đủ của doanh nghiệp hiển thị đậm ngay dưới logo ở chân trang.',
                  },
                },
                {
                  name: 'tagline',
                  type: 'text',
                  label: 'Câu khẩu hiệu dưới logo',
                  admin: {
                    description:
                      'Câu mô tả ngắn về sứ mệnh hoặc định vị thương hiệu dưới tên công ty.',
                  },
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'businessRegNumber',
                      type: 'text',
                      label: 'Số Giấy chứng nhận ĐKKD',
                      admin: {
                        width: '50%',
                        description: 'Mã số doanh nghiệp / số Giấy chứng nhận đăng ký kinh doanh.',
                      },
                    },
                    {
                      name: 'amendmentCount',
                      type: 'number',
                      label: 'Lần thay đổi thứ',
                      min: 1,
                      validate: validateAmendmentCount,
                      admin: {
                        width: '50%',
                        description:
                          'Số lần đăng ký thay đổi (số nguyên từ 1 trở lên, ví dụ: 1, 2, 3).',
                      },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'firstIssuedDate',
                      type: 'date',
                      label: 'Ngày cấp lần đầu',
                      admin: {
                        width: '50%',
                        date: {
                          pickerAppearance: 'dayOnly',
                          displayFormat: 'dd/MM/yyyy',
                        },
                        description:
                          'Ngày cấp Giấy chứng nhận ĐKKD lần đầu (hiển thị dạng dd/MM/yyyy).',
                      },
                    },
                    {
                      name: 'lastAmendedDate',
                      type: 'date',
                      label: 'Ngày đăng ký thay đổi gần nhất',
                      validate: (value, { siblingData }) => {
                        const firstIssuedDate = (
                          siblingData as { firstIssuedDate?: DateInput | null } | undefined
                        )?.firstIssuedDate
                        return validateLastAmendedDate({
                          lastAmendedDate: value as DateInput | null | undefined,
                          firstIssuedDate,
                        })
                      },
                      admin: {
                        width: '50%',
                        date: {
                          pickerAppearance: 'dayOnly',
                          displayFormat: 'dd/MM/yyyy',
                        },
                        description:
                          'Ngày cấp giấy chứng nhận đăng ký thay đổi gần nhất (không ở tương lai, không trước ngày cấp lần đầu).',
                      },
                    },
                  ],
                },
                {
                  name: 'issuingAuthority',
                  type: 'text',
                  label: 'Cơ quan cấp',
                  admin: {
                    description:
                      'Tên cơ quan cấp giấy chứng nhận (ví dụ: Sở Kế hoạch và Đầu tư TP. Hà Nội).',
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Chân trang · Liên hệ & Mạng xã hội',
          fields: [
            createTabHintField({
              name: 'footerContactTabHint',
              description: 'Hiển thị ở khối Liên hệ của chân trang.',
              linkHref: '/#footer',
              linkLabel: 'Xem trên web',
            }),
            {
              name: 'contact',
              type: 'group',
              label: 'Thông tin liên hệ & Mạng xã hội',
              admin: {
                description:
                  'Hiển thị ở khối Liên hệ chân trang, nút nổi Messenger/Zalo, logo Bộ Công Thương và trang liên hệ.',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'hotline',
                      type: 'text',
                      label: 'Hotline',
                      admin: {
                        width: '50%',
                        description: 'Số điện thoại tư vấn chính thức của học viện.',
                      },
                    },
                    {
                      name: 'email',
                      type: 'email',
                      label: 'Email liên hệ',
                      admin: {
                        width: '50%',
                        description: 'Địa chỉ email nhận phản hồi và liên hệ đối tác.',
                      },
                    },
                  ],
                },
                {
                  name: 'address',
                  type: 'textarea',
                  label: 'Địa chỉ',
                  admin: {
                    description: 'Địa chỉ trụ sở hoặc văn phòng tiếp đón học viên.',
                  },
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'zaloUrl',
                      type: 'text',
                      label: 'Liên kết Zalo',
                      validate: validateSocialUrlField,
                      admin: {
                        width: '50%',
                        description:
                          'Đường dẫn Zalo OA hoặc Zalo tư vấn (tự thêm https:// nếu thiếu).',
                      },
                    },
                    {
                      name: 'fanpageUrl',
                      type: 'text',
                      label: 'Liên kết Fanpage Facebook',
                      validate: validateSocialUrlField,
                      admin: {
                        width: '50%',
                        description:
                          'Đường dẫn trang Facebook chính thức của BAY Academy (tự thêm https:// nếu thiếu).',
                      },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'youtubeUrl',
                      type: 'text',
                      label: 'Liên kết YouTube',
                      validate: validateSocialUrlField,
                      admin: {
                        width: '50%',
                        description: 'Đường dẫn kênh YouTube của học viện (tùy chọn).',
                      },
                    },
                    {
                      name: 'tiktokUrl',
                      type: 'text',
                      label: 'Liên kết TikTok',
                      validate: validateSocialUrlField,
                      admin: {
                        width: '50%',
                        description: 'Đường dẫn kênh TikTok của học viện (tùy chọn).',
                      },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'messengerUrl',
                      type: 'text',
                      label: 'Liên kết Messenger',
                      validate: validateMessengerUrl,
                      admin: {
                        width: '50%',
                        description:
                          'Nút nổi Messenger (tùy chọn). Chỉ chấp nhận https://m.me/... hoặc https://www.messenger.com/...',
                      },
                    },
                    {
                      name: 'moitNoticeUrl',
                      type: 'text',
                      label: 'Liên kết xác nhận Bộ Công Thương',
                      validate: validateMoitNoticeUrl,
                      admin: {
                        width: '50%',
                        description:
                          'Đường dẫn HTTPS trang xác nhận thông báo Bộ Công Thương. Để trống sẽ ẩn logo "Đã thông báo Bộ Công Thương" ở chân trang.',
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: 'Chân trang · Vị trí',
          fields: [
            createTabHintField({
              name: 'footerMapTabHint',
              description: 'Hiển thị ở khối Vị trí của chân trang.',
              linkHref: '/#footer',
              linkLabel: 'Xem trên web',
            }),
            {
              name: 'map',
              type: 'group',
              label: 'Bản đồ (chân trang)',
              access: {
                update: isAdminField,
              },
              admin: {
                description:
                  'Bản đồ Google Maps hiển thị ở chân trang. Để trống sẽ tự ẩn khối bản đồ.',
              },
              fields: [
                {
                  name: 'mapEmbedUrl',
                  type: 'text',
                  label: 'Đường dẫn nhúng Google Maps',
                  validate: validateGoogleMapsEmbedUrl,
                  admin: {
                    description:
                      'Dán liên kết nhúng Google Maps bắt đầu bằng https://www.google.com/maps/embed?pb=...',
                  },
                },
                {
                  name: 'mapTitle',
                  type: 'text',
                  label: 'Tiêu đề bản đồ',
                  defaultValue: DEFAULT_FOOTER_MAP_TITLE,
                  admin: {
                    description: 'Tiêu đề hiển thị phía trên khung bản đồ (mặc định: "Vị trí").',
                  },
                },
              ],
            },
          ],
        },
        {
          id: 'site-settings-tab-trust-stats',
          label: 'Số liệu trang chủ',
          admin: {
            // UX-14: Trust stats are now edited on `/admin/trang-chu` right after Hero.
            // Keep the underlying `trustStats` field intact (zero schema/migration change).
            condition: () => false,
          },
          fields: [
            {
              name: 'trustStats',
              type: 'array',
              label: 'Dải số liệu uy tín',
              admin: {
                description:
                  'Các con số nổi bật hiển thị trên dải số liệu nền tối (ví dụ: học viên tốt nghiệp, dự án bay thực tế, sân bay thực hành). Để trống sẽ tự ẩn khối.',
              },
              fields: [
                {
                  name: 'value',
                  type: 'text',
                  label: 'Giá trị số liệu',
                  required: true,
                  admin: {
                    description: 'Con số hiển thị nổi bật (ví dụ: 1.200+, 350+, 3).',
                  },
                },
                {
                  name: 'label',
                  type: 'text',
                  label: 'Nhãn mô tả',
                  required: true,
                  admin: {
                    description:
                      'Nhãn ngắn giải thích con số (ví dụ: học viên tốt nghiệp, sân bay thực hành).',
                  },
                },
              ],
            },
          ],
        },
        {
          id: 'site-settings-tab-payment',
          label: 'Thanh toán',
          admin: {
            condition: isAdminTabCondition,
          },
          fields: [
            {
              name: 'bankVietQrWarning',
              type: 'ui',
              label: 'Cảnh báo tài khoản VietQR',
              admin: {
                disableListColumn: true,
                components: {
                  Field:
                    './components/admin/SiteSettingsBankWarningField#SiteSettingsBankWarningField',
                },
              },
            },
            {
              name: 'bank',
              type: 'group',
              label: 'Tài khoản nhận chuyển khoản',
              access: {
                update: isAdminField,
              },
              admin: {
                description:
                  'Chỉ Quản trị viên được sửa. Dùng tự sinh mã VietQR chuẩn NAPAS ngay trên máy chủ tại trang chi tiết phiếu đăng ký.',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'bankBin',
                      type: 'text',
                      label: 'Mã ngân hàng (BIN NAPAS)',
                      validate: validateBankBin,
                      admin: {
                        width: '50%',
                        description:
                          'Mã BIN 6 chữ số theo chuẩn NAPAS, ví dụ 970436 (Vietcombank), 970415 (VietinBank).',
                      },
                    },
                    {
                      name: 'accountNumber',
                      type: 'text',
                      label: 'Số tài khoản',
                      validate: validateAccountNumber,
                      admin: {
                        width: '50%',
                        description:
                          'Số tài khoản ngân hàng nhận học phí (4–25 ký tự, không khoảng trắng).',
                      },
                    },
                  ],
                },
                {
                  name: 'accountName',
                  type: 'text',
                  label: 'Tên chủ tài khoản',
                  admin: {
                    description: 'Viết in hoa không dấu như hiển thị trên tài khoản ngân hàng.',
                  },
                },
              ],
            },
          ],
        },
        {
          id: 'site-settings-tab-operations',
          label: 'Vận hành',
          admin: {
            condition: isAdminTabCondition,
          },
          fields: [
            {
              name: 'thresholds',
              type: 'group',
              label: 'Ngưỡng vận hành',
              access: {
                update: isAdminField,
              },
              admin: {
                description:
                  'Các mốc số lượng và thời gian phục vụ gom lớp chờ, nhãn sắp đầy và nhắc việc tuyển sinh (chỉ Quản trị viên được sửa).',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'waitlistThresholdDefault',
                      type: 'number',
                      label: 'Ngưỡng gom lớp chờ mặc định',
                      required: true,
                      defaultValue: 5,
                      min: 1,
                      validate: validatePositiveInteger,
                      admin: {
                        width: '50%',
                        description:
                          'Số học viên chờ tối thiểu để báo đủ ngưỡng mở lớp nếu khóa không đặt riêng.',
                      },
                    },
                    {
                      name: 'almostFullSeats',
                      type: 'number',
                      label: 'Ngưỡng báo sắp đủ chỗ',
                      required: true,
                      defaultValue: 2,
                      min: 1,
                      validate: validatePositiveInteger,
                      admin: {
                        width: '50%',
                        description:
                          'Khi số chỗ còn lại nhỏ hơn hoặc bằng mốc này, lớp hiện nhãn "Sắp đủ chỗ".',
                      },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'alertNewHours',
                      type: 'number',
                      label: 'Cảnh báo phiếu mới chưa gọi (giờ)',
                      required: true,
                      defaultValue: 24,
                      min: 1,
                      validate: validatePositiveInteger,
                      admin: {
                        width: '50%',
                        description:
                          'Số giờ tối đa trước khi phiếu Mới tiếp nhận xuất hiện cảnh báo trên Bảng điều khiển.',
                      },
                    },
                    {
                      name: 'alertHeldDays',
                      type: 'number',
                      label: 'Cảnh báo phiếu giữ chỗ chưa thanh toán (ngày)',
                      required: true,
                      defaultValue: 3,
                      min: 1,
                      validate: validatePositiveInteger,
                      admin: {
                        width: '50%',
                        description:
                          'Số ngày nhắc tư vấn viên theo dõi phiếu giữ chỗ chưa chuyển khoản (không tự trả chỗ).',
                      },
                    },
                  ],
                },
              ],
            },
            {
              name: 'features',
              type: 'group',
              label: 'Bật / tắt phân hệ tính năng',
              admin: {
                description:
                  'Bật hoặc tắt từng phân hệ theo lộ trình triển khai (chỉ Quản trị viên thấy).',
              },
              access: {
                read: isAdminField,
              },
              fields: [
                {
                  name: 'store',
                  type: 'checkbox',
                  label: 'Bật BAY Store',
                  required: true,
                  defaultValue: false,
                  admin: {
                    description: 'Mặc định tắt ở giai đoạn 1 (Học viện).',
                  },
                },
                {
                  name: 'accounts',
                  type: 'checkbox',
                  label: 'Bật tài khoản học viên',
                  required: true,
                  defaultValue: false,
                  admin: {
                    description:
                      'Bật đăng ký, đăng nhập và trang Tài khoản của tôi cho học viên (tắt sẽ ẩn nút Đăng nhập và trả 404). Mặc định tắt.',
                  },
                },
                {
                  name: 'googleLogin',
                  type: 'checkbox',
                  label: 'Cho phép đăng nhập bằng Google',
                  defaultValue: false,
                  admin: {
                    description:
                      'Bật nút "Tiếp tục với Google" trên trang Đăng nhập và Đăng ký (chỉ hoạt động khi đã bật tài khoản học viên và cấu hình đủ biến môi trường Google OAuth trên server). Mặc định tắt.',
                  },
                },
                {
                  name: 'googleOAuthEnvWarning',
                  type: 'ui',
                  label: 'Cảnh báo cấu hình Google OAuth',
                  admin: {
                    disableListColumn: true,
                    components: {
                      Field:
                        './components/admin/SiteSettingsGoogleOAuthWarningField#SiteSettingsGoogleOAuthWarningField',
                    },
                  },
                },
                {
                  name: 'onlinePayment',
                  type: 'checkbox',
                  label: 'Bật thanh toán trực tuyến',
                  required: true,
                  defaultValue: false,
                  admin: {
                    description:
                      'Tính năng giai đoạn 2; giai đoạn 1 xác nhận chuyển khoản thủ công.',
                  },
                },
              ],
            },
            {
              name: 'legal',
              type: 'group',
              label: 'Pháp lý & Dữ liệu cá nhân',
              admin: {
                description:
                  'Nội dung cam kết bảo vệ dữ liệu cá nhân hiển thị trên biểu mẫu đăng ký.',
              },
              access: {
                read: isAdminField,
              },
              fields: [
                {
                  name: 'consentText',
                  type: 'textarea',
                  label: 'Nội dung đồng ý xử lý dữ liệu cá nhân',
                  defaultValue:
                    'Tôi đồng ý cho BAY Academy thu thập và xử lý thông tin cá nhân để tư vấn khóa học theo Chính sách bảo mật.',
                  admin: {
                    description:
                      'Câu hiển thị cạnh ô bắt buộc đánh dấu đồng ý trên biểu mẫu đăng ký công khai.',
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
}
