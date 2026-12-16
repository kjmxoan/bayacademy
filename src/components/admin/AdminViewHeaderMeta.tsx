import type { ServerProps } from 'payload'
import React from 'react'

import { DEFAULT_ALMOST_FULL_SEATS } from '@/domain/class'
import { extractRelationId } from '@/lib/seo'

import { AdminEditHeaderMetaClient } from './AdminEditHeaderMetaClient'

type ViewHeaderMetaProps = Partial<ServerProps> & {
  collectionSlug?: string
  description?: string
  id?: number | string
}

/**
 * UX-10: Unified `collection.admin.components.Description` component.
 * - On List views: shows the collection's plain-Vietnamese description.
 * - On Edit/Create views: NEVER repeats the collection description; instead displays
 *   the public URL path (when the collection has a slug) OR the live business status badge
 *   for Classes computed via `computeClassStatus()`.
 */
export async function AdminViewHeaderMeta(props: ViewHeaderMetaProps) {
  const { collectionSlug, description, id, payload } = props

  let classSeatsTaken = 0
  let almostFullSeats = DEFAULT_ALMOST_FULL_SEATS

  if (collectionSlug === 'classes' && id !== undefined && id !== null && id !== '' && payload) {
    const classId = extractRelationId(id)
    if (classId !== undefined) {
      const [seatsRes, settingsRes] = await Promise.all([
        payload
          .count({
            collection: 'registrations',
            where: {
              and: [{ class: { equals: classId } }, { status: { in: ['HELD', 'PAID'] } }],
            },
            overrideAccess: true,
          })
          .catch(() => ({ totalDocs: 0 })),
        payload
          .findGlobal({
            slug: 'site-settings',
            depth: 0,
            overrideAccess: true,
          })
          .catch(() => null),
      ])
      classSeatsTaken = seatsRes.totalDocs
      const configuredThreshold = settingsRes?.thresholds?.almostFullSeats
      if (
        typeof configuredThreshold === 'number' &&
        Number.isInteger(configuredThreshold) &&
        configuredThreshold >= 1
      ) {
        almostFullSeats = configuredThreshold
      }
    }
  }

  return (
    <AdminEditHeaderMetaClient
      collectionSlug={collectionSlug}
      description={typeof description === 'string' ? description : undefined}
      classSeatsTaken={classSeatsTaken}
      almostFullSeats={almostFullSeats}
    />
  )
}

export default AdminViewHeaderMeta
