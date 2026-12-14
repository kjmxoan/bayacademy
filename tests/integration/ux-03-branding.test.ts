import { type Payload, ValidationError } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { extractRelationId } from '@/lib/seo'
import { fetchSiteSeoSettingsFromPayload } from '@/lib/site-seo'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

type BrandValidationPath = 'seo.logo' | 'seo.favicon'

interface ValidationFieldErrorItem {
  path?: unknown
  message?: unknown
}

interface ValidationErrorWithData extends Error {
  data?: {
    errors?: ValidationFieldErrorItem[]
  }
}

async function expectValidationError(
  promise: Promise<unknown>,
  expected: { path: BrandValidationPath; message: RegExp },
): Promise<void> {
  let caught: unknown
  let didThrow = false

  try {
    await promise
  } catch (err) {
    didThrow = true
    caught = err
  }

  if (!didThrow) {
    expect.fail(
      `Expected ValidationError for "${expected.path}" matching ${expected.message.toString()}, but promise resolved without throwing`,
    )
  }

  const isValidationError =
    caught instanceof ValidationError ||
    (caught instanceof Error && caught.name === 'ValidationError')

  expect(
    isValidationError,
    `Expected ValidationError for "${expected.path}", received: ${caught instanceof Error ? `${caught.name}: ${caught.message}` : String(caught)}`,
  ).toBe(true)

  const validationErr = caught as ValidationErrorWithData
  const fieldErrors = Array.isArray(validationErr.data?.errors) ? validationErr.data.errors : []

  const matched = fieldErrors.find(
    (item) =>
      item.path === expected.path &&
      typeof item.message === 'string' &&
      expected.message.test(item.message),
  )

  expect(
    matched,
    `Expected ValidationError.data.errors to contain { path: "${expected.path}", message: ${expected.message.toString()} }, received: ${JSON.stringify(fieldErrors)}`,
  ).toBeDefined()
}

async function cleanupBrandingMedia(mediaIds: readonly number[]): Promise<void> {
  await payload
    .updateGlobal({
      slug: 'site-settings',
      data: { seo: { logo: null, logoOnDark: null, favicon: null } },
      overrideAccess: true,
    })
    .catch(() => {})

  for (const id of mediaIds) {
    await payload.delete({ collection: 'media', id, overrideAccess: true }).catch(() => {})
  }
}

async function makePngFile(name: string, width: number, height: number) {
  const data = await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 255, g: 85, b: 32, alpha: 1 },
    },
  })
    .png()
    .toBuffer()
  return {
    name,
    data,
    mimetype: 'image/png',
    size: data.byteLength,
  }
}

async function makeJpegFile(name: string, width: number, height: number) {
  const data = await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 15, g: 23, b: 42 },
    },
  })
    .jpeg()
    .toBuffer()
  return {
    name,
    data,
    mimetype: 'image/jpeg',
    size: data.byteLength,
  }
}

