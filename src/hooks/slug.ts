import { type CollectionBeforeValidateHook, ValidationError } from 'payload'

import { canChangeSlug, isValidSlug, slugifyVi } from '@/lib/slug'

interface SlugHookOptions {
  sourceField: string
  isPublishedDoc: (doc: Record<string, unknown> | undefined) => boolean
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

    const rawNextSlug = typeof data.slug === 'string' ? data.slug.trim() : undefined

    if (operation === 'update' && rawNextSlug !== undefined) {
      const check = canChangeSlug({
        isPublished: options.isPublishedDoc(originalRecord),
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

    return data
  }
}
