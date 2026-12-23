import type { AccessArgs, Payload } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { SystemAuditLogs } from '@/collections/SystemAuditLogs'
import { verifySameOriginRequest } from '@/lib/same-origin'
import {
  assertAdminStarterContentAccess,
  isStarterContentDatabaseEmpty,
  STARTER_CONTENT_COUNT_DESCRIPTORS,
  STARTER_CONTENT_EXCLUDED_ITEMS,
  StarterContentError,
  sumStarterContentCounts,
} from '@/lib/starter-content'
import { createStarterContentPostHandler } from '@/lib/starter-content-handlers'
import { getStarterContentDryRunCounts } from '@/seed/seed'

describe('OPS-01 — Unit: empty-DB guard, same-origin/CSRF protection, RBAC, and preview metadata', () => {
  describe('isStarterContentDatabaseEmpty', () => {
    it('returns true ONLY when courses, classes, and people are all zero', () => {
      expect(isStarterContentDatabaseEmpty({ courses: 0, classes: 0, people: 0 })).toBe(true)
    })

    it('returns false whenever any of courses, classes, or people is non-zero', () => {
      expect(isStarterContentDatabaseEmpty({ courses: 1, classes: 0, people: 0 })).toBe(false)
      expect(isStarterContentDatabaseEmpty({ courses: 0, classes: 1, people: 0 })).toBe(false)
      expect(isStarterContentDatabaseEmpty({ courses: 0, classes: 0, people: 1 })).toBe(false)
      expect(isStarterContentDatabaseEmpty({ courses: 8, classes: 5, people: 4 })).toBe(false)
    })
  })

  describe('verifySameOriginRequest (same-origin / CSRF protection)', () => {
    it('allows same-origin Origin header matching request URL', () => {
      const req = new Request('https://bayacademy.com.vn/api/admin/starter-content', {
        method: 'POST',
        headers: {
          origin: 'https://bayacademy.com.vn',
          'sec-fetch-site': 'same-origin',
        },
      })
      expect(verifySameOriginRequest(req, {})).toEqual({ ok: true })
    })

    it('allows reverse-proxied requests matching X-Forwarded-Host / X-Forwarded-Proto or NEXT_PUBLIC_SITE_URL', () => {
      const proxiedReq = new Request('http://0.0.0.0:3000/api/admin/starter-content', {
        method: 'POST',
        headers: {
          origin: 'https://bayacademy.com.vn',
          'x-forwarded-host': 'bayacademy.com.vn',
          'x-forwarded-proto': 'https',
        },
      })
      expect(verifySameOriginRequest(proxiedReq, {})).toEqual({ ok: true })

      const siteUrlReq = new Request('http://app:3000/api/admin/starter-content', {
        method: 'POST',
        headers: {
          origin: 'https://bayacademy.com.vn',
        },
      })
      expect(
        verifySameOriginRequest(siteUrlReq, {
          NEXT_PUBLIC_SITE_URL: 'https://bayacademy.com.vn/',
        }),
      ).toEqual({ ok: true })
    })

    it('rejects cross-site Origin, null Origin, cross-site Sec-Fetch-Site, and mismatched Referer', () => {
      const crossOriginReq = new Request('https://bayacademy.com.vn/api/admin/starter-content', {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
      })
      expect(verifySameOriginRequest(crossOriginReq, {})).toEqual({
        ok: false,
        reason: 'ORIGIN_MISMATCH',
      })

      const nullOriginReq = new Request('https://bayacademy.com.vn/api/admin/starter-content', {
        method: 'POST',
        headers: { origin: 'null' },
      })
      expect(verifySameOriginRequest(nullOriginReq, {})).toEqual({
        ok: false,
        reason: 'INVALID_ORIGIN',
      })

      const crossSiteFetchMetaReq = new Request(
        'https://bayacademy.com.vn/api/admin/starter-content',
        {
          method: 'POST',
          headers: {
            origin: 'https://bayacademy.com.vn',
            'sec-fetch-site': 'cross-site',
          },
        },
      )
      expect(verifySameOriginRequest(crossSiteFetchMetaReq, {})).toEqual({
        ok: false,
        reason: 'CROSS_SITE_FETCH_METADATA',
      })

      const badRefererReq = new Request('https://bayacademy.com.vn/api/admin/starter-content', {
        method: 'POST',
        headers: { referer: 'https://evil.example/form' },
      })
      expect(verifySameOriginRequest(badRefererReq, {})).toEqual({
        ok: false,
        reason: 'REFERER_MISMATCH',
      })
    })

    it('rejects cookie-authenticated POST missing both Origin and Referer, while allowing non-cookie JWT calls', () => {
      const cookieOnlyReq = new Request('https://bayacademy.com.vn/api/admin/starter-content', {
        method: 'POST',
        headers: { cookie: 'payload-token=fake-cookie' },
      })
      expect(verifySameOriginRequest(cookieOnlyReq, {})).toEqual({
        ok: false,
        reason: 'MISSING_ORIGIN_FOR_COOKIE_REQUEST',
      })

      const jwtApiReq = new Request('https://bayacademy.com.vn/api/admin/starter-content', {
        method: 'POST',
        headers: { authorization: 'JWT fake-token' },
      })
      expect(verifySameOriginRequest(jwtApiReq, {})).toEqual({ ok: true })
    })
  })

  describe('assertAdminStarterContentAccess', () => {
    it('throws 401 for unauthenticated users and 403 for non-admin or inactive admin users', () => {
      expect(() => assertAdminStarterContentAccess(null)).toThrow(StarterContentError)
      try {
        assertAdminStarterContentAccess(undefined)
      } catch (err) {
        expect(err).toBeInstanceOf(StarterContentError)
        expect((err as StarterContentError).statusCode).toBe(401)
      }

      for (const deniedUser of [
        { id: 2, roles: ['consultant'], active: true },
        { id: 3, roles: ['editor'], active: true },
        { id: 4, roles: ['admin'], active: false },
      ]) {
        try {
          assertAdminStarterContentAccess(deniedUser)
          expect.unreachable('Expected StarterContentError(403)')
        } catch (err) {
          expect(err).toBeInstanceOf(StarterContentError)
          expect((err as StarterContentError).statusCode).toBe(403)
        }
      }

      expect(() =>
        assertAdminStarterContentAccess({ id: 1, roles: ['admin'], active: true }),
      ).not.toThrow()
    })
  })

  describe('dry-run preview counts & SystemAuditLogs immutability', () => {
    it('exposes complete starter content counts matching all descriptors and excludes users/CRM', () => {
      const planned = getStarterContentDryRunCounts()
      expect(planned.courses).toBe(8)
      expect(planned.classes).toBe(5)
      expect(planned.people).toBe(4)
      expect(planned.locations).toBe(3)
      expect(planned.media).toBe(7)
      expect(planned.slots).toBe(15)
      expect(planned.placementItems).toBe(9)
      expect(planned.siteSettings).toBe(1)
      expect(planned.navigation).toBe(1)

      const descriptorKeys = STARTER_CONTENT_COUNT_DESCRIPTORS.map((d) => d.key).sort()
      const plannedKeys = Object.keys(planned).sort()
      expect(descriptorKeys).toEqual(plannedKeys)
      expect(sumStarterContentCounts(planned)).toBeGreaterThan(70)

      expect(STARTER_CONTENT_EXCLUDED_ITEMS.some((line) => line.includes('users'))).toBe(true)
      expect(STARTER_CONTENT_EXCLUDED_ITEMS.some((line) => line.includes('registrations'))).toBe(
        true,
      )
      expect(STARTER_CONTENT_EXCLUDED_ITEMS.some((line) => line.includes('payments'))).toBe(true)
    })

    it('keeps SystemAuditLogs admin-read-only and immutable via API', async () => {
      const adminArgs = {
        req: { user: { id: 1, roles: ['admin'], active: true } },
      } as unknown as AccessArgs
      const consultantArgs = {
        req: { user: { id: 2, roles: ['consultant'], active: true } },
      } as unknown as AccessArgs
      const editorArgs = {
        req: { user: { id: 3, roles: ['editor'], active: true } },
      } as unknown as AccessArgs
      const anonArgs = { req: { user: null } } as unknown as AccessArgs

      expect(await SystemAuditLogs.access?.read?.(adminArgs)).toBe(true)
      expect(await SystemAuditLogs.access?.read?.(consultantArgs)).toBe(false)
      expect(await SystemAuditLogs.access?.read?.(editorArgs)).toBe(false)
      expect(await SystemAuditLogs.access?.read?.(anonArgs)).toBe(false)

      expect(await SystemAuditLogs.access?.create?.(adminArgs)).toBe(false)
      expect(await SystemAuditLogs.access?.update?.(adminArgs)).toBe(false)
      expect(await SystemAuditLogs.access?.delete?.(adminArgs)).toBe(false)
    })
  })

  describe('createStarterContentPostHandler request validation & secret redaction', () => {
    it('blocks cross-site requests with 403 before touching Payload', async () => {
      const getPayloadMock = vi.fn()
      const post = createStarterContentPostHandler({
        getPayloadInstance: getPayloadMock,
      })

      const res = await post(
        new Request('https://bayacademy.com.vn/api/admin/starter-content', {
          method: 'POST',
          headers: {
            origin: 'https://attacker.example',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ dryRun: true }),
        }),
      )

      expect(res.status).toBe(403)
      expect(getPayloadMock).not.toHaveBeenCalled()
    })

    it('rejects malformed JSON or unexpected payload keys with 400 and never leaks env secrets', async () => {
      const mockPayload = {
        auth: vi.fn().mockResolvedValue({
          user: {
            id: 1,
            email: 'admin@bayacademy.test',
            name: 'Admin',
            roles: ['admin'],
            active: true,
          },
        }),
      } as unknown as Payload

      const secretSentinel = 'SUPER_SECRET_SENTINEL_NEVER_LEAK_987654321'
      const post = createStarterContentPostHandler({
        getPayloadInstance: async () => mockPayload,
        env: {
          PAYLOAD_SECRET: secretSentinel,
          DATABASE_URI: `postgres://bay:${secretSentinel}@db:5432/bay`,
          NEXT_PUBLIC_SITE_URL: 'https://bayacademy.com.vn',
        },
      })

      const invalidJsonRes = await post(
        new Request('https://bayacademy.com.vn/api/admin/starter-content', {
          method: 'POST',
          headers: { origin: 'https://bayacademy.com.vn', 'content-type': 'application/json' },
          body: '{broken-json',
        }),
      )
      expect(invalidJsonRes.status).toBe(400)
      expect(await invalidJsonRes.text()).not.toContain(secretSentinel)

      const extraFieldRes = await post(
        new Request('https://bayacademy.com.vn/api/admin/starter-content', {
          method: 'POST',
          headers: { origin: 'https://bayacademy.com.vn', 'content-type': 'application/json' },
          body: JSON.stringify({ dryRun: true, forceOverwrite: true }),
        }),
      )
      expect(extraFieldRes.status).toBe(400)
      expect(await extraFieldRes.text()).not.toContain(secretSentinel)
    })
  })
})
