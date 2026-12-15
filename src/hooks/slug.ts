import { type CheckboxField, type CollectionBeforeValidateHook, ValidationError } from 'payload'

import { isAdminField, isAdminUser, isStaffField, nobodyField } from '@/access'
import {
  buildContentPath,
  detectRedirectLoop,
  REDIRECT_ERROR_CODES,
  type UrlCollectionSlug,
} from '@/domain/redirects'
import { loadExistingRedirectEdges } from '@/hooks/redirects'
import { canChangeSlug, computeNextSlugLocked, isValidSlug, slugifyVi } from '@/lib/slug'

interface SlugHookOptions {
  sourceField: string
  shouldLockSlug: (data: Record<string, unknown>) => boolean
  urlCollection?: UrlCollectionSlug
}

export function createSlugLockedField(): CheckboxField {
  return {
    name: 'slugLocked',
    type: 'checkbox',
    label: 'Khóa đường dẫn',
    defaultValue: false,
    admin: {
      hidden: true,
      readOnly: true,
      description: 'Tự động bật sau khi xuất bản hoặc kích hoạt lần đầu để cố định URL.',
    },
    access: {
      read: isStaffField,
      create: nobodyField,
      update: nobodyField,
    },
  }
}

export function createAllowSlugChangeField(options?: { sidebar?: boolean }): CheckboxField {
  return {
    name: 'allowSlugChange',
    type: 'checkbox',
    label: 'Cho phép đổi đường dẫn (tự tạo chuyển hướng 301)',
    defaultValue: false,
    admin: {
      ...(options?.sidebar ? { position: 'sidebar' as const } : {}),
      description:
        'Chỉ quản trị viên bật khi bắt buộc đổi đường dẫn đã xuất bản; hệ thống tự tạo chuyển hướng 301.',
    },
    access: {
      read: isAdminField,
      create: nobodyField,
      update: isAdminField,
    },
  }
}

export function createSlugBeforeValidateHook(
  options: SlugHookOptions,
): CollectionBeforeValidateHook {
  return async ({ collection, context, data, operation, originalDoc, req }) => {
    if (!data) {
      return data
    }

    const originalRecord =
      originalDoc && typeof originalDoc === 'object'
        ? (originalDoc as Record<string, unknown>)
        : undefined
    const currentSlug = typeof originalRecord?.slug === 'string' ? originalRecord.slug : undefined

    // Always read lock state strictly from persisted originalDoc (never from incoming data).
    // On create (including duplicate), the new record starts unlocked until published/activated.
    const wasLocked = operation === 'update' && originalRecord?.slugLocked === true

    const rawNextSlug = typeof data.slug === 'string' ? data.slug.trim() : undefined

    // One-shot Admin override for authorized slug change (BR-URL-02)
    const contextRecord = context as Record<string, unknown> | undefined
    const allowSlugChangeAuthorized =
      Boolean(options.urlCollection) &&
      ((data.allowSlugChange === true && isAdminUser(req.user)) ||
        contextRecord?.allowSlugChange === true)

    if (operation === 'update' && rawNextSlug !== undefined && !allowSlugChangeAuthorized) {
      const check = canChangeSlug({
        isLocked: wasLocked,
        currentSlug,
        nextSlug: rawNextSlug,
      })
      if (!check.allowed) {
        throw new ValidationError({
          collection: collection.slug,
          errors: [{ message: check.message, path: 'slug' }],
          req,
        })
      }
    }

    // Always reset one-shot confirmation checkbox so subsequent saves remain protected
    if (options.urlCollection && 'allowSlugChange' in data) {
      data.allowSlugChange = false
    }

    let resolvedSlug = rawNextSlug
    if (!resolvedSlug) {
      if (operation === 'update' && currentSlug) {
        resolvedSlug = currentSlug
      } else {
        const sourceValue = data[options.sourceField]
        if (typeof sourceValue === 'string' && sourceValue.trim().length > 0) {
          resolvedSlug = slugifyVi(sourceValue)
        }
      }
    }

    if (resolvedSlug !== undefined) {
      if (!isValidSlug(resolvedSlug)) {
        throw new ValidationError({
          collection: collection.slug,
          errors: [
            {
              message:
                'Slug chỉ gồm chữ thường không dấu, chữ số và dấu gạch ngang (ví dụ: san-bay-hoa-lac).',
              path: 'slug',
            },
          ],
          req,
        })
      }
      data.slug = resolvedSlug
    }

    // BR-URL-02: Block setting a slug whose canonical URL collides with an active redirect
    // and pre-check loop safety when renaming a previously published document.
    if (options.urlCollection && resolvedSlug) {
      const candidatePath = buildContentPath(options.urlCollection, resolvedSlug)
      const isSlugSetOrChanged = operation === 'create' || resolvedSlug !== currentSlug

      if (isSlugSetOrChanged) {
        const conflict = await req.payload.find({
          collection: 'redirects',
          where: {
            from: {
              equals: candidatePath,
            },
          },
          limit: 1,
          depth: 0,
          overrideAccess: true,
          req,
        })

        if (conflict.totalDocs > 0) {
          throw new ValidationError({
            collection: collection.slug,
            errors: [
              {
                message: `${REDIRECT_ERROR_CODES.SLUG_CONFLICTS_WITH_REDIRECT}: Đường dẫn "${candidatePath}" đang trùng với một chuyển hướng URL đang hoạt động.`,
                path: 'slug',
              },
            ],
            req,
          })
        }
      }

      if (operation === 'update' && wasLocked && currentSlug && resolvedSlug !== currentSlug) {
        const oldPath = buildContentPath(options.urlCollection, currentSlug)
        const existingEdges = await loadExistingRedirectEdges(req)
        const loopCheck = detectRedirectLoop({
          candidate: { from: oldPath, to: candidatePath },
          existing: existingEdges,
        })

        if (loopCheck.hasLoop) {
          throw new ValidationError({
            collection: collection.slug,
            errors: [
              {
                message: `${REDIRECT_ERROR_CODES.REDIRECT_LOOP}: Đổi slug sẽ tạo vòng lặp chuyển hướng (${loopCheck.chain.join(' → ')}).`,
                path: 'slug',
              },
            ],
            req,
          })
        }
      }
    }

    // Permanently lock slug once published/active; never allow resetting back to false
    // (including via Local API overrideAccess: true).
    const shouldLockNow = options.shouldLockSlug(data as Record<string, unknown>)
    data.slugLocked = computeNextSlugLocked({
      wasLocked,
      shouldLockNow,
    })

    return data
  }
}
