import { Pool } from 'pg'

import {
  buildContentPath,
  normalizeRedirectFromPath,
  type RedirectEdge,
  type ResolvedRedirect,
  resolveFinalRedirectTarget,
  type UrlCollectionSlug,
} from '@/domain/redirects'

interface RedirectsPoolCache {
  pool: Pool
  connectionString: string
}

interface RedirectsSnapshot {
  connectionString: string
  loadedAt: number
  map: Map<string, ResolvedRedirect>
}

interface RedirectsCacheState {
  snapshot: RedirectsSnapshot | null
  inFlight: Promise<RedirectsSnapshot | null> | null
  lastFailureAt: number | null
  dbLoads: number
  cacheHits: number
}

const globalForRedirects = globalThis as typeof globalThis & {
  __bayRedirectsPool?: RedirectsPoolCache
  __bayRedirectsCache?: RedirectsCacheState
}

const REDIRECT_QUERY_TIMEOUT_MS = 2_000
export const REDIRECT_CACHE_TTL_MS = 30_000
const REDIRECT_FAILURE_COOLDOWN_MS = 5_000

const SLUG_COLUMN_TO_COLLECTION: ReadonlyArray<{
  column: keyof BatchedRedirectRow
  collectionSlug: UrlCollectionSlug
}> = [
  { column: 'courses_slug', collectionSlug: 'courses' },
  { column: 'projects_slug', collectionSlug: 'projects' },
  { column: 'posts_slug', collectionSlug: 'posts' },
  { column: 'services_slug', collectionSlug: 'services' },
  { column: 'pages_slug', collectionSlug: 'pages' },
  { column: 'people_slug', collectionSlug: 'people' },
  { column: 'student_stories_slug', collectionSlug: 'student-stories' },
]

interface BatchedRedirectRow {
  id: number
  from: string
  to_type: string | null
  to_url: string | null
  type: string | null
  courses_slug: string | null
  projects_slug: string | null
  posts_slug: string | null
  services_slug: string | null
  pages_slug: string | null
  people_slug: string | null
  student_stories_slug: string | null
}

function getCacheState(): RedirectsCacheState {
  if (!globalForRedirects.__bayRedirectsCache) {
    globalForRedirects.__bayRedirectsCache = {
      snapshot: null,
      inFlight: null,
      lastFailureAt: null,
      dbLoads: 0,
      cacheHits: 0,
    }
  }
  return globalForRedirects.__bayRedirectsCache
}

function getRedirectsPool(connectionString: string): Pool {
  const existing = globalForRedirects.__bayRedirectsPool
  if (existing && existing.connectionString === connectionString) {
    return existing.pool
  }

  if (existing) {
    void existing.pool.end().catch(() => {})
  }

  const pool = new Pool({
    connectionString,
    max: 2,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: REDIRECT_QUERY_TIMEOUT_MS,
    query_timeout: REDIRECT_QUERY_TIMEOUT_MS,
  })
  pool.on('error', () => {
    // Prevent unhandled pool error events if Postgres restarts
  })

  globalForRedirects.__bayRedirectsPool = { pool, connectionString }
  return pool
}

export function invalidateRedirectsCache(): void {
  const state = getCacheState()
  state.snapshot = null
  state.inFlight = null
  state.lastFailureAt = null
}

export function getRedirectsCacheStats(): {
  dbLoads: number
  cacheHits: number
  size: number
  loadedAt: number | null
} {
  const state = getCacheState()
  return {
    dbLoads: state.dbLoads,
    cacheHits: state.cacheHits,
    size: state.snapshot?.map.size ?? 0,
    loadedAt: state.snapshot?.loadedAt ?? null,
  }
}

export async function closeRedirectsPool(): Promise<void> {
  invalidateRedirectsCache()
  const existing = globalForRedirects.__bayRedirectsPool
  if (existing) {
    globalForRedirects.__bayRedirectsPool = undefined
    await existing.pool.end()
  }
}

function buildResolvedRedirectMap(
  rows: readonly BatchedRedirectRow[],
): Map<string, ResolvedRedirect> {
  const edges: RedirectEdge[] = []

  for (const row of rows) {
    const statusCode: 301 | 302 = row.type === '302' ? 302 : 301
    let destination: string | null = null

    if (row.to_type === 'custom' && typeof row.to_url === 'string' && row.to_url.trim()) {
      destination = row.to_url.trim()
    } else if (row.to_type === 'reference') {
      for (const mapping of SLUG_COLUMN_TO_COLLECTION) {
        const slugValue = row[mapping.column]
        if (typeof slugValue === 'string' && slugValue.trim()) {
          destination = buildContentPath(mapping.collectionSlug, slugValue.trim())
          break
        }
      }
    }

    if (destination) {
      edges.push({
        id: row.id,
        from: row.from,
        to: destination,
        statusCode,
      })
    }
  }

  const resolvedMap = new Map<string, ResolvedRedirect>()
  for (const edge of edges) {
    const normalizedFrom = normalizeRedirectFromPath(edge.from)
    if (!normalizedFrom.valid || resolvedMap.has(normalizedFrom.path)) {
      continue
    }
    const resolved = resolveFinalRedirectTarget({
      from: normalizedFrom.path,
      edges,
    })
    if (resolved) {
      resolvedMap.set(normalizedFrom.path, resolved)
    }
  }

  return resolvedMap
}

