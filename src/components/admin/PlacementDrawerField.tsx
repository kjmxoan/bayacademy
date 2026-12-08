import type { UIFieldServerProps } from 'payload'
import React from 'react'

import { isPlacementDrawerCollection, type PlacementDrawerState } from '@/domain/placement'
import { listPlacementsForContent } from '@/lib/placement-drawer'

import { PlacementDrawerClient } from './PlacementDrawerClient'

export async function PlacementDrawerField({
  collectionSlug,
  id,
  payload,
  req,
}: UIFieldServerProps) {
  if (!collectionSlug || !isPlacementDrawerCollection(collectionSlug)) {
    return null
  }

  if (id === undefined || id === null || id === '') {
    return (
      <PlacementDrawerClient
        collectionSlug={collectionSlug}
        initialDocId={null}
        initialState={null}
      />
    )
  }

  let initialState: PlacementDrawerState = {
    canManage: false,
    items: [],
    availableSlots: [],
  }

  try {
    initialState = await listPlacementsForContent(payload, {
      collectionSlug,
      docId: id,
      user: req.user,
    })
  } catch {
    initialState = {
      canManage: false,
      items: [],
      availableSlots: [],
    }
  }

  return (
    <PlacementDrawerClient
      collectionSlug={collectionSlug}
      initialDocId={id}
      initialState={initialState}
    />
  )
}

export default PlacementDrawerField
