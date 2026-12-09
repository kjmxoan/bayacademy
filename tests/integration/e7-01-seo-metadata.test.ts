import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildCourseJsonLd, buildOrganizationJsonLd } from '@/lib/jsonld'
import { flushPendingTelegramNotifications } from '@/lib/notify/telegram'
import {
  resetRegistrationIpRateLimiter,
  submitPublicRegistrationCore,
} from '@/lib/registration-submission'
import { buildPublicPageMetadata } from '@/lib/seo'
import { fetchSiteSeoSettingsFromPayload } from '@/lib/site-seo'
import { parseVnDateTime } from '@/lib/time'

import { createMedia } from '../factories/media.factory'
import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const createdMediaIds: Array<number | string> = []

const ORIGINAL_ENV = {
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
  TELEGRAM_RETRY_DELAY_MS: process.env.TELEGRAM_RETRY_DELAY_MS,
}

function restoreEnv() {
  for (const [key, val] of Object.entries(ORIGINAL_ENV)) {
    if (val === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = val
    }
  }
}

describe('E7-01 — Integration: Dynamic site-settings SEO metadata, Organization & Course JSON-LD, and Telegram siteName', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
    resetRegistrationIpRateLimiter()
    createdMediaIds.length = 0
    restoreEnv()
    process.env.NEXT_PUBLIC_SITE_URL = 'https://bayacademy.com.vn'
  })

  afterEach(async () => {
    await flushPendingTelegramNotifications()
    vi.restoreAllMocks()
    restoreEnv()
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('propagates updated site-settings.siteName, seo.defaultOgImage, and seo.logo to page metadata, JSON-LD Organization/Course, and Telegram alerts', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin SEO' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant SEO' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor SEO' })

    const logoMedia = await createMedia(payload, { alt: 'Logo thương hiệu mới' })
    const defaultOgMedia = await createMedia(payload, { alt: 'Ảnh OG mặc định 1200x630' })
    const courseHeroMedia = await createMedia(payload, { alt: 'Ảnh bìa khóa FPV' })
    createdMediaIds.push(logoMedia.id, defaultOgMedia.id, courseHeroMedia.id)

    const location = await payload.create({
      collection: 'locations',
      data: {
        name: 'Sân bay Hòa Lạc',
        slug: 'san-bay-hoa-lac-seo',
        city: 'Hà Nội',
        address: 'Khu CNC Hòa Lạc, Hà Nội',
        active: true,
      },
      user: admin,
      overrideAccess: false,
    })

    // Create course BEFORE renaming site-settings (so meta.title initially gets default fallback suffix)
    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'FPV Cinematic Cơ Bản',
        slug: 'fpv-cinematic-seo',
        summary: 'Khóa học bay FPV quay phim chuyên nghiệp.',
        learningMode: 'offline',
        heroImage: courseHeroMedia.id,
        availableLocations: [location.id],
        acceptsWaitlist: true,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const openClass = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV · K01',
        course: course.id,
        location: location.id,
        startDate: '2027-04-10T01:00:00.000Z',
        endDate: '2027-04-12T10:00:00.000Z',
        capacity: 10,
        priceVnd: 7_500_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV · K02 (Đã hủy)',
        course: course.id,
        location: location.id,
        startDate: '2027-05-10T01:00:00.000Z',
        capacity: 10,
        priceVnd: 6_500_000,
        publishStatus: 'cancelled',
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    // Non-admin roles MUST NOT be able to update site-settings SEO fields
    for (const actor of [consultant, editor]) {
      await expect(
        payload.updateGlobal({
          slug: 'site-settings',
          data: {
            siteName: 'Unauthorized Rename',
            seo: {
              defaultDescription: 'Unauthorized SEO',
            },
          },
          user: actor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    }

    // Admin updates siteName & SEO defaults in site-settings
    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        siteName: 'Học Viện Bay SkyTest',
        seo: {
          logo: logoMedia.id,
          defaultDescription: 'Đào tạo phi công UAV chuẩn quốc tế tại SkyTest.',
          defaultOgImage: defaultOgMedia.id,
        },
        contact: {
          hotline: '0988 111 222',
          email: 'info@skytest.vn',
          address: 'Hà Nội, Việt Nam',
          fanpageUrl: 'https://facebook.com/skytest',
        },
      },
      user: admin,
      overrideAccess: false,
    })

    const siteSeo = await fetchSiteSeoSettingsFromPayload(payload)
    expect(siteSeo.siteName).toBe('Học Viện Bay SkyTest')
    expect(siteSeo.defaultDescription).toBe('Đào tạo phi công UAV chuẩn quốc tế tại SkyTest.')
    expect(siteSeo.logo?.url).toBeTruthy()
    expect(siteSeo.defaultOgImage?.url).toBeTruthy()
    expect(siteSeo.contact.hotline).toBe('0988 111 222')
    expect(siteSeo.contact.sameAs).toContain('https://facebook.com/skytest')

    // 1. Homepage metadata reflects new siteName + defaultDescription + defaultOgImage
    const homeMeta = buildPublicPageMetadata({
      pageTitle: 'Trang chủ đào tạo bay',
      pathname: '/',
      siteSeo,
      siteUrl: 'https://bayacademy.com.vn',
    })
    expect(homeMeta.title).toEqual({ absolute: 'Trang chủ đào tạo bay | Học Viện Bay SkyTest' })
    expect(homeMeta.description).toBe('Đào tạo phi công UAV chuẩn quốc tế tại SkyTest.')
    expect(homeMeta.openGraph?.siteName).toBe('Học Viện Bay SkyTest')
    const homeOgImages = Array.isArray(homeMeta.openGraph?.images) ? homeMeta.openGraph.images : []
    expect(homeOgImages.length).toBe(1)

    // 2. Existing course metadata updates dynamically to new siteName (no stale "BAY Academy")
    const reloadedCourse = await payload.findByID({
      collection: 'courses',
      id: course.id,
      depth: 1,
      overrideAccess: true,
    })
    const courseMeta = buildPublicPageMetadata({
      pageTitle: reloadedCourse.title,
      metaTitle: reloadedCourse.meta?.title,
      metaDescription: reloadedCourse.meta?.description,
      summary: reloadedCourse.summary,
      pathname: `/courses/${reloadedCourse.slug}/`,
      siteSeo,
      siteUrl: 'https://bayacademy.com.vn',
    })
    expect(courseMeta.title).toEqual({ absolute: 'FPV Cinematic Cơ Bản | Học Viện Bay SkyTest' })
    expect(courseMeta.alternates?.canonical).toBe(
      'https://bayacademy.com.vn/courses/fpv-cinematic-seo/',
    )

    // 3. Organization & Course JSON-LD reflect updated siteName and exclude cancelled class
    const orgLd = buildOrganizationJsonLd({ siteSeo, siteUrl: 'https://bayacademy.com.vn' })
    expect(orgLd['@type']).toBe('EducationalOrganization')
    expect(orgLd.name).toBe('Học Viện Bay SkyTest')
    expect(String(orgLd.logo)).toMatch(/^https:\/\/bayacademy\.com\.vn\//)

    const classesForCourse = await payload.find({
      collection: 'classes',
      where: { course: { equals: course.id } },
      depth: 1,
      overrideAccess: true,
    })
    const courseLd = buildCourseJsonLd({
      course: {
        title: reloadedCourse.title,
        slug: reloadedCourse.slug,
        summary: reloadedCourse.summary,
        learningMode: reloadedCourse.learningMode,
      },
      classes: classesForCourse.docs.map((cls) => {
        const loc = cls.location && typeof cls.location === 'object' ? cls.location : null
        return {
          id: cls.id,
          name: cls.name,
          _status: cls._status,
          publishStatus: cls.publishStatus ?? null,
          startDate: cls.startDate,
          endDate: cls.endDate ?? null,
          capacity: cls.capacity,
          priceVnd: cls.priceVnd,
          seatsTaken: 0,
          locationName: loc?.name ?? null,
          locationCity: loc?.city ?? null,
          locationAddress: loc?.address ?? null,
        }
      }),
      siteSeo,
      siteUrl: 'https://bayacademy.com.vn',
      now: parseVnDateTime('2027-01-15', '09:00:00'),
    })

    expect(courseLd['@type']).toBe('Course')
    expect((courseLd.provider as Record<string, unknown>).name).toBe('Học Viện Bay SkyTest')
    const instances = courseLd.hasCourseInstance as Array<Record<string, unknown>>
    expect(instances).toHaveLength(1)
    expect(instances[0]?.name).toBe('FPV · K01')
    expect((instances[0]?.offers as Record<string, unknown>).availability).toBe(
      'https://schema.org/InStock',
    )

    // 4. Telegram alert uses dynamic siteName from site-settings (not hardcoded "BAY Academy")
    process.env.TELEGRAM_BOT_TOKEN = '123456:seo-test-token'
    process.env.TELEGRAM_CHAT_ID = '-100777888'
    process.env.TELEGRAM_RETRY_DELAY_MS = '0'

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    const regRes = await submitPublicRegistrationCore({
      payload,
      clientIp: '198.51.100.77',
      now: parseVnDateTime('2027-01-15', '09:00:00'),
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Học Viên Kiểm Thử',
        phone: '0912345679',
        consentConfirmed: true,
        honeypot: '',
        startedAt: parseVnDateTime('2027-01-15', '09:00:00').getTime() - 10_000,
      },
    })
    expect(regRes.ok).toBe(true)

    await flushPendingTelegramNotifications()
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const telegramPayload = JSON.parse(
      String((fetchSpy.mock.calls[0] as [string, RequestInit])[1].body),
    ) as { text: string }
    expect(telegramPayload.text).toContain('Học Viện Bay SkyTest')
    expect(telegramPayload.text).not.toContain('BAY Academy')
  })
})
