import type { NavPreferences, ServerProps } from 'payload'
import { PREFERENCE_KEYS } from 'payload/shared'
import React from 'react'

import { isAdminUser } from '@/access'
import {
  ADMIN_CUSTOM_NAV_ITEMS,
  ADMIN_GROUP_LIST,
  type AdminGroup,
} from '@/collections/admin-groups'
import { getTranslation } from '@payloadcms/translations'
import { EntityType, type EntityToGroup, groupNavItems } from '@payloadcms/ui/shared'

import {
  AdminNavClient,
  type SerializedAdminNavGroup,
  type SerializedAdminNavItem,
} from './AdminNavClient'

async function readNavPrefs(
  payload: ServerProps['payload'],
  user: ServerProps['user'],
): Promise<NavPreferences | null> {
  if (!user || user.id === undefined || user.id === null) {
    return null
  }
  const userCollection =
    'collection' in user && typeof user.collection === 'string' ? user.collection : 'users'
  try {
    const res = await payload.find({
      collection: 'payload-preferences',
      depth: 0,
      limit: 1,
      pagination: false,
      overrideAccess: true,
      where: {
        and: [
          { key: { equals: PREFERENCE_KEYS.NAV } },
          { 'user.relationTo': { equals: userCollection } },
          { 'user.value': { equals: user.id } },
        ],
      },
    })
    return (res.docs[0]?.value as NavPreferences | undefined) ?? null
  } catch {
    return null
  }
}

export async function AdminNav(props: ServerProps) {
  const { i18n, payload, permissions, user, visibleEntities } = props

  if (!payload?.config || !visibleEntities) {
    return null
  }

  const { collections, globals } = payload.config

  const entitiesToGroup: EntityToGroup[] = [
    ...collections
      .filter(({ slug }) => visibleEntities.collections.includes(slug))
      .map((collection): EntityToGroup => ({
        type: EntityType.collection,
        entity: collection,
      })),
    ...globals
      .filter(({ slug }) => visibleEntities.globals.includes(slug))
      .map((global): EntityToGroup => ({
        type: EntityType.global,
        entity: global,
      })),
  ]

  const rawGroups = groupNavItems(entitiesToGroup, permissions!, i18n)

  const itemsByGroup = new Map<string, SerializedAdminNavItem[]>()

  for (const rawGroup of rawGroups) {
    const groupLabel = rawGroup.label
    const existing = itemsByGroup.get(groupLabel) ?? []
    for (const entity of rawGroup.entities) {
      if (entity.type === EntityType.collection) {
        existing.push({
          kind: 'collection',
          slug: entity.slug,
          label: getTranslation(entity.label, i18n),
          id: `nav-${entity.slug}`,
        })
      } else {
        existing.push({
          kind: 'global',
          slug: entity.slug,
          label: getTranslation(entity.label, i18n),
          id: `nav-global-${entity.slug}`,
        })
      }
    }
    itemsByGroup.set(groupLabel, existing)
  }

  // Merge Admin-only custom views directly into their designated groups
  if (isAdminUser(user)) {
    for (const customItem of ADMIN_CUSTOM_NAV_ITEMS) {
      const existing = itemsByGroup.get(customItem.group) ?? []
      existing.push({
        kind: 'custom',
        href: customItem.href,
        label: customItem.label,
        id: `nav-custom-${customItem.id}`,
        testId: customItem.testId,
      })
      itemsByGroup.set(customItem.group, existing)
    }
  }

  // Sort strictly according to ADMIN_GROUP_LIST, followed by any unexpected custom groups
  const orderedLabels: string[] = [
    ...ADMIN_GROUP_LIST.filter((label) => (itemsByGroup.get(label)?.length ?? 0) > 0),
    ...Array.from(itemsByGroup.keys()).filter(
      (label) =>
        !(ADMIN_GROUP_LIST as readonly string[]).includes(label) &&
        (itemsByGroup.get(label)?.length ?? 0) > 0,
    ),
  ]

  const serializedGroups: SerializedAdminNavGroup[] = orderedLabels.map((label) => ({
    label: label as AdminGroup,
    items: itemsByGroup.get(label) ?? [],
  }))

  const navPreferences = await readNavPrefs(payload, user)

  return <AdminNavClient groups={serializedGroups} navPreferences={navPreferences} />
}
