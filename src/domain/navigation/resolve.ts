import {
  buildContentPath,
  normalizePublicInternalHref,
  type UrlCollectionSlug,
} from '@/domain/redirects'

export type NavigationFeatureFlag = 'store' | 'accounts' | 'onlinePayment'

export type NavigationLinkType = 'term' | 'content' | 'page' | 'url'

export interface NavigationFeatures {
  store: boolean
  accounts: boolean
  onlinePayment: boolean
}

export interface NavTermTarget {
  id: number | string
  slug: string
  visible?: boolean | null
  vocabularyKey?: string | null
  vocabularyVisible?: boolean | null
  basePath?: string | null
}

export interface NavContentTarget {
  relationTo: UrlCollectionSlug
  id: number | string
  slug: string
  status?: 'draft' | 'published' | null
}

export interface NavPageTarget {
  id: number | string
  slug: string
  status?: 'draft' | 'published' | null
}

export interface RawNavigationItem {
  id?: string | null
  label: string
  linkType: NavigationLinkType
  visible?: boolean | null
  featureFlag?: NavigationFeatureFlag | null
  openInNewTab?: boolean | null
  url?: string | null
  termTarget?: NavTermTarget | null
  contentTarget?: NavContentTarget | null
  pageTarget?: NavPageTarget | null
  children?: readonly RawNavigationItem[] | null
}

export interface RawFooterColumn {
  id?: string | null
  title: string
  visible?: boolean | null
  featureFlag?: NavigationFeatureFlag | null
  items?: readonly RawNavigationItem[] | null
}

export interface RawNavigationData {
  header?: readonly RawNavigationItem[] | null
  footer?: readonly RawFooterColumn[] | null
}

export interface ResolvedNavigationItem {
  id?: string
  label: string
  href: string
  openInNewTab: boolean
  children: ResolvedNavigationItem[]
}

export interface ResolvedFooterColumn {
  id?: string
  title: string
  items: ResolvedNavigationItem[]
}

export interface ResolvedNavigation {
  header: ResolvedNavigationItem[]
  footer: ResolvedFooterColumn[]
}

export function isSafeNavigationUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) {
    return false
  }
  const trimmed = rawUrl.trim()
  if (!trimmed || /\s/.test(trimmed)) {
    return false
  }
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//')
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function isFeatureEnabled(
  flag: NavigationFeatureFlag | null | undefined,
  features: NavigationFeatures,
): boolean {
  if (!flag) {
    return true
  }
  return features[flag] === true
}

function resolveItemHref(item: RawNavigationItem): string | null {
  switch (item.linkType) {
    case 'term': {
      const target = item.termTarget
      if (
        !target ||
        target.visible === false ||
        target.vocabularyVisible === false ||
        !target.slug?.trim() ||
        !target.vocabularyKey?.trim()
      ) {
        return null
      }
      const base = (target.basePath?.trim() || '/courses/').replace(/\/?$/, '/')
      return `${base}?${encodeURIComponent(target.vocabularyKey.trim())}=${encodeURIComponent(target.slug.trim())}`
    }

    case 'content': {
      const target = item.contentTarget
      if (!target || target.status !== 'published' || !target.slug?.trim()) {
        return null
      }
      return buildContentPath(target.relationTo, target.slug)
    }

    case 'page': {
      const target = item.pageTarget
      if (!target || target.status !== 'published' || !target.slug?.trim()) {
        return null
      }
      return buildContentPath('pages', target.slug)
    }

    case 'url': {
      if (!isSafeNavigationUrl(item.url)) {
        return null
      }
      return normalizePublicInternalHref(item.url!.trim())
    }

    default:
      return null
  }
}

function resolveItems(
  items: readonly RawNavigationItem[] | null | undefined,
  features: NavigationFeatures,
  depth: 1 | 2,
): ResolvedNavigationItem[] {
  if (!items || items.length === 0) {
    return []
  }

  const resolved: ResolvedNavigationItem[] = []

  for (const item of items) {
    const label = item.label?.trim()
    if (!label) {
      continue
    }
    if (item.visible === false) {
      continue
    }
    if (!isFeatureEnabled(item.featureFlag, features)) {
      continue
    }

    const href = resolveItemHref(item)
    if (!href) {
      continue
    }

    // BR-NAV-01: enforce maximum 2 menu levels
    const children = depth === 1 ? resolveItems(item.children, features, 2) : []

    resolved.push({
      ...(item.id ? { id: item.id } : {}),
      label,
      href,
      openInNewTab: item.openInNewTab === true,
      children,
    })
  }

  return resolved
}

/**
 * Pure BR-NAV-01 & BR-NAV-02 resolver:
 * - Enforces max 2 levels
 * - Hides disabled featureFlag items (AC-NAV-02)
 * - Hides items targeting unpublished content, hidden terms/vocabularies, or unsafe URLs (AC-NAV-01)
 * - Drops empty footer columns
 */
export function resolveNavigation(
  raw: RawNavigationData,
  features: NavigationFeatures,
): ResolvedNavigation {
  const header = resolveItems(raw.header, features, 1)

  const footer: ResolvedFooterColumn[] = []
  for (const col of raw.footer ?? []) {
    const title = col.title?.trim()
    if (!title || col.visible === false) {
      continue
    }
    if (!isFeatureEnabled(col.featureFlag, features)) {
      continue
    }
    const items = resolveItems(col.items, features, 2)
    if (items.length === 0) {
      continue
    }
    footer.push({
      ...(col.id ? { id: col.id } : {}),
      title,
      items,
    })
  }

  return { header, footer }
}
