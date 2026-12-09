import type { CollectionBeforeValidateHook } from 'payload'

import { applySeoFallback, type SeoMetaInput } from '@/lib/seo'

interface SeoFallbackHookOptions {
  titleField: string
  descriptionField?: string
  imageField?: string
}

export function createSeoFallbackBeforeValidateHook(
  options: SeoFallbackHookOptions,
): CollectionBeforeValidateHook {
  return async ({ data, originalDoc, req }) => {
    if (!data) {
      return data
    }

    const originalRecord =
      originalDoc && typeof originalDoc === 'object'
        ? (originalDoc as Record<string, unknown>)
        : undefined

    const title =
      typeof data[options.titleField] === 'string'
        ? (data[options.titleField] as string)
        : typeof originalRecord?.[options.titleField] === 'string'
          ? (originalRecord[options.titleField] as string)
          : undefined

    const summary = options.descriptionField
      ? typeof data[options.descriptionField] === 'string'
        ? (data[options.descriptionField] as string)
        : typeof originalRecord?.[options.descriptionField] === 'string'
          ? (originalRecord[options.descriptionField] as string)
          : undefined
      : undefined

    const image = options.imageField
      ? data[options.imageField] !== undefined
        ? data[options.imageField]
        : originalRecord?.[options.imageField]
      : undefined

    const incomingMeta =
      data.meta && typeof data.meta === 'object' ? (data.meta as SeoMetaInput) : undefined
    const existingMeta =
      originalRecord?.meta && typeof originalRecord.meta === 'object'
        ? (originalRecord.meta as SeoMetaInput)
        : undefined

    const mergedMeta: SeoMetaInput = {
      title: incomingMeta?.title !== undefined ? incomingMeta.title : existingMeta?.title,
      description:
        incomingMeta?.description !== undefined
          ? incomingMeta.description
          : existingMeta?.description,
      image: incomingMeta?.image !== undefined ? incomingMeta.image : existingMeta?.image,
    }

    let siteName: string | null = null
    if (!mergedMeta.title?.trim() && req?.payload) {
      try {
        const settings = await req.payload.findGlobal({
          slug: 'site-settings',
          depth: 0,
          overrideAccess: true,
        })
        siteName = settings.siteName
      } catch {
        // Fall back to default siteName if global lookup fails
      }
    }

    data.meta = applySeoFallback({
      title,
      summary,
      image,
      meta: mergedMeta,
      siteName,
    })

    return data
  }
}
