'use client'

import { useDocumentInfo, useFormFields } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'
import React from 'react'

import { computeClassStatus, DEFAULT_ALMOST_FULL_SEATS } from '@/domain/class'
import {
  resolveClassAdminBadge,
  resolveDisplayedClassPublishStatus,
  resolveEditPublicUrlPath,
} from '@/lib/admin-ui-helpers'

import { AdminIcon } from './AdminNavIcons'

export interface AdminEditHeaderMetaClientProps {
  collectionSlug?: string
  description?: string
  classSeatsTaken?: number
  almostFullSeats?: number
}

function isCollectionListPath(pathname: string, collectionSlug: string | undefined): boolean {
  if (!collectionSlug) {
    return false
  }
  const normalized = pathname.replace(/\/+$/, '')
  return normalized.endsWith(`/collections/${collectionSlug}`)
}

function ClassEditHeaderBadge({
  seatsTaken,
  almostFullSeats,
}: {
  seatsTaken: number
  almostFullSeats: number
}) {
  const { id, initialData } = useDocumentInfo()
  const liveFields = useFormFields(([fields]) => ({
    _status: fields?._status?.value,
    publishStatus: fields?.publishStatus?.value,
    startDate: fields?.startDate?.value,
    endDate: fields?.endDate?.value,
    registrationDeadline: fields?.registrationDeadline?.value,
    capacity: fields?.capacity?.value,
    manuallyClosed: fields?.manuallyClosed?.value,
    postponed: fields?.postponed?.value,
  }))

  const isSaved = id !== undefined && id !== null && String(id).trim() !== ''
  if (!isSaved) {
    return null
  }

  const initialRecord =
    initialData && typeof initialData === 'object'
      ? (initialData as Record<string, unknown>)
      : undefined

  const startDate = liveFields.startDate ?? initialRecord?.startDate
  if (!startDate || (typeof startDate !== 'string' && !(startDate instanceof Date))) {
    return null
  }

  const rawCapacity = liveFields.capacity ?? initialRecord?.capacity
  const capacity = typeof rawCapacity === 'number' && Number.isFinite(rawCapacity) ? rawCapacity : 1

  const effectiveDocStatus = liveFields._status ?? initialRecord?._status
  const effectivePublishStatus = resolveDisplayedClassPublishStatus({
    publishStatus: liveFields.publishStatus ?? initialRecord?.publishStatus,
    _status: effectiveDocStatus,
  })

  let badge: ReturnType<typeof resolveClassAdminBadge> | null = null
  try {
    const computed = computeClassStatus(
      {
        _status: effectiveDocStatus === 'published' ? 'published' : 'draft',
        publishStatus: effectivePublishStatus,
        startDate,
        endDate: (liveFields.endDate ?? initialRecord?.endDate ?? null) as string | Date | null,
        registrationDeadline: (liveFields.registrationDeadline ??
          initialRecord?.registrationDeadline ??
          null) as string | Date | null,
        capacity,
        manuallyClosed: Boolean(liveFields.manuallyClosed ?? initialRecord?.manuallyClosed),
        postponed: Boolean(liveFields.postponed ?? initialRecord?.postponed),
      },
      {
        now: new Date(),
        seatsTaken,
        almostFullSeats,
      },
    )
    badge = resolveClassAdminBadge(computed)
  } catch {
    badge = null
  }

  if (!badge) {
    return null
  }

  return (
    <span
      className={`bay-status-pill bay-status-pill--${badge.tone} bay-edit-class-badge`}
      data-edit-meta-kind="class-badge"
      data-testid="edit-class-status-badge"
    >
      <span className="bay-status-pill-dot" aria-hidden="true" />
      <span>{badge.label}</span>
    </span>
  )
}

function EditPublicSlugLine({ collectionSlug }: { collectionSlug: string }) {
  const { id, initialData } = useDocumentInfo()
  const formSlug = useFormFields(([fields]) => fields?.slug?.value)
  const formStatus = useFormFields(([fields]) => fields?._status?.value)

  const initialRecord =
    initialData && typeof initialData === 'object'
      ? (initialData as Record<string, unknown>)
      : undefined

  const rawSlug =
    typeof formSlug === 'string' && formSlug.trim()
      ? formSlug
      : typeof initialRecord?.slug === 'string'
        ? initialRecord.slug
        : ''

  const publicPath = resolveEditPublicUrlPath(collectionSlug, rawSlug)
  if (!publicPath) {
    return null
  }

  const isSaved = id !== undefined && id !== null && String(id).trim() !== ''
  const effectiveStatus =
    typeof formStatus === 'string'
      ? formStatus
      : typeof initialRecord?._status === 'string'
        ? initialRecord._status
        : undefined
  const isPublished = isSaved && effectiveStatus === 'published'

  return (
    <div
      className="bay-edit-public-url"
      data-edit-meta-kind="public-url"
      data-testid="edit-public-slug-path"
    >
      <AdminIcon name="link" size={14} className="bay-edit-public-url-icon" />
      {isPublished ? (
        <a
          href={publicPath}
          target="_blank"
          rel="noopener noreferrer"
          className="bay-edit-public-url-link"
        >
          {publicPath}
        </a>
      ) : (
        <span className="bay-edit-public-url-text">{publicPath}</span>
      )}
    </div>
  )
}

export function AdminEditHeaderMetaClient({
  collectionSlug,
  description,
  classSeatsTaken = 0,
  almostFullSeats = DEFAULT_ALMOST_FULL_SEATS,
}: AdminEditHeaderMetaClientProps) {
  const pathname = usePathname() ?? ''

  // List view: show standard collection description below the H1 + "+ Tạo mới" header
  if (isCollectionListPath(pathname, collectionSlug)) {
    if (!description) {
      return null
    }
    return <div className="view-description bay-list-description">{description}</div>
  }

  // Edit / Create view: NEVER repeat collection description
  if (collectionSlug === 'classes') {
    return <ClassEditHeaderBadge seatsTaken={classSeatsTaken} almostFullSeats={almostFullSeats} />
  }

  if (collectionSlug) {
    return <EditPublicSlugLine collectionSlug={collectionSlug} />
  }

  return null
}
