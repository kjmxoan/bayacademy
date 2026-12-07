import packageJson from '../../package.json'
import { toUtcIso } from './time'

export const HEALTH_TIMEOUT_MS = 2000

export interface QueryablePool {
  query: (text: string) => Promise<unknown>
}

export interface HealthHandlerOptions {
  checkDb: () => Promise<void>
  timeoutMs?: number
  getVersion?: () => string
  now?: () => Date
}

export function resolveAppVersion(env: Record<string, string | undefined> = process.env): string {
  const candidates = [env.APP_VERSION, env.GIT_SHA, env.GITHUB_SHA, packageJson.version]
  for (const value of candidates) {
    const trimmed = value?.trim()
    if (trimmed) {
      return trimmed
    }
  }
  return '0.0.0'
}

export async function queryPostgresSelectOne(pool: QueryablePool): Promise<void> {
  await pool.query('SELECT 1')
}

async function runWithTimeout(task: () => Promise<void>, timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined

  const taskPromise = Promise.resolve().then(task)
  // Prevent unhandled rejection if the task rejects after timeout wins the race
  taskPromise.catch(() => {})

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('HEALTH_TIMEOUT'))
    }, timeoutMs)
  })

  try {
    await Promise.race([taskPromise, timeoutPromise])
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer)
    }
  }
}

export function createHealthHandler(options: HealthHandlerOptions): () => Promise<Response> {
  const timeoutMs = options.timeoutMs ?? HEALTH_TIMEOUT_MS
  const getVersion = options.getVersion ?? (() => resolveAppVersion())
  const now = options.now ?? (() => new Date())

  return async () => {
    const headers = {
      'Cache-Control': 'no-store',
    }

    try {
      await runWithTimeout(options.checkDb, timeoutMs)

      return Response.json(
        {
          status: 'ok',
          db: 'ok',
          version: getVersion(),
          time: toUtcIso(now()),
        },
        {
          status: 200,
          headers,
        },
      )
    } catch {
      return Response.json(
        {
          status: 'error',
          db: 'error',
        },
        {
          status: 503,
          headers,
        },
      )
    }
  }
}
