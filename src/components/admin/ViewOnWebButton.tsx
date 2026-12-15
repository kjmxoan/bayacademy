'use client'

import { useDocumentInfo, useFormFields } from '@payloadcms/ui'
import React from 'react'

import { resolveViewOnWebTarget } from '@/lib/preview'

/**
 * UX-07: Top-of-form "Xem trên web" button for collections with public pages.
 * - Hidden when creating a new (unsaved) document.
 * - Published document: opens public canonical URL in a new tab.
 * - Draft document: opens authenticated `/api/preview` in a new tab.
 */
export function ViewOnWebButton() {
  const { collectionSlug, id, initialData } = useDocumentInfo()
  const formSlug = useFormFields(([fields]) => fields?.slug?.value)
  const formStatus = useFormFields(([fields]) => fields?._status?.value)

  const initialRecord =
    initialData && typeof initialData === 'object'
      ? (initialData as Record<string, unknown>)
      : undefined

  // Prefer saved slug so link always resolves to a real persisted route
  const savedSlug =
    typeof initialRecord?.slug === 'string' && initialRecord.slug.trim().length > 0
      ? initialRecord.slug
      : typeof formSlug === 'string'
        ? formSlug
        : ''

  const effectiveStatus =
    typeof initialRecord?._status === 'string'
      ? initialRecord._status
      : typeof formStatus === 'string'
        ? formStatus
        : undefined

  const target = resolveViewOnWebTarget({
    collection: collectionSlug,
    id,
    slug: savedSlug,
    status: effectiveStatus,
  })

  if (!target) {
    return null
  }

  return (
    <a
      href={target.href}
      target="_blank"
      rel="noopener noreferrer"
      className="bay-view-on-web-btn"
      data-testid="view-on-web-btn"
      data-view-mode={target.mode}
      title={
        target.mode === 'published'
          ? 'Mở trang công khai trong tab mới'
          : 'Mở bản xem trước nháp trong tab mới'
      }
    >
      <span>{target.label}</span>
      <span aria-hidden="true" className="bay-view-on-web-btn__arrow">
        ↗
      </span>
    </a>
  )
}
