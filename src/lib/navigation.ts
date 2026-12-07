import type { Payload } from 'payload'

import {
  type NavContentTarget,
  type NavigationFeatureFlag,
  type NavigationFeatures,
  type NavPageTarget,
  type NavTermTarget,
  type RawFooterColumn,
  type RawNavigationItem,
  type ResolvedNavigation,
  resolveNavigation,
} from '@/domain/navigation'
import { isUrlCollectionSlug } from '@/domain/redirects'

function resolveTermBasePath(appliesTo: readonly string[] | null | undefined): string {
  if (!appliesTo || appliesTo.length === 0) {
    return '/courses/'
  }
  if (appliesTo.includes('courses')) {
    return '/courses/'
  }
  if (appliesTo.includes('projects')) {
    return '/projects/'
  }
  if (appliesTo.includes('posts')) {
    return '/blog/'
  }
  if (appliesTo.includes('services')) {
    return '/service/'
  }
  return '/courses/'
}

function mapRawMenuItem(raw: unknown): RawNavigationItem | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const item = raw as Record<string, unknown>
  const label = typeof item.label === 'string' ? item.label : ''
  const linkType = item.linkType
  if (linkType !== 'term' && linkType !== 'content' && linkType !== 'page' && linkType !== 'url') {
    return null
  }

  let termTarget: NavTermTarget | null = null
  if (linkType === 'term' && item.termTarget && typeof item.termTarget === 'object') {
    const term = item.termTarget as Record<string, unknown>
    const vocab =
      term.vocabulary && typeof term.vocabulary === 'object'
        ? (term.vocabulary as Record<string, unknown>)
        : null
    if (
      (typeof term.id === 'number' || typeof term.id === 'string') &&
      typeof term.slug === 'string'
    ) {
      termTarget = {
        id: term.id,
        slug: term.slug,
        visible: typeof term.visible === 'boolean' ? term.visible : true,
        vocabularyKey: typeof vocab?.key === 'string' ? vocab.key : null,
        vocabularyVisible: typeof vocab?.visible === 'boolean' ? vocab.visible : true,
        basePath: resolveTermBasePath(
          Array.isArray(vocab?.appliesTo) ? (vocab.appliesTo as string[]) : undefined,
        ),
      }
    }
  }

  let contentTarget: NavContentTarget | null = null
  if (linkType === 'content' && item.contentTarget && typeof item.contentTarget === 'object') {
    const poly = item.contentTarget as { relationTo?: unknown; value?: unknown }
    if (
      typeof poly.relationTo === 'string' &&
      isUrlCollectionSlug(poly.relationTo) &&
      poly.value &&
      typeof poly.value === 'object'
    ) {
      const doc = poly.value as Record<string, unknown>
      if (
        (typeof doc.id === 'number' || typeof doc.id === 'string') &&
        typeof doc.slug === 'string'
      ) {
        contentTarget = {
          relationTo: poly.relationTo,
          id: doc.id,
          slug: doc.slug,
          status: doc._status === 'published' || doc._status === 'draft' ? doc._status : null,
        }
      }
    }
  }

  let pageTarget: NavPageTarget | null = null
  if (linkType === 'page' && item.pageTarget && typeof item.pageTarget === 'object') {
    const page = item.pageTarget as Record<string, unknown>
    if (
      (typeof page.id === 'number' || typeof page.id === 'string') &&
      typeof page.slug === 'string'
    ) {
      pageTarget = {
        id: page.id,
        slug: page.slug,
        status: page._status === 'published' || page._status === 'draft' ? page._status : null,
      }
    }
  }

  const children = Array.isArray(item.children)
    ? item.children.map(mapRawMenuItem).filter((c): c is RawNavigationItem => c !== null)
    : undefined

  return {
    id: typeof item.id === 'string' ? item.id : undefined,
    label,
    linkType,
    visible: typeof item.visible === 'boolean' ? item.visible : true,
    featureFlag:
      item.featureFlag === 'store' ||
      item.featureFlag === 'accounts' ||
      item.featureFlag === 'onlinePayment'
        ? (item.featureFlag as NavigationFeatureFlag)
        : null,
    openInNewTab: item.openInNewTab === true,
    url: typeof item.url === 'string' ? item.url : null,
    termTarget,
    contentTarget,
    pageTarget,
    children,
  }
}

/**
 * Loads `navigation` and `site-settings.features` from PostgreSQL via Payload Local API,
 * then resolves public header & footer navigation via pure `resolveNavigation()`.
 */
export async function loadResolvedNavigation(payload: Payload): Promise<ResolvedNavigation> {
  const [settings, nav] = await Promise.all([
    payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    }),
    payload.findGlobal({
      slug: 'navigation',
      depth: 2,
      overrideAccess: true,
    }),
  ])

  const features: NavigationFeatures = {
    store: settings.features?.store === true,
    accounts: settings.features?.accounts === true,
    onlinePayment: settings.features?.onlinePayment === true,
  }

  const header = Array.isArray(nav.header)
    ? nav.header.map(mapRawMenuItem).filter((i): i is RawNavigationItem => i !== null)
    : []

  const footer: RawFooterColumn[] = Array.isArray(nav.footer)
    ? nav.footer.map((col) => ({
        id: typeof col.id === 'string' ? col.id : undefined,
        title: col.title,
        visible: col.visible,
        featureFlag:
          col.featureFlag === 'store' ||
          col.featureFlag === 'accounts' ||
          col.featureFlag === 'onlinePayment'
            ? col.featureFlag
            : null,
        items: Array.isArray(col.items)
          ? col.items.map(mapRawMenuItem).filter((i): i is RawNavigationItem => i !== null)
          : [],
      }))
    : []

  return resolveNavigation({ header, footer }, features)
}
