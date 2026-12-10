import { NextRequest } from 'next/server'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { REDIRECT_ERROR_CODES } from '@/domain/redirects'
import { resolveActiveRedirect } from '@/lib/redirects'
import {
  closeRedirectsPool,
  getRedirectsCacheStats,
  invalidateRedirectsCache,
  lookupRedirectInDb,
} from '@/lib/redirects-db'
import { proxy } from '@/proxy'

import { createMedia } from '../factories/media.factory'
import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const createdMediaIds = new Set<number>()

async function cleanupCreatedMedia(): Promise<void> {
  for (const id of Array.from(createdMediaIds)) {
    await payload
      .delete({
        collection: 'media',
        id,
        overrideAccess: true,
      })
      .catch(() => {})
    createdMediaIds.delete(id)
  }
}

async function expectErrorContaining(promise: Promise<unknown>, expected: string): Promise<void> {
  let caught: unknown
  try {
    await promise
  } catch (error) {
    caught = error
  }
  expect(caught, `Expected rejection containing "${expected}"`).toBeDefined()
  const message = caught instanceof Error ? caught.message : ''
  const serialized = `${message} ${JSON.stringify(caught)}`
  expect(serialized).toContain(expected)
}

describe('E2-04 — Redirects plugin, auto-301 slug hook, conflict & loop prevention', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await cleanupCreatedMedia()
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await cleanupCreatedMedia()
    await closeRedirectsPool()
    await destroyTestPayload(payload)
  })

  it('enforces docs/05 permissions on redirects (admin CRUD, editor RU only, consultant & guest denied)', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    // Admin can create redirect
    const redirect = await payload.create({
      collection: 'redirects',
      data: {
        from: '/courses/cu',
        to: {
          type: 'custom',
          url: '/courses/moi',
        },
        type: '301',
      },
      user: admin,
      overrideAccess: false,
    })
    expect(redirect.from).toBe('/courses/cu/')
    expect(redirect.to?.url).toBe('/courses/moi/')
    expect(redirect.type).toBe('301')

    // Editor can read and update, CANNOT create or delete
    expect(
      (await payload.find({ collection: 'redirects', user: editor, overrideAccess: false }))
        .totalDocs,
    ).toBe(1)

    const updatedByEditor = await payload.update({
      collection: 'redirects',
      id: redirect.id,
      data: { type: '302' },
      user: editor,
      overrideAccess: false,
    })
    expect(updatedByEditor.type).toBe('302')

    await expect(
      payload.create({
        collection: 'redirects',
        data: {
          from: '/courses/editor-blocked',
          to: { type: 'custom', url: '/courses/moi' },
          type: '301',
        },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.delete({
        collection: 'redirects',
        id: redirect.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Consultant and anonymous guest are denied all operations
    await expect(
      payload.find({ collection: 'redirects', user: consultant, overrideAccess: false }),
    ).rejects.toThrow()
    await expect(payload.find({ collection: 'redirects', overrideAccess: false })).rejects.toThrow()

    // Admin can delete
    const deleted = await payload.delete({
      collection: 'redirects',
      id: redirect.id,
      user: admin,
      overrideAccess: false,
    })
    expect(deleted.id).toBe(redirect.id)
  })

  it('AC-URL-01 & BR-URL-02: auto-creates 301 redirect on authorized Admin slug change, serves HTTP 301 via proxy, and blocks reusing redirected slugs', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'FPV Cơ Bản',
        slug: 'fpv-co-ban',
        acceptsWaitlist: true,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })
    expect(course.slug).toBe('fpv-co-ban')
    expect(course.slugLocked).toBe(true)

    // Editor CANNOT change published slug even if sending allowSlugChange: true
    await expect(
      payload.update({
        collection: 'courses',
        id: course.id,
        data: { slug: 'fpv-ready-to-fly', allowSlugChange: true },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Admin CANNOT change published slug WITHOUT allowSlugChange: true
    await expect(
      payload.update({
        collection: 'courses',
        id: course.id,
        data: { slug: 'fpv-ready-to-fly' },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Admin changes slug WITH allowSlugChange: true -> succeeds, auto-resets allowSlugChange, creates 301 redirect
    const renamed = await payload.update({
      collection: 'courses',
      id: course.id,
      data: {
        slug: 'fpv-ready-to-fly',
        allowSlugChange: true,
      },
      user: admin,
      overrideAccess: false,
    })
    expect(renamed.slug).toBe('fpv-ready-to-fly')
    expect(renamed.slugLocked).toBe(true)
    expect(renamed.allowSlugChange).toBe(false)

    // Verify 301 redirect record was created automatically
    const redirects = await payload.find({
      collection: 'redirects',
      where: { from: { equals: '/courses/fpv-co-ban/' } },
      depth: 0,
      overrideAccess: true,
    })
    expect(redirects.totalDocs).toBe(1)
    expect(redirects.docs[0]?.type).toBe('301')
    expect(redirects.docs[0]?.to?.type).toBe('reference')

    // Resolve via Payload helper, direct DB lookup, and Next.js proxy -> HTTP 301!
    expect(await resolveActiveRedirect(payload, '/courses/fpv-co-ban/')).toEqual({
      destination: '/courses/fpv-ready-to-fly/',
      statusCode: 301,
    })
    expect(await lookupRedirectInDb('/courses/fpv-co-ban')).toEqual({
      destination: '/courses/fpv-ready-to-fly/',
      statusCode: 301,
    })

    const proxyResponse = await proxy(new NextRequest('http://localhost:3000/courses/fpv-co-ban/'))
    expect(proxyResponse.status).toBe(301)
    expect(proxyResponse.headers.get('location')).toBe(
      'http://localhost:3000/courses/fpv-ready-to-fly/',
    )

    // E7-02 no-chain check: old slug WITHOUT trailing slash MUST jump directly via 301
    // straight to the canonical trailing-slash target in 1 single hop (never 308 -> 301).
    const noSlashRedirectRes = await proxy(
      new NextRequest('http://localhost:3000/courses/fpv-co-ban'),
    )
    expect(noSlashRedirectRes.status).toBe(301)
    expect(noSlashRedirectRes.headers.get('location')).toBe(
      'http://localhost:3000/courses/fpv-ready-to-fly/',
    )

    // Public non-redirected URL without trailing slash -> 308 preserving query in 1 hop
    const canonical308Res = await proxy(
      new NextRequest(
        'http://localhost:3000/courses/fpv-ready-to-fly?utm_source=meta&dia-diem=ha-noi',
      ),
    )
    expect(canonical308Res.status).toBe(308)
    expect(canonical308Res.headers.get('location')).toBe(
      'http://localhost:3000/courses/fpv-ready-to-fly/?utm_source=meta&dia-diem=ha-noi',
    )

    // Canonical public URL with trailing slash -> pass-through (no redirect)
    const canonicalPassRes = await proxy(
      new NextRequest('http://localhost:3000/courses/fpv-ready-to-fly/'),
    )
    expect(canonicalPassRes.status).toBe(200)
    expect(canonicalPassRes.headers.get('location')).toBeNull()

    // Non-GET/HEAD (e.g. POST) must not trigger 308 trailing-slash redirect
    const postPassRes = await proxy(
      new NextRequest('http://localhost:3000/courses/fpv-ready-to-fly', { method: 'POST' }),
    )
    expect(postPassRes.status).toBe(200)
    expect(postPassRes.headers.get('location')).toBeNull()

    // Excluded routes (/admin, /api, /_next, /preview, static files) must pass through untouched
    for (const excludedPath of [
      '/admin',
      '/admin/collections/classes',
      '/api/health',
      '/api/users/login',
      '/_next/static/chunk.js',
      '/preview',
      '/sitemap.xml',
      '/robots.txt',
      '/favicon.ico',
    ]) {
      const excludedRes = await proxy(new NextRequest(`http://localhost:3000${excludedPath}`))
      expect(excludedRes.status, `Expected pass-through for ${excludedPath}`).toBe(200)
      expect(
        excludedRes.headers.get('location'),
        `Expected no Location header for ${excludedPath}`,
      ).toBeNull()
    }

    // BR-URL-02: Cannot create a new course with slug colliding with active redirect
    await expectErrorContaining(
      payload.create({
        collection: 'courses',
        data: {
          title: 'Khóa mới trùng redirect cũ',
          slug: 'fpv-co-ban',
          acceptsWaitlist: true,
          _status: 'draft',
        },
        user: admin,
        overrideAccess: false,
      }),
      REDIRECT_ERROR_CODES.SLUG_CONFLICTS_WITH_REDIRECT,
    )

    // BR-URL-02: Cannot rename the course BACK to fpv-co-ban while redirect is active
    await expectErrorContaining(
      payload.update({
        collection: 'courses',
        id: course.id,
        data: { slug: 'fpv-co-ban', allowSlugChange: true },
        user: admin,
        overrideAccess: false,
      }),
      REDIRECT_ERROR_CODES.SLUG_CONFLICTS_WITH_REDIRECT,
    )

    // Second authorized rename: fpv-ready-to-fly -> fpv-pro
    const renamedAgain = await payload.update({
      collection: 'courses',
      id: course.id,
      data: { slug: 'fpv-pro', allowSlugChange: true },
      user: admin,
      overrideAccess: false,
    })
    expect(renamedAgain.slug).toBe('fpv-pro')

    // BOTH old URLs resolve straight to /courses/fpv-pro/ (301) in a single hop!
    expect(await lookupRedirectInDb('/courses/fpv-co-ban/')).toEqual({
      destination: '/courses/fpv-pro/',
      statusCode: 301,
    })
    expect(await lookupRedirectInDb('/courses/fpv-ready-to-fly/')).toEqual({
      destination: '/courses/fpv-pro/',
      statusCode: 301,
    })

    // Also verifies auto-301 on projects (/projects/{slug}/)
    const cover = await createMedia(payload, { alt: 'Ảnh bìa dự án kiểm thử redirect' })
    createdMediaIds.add(cover.id)
    const project = await payload.create({
      collection: 'projects',
      data: {
        title: 'Dự án cũ',
        slug: 'du-an-cu',
        cover: cover.id,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })
    await payload.update({
      collection: 'projects',
      id: project.id,
      data: { slug: 'du-an-moi', allowSlugChange: true },
      user: admin,
      overrideAccess: false,
    })
    expect(await lookupRedirectInDb('/projects/du-an-cu/')).toEqual({
      destination: '/projects/du-an-moi/',
      statusCode: 301,
    })
  })

  it('blocks self-loops, multi-hop redirect loops, reference loops, and unsafe URLs', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    // Direct self-loop rejected
    await expectErrorContaining(
      payload.create({
        collection: 'redirects',
        data: {
          from: '/courses/loop-self/',
          to: { type: 'custom', url: '/courses/loop-self' },
          type: '301',
        },
        user: admin,
        overrideAccess: false,
      }),
      REDIRECT_ERROR_CODES.REDIRECT_LOOP,
    )

    // Unsafe javascript: destination rejected
    await expectErrorContaining(
      payload.create({
        collection: 'redirects',
        data: {
          from: '/courses/xss/',
          to: { type: 'custom', url: 'javascript:alert(1)' },
          type: '301',
        },
        user: admin,
        overrideAccess: false,
      }),
      REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH,
    )

    // 3-hop chain A -> B -> C allowed; closing loop C -> A rejected
    await payload.create({
      collection: 'redirects',
      data: {
        from: '/courses/a/',
        to: { type: 'custom', url: '/courses/b/' },
        type: '301',
      },
      user: admin,
      overrideAccess: false,
    })
    await payload.create({
      collection: 'redirects',
      data: {
        from: '/courses/b/',
        to: { type: 'custom', url: '/courses/c/' },
        type: '301',
      },
      user: admin,
      overrideAccess: false,
    })
    await expectErrorContaining(
      payload.create({
        collection: 'redirects',
        data: {
          from: '/courses/c/',
          to: { type: 'custom', url: '/courses/a/' },
          type: '301',
        },
        user: admin,
        overrideAccess: false,
      }),
      REDIRECT_ERROR_CODES.REDIRECT_LOOP,
    )

    // Reference-based self-loop rejected (from matches referenced doc's canonical path)
    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa học tham chiếu vòng lặp',
        slug: 'khoa-vong-lap',
        acceptsWaitlist: true,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })
    await expectErrorContaining(
      payload.create({
        collection: 'redirects',
        data: {
          from: '/courses/khoa-vong-lap/',
          to: {
            type: 'reference',
            reference: {
              relationTo: 'courses',
              value: course.id,
            },
          },
          type: '301',
        },
        user: admin,
        overrideAccess: false,
      }),
      REDIRECT_ERROR_CODES.REDIRECT_LOOP,
    )
  })

  it('caches redirects in RAM (zero DB queries on repeated lookups), invalidates immediately on change, and fails open', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    await payload.create({
      collection: 'redirects',
      data: {
        from: '/courses/cached-old/',
        to: { type: 'custom', url: '/courses/cached-new/' },
        type: '301',
      },
      user: admin,
      overrideAccess: false,
    })

    invalidateRedirectsCache()
    const beforeStats = getRedirectsCacheStats()

    // First lookup loads snapshot from Postgres
    const first = await lookupRedirectInDb('/courses/cached-old/')
    expect(first).toEqual({ destination: '/courses/cached-new/', statusCode: 301 })
    const afterFirst = getRedirectsCacheStats()
    expect(afterFirst.dbLoads).toBe(beforeStats.dbLoads + 1)

    // Subsequent lookups (both hit & miss) serve purely from RAM with 0 additional DB queries
    expect(await lookupRedirectInDb('/courses/cached-old/')).toEqual({
      destination: '/courses/cached-new/',
      statusCode: 301,
    })
    expect(await lookupRedirectInDb('/courses/non-existent-normal-page/')).toBeNull()
    const afterHits = getRedirectsCacheStats()
    expect(afterHits.dbLoads).toBe(afterFirst.dbLoads)
    expect(afterHits.cacheHits).toBeGreaterThanOrEqual(beforeStats.cacheHits + 2)

    // Creating a new redirect via Payload immediately invalidates RAM cache
    await payload.create({
      collection: 'redirects',
      data: {
        from: '/courses/brand-new-old/',
        to: { type: 'custom', url: '/courses/brand-new-target/' },
        type: '301',
      },
      user: admin,
      overrideAccess: false,
    })

    const freshProxyRes = await proxy(
      new NextRequest('http://localhost:3000/courses/brand-new-old/'),
    )
    expect(freshProxyRes.status).toBe(301)
    expect(freshProxyRes.headers.get('location')).toBe(
      'http://localhost:3000/courses/brand-new-target/',
    )

    // Fail-open when DATABASE_URI is unset
    const savedUri = process.env.DATABASE_URI
    try {
      process.env.DATABASE_URI = ''
      expect(await lookupRedirectInDb('/courses/cached-old/')).toBeNull()
    } finally {
      process.env.DATABASE_URI = savedUri
    }
  })
})
