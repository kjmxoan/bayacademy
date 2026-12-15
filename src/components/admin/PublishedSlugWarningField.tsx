'use client'

import { useDocumentInfo, useFormFields } from '@payloadcms/ui'
import React from 'react'

import { PUBLISHED_SLUG_WARNING_MESSAGE } from '@/fields/form-helpers'

/**
 * UX-07: Prominent warning shown below the `slug` field whenever editing a published document.
 * Highlights further if the user changes the slug from its persisted value.
 */
export function PublishedSlugWarningField() {
  const { hasPublishedDoc, id, initialData } = useDocumentInfo()
  const currentSlug = useFormFields(([fields]) => fields?.slug?.value)

  const initialRecord =
    initialData && typeof initialData === 'object'
      ? (initialData as Record<string, unknown>)
      : undefined

  const isSaved = id !== undefined && id !== null && String(id).trim() !== ''
  if (!isSaved) {
    return null
  }

  const isPublishedOrLocked =
    hasPublishedDoc === true ||
    initialRecord?._status === 'published' ||
    initialRecord?.slugLocked === true

  if (!isPublishedOrLocked) {
    return null
  }

  const savedSlug = typeof initialRecord?.slug === 'string' ? initialRecord.slug.trim() : ''
  const editedSlug = typeof currentSlug === 'string' ? currentSlug.trim() : savedSlug
  const isSlugModified = savedSlug.length > 0 && editedSlug !== savedSlug

  return (
    <div
      role="alert"
      className={`bay-slug-warning${isSlugModified ? ' bay-slug-warning--danger' : ''}`}
      data-testid="published-slug-warning"
      data-slug-dirty={isSlugModified ? 'true' : 'false'}
    >
      <strong className="bay-slug-warning__title">{PUBLISHED_SLUG_WARNING_MESSAGE}.</strong>
      <p className="bay-slug-warning__desc">
        {isSlugModified
          ? 'Bạn đang thay đổi đường dẫn đã xuất bản. Hãy bật ô "Cho phép đổi đường dẫn" bên dưới (chỉ Quản trị viên) để hệ thống tự tạo chuyển hướng 301.'
          : 'Nếu bắt buộc phải đổi, Quản trị viên bật ô "Cho phép đổi đường dẫn" bên dưới để tự tạo chuyển hướng 301.'}
      </p>
    </div>
  )
}
