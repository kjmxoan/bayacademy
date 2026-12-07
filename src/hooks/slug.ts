import { type CheckboxField, type CollectionBeforeValidateHook, ValidationError } from 'payload'

import { isStaffField, nobodyField } from '@/access'
import { canChangeSlug, computeNextSlugLocked, isValidSlug, slugifyVi } from '@/lib/slug'

interface SlugHookOptions {
  sourceField: string
  shouldLockSlug: (data: Record<string, unknown>) => boolean
}

export function createSlugLockedField(): CheckboxField {
  return {
    name: 'slugLocked',
    type: 'checkbox',
    label: 'Khóa đường dẫn (Slug)',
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

export function createSlugBeforeValidateHook(
  options: SlugHookOptions,
): CollectionBeforeValidateHook {
  return ({ collection, data, operation, originalDoc, req }) => {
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

    if (operation === 'update' && rawNextSlug !== undefined) {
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
