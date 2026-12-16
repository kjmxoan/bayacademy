import Link from 'next/link'
import type { DefaultServerCellComponentProps } from 'payload'
import { formatAdminURL } from 'payload/shared'
import React, { cache } from 'react'

import { extractRelationId } from '@/lib/seo'

import { AdminIcon } from '../AdminNavIcons'

const MEDIA_FIELD_BY_COLLECTION: Record<string, string> = {
  courses: 'heroImage',
  projects: 'cover',
  posts: 'cover',
}

interface ResolvedThumb {
  url: string
  alt: string
}

function extractThumbFromMediaObject(raw: unknown): ResolvedThumb | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const media = raw as {
    url?: unknown
    thumbnailURL?: unknown
    alt?: unknown
    sizes?: {
      thumbnail?: { url?: unknown } | null
      card?: { url?: unknown } | null
    } | null
  }
  const candidates = [
    media.sizes?.thumbnail?.url,
    media.thumbnailURL,
    media.sizes?.card?.url,
    media.url,
  ]
  const url = candidates.find((c): c is string => typeof c === 'string' && c.trim().length > 0)
  if (!url) {
    return null
  }
  const alt = typeof media.alt === 'string' ? media.alt.trim() : ''
  return { url: url.trim(), alt }
}

const fetchMediaThumbById = cache(
  async (
    payload: DefaultServerCellComponentProps['payload'],
    mediaId: number | string,
  ): Promise<ResolvedThumb | null> => {
    try {
      const doc = await payload.findByID({
        collection: 'media',
        id: mediaId,
        depth: 0,
        overrideAccess: true,
        select: {
          url: true,
          thumbnailURL: true,
          alt: true,
          sizes: true,
        },
      })
      return extractThumbFromMediaObject(doc)
    } catch {
      return null
    }
  },
)

/**
 * UX-10: Custom title column cell for Courses, Projects, and Posts.
 * Renders a 40x40 rounded cover thumbnail (or neutral grey placeholder when absent) beside the title link.
 */
export async function ThumbnailTitleCell(props: DefaultServerCellComponentProps) {
  const { cellData, collectionSlug, link, linkURL, payload, rowData } = props

  const title =
    typeof cellData === 'string' && cellData.trim().length > 0
      ? cellData.trim()
      : rowData?.id !== undefined
        ? `#${String(rowData.id)}`
        : '—'

  const mediaFieldName = collectionSlug ? MEDIA_FIELD_BY_COLLECTION[collectionSlug] : undefined
  const rawMedia =
    mediaFieldName && rowData && typeof rowData === 'object'
      ? (rowData as Record<string, unknown>)[mediaFieldName]
      : undefined

  let thumb = extractThumbFromMediaObject(rawMedia)
  if (!thumb) {
    const mediaId = extractRelationId(rawMedia)
    if (mediaId !== undefined && payload) {
      thumb = await fetchMediaThumbById(payload, mediaId)
    }
  }

  const adminRoute = payload?.config?.routes?.admin || '/admin'
  const resolvedHref =
    linkURL ||
    (collectionSlug && rowData?.id !== undefined
      ? formatAdminURL({
          adminRoute,
          path: `/collections/${collectionSlug}/${encodeURIComponent(String(rowData.id))}`,
        })
      : null)

  const inner = (
    <>
      <span className="bay-thumb-box" aria-hidden={!thumb}>
        {thumb ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={thumb.url}
              alt={thumb.alt || title}
              width={40}
              height={40}
              className="bay-thumb-img"
              loading="lazy"
            />
          </>
        ) : (
          <span className="bay-thumb-placeholder">
            <AdminIcon name="media" size={16} />
          </span>
        )}
      </span>
      <span className="bay-thumb-title-text">{title}</span>
    </>
  )

  if (link !== false && resolvedHref) {
    return (
      <Link
        href={resolvedHref}
        className="bay-thumb-title-cell"
        data-testid="thumbnail-title-cell"
        prefetch={false}
      >
        {inner}
      </Link>
    )
  }

  return (
    <span className="bay-thumb-title-cell" data-testid="thumbnail-title-cell">
      {inner}
    </span>
  )
}

export default ThumbnailTitleCell
