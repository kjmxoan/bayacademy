import { type CollectionConfig, ValidationError } from 'payload'

import { isAdminUser, mediaAccess } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'
import { MAX_BRAND_LOGO_FILE_SIZE_BYTES } from '@/lib/branding'
import { applySvgSecurityHeaders, sanitizeSvgContent } from '@/lib/svg-sanitizer'

export const ALLOWED_MEDIA_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const

export const ADMIN_BRAND_SVG_MIME_TYPE = 'image/svg+xml' as const

export const MEDIA_UPLOAD_MIME_TYPES = [
  ...ALLOWED_MEDIA_MIME_TYPES,
  ADMIN_BRAND_SVG_MIME_TYPE,
] as const

export const MAX_MEDIA_FILE_SIZE_BYTES = 10 * 1024 * 1024 // 10MB

export function resolveMediaDir(env: Record<string, string | undefined> = process.env): string {
  const configured = env.MEDIA_DIR?.trim()
  return configured && configured.length > 0 ? configured : './media'
}

function validateAltText(value: string | null | undefined): true | string {
  if (!value || value.trim().length === 0) {
    return 'Vui lòng nhập mô tả ảnh (alt) để hỗ trợ SEO và người dùng khiếm thị.'
  }
  return true
}

export const Media: CollectionConfig = {
  slug: 'media',
  labels: {
    singular: 'Tệp media',
    plural: 'Thư viện media',
  },
  admin: {
    group: ADMIN_GROUPS.WEBSITE_CONTENT,
    defaultColumns: ['filename', 'alt', 'mimeType', 'filesize', 'updatedAt'],
    description: 'Thư viện hình ảnh dùng chung cho khóa học, bài viết, giảng viên và trang tĩnh.',
  },
  access: mediaAccess,
  hooks: {
    beforeOperation: [
      ({ args, operation, req }) => {
        if ((operation === 'create' || operation === 'update') && req.file) {
          if (req.file.size > MAX_MEDIA_FILE_SIZE_BYTES) {
            throw new ValidationError({
              collection: 'media',
              errors: [
                {
                  message: 'Dung lượng tệp ảnh tối đa là 10MB.',
                  path: 'file',
                },
              ],
              req,
            })
          }

          const mime = req.file.mimetype.toLowerCase()
          const isSvgFilename = req.file.name.toLowerCase().endsWith('.svg')
          if (mime === ADMIN_BRAND_SVG_MIME_TYPE || isSvgFilename) {
            if (mime !== ADMIN_BRAND_SVG_MIME_TYPE) {
              throw new ValidationError({
                collection: 'media',
                errors: [
                  {
                    message: 'Tệp .svg phải có kiểu MIME hợp lệ image/svg+xml.',
                    path: 'file',
                  },
                ],
                req,
              })
            }
            if (req.user && !isAdminUser(req.user)) {
              throw new ValidationError({
                collection: 'media',
                errors: [
                  {
                    message: 'Chỉ Quản trị viên mới được tải lên tệp SVG cho logo hoặc favicon.',
                    path: 'file',
                  },
                ],
                req,
              })
            }
            if (req.file.size > MAX_BRAND_LOGO_FILE_SIZE_BYTES) {
              throw new ValidationError({
                collection: 'media',
                errors: [
                  {
                    message: 'Dung lượng tệp SVG thương hiệu tối đa là 1 MB.',
                    path: 'file',
                  },
                ],
                req,
              })
            }
            const sanitized = sanitizeSvgContent(req.file.data)
            if (!sanitized.ok) {
              throw new ValidationError({
                collection: 'media',
                errors: [
                  {
                    message:
                      'Tệp SVG không hợp lệ hoặc chứa thẻ/thuộc tính không nằm trong danh sách an toàn.',
                    path: 'file',
                  },
                ],
                req,
              })
            }
            const sanitizedBuffer = Buffer.from(sanitized.svg, 'utf8')
            req.file.data = sanitizedBuffer
            req.file.size = sanitizedBuffer.byteLength
          } else if (!(ALLOWED_MEDIA_MIME_TYPES as readonly string[]).includes(mime)) {
            throw new ValidationError({
              collection: 'media',
              errors: [
                {
                  message:
                    'Chỉ chấp nhận định dạng ảnh JPG, PNG, WebP hoặc AVIF (SVG chỉ dành cho Quản trị viên tải logo/favicon an toàn).',
                  path: 'file',
                },
              ],
              req,
            })
          }
        }
        return args
      },
    ],
    afterChange: [createRevalidateAfterChangeHook('media')],
    afterDelete: [createRevalidateAfterDeleteHook('media')],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      label: 'Mô tả hình ảnh',
      required: true,
      validate: validateAltText,
      admin: {
        description:
          'Mô tả ngắn nội dung ảnh bằng tiếng Việt (bắt buộc để hỗ trợ tìm kiếm và đọc màn hình).',
      },
    },
  ],
  upload: {
    staticDir: resolveMediaDir(),
    focalPoint: true,
    mimeTypes: [...MEDIA_UPLOAD_MIME_TYPES],
    adminThumbnail: 'thumbnail',
    modifyResponseHeaders: ({ headers }) => applySvgSecurityHeaders(headers),
    imageSizes: [
      {
        name: 'thumbnail',
        width: 400,
        height: 300,
        position: 'centre',
        formatOptions: {
          format: 'webp',
          options: { quality: 80 },
        },
      },
      {
        name: 'card',
        width: 800,
        height: 600,
        position: 'centre',
        formatOptions: {
          format: 'webp',
          options: { quality: 82 },
        },
      },
      {
        name: 'hero',
        width: 1600,
        height: undefined,
        position: 'centre',
        formatOptions: {
          format: 'webp',
          options: { quality: 85 },
        },
      },
    ],
  },
}
