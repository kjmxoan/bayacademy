import { type ArrayField, ValidationError } from 'payload'

import { parseVideoUrl } from '@/lib/video'

export const VIDEO_PROVIDER_OPTIONS = [
  { label: 'YouTube (nhúng ngoài)', value: 'youtube' },
  { label: 'Vimeo (nhúng ngoài)', value: 'vimeo' },
]

function validateOptionalPositiveDuration(value: number | null | undefined): true | string {
  if (value === null || value === undefined) {
    return true
  }
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    return 'Thời lượng video phải là số nguyên dương tính bằng giây.'
  }
  return true
}

/**
 * Reusable `videos[]` field aligned with docs/02-domain-model.md and BR-VID-01/BR-VID-02.
 * Validates YouTube/Vimeo URLs and extracts canonical `videoId` on the server.
 */
export function createVideosField(): ArrayField {
  return {
    name: 'videos',
    type: 'array',
    label: 'Danh sách video nhúng',
    admin: {
      description:
        'Nhúng video YouTube hoặc Vimeo (không tải file video dài lên máy chủ theo BR-VID-01).',
    },
    hooks: {
      beforeValidate: [
        ({ collection, req, value }) => {
          if (!Array.isArray(value)) {
            return value
          }

          const errors: Array<{ message: string; path: string }> = []
          const normalizedRows = value.map((item, index) => {
            if (!item || typeof item !== 'object') {
              errors.push({
                message: 'Mục video không hợp lệ.',
                path: `videos.${index}`,
              })
              return item
            }

            const row = { ...(item as Record<string, unknown>) }
            const parsed = parseVideoUrl(row.url, row.provider)
            if (!parsed.valid) {
              errors.push({
                message: parsed.message,
                path: `videos.${index}.url`,
              })
              return row
            }

            if (row.durationSec !== undefined && row.durationSec !== null) {
              const durationCheck = validateOptionalPositiveDuration(row.durationSec as number)
              if (durationCheck !== true) {
                errors.push({
                  message: durationCheck,
                  path: `videos.${index}.durationSec`,
                })
              }
            }

            row.provider = parsed.provider
            row.videoId = parsed.videoId
            row.url = parsed.normalizedUrl
            return row
          })

          if (errors.length > 0) {
            throw new ValidationError({
              collection: collection?.slug,
              errors,
              req,
            })
          }

          return normalizedRows
        },
      ],
    },
    fields: [
      {
        name: 'provider',
        type: 'select',
        label: 'Nền tảng video',
        required: true,
        defaultValue: 'youtube',
        options: VIDEO_PROVIDER_OPTIONS,
        admin: {
          description: 'Chỉ chấp nhận YouTube hoặc Vimeo (BR-VID-01).',
        },
      },
      {
        name: 'url',
        type: 'text',
        label: 'Đường dẫn video',
        required: true,
        admin: {
          description:
            'Dán link YouTube (youtu.be, watch?v=, shorts/) hoặc Vimeo hợp lệ để server tự trích mã video.',
        },
      },
      {
        name: 'videoId',
        type: 'text',
        label: 'Mã video (tự trích xuất)',
        admin: {
          readOnly: true,
          description: 'Hệ thống tự động trích xuất từ đường dẫn video khi lưu.',
        },
      },
      {
        name: 'title',
        type: 'text',
        label: 'Tiêu đề video',
        required: true,
        admin: {
          description: 'Tiêu đề hiển thị cho người xem và phục vụ dữ liệu cấu trúc VideoObject.',
        },
      },
      {
        name: 'poster',
        type: 'upload',
        relationTo: 'media',
        label: 'Ảnh đại diện video (Poster)',
        admin: {
          description:
            'Ảnh tĩnh hiển thị trước khi bấm phát (façade click-to-play theo BR-VID-02, có alt tiếng Việt).',
        },
      },
      {
        name: 'durationSec',
        type: 'number',
        label: 'Thời lượng (giây)',
        min: 1,
        validate: validateOptionalPositiveDuration,
        admin: {
          description: 'Thời lượng tính bằng giây (tùy chọn, dùng cho SEO VideoObject).',
        },
      },
      {
        name: 'caption',
        type: 'textarea',
        label: 'Chú thích video',
        admin: {
          description: 'Mô tả ngắn hiển thị bên dưới video (tùy chọn).',
        },
      },
      {
        name: 'featured',
        type: 'checkbox',
        label: 'Video nổi bật',
        defaultValue: false,
        admin: {
          description: 'Đánh dấu để ưu tiên hiển thị đầu tiên trong danh sách video.',
        },
      },
    ],
  }
}
