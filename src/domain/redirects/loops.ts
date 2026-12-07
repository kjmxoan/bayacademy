import { normalizeRedirectFromPath } from './paths'

export interface RedirectEdge {
  id?: number | string
  from: string
  to: string
  statusCode?: 301 | 302
}

export interface LoopCheckResult {
  hasLoop: boolean
  chain: string[]
}

export interface ResolvedRedirect {
  destination: string
  statusCode: 301 | 302
}

const DEFAULT_MAX_HOPS = 20

function normalizeNode(value: string): string {
  const trimmed = value.trim()
  if (trimmed.startsWith('/')) {
    const res = normalizeRedirectFromPath(trimmed.split(/[?#]/)[0] ?? trimmed)
    if (res.valid) {
      return res.path
    }
  }
  return trimmed
}

/**
 * Detects whether adding/updating `candidate` among `existing` redirect edges
 * introduces a self-loop (`A -> A`) or multi-hop cycle (`A -> B -> ... -> A`).
 */
export function detectRedirectLoop(params: {
  candidate: RedirectEdge
  existing: readonly RedirectEdge[]
  maxHops?: number
}): LoopCheckResult {
  const maxHops = params.maxHops ?? DEFAULT_MAX_HOPS
  const candidateFrom = normalizeNode(params.candidate.from)
  const candidateTo = normalizeNode(params.candidate.to)

  if (candidateFrom === candidateTo) {
    return { hasLoop: true, chain: [candidateFrom, candidateTo] }
  }

  const nextMap = new Map<string, string>()
  for (const edge of params.existing) {
    if (
      params.candidate.id !== undefined &&
      edge.id !== undefined &&
      String(edge.id) === String(params.candidate.id)
    ) {
      continue
    }
    nextMap.set(normalizeNode(edge.from), normalizeNode(edge.to))
  }
  nextMap.set(candidateFrom, candidateTo)

  const chain: string[] = [candidateFrom]
  const visited = new Set<string>([candidateFrom])
  let cursor: string | undefined = candidateTo
  let hops = 0

  while (cursor !== undefined) {
    chain.push(cursor)
    if (visited.has(cursor)) {
      return { hasLoop: true, chain }
    }
    hops += 1
    if (hops > maxHops) {
      return { hasLoop: true, chain }
    }
    visited.add(cursor)
    cursor = nextMap.get(cursor)
  }

  return { hasLoop: false, chain }
}

/**
 * Resolves the final redirect destination for an incoming pathname,
 * flattening chained redirects (`A -> B -> C`) to a single hop safely.
 * Returns `null` if no redirect matches or if a cycle is encountered.
 */
export function resolveFinalRedirectTarget(params: {
  from: string
  edges: readonly RedirectEdge[]
  maxHops?: number
}): ResolvedRedirect | null {
  const maxHops = params.maxHops ?? DEFAULT_MAX_HOPS
  const normalized = normalizeRedirectFromPath(params.from)
  if (!normalized.valid) {
    return null
  }

  const edgeMap = new Map<string, { to: string; statusCode: 301 | 302 }>()
  for (const edge of params.edges) {
    const edgeFrom = normalizeNode(edge.from)
    const edgeTo = edge.to.startsWith('/') ? normalizeNode(edge.to) : edge.to.trim()
    edgeMap.set(edgeFrom, {
      to: edgeTo,
      statusCode: edge.statusCode ?? 301,
    })
  }

  const first = edgeMap.get(normalized.path)
  if (!first) {
    return null
  }

  const visited = new Set<string>([normalized.path])
  let currentTarget = first.to
  const statusCode: 301 | 302 = first.statusCode
  let hops = 1

  while (true) {
    if (visited.has(currentTarget)) {
      return null
    }
    visited.add(currentTarget)

    const next = edgeMap.get(currentTarget)
    if (!next) {
      return { destination: currentTarget, statusCode }
    }
    hops += 1
    if (hops > maxHops) {
      return null
    }
    currentTarget = next.to
  }
}
