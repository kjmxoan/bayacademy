export type TaxonomyId = number | string

export interface TaxonomyTermNode {
  id: TaxonomyId
  vocabularyId: TaxonomyId
  slug: string
  parentId?: TaxonomyId | null
  visible?: boolean | null
  order?: number | null
}

export interface TermTreeQueryOptions {
  onlyVisible?: boolean
}

function toIdKey(id: TaxonomyId): string {
  return String(id)
}

function compareTermOrder(a: TaxonomyTermNode, b: TaxonomyTermNode): number {
  const orderDiff = (a.order ?? 0) - (b.order ?? 0)
  if (orderDiff !== 0) {
    return orderDiff
  }
  return toIdKey(a.id).localeCompare(toIdKey(b.id))
}

/**
 * Pure BR-TAX-03 helper: returns `[rootTermId, ...allDescendantIds]` for filtering
 * content by a term and all of its nested child terms.
 * Safe against cyclic data via a visited set.
 */
export function getTermWithDescendantIds(
  terms: readonly TaxonomyTermNode[],
  rootTermId: TaxonomyId,
  options: TermTreeQueryOptions = {},
): TaxonomyId[] {
  const onlyVisible = options.onlyVisible === true
  const nodeByKey = new Map<string, TaxonomyTermNode>()
  const childrenByParentKey = new Map<string, TaxonomyTermNode[]>()

  for (const term of terms) {
    nodeByKey.set(toIdKey(term.id), term)
    if (term.parentId !== null && term.parentId !== undefined) {
      const parentKey = toIdKey(term.parentId)
      const list = childrenByParentKey.get(parentKey) ?? []
      list.push(term)
      childrenByParentKey.set(parentKey, list)
    }
  }

  const root = nodeByKey.get(toIdKey(rootTermId))
  if (!root) {
    return []
  }
  if (onlyVisible && root.visible === false) {
    return []
  }

  for (const children of childrenByParentKey.values()) {
    children.sort(compareTermOrder)
  }

  const result: TaxonomyId[] = []
  const visited = new Set<string>()

  const visit = (node: TaxonomyTermNode): void => {
    const key = toIdKey(node.id)
    if (visited.has(key)) {
      return
    }
    if (onlyVisible && node.visible === false) {
      return
    }
    visited.add(key)
    result.push(node.id)

    const children = childrenByParentKey.get(key)
    if (!children) {
      return
    }
    for (const child of children) {
      visit(child)
    }
  }

  visit(root)
  return result
}

/**
 * Resolves a root term by `(vocabularyId, slug)` and returns it with all descendants.
 */
export function getTermWithDescendantIdsBySlug(
  terms: readonly TaxonomyTermNode[],
  vocabularyId: TaxonomyId,
  rootSlug: string,
  options: TermTreeQueryOptions = {},
): TaxonomyId[] {
  const vocabKey = toIdKey(vocabularyId)
  const normalizedSlug = rootSlug.trim()
  const root = terms.find(
    (term) => toIdKey(term.vocabularyId) === vocabKey && term.slug === normalizedSlug,
  )
  if (!root) {
    return []
  }
  return getTermWithDescendantIds(terms, root.id, options)
}

/**
 * Detects whether assigning `proposedParentId` as the parent of `termId`
 * creates a self-parent or ancestor-descendant cycle.
 */
export function detectParentCycle(params: {
  termId: TaxonomyId
  proposedParentId: TaxonomyId | null | undefined
  terms: readonly Pick<TaxonomyTermNode, 'id' | 'parentId'>[]
}): boolean {
  const { termId, proposedParentId, terms } = params
  if (proposedParentId === null || proposedParentId === undefined) {
    return false
  }

  const targetKey = toIdKey(termId)
  const proposedKey = toIdKey(proposedParentId)
  if (targetKey === proposedKey) {
    return true
  }

  const parentByKey = new Map<string, string | null>()
  for (const term of terms) {
    parentByKey.set(
      toIdKey(term.id),
      term.parentId !== null && term.parentId !== undefined ? toIdKey(term.parentId) : null,
    )
  }

  const visited = new Set<string>([targetKey])
  let cursor: string | null = proposedKey

  while (cursor !== null) {
    if (visited.has(cursor)) {
      return true
    }
    visited.add(cursor)
    cursor = parentByKey.get(cursor) ?? null
  }

  return false
}
