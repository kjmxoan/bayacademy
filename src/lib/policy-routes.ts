/**
 * Centralized mapping from legacy/friendly policy alias URLs to CMS `Pages` slugs (UI-06).
 * Each route checks for a published `pages` document with the configured slug:
 * - Published found -> permanent 308 redirect to `/p/<slug>/`
 * - Missing or draft -> HTTP 404
 */
export const POLICY_ROUTE_SLUGS = {
  'website-info': 'thong-tin-website',
  'terms-of-use': 'dieu-khoan-su-dung',
  'privacy-policy': 'chinh-sach-bao-mat',
  'payment-policy': 'chinh-sach-thanh-toan',
} as const

export type PolicyRouteKey = keyof typeof POLICY_ROUTE_SLUGS

export const POLICY_ALIAS_PATH_PREFIXES = [
  '/website-info/',
  '/terms-of-use/',
  '/privacy-policy/',
  '/payment-policy/',
] as const

export function isPolicyAliasPath(pathname: string): boolean {
  const clean = pathname.trim().replace(/\/+$/, '')
  return (
    clean === '/website-info' ||
    clean === '/terms-of-use' ||
    clean === '/privacy-policy' ||
    clean === '/payment-policy'
  )
}

/**
 * Pure resolver mapping a policy route key to its canonical `/p/<slug>/` target
 * only when a published page exists for the configured slug.
 */
export async function resolvePolicyRedirectTarget(
  routeKey: PolicyRouteKey,
  isPublishedPageLookup: (slug: string) => Promise<boolean>,
): Promise<string | null> {
  const slug = POLICY_ROUTE_SLUGS[routeKey]
  if (!slug) {
    return null
  }
  const exists = await isPublishedPageLookup(slug)
  return exists ? `/p/${slug}/` : null
}

export interface TableOfContentsItem {
  id: string
  text: string
  level: 2 | 3
}

interface LexicalHeadingNodeLike {
  type?: string
  tag?: string
  text?: string
  children?: LexicalHeadingNodeLike[]
}

/**
 * Converts a Vietnamese or ASCII heading title into a deterministic HTML anchor ID.
 */
export function slugifyHeadingId(text: string, fallbackIndex: number): string {
  const normalized = text
    .trim()
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return normalized || `muc-${fallbackIndex + 1}`
}

/**
 * Creates a stateful allocator that produces identical deduplicated anchor IDs
 * across `extractLexicalTableOfContents` and `RichText` rendering.
 */
export function createHeadingIdAllocator(): (rawText: string) => string {
  const counts = new Map<string, number>()
  let index = 0

  return (rawText: string): string => {
    const base = slugifyHeadingId(rawText, index)
    index += 1
    const seen = counts.get(base) ?? 0
    counts.set(base, seen + 1)
    return seen === 0 ? base : `${base}-${seen + 1}`
  }
}

export function extractNodePlainText(node: LexicalHeadingNodeLike): string {
  if (typeof node.text === 'string') {
    return node.text
  }
  if (!Array.isArray(node.children)) {
    return ''
  }
  return node.children.map((child) => extractNodePlainText(child)).join('')
}

/**
 * Extracts `h2` and `h3` headings from Payload Lexical rich text for a Table of Contents.
 * Returns an empty array when fewer than 2 headings exist so short pages remain uncluttered.
 */
export function extractLexicalTableOfContents(content: unknown): TableOfContentsItem[] {
  if (!content || typeof content !== 'object') {
    return []
  }
  const root =
    'root' in content
      ? ((content as { root?: LexicalHeadingNodeLike }).root ?? null)
      : (content as LexicalHeadingNodeLike)

  if (!root || !Array.isArray(root.children) || root.children.length === 0) {
    return []
  }

  const allocateId = createHeadingIdAllocator()
  const items: TableOfContentsItem[] = []

  const visit = (nodes: readonly LexicalHeadingNodeLike[]) => {
    for (const node of nodes) {
      if (node.type === 'heading' && (node.tag === 'h2' || node.tag === 'h3')) {
        const text = extractNodePlainText(node).replace(/\s+/g, ' ').trim()
        if (text) {
          items.push({
            id: allocateId(text),
            text,
            level: node.tag === 'h3' ? 3 : 2,
          })
        }
      } else if (Array.isArray(node.children) && node.children.length > 0) {
        visit(node.children)
      }
    }
  }

  visit(root.children)

  return items.length >= 2 ? items : []
}
