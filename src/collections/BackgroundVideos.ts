import crypto from 'node:crypto'
import path from 'node:path'

import { type CollectionConfig, ValidationError } from 'payload'

import { backgroundVideoAccess, nobodyField } from '@/access'
import { ADMIN_GROUPS, hideUnlessEditorOrAdmin } from '@/collections/admin-groups'
import { resolveMediaDir } from '@/collections/Media'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'
import {
  ALLOWED_BACKGROUND_VIDEO_MIME_TYPES,
  type ParsedMp4Metadata,
  validateBackgroundVideoUpload,
} from '@/lib/mp4-metadata'

export const BACKGROUND_VIDEO_CACHE_CONTROL = 'public, max-age=31536000, immutable'

export function resolveBackgroundVideosDir(
  env: Record<string, string | undefined> = process.env,
): string {
  return path.join(resolveMediaDir(env), 'background-videos')
}

export function buildContentHashedMp4Filename(originalName: string, data: Buffer): string {
  const hash = crypto.createHash('sha256').update(data).digest('hex').slice(0, 8)
  const baseName = path.basename(originalName || 'hero-video.mp4')
  const withoutExt = baseName.replace(/\.[^.]+$/, '') || 'hero-video'
  const safeStem =
    withoutExt
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'hero-video'

  if (safeStem.endsWith(`-${hash}`)) {
    return `${safeStem}.mp4`
  }
  return `${safeStem}-${hash}.mp4`
}

export function applyBackgroundVideoResponseHeaders(headers: Headers): Headers {
  const contentType = headers.get('content-type')?.toLowerCase() ?? ''
  if (contentType.startsWith('video/mp4')) {
    headers.set('Content-Type', 'video/mp4')
    headers.set('Cache-Control', BACKGROUND_VIDEO_CACHE_CONTROL)
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set('Accept-Ranges', 'bytes')
  }
  return headers
}

function validateRequiredText(label: string) {
  return (value: string | null | undefined): true | string => {
    if (!value || value.trim().length === 0) {
      return `Vui lòng nhập ${label}.`
    }
    return true
  }
}

export const BackgroundVideos: CollectionConfig = {
  slug: 'background-videos',
  labels: {
    singular: 'Video nền',
    plural: 'Video nền',
  },
  admin: {
    group: ADMIN_GROUPS.ADVANCED,
    hidden: hideUnlessEditorOrAdmin,
    useAsTitle: 'title',
    defaultColumns: ['title', 'durationSeconds', 'width', 'height', 'filesize', 'updatedAt'],
    description:
      'Kho video MP4 không tiếng (tối đa 15 MB và 35 giây) dùng làm video nền chuyển động ở đầu trang chủ.',
  },
  access: backgroundVideoAccess,
  hooks: {
    beforeOperation: [
      ({ args, operation, req }) => {
        if ((operation === 'create' || operation === 'update') && req.file) {
          const validation = validateBackgroundVideoUpload({
            mimeType: req.file.mimetype,
            sizeBytes: req.file.size,
            data: req.file.data,
          })

          if (!validation.ok) {
            throw new ValidationError({
              collection: 'background-videos',
              errors: [
                {
                  message: validation.message,
                  path: 'file',
                },
              ],
              req,
            })
          }

          req.file.name = buildContentHashedMp4Filename(req.file.name, req.file.data)
          req.context.parsedBackgroundVideo = validation.metadata
        }
        return args
      },
    ],
    beforeChange: [
      ({ data, originalDoc, req }) => {
        const parsed = req.context.parsedBackgroundVideo as ParsedMp4Metadata | undefined
        if (parsed) {
          data.durationSeconds = parsed.durationSeconds
          data.width = parsed.width ?? null
          data.height = parsed.height ?? null
          return data
        }

        if (originalDoc && typeof originalDoc === 'object') {
          const orig = originalDoc as Record<string, unknown>
          if ('durationSeconds' in orig) {
            data.durationSeconds = orig.durationSeconds
          }
          if ('width' in orig) {
            data.width = orig.width
          }
          if ('height' in orig) {
            data.height = orig.height
          }
        }
        return data
      },
    ],
    afterChange: [createRevalidateAfterChangeHook('background-videos')],
    afterDelete: [createRevalidateAfterDeleteHook('background-videos')],
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Tiêu đề video nền',
      required: true,
      validate: validateRequiredText('tiêu đề video nền'),
      admin: {
        description:
          'Tên gợi nhớ để biên tập viên chọn khi gắn vào Hero trang chủ (ví dụ: Showreel bay FPV 2026 - Máy tính).',
      },
    },
    {
      name: 'alt',
      type: 'text',
      label: 'Mô tả ngắn (trình đọc màn hình)',
      required: true,
      validate: validateRequiredText('mô tả ngắn cho trình đọc màn hình'),
      admin: {
        description:
          'Mô tả ngắn nội dung cảnh quay bằng tiếng Việt phục vụ người dùng sử dụng trình đọc màn hình (bắt buộc).',
      },
    },
    {
      name: 'durationSeconds',
      type: 'number',
      label: 'Thời lượng (giây)',
      access: {
        create: nobodyField,
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description:
          'Tự động đọc thời lượng từ tệp video MP4 khi tải lên (tối đa 35 giây, không sửa tay).',
      },
    },
  ],
  upload: {
    staticDir: resolveBackgroundVideosDir(),
    focalPoint: false,
    mimeTypes: [...ALLOWED_BACKGROUND_VIDEO_MIME_TYPES],
    modifyResponseHeaders: ({ headers }) => applyBackgroundVideoResponseHeaders(headers),
  },
}
