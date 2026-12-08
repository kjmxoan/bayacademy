import { getVnDateParts, parseVnDateTime, toUtcIso } from '@/lib/time'

export const IP_RATE_LIMIT_MAX = 5
export const IP_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1_000
export const PHONE_DAILY_LIMIT_MAX = 3

const MAX_TRACKED_KEYS = 10_000

export interface HeaderLookup {
  get(name: string): string | null
}

function sanitizeIp(raw: string | null | undefined): string | null {
  if (!raw) {
    return null
  }
  const firstPart = raw.split(',')[0]?.trim() ?? ''
  if (!firstPart) {
    return null
  }
  return firstPart.slice(0, 64)
}

/**
 * Extracts client IP behind Cloudflare/Caddy proxies:
 * 1. `cf-connecting-ip` (Cloudflare authoritative client IP)
 * 2. first entry in `x-forwarded-for`
 * 3. `x-real-ip`
 * 4. `'unknown'` fallback
 */
export function extractClientIp(headers: HeaderLookup): string {
  const cfIp = sanitizeIp(headers.get('cf-connecting-ip'))
  if (cfIp) {
    return cfIp
  }

  const forwarded = sanitizeIp(headers.get('x-forwarded-for'))
  if (forwarded) {
    return forwarded
  }

  const realIp = sanitizeIp(headers.get('x-real-ip'))
  if (realIp) {
    return realIp
  }

  return 'unknown'
}

export interface RateLimitCheckResult {
  allowed: boolean
  remaining: number
  retryAfterMs: number
}

export class SlidingWindowRateLimiter {
  private readonly maxRequests: number
  private readonly windowMs: number
  private readonly maxKeys: number
  private readonly store = new Map<string, number[]>()

  constructor(options?: { maxRequests?: number; windowMs?: number; maxKeys?: number }) {
    this.maxRequests = options?.maxRequests ?? IP_RATE_LIMIT_MAX
    this.windowMs = options?.windowMs ?? IP_RATE_LIMIT_WINDOW_MS
    this.maxKeys = options?.maxKeys ?? MAX_TRACKED_KEYS
  }

  private getActiveTimestamps(key: string, nowMs: number): number[] {
    const cutoff = nowMs - this.windowMs
    const existing = this.store.get(key)
    if (!existing || existing.length === 0) {
      return []
    }
    const active = existing.filter((ts) => ts > cutoff)
    if (active.length === 0) {
      this.store.delete(key)
    } else if (active.length !== existing.length) {
      this.store.set(key, active)
    }
    return active
  }

  private evictIfNeeded(nowMs: number): void {
    if (this.store.size < this.maxKeys) {
      return
    }
    const cutoff = nowMs - this.windowMs
    for (const [k, timestamps] of this.store.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff)
      if (active.length === 0) {
        this.store.delete(k)
      } else {
        this.store.set(k, active)
      }
    }
    if (this.store.size >= this.maxKeys) {
      const oldestKey = this.store.keys().next().value
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey)
      }
    }
  }

  check(key: string, nowMs: number = Date.now()): RateLimitCheckResult {
    const active = this.getActiveTimestamps(key, nowMs)
    if (active.length >= this.maxRequests) {
      const oldest = active[0] ?? nowMs
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(0, oldest + this.windowMs - nowMs),
      }
    }
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterMs: 0,
    }
  }

  consume(key: string, nowMs: number = Date.now()): RateLimitCheckResult {
    const active = this.getActiveTimestamps(key, nowMs)
    if (active.length >= this.maxRequests) {
      const oldest = active[0] ?? nowMs
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(0, oldest + this.windowMs - nowMs),
      }
    }
    this.evictIfNeeded(nowMs)
    active.push(nowMs)
    this.store.set(key, active)
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterMs: 0,
    }
  }

  reset(): void {
    this.store.clear()
  }
}

/**
 * Returns the UTC ISO timestamp for 00:00:00 of the current Asia/Ho_Chi_Minh calendar day.
 */
export function getVnDayStartUtcIso(now: Date = new Date()): string {
  const { year, month, day } = getVnDateParts(now)
  const dateStr = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return toUtcIso(parseVnDateTime(dateStr, '00:00:00'))
}

/**
 * Returns the UTC ISO timestamp for 00:00:00 of the next Asia/Ho_Chi_Minh calendar day.
 */
export function getVnNextDayStartUtcIso(now: Date = new Date()): string {
  const startMs = new Date(getVnDayStartUtcIso(now)).getTime()
  return toUtcIso(new Date(startMs + 24 * 60 * 60 * 1_000))
}