async function loadSnapshotFromDb(
  connectionString: string,
  nowMs: number,
): Promise<RedirectsSnapshot | null> {
  const state = getCacheState()
  state.dbLoads += 1

  try {
    const pool = getRedirectsPool(connectionString)
    const result = await pool.query<BatchedRedirectRow>(
      `SELECT r.id, r."from", r.to_type, r.to_url, r.type,
              c.slug AS courses_slug,
              pr.slug AS projects_slug,
              po.slug AS posts_slug,
              sv.slug AS services_slug,
              pg.slug AS pages_slug,
              pe.slug AS people_slug,
              ss.slug AS student_stories_slug
       FROM "redirects" r
       LEFT JOIN "redirects_rels" rr ON rr.parent_id = r.id
       LEFT JOIN "courses" c ON c.id = rr.courses_id
       LEFT JOIN "projects" pr ON pr.id = rr.projects_id
       LEFT JOIN "posts" po ON po.id = rr.posts_id
       LEFT JOIN "services" sv ON sv.id = rr.services_id
       LEFT JOIN "pages" pg ON pg.id = rr.pages_id
       LEFT JOIN "people" pe ON pe.id = rr.people_id
       LEFT JOIN "student_stories" ss ON ss.id = rr.student_stories_id`,
    )

    const snapshot: RedirectsSnapshot = {
      connectionString,
      loadedAt: nowMs,
      map: buildResolvedRedirectMap(result.rows),
    }
    state.snapshot = snapshot
    state.lastFailureAt = null
    return snapshot
  } catch {
    state.lastFailureAt = nowMs
    // Fail-open: retain stale snapshot if available, otherwise return null
    return state.snapshot?.connectionString === connectionString ? state.snapshot : null
  }
}

async function getOrRefreshSnapshot(params: {
  connectionString: string
  ttlMs: number
  nowMs: number
}): Promise<RedirectsSnapshot | null> {
  const { connectionString, ttlMs, nowMs } = params
  const state = getCacheState()

  if (
    state.snapshot &&
    state.snapshot.connectionString === connectionString &&
    nowMs - state.snapshot.loadedAt < ttlMs
  ) {
    state.cacheHits += 1
    return state.snapshot
  }

  // Brief failure cooldown so DB outage fails open immediately without stalling every request
  if (state.lastFailureAt !== null && nowMs - state.lastFailureAt < REDIRECT_FAILURE_COOLDOWN_MS) {
    return state.snapshot?.connectionString === connectionString ? state.snapshot : null
  }

  if (state.inFlight) {
    return state.inFlight
  }

  const promise = loadSnapshotFromDb(connectionString, nowMs).finally(() => {
    if (state.inFlight === promise) {
      state.inFlight = null
    }
  })
  state.inFlight = promise
  return promise
}

export interface LookupRedirectOptions {
  ttlMs?: number
  nowMs?: number
}

/**
 * RAM-cached PostgreSQL redirect lookup for Next.js Proxy (`src/proxy.ts`).
 * - Serves lookups in O(1) from an in-process Map with 0 DB queries on cache hits.
 * - Refreshes automatically after a short TTL (`30s`) and invalidates immediately when
 *   redirects or published slugs change via Payload hooks.
 * - Flattens chained redirects in a single HTTP 301/302 response and fails open on DB unavailability.
 */
export async function lookupRedirectInDb(
  pathname: string,
  options: LookupRedirectOptions = {},
): Promise<ResolvedRedirect | null> {
  const connectionString = process.env.DATABASE_URI?.trim()
  if (!connectionString) {
    return null
  }

  const normalized = normalizeRedirectFromPath(pathname)
  if (!normalized.valid) {
    return null
  }

  const ttlMs = options.ttlMs ?? REDIRECT_CACHE_TTL_MS
  const nowMs = options.nowMs ?? Date.now()
  const snapshot = await getOrRefreshSnapshot({ connectionString, ttlMs, nowMs })
  if (!snapshot) {
    return null
  }

  return snapshot.map.get(normalized.path) ?? null
}
