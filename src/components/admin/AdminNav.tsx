import type { NavPreferences, ServerProps } from 'payload'
import { PREFERENCE_KEYS } from 'payload/shared'
import React from 'react'

import { isAdminUser } from '@/access'
import {
  ADMIN_CUSTOM_NAV_ITEMS,
  ADMIN_GROUP_LIST,
  type AdminGroup,
  isCustomNavItemVisibleForUser,
} from '@/collections/admin-groups'
import { loadAdminNewRegistrationCount } from '@/lib/admin-dashboard'
import { extractSidebarDiskUsage } from '@/lib/admin-ui-helpers'
import { computeFixedLogoDimensions, resolveBrandLogoForSurface } from '@/lib/branding'
import { loadSiteSeoSettings } from '@/lib/site-seo'
import { readSystemStatus } from '@/lib/system-status'
import { getTranslation } from '@payloadcms/translations'
import { EntityType, type EntityToGroup, groupNavItems } from '@payloadcms/ui/shared'

import {
  AdminNavClient,
  type SerializedAdminNavBrand,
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
  const isAdmin = isAdminUser(user)

  const [navPreferences, newRegistrationCount, siteSeo] = await Promise.all([
    readNavPrefs(payload, user),
    loadAdminNewRegistrationCount(payload, user),
    loadSiteSeoSettings(),
  ])

  const diskUsage = isAdmin ? extractSidebarDiskUsage(readSystemStatus()) : null

  const darkLogo = resolveBrandLogoForSurface(siteSeo, 'dark')
  const logoDims = darkLogo ? computeFixedLogoDimensions(darkLogo, 28, 168) : null
  const brand: SerializedAdminNavBrand = {
    siteName: siteSeo.siteName || 'BAY Academy',
    logoUrl: darkLogo?.url ?? null,
    logoWidth: logoDims?.width ?? null,
    logoHeight: logoDims?.height ?? null,
  }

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
          iconKey: entity.slug,
          label: getTranslation(entity.label, i18n),
          id: `nav-${entity.slug}`,
          badgeCount:
            entity.slug === 'registrations' && newRegistrationCount && newRegistrationCount > 0
              ? newRegistrationCount
              : undefined,
        })
      } else {
        existing.push({
          kind: 'global',
          slug: entity.slug,
          iconKey: entity.slug,
          label: getTranslation(entity.label, i18n),
          id: `nav-global-${entity.slug}`,
        })
      }
    }
    itemsByGroup.set(groupLabel, existing)
  }

  // Merge role-scoped custom views directly into their designated groups
  for (const customItem of ADMIN_CUSTOM_NAV_ITEMS) {
    if (!isCustomNavItemVisibleForUser(customItem, user)) {
      continue
    }
    const existing = itemsByGroup.get(customItem.group) ?? []
    const serialized: SerializedAdminNavItem = {
      kind: 'custom',
      href: customItem.href,
      iconKey: customItem.id,
      label: customItem.label,
      id: `nav-custom-${customItem.id}`,
      testId: customItem.testId,
    }
    if (customItem.position === 'start') {
      existing.unshift(serialized)
    } else {
      existing.push(serialized)
    }
    itemsByGroup.set(customItem.group, existing)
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

  return (
    <AdminNavClient
      brand={brand}
      diskUsage={diskUsage}
      groups={serializedGroups}
      navPreferences={navPreferences}
    />
  )
}
