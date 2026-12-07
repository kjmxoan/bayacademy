import { Pool } from 'pg'

import {
  buildContentPath,
  normalizeRedirectFromPath,
  type ResolvedRedirect,
  type UrlCollectionSlug,
} from '@/domain/redirects'

interface RedirectsPoolCache {
  pool: Pool
  connectionString: string
}

const globalForRedirects = globalThis as typeof globalThis & {
  __bayRedirectsPool?: RedirectsPoolCache
}

const REDIRECT_QUERY_TIMEOUT_MS = 2000
const MAX_REDIRECT_HOPS = 10

const REF_COLUMN_TO_COLLECTION: ReadonlyArray<{
  column: string
  table: string
  collectionSlug: UrlCollectionSlug
}> = [
  { column: 'courses_id', table: 'courses', collectionSlug: 'courses' },
  { column: 'projects_id', table: 'projects', collectionSlug: 'projects' },
  { column: 'posts_id', table: 'posts', collectionSlug: 'posts' },
  { column: 'services_id', table: 'services', collectionSlug: 'services' },
  { column: 'pages_id', table: 'pages', collectionSlug: 'pages' },
  { column: 'people_id', table: 'people', collectionSlug: 'people' },
  { column: 'student_stories_id', table: 'student_stories', collectionSlug: 'student-stories' },
]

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

export async function closeRedirectsPool(): Promise<void> {
  const existing = globalForRedirects.__bayRedirectsPool
  if (existing) {
    globalForRedirects.__bayRedirectsPool = undefined
    await existing.pool.end()
  }
}

interface RedirectRow {
  from: string
  to_type: string | null
  to_url: string | null
  type: string | null
  courses_id: number | null
  projects_id: number | null
  posts_id: number | null
  services_id: number | null
  pages_id: number | null
  people_id: number | null
  student_stories_id: number | null
}

async function resolveSingleHop(
  pool: Pool,
  normalizedFrom: string,
): Promise<ResolvedRedirect | null> {
  const result = await pool.query<RedirectRow>(
    `SELECT r."from", r.to_type, r.to_url, r.type,
            rr.courses_id, rr.projects_id, rr.posts_id,
            rr.services_id, rr.pages_id, rr.people_id, rr.student_stories_id
     FROM "redirects" r
     LEFT JOIN "redirects_rels" rr ON rr.parent_id = r.id
     WHERE r."from" = $1
     LIMIT 1`,
    [normalizedFrom],
  )

  const row = result.rows[0]
  if (!row) {
    return null
  }

  const statusCode: 301 | 302 = row.type === '302' ? 302 : 301

  if (row.to_type === 'custom' && row.to_url) {
    return { destination: row.to_url, statusCode }
  }

  if (row.to_type === 'reference') {
    for (const mapping of REF_COLUMN_TO_COLLECTION) {
      const refId = row[mapping.column as keyof RedirectRow]
      if (typeof refId === 'number') {
        const slugResult = await pool.query<{ slug: string }>(
          `SELECT slug FROM "${mapping.table}" WHERE id = $1 LIMIT 1`,
          [refId],
        )
        const targetSlug = slugResult.rows[0]?.slug
        if (targetSlug) {
          return {
            destination: buildContentPath(mapping.collectionSlug, targetSlug),
            statusCode,
          }
        }
      }
    }
  }

  return null
}

/**
 * Fast, lightweight PostgreSQL redirect lookup for Next.js Proxy (`src/proxy.ts`).
 * Flattens chained redirects in a single HTTP response and fails open on DB unavailability.
 */
export async function lookupRedirectInDb(pathname: string): Promise<ResolvedRedirect | null> {
  const connectionString = process.env.DATABASE_URI?.trim()
  if (!connectionString) {
    return null
  }

  const normalized = normalizeRedirectFromPath(pathname)
  if (!normalized.valid) {
    return null
  }

  try {
    const pool = getRedirectsPool(connectionString)
    const first = await resolveSingleHop(pool, normalized.path)
    if (!first) {
      return null
    }

    const visited = new Set<string>([normalized.path])
    let currentDestination = first.destination
    const statusCode = first.statusCode

    for (let hop = 1; hop < MAX_REDIRECT_HOPS; hop += 1) {
      if (!currentDestination.startsWith('/')) {
        return { destination: currentDestination, statusCode }
      }
      const nextNormalized = normalizeRedirectFromPath(currentDestination.split(/[?#]/)[0] ?? '')
      if (!nextNormalized.valid) {
        return { destination: currentDestination, statusCode }
      }
      if (visited.has(nextNormalized.path)) {
        return null
      }
      visited.add(nextNormalized.path)

      const nextHop = await resolveSingleHop(pool, nextNormalized.path)
      if (!nextHop) {
        return { destination: currentDestination, statusCode }
      }
      currentDestination = nextHop.destination
    }

    return null
  } catch {
    return null
  }
}