describe('UX-03 — Integration: SiteSettings branding validation, safe admin SVG, and RBAC', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    if (payload) {
      await destroyTestPayload(payload)
    }
  })

  it('allows only Admin to update branding fields in site-settings and blocks editor & consultant', async () => {
    const mediaIds: number[] = []
    try {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Quản trị UX-03' })
      const editor = await createUser(payload, { roles: ['editor'], name: 'Biên tập UX-03' })
      const consultant = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn UX-03' })

      const lightLogo = await payload.create({
        collection: 'media',
        data: { alt: 'Logo BAY Academy nền sáng' },
        file: await makePngFile('ux03-logo-light.png', 320, 80),
        user: admin,
        overrideAccess: false,
      })
      mediaIds.push(lightLogo.id)

      const cleanSvg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50" width="200" height="50"><rect width="200" height="50" fill="#ffffff"/></svg>',
        'utf8',
      )
      const darkLogo = await payload.create({
        collection: 'media',
        data: { alt: 'Logo BAY Academy nền tối' },
        file: {
          name: 'ux03-logo-dark.svg',
          data: cleanSvg,
          mimetype: 'image/svg+xml',
          size: cleanSvg.byteLength,
        },
        user: admin,
        overrideAccess: false,
      })
      mediaIds.push(darkLogo.id)

      const squareFavicon = await payload.create({
        collection: 'media',
        data: { alt: 'Favicon BAY Academy 512x512' },
        file: await makePngFile('ux03-favicon-512.png', 512, 512),
        user: admin,
        overrideAccess: false,
      })
      mediaIds.push(squareFavicon.id)

      // Editor MUST NOT be able to upload SVG to media
      await expect(
        payload.create({
          collection: 'media',
          data: { alt: 'Editor thử tải SVG' },
          file: {
            name: 'editor-blocked.svg',
            data: cleanSvg,
            mimetype: 'image/svg+xml',
            size: cleanSvg.byteLength,
          },
          user: editor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Editor & Consultant MUST be blocked from updating site-settings branding group
      for (const deniedUser of [editor, consultant]) {
        await expect(
          payload.updateGlobal({
            slug: 'site-settings',
            data: {
              seo: {
                logo: lightLogo.id,
                logoOnDark: darkLogo.id,
                favicon: squareFavicon.id,
              },
            },
            user: deniedUser,
            overrideAccess: false,
          }),
        ).rejects.toThrow()
      }

      // Admin updates all 3 brand fields cleanly
      const updated = await payload.updateGlobal({
        slug: 'site-settings',
        data: {
          siteName: 'BAY Academy',
          seo: {
            logo: lightLogo.id,
            logoOnDark: darkLogo.id,
            favicon: squareFavicon.id,
          },
        },
        user: admin,
        overrideAccess: false,
      })
      expect(updated.seo?.logo).toBeTruthy()
      expect(updated.seo?.logoOnDark).toBeTruthy()
      expect(updated.seo?.favicon).toBeTruthy()

      // Mapped SEO/branding settings return ORIGINAL uncropped URLs
      const siteSeo = await fetchSiteSeoSettingsFromPayload(payload)
      expect(siteSeo.logo?.url).toContain('ux03-logo-light')
      expect(siteSeo.logo?.width).toBe(320)
      expect(siteSeo.logoOnDark?.url).toContain('ux03-logo-dark')
      expect(siteSeo.favicon?.url).toContain('ux03-favicon-512')
      expect(siteSeo.favicon?.width).toBe(512)
      expect(siteSeo.favicon?.height).toBe(512)
    } finally {
      await cleanupBrandingMedia(mediaIds)
    }
  })

  it('rejects JPEG logos, non-square favicons, and small (<512x512) PNG favicons on server-side SiteSettings validation', async () => {
    const mediaIds: number[] = []
    try {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Quản trị Validate' })

      const validLogo = await payload.create({
        collection: 'media',
        data: { alt: 'Logo hợp lệ ban đầu' },
        file: await makePngFile('ux03-valid-logo.png', 320, 80),
        user: admin,
        overrideAccess: false,
      })
      mediaIds.push(validLogo.id)

      const validFavicon = await payload.create({
        collection: 'media',
        data: { alt: 'Favicon hợp lệ ban đầu' },
        file: await makePngFile('ux03-valid-favicon.png', 512, 512),
        user: admin,
        overrideAccess: false,
      })
      mediaIds.push(validFavicon.id)

      await payload.updateGlobal({
        slug: 'site-settings',
        data: {
          seo: {
            logo: validLogo.id,
            favicon: validFavicon.id,
          },
        },
        user: admin,
        overrideAccess: false,
      })

      const jpegMedia = await payload.create({
        collection: 'media',
        data: { alt: 'Ảnh JPG không hợp lệ làm logo' },
        file: await makeJpegFile('ux03-invalid-logo.jpg', 320, 80),
        user: admin,
        overrideAccess: false,
      })
      mediaIds.push(jpegMedia.id)

      const rectPng = await payload.create({
        collection: 'media',
        data: { alt: 'Favicon hình chữ nhật' },
        file: await makePngFile('ux03-rect-favicon.png', 600, 512),
        user: admin,
        overrideAccess: false,
      })
      mediaIds.push(rectPng.id)

      const smallSquarePng = await payload.create({
        collection: 'media',
        data: { alt: 'Favicon quá nhỏ' },
        file: await makePngFile('ux03-small-favicon.png', 256, 256),
        user: admin,
        overrideAccess: false,
      })
      mediaIds.push(smallSquarePng.id)

      // 1. Rejects JPEG as logo
      await expectValidationError(
        payload.updateGlobal({
          slug: 'site-settings',
          data: { seo: { logo: jpegMedia.id } },
          user: admin,
          overrideAccess: false,
        }),
        { path: 'seo.logo', message: /PNG|SVG|WebP/i },
      )
      const afterJpegLogo = await payload.findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      })
      expect(extractRelationId(afterJpegLogo.seo?.logo)).toBe(validLogo.id)
      expect(extractRelationId(afterJpegLogo.seo?.favicon)).toBe(validFavicon.id)

      // 2. Rejects non-square PNG as favicon
      await expectValidationError(
        payload.updateGlobal({
          slug: 'site-settings',
          data: { seo: { favicon: rectPng.id } },
          user: admin,
          overrideAccess: false,
        }),
        { path: 'seo.favicon', message: /vuông/i },
      )
      const afterRectFavicon = await payload.findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      })
      expect(extractRelationId(afterRectFavicon.seo?.logo)).toBe(validLogo.id)
      expect(extractRelationId(afterRectFavicon.seo?.favicon)).toBe(validFavicon.id)

      // 3. Rejects < 512x512 PNG as favicon
      await expectValidationError(
        payload.updateGlobal({
          slug: 'site-settings',
          data: { seo: { favicon: smallSquarePng.id } },
          user: admin,
          overrideAccess: false,
        }),
        { path: 'seo.favicon', message: /512/ },
      )
      const afterSmallFavicon = await payload.findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      })
      expect(extractRelationId(afterSmallFavicon.seo?.logo)).toBe(validLogo.id)
      expect(extractRelationId(afterSmallFavicon.seo?.favicon)).toBe(validFavicon.id)
    } finally {
      await cleanupBrandingMedia(mediaIds)
    }
  })
})
