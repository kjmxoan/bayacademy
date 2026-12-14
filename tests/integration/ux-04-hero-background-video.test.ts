import fs from 'node:fs'
import path from 'node:path'

import { REST_GET } from '@payloadcms/next/routes'
import { type Payload, ValidationError } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { BACKGROUND_VIDEO_CACHE_CONTROL } from '@/collections/BackgroundVideos'
import { mapHeroBlockProps } from '@/lib/home-props'
import { MAX_BACKGROUND_VIDEO_FILE_SIZE_BYTES } from '@/lib/mp4-metadata'
import { resolveSlotFromDb } from '@/lib/placement'
import configPromise from '@/payload.config'

import { createMedia } from '../factories/media.factory'
import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

const FIXTURE_MP4_PATH = path.resolve(import.meta.dirname, '../fixtures/hero-sample.mp4')
const VALID_MP4_BUFFER = fs.readFileSync(FIXTURE_MP4_PATH)

type ExpectedErrorPath = 'file' | 'backgroundVideo'

interface ValidationErrorItem {
  path?: unknown
  message?: unknown
}

interface ValidationErrorWithData extends Error {
  data?: {
    errors?: ValidationErrorItem[]
  }
}

async function expectValidationError(
  promise: Promise<unknown>,
  expected: { path: ExpectedErrorPath; message: RegExp },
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
      `Expected ValidationError on "${expected.path}" matching ${expected.message.toString()}, but promise resolved`,
    )
  }

  const isValidationError =
    caught instanceof ValidationError ||
    (caught instanceof Error && caught.name === 'ValidationError')
  expect(
    isValidationError,
    `Expected ValidationError, received: ${caught instanceof Error ? `${caught.name}: ${caught.message}` : String(caught)}`,
  ).toBe(true)

  const errWithData = caught as ValidationErrorWithData
  const fieldErrors = Array.isArray(errWithData.data?.errors) ? errWithData.data.errors : []
  const matched = fieldErrors.find(
    (entry) =>
      entry.path === expected.path &&
      typeof entry.message === 'string' &&
      expected.message.test(entry.message),
  )

  expect(
    matched,
    `Expected errors to include { path: "${expected.path}", message: ${expected.message.toString()} }, got: ${JSON.stringify(fieldErrors)}`,
  ).toBeDefined()
}

function patchFixtureDuration(baseMp4: Buffer, seconds: number): Buffer {
  const copy = Buffer.from(baseMp4)
  const mvhdIdx = copy.indexOf(Buffer.from('mvhd', 'latin1'))
  const payloadStart = mvhdIdx + 4
  const timescale = copy.readUInt32BE(payloadStart + 12)
  copy.writeUInt32BE(Math.round(seconds * timescale), payloadStart + 16)
  return copy
}

describe('UX-04 — Integration: background-videos upload limits, RBAC, HTTP Range 206, and hero placement', () => {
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

  it('validates <= 15 MB & <= 35s MP4 on background-videos, auto-populates metadata, enforces RBAC, and keeps MP4 blocked on media', async () => {
    const createdVideoIds: number[] = []
    try {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Quản trị Video' })
      const editor = await createUser(payload, { roles: ['editor'], name: 'Biên tập Video' })
      const consultant = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn Video' })

      // 1. Rejects > 15 MB upload
      await expectValidationError(
        payload.create({
          collection: 'background-videos',
          data: { title: 'Quá 15 MB', alt: 'Mô tả video quá nặng' },
          file: {
            name: 'oversize-hero.mp4',
            data: VALID_MP4_BUFFER,
            mimetype: 'video/mp4',
            size: MAX_BACKGROUND_VIDEO_FILE_SIZE_BYTES + 1,
          },
          user: admin,
          overrideAccess: false,
        }),
        { path: 'file', message: /15 MB/i },
      )

      // 2. Rejects > 35s duration parsed from mvhd
      const tooLongMp4 = patchFixtureDuration(VALID_MP4_BUFFER, 36)
      await expectValidationError(
        payload.create({
          collection: 'background-videos',
          data: { title: 'Quá 35 giây', alt: 'Mô tả video quá dài' },
          file: {
            name: 'too-long-hero.mp4',
            data: tooLongMp4,
            mimetype: 'video/mp4',
            size: tooLongMp4.byteLength,
          },
          user: admin,
          overrideAccess: false,
        }),
        { path: 'file', message: /35 giây/i },
      )

      // 3. Rejects corrupt / non-MP4 file
      const bogusBuf = Buffer.from('corrupt video payload', 'utf8')
      await expectValidationError(
        payload.create({
          collection: 'background-videos',
          data: { title: 'File hỏng', alt: 'Mô tả file hỏng' },
          file: {
            name: 'broken.mp4',
            data: bogusBuf,
            mimetype: 'video/mp4',
            size: bogusBuf.byteLength,
          },
          user: admin,
          overrideAccess: false,
        }),
        { path: 'file', message: /MP4|thời lượng|hỏng/i },
      )

      // 4. Keeps MP4 strictly blocked on image `media` collection
      await expect(
        payload.create({
          collection: 'media',
          data: { alt: 'Không cho tải MP4 vào thư viện ảnh' },
          file: {
            name: 'blocked-in-media.mp4',
            data: VALID_MP4_BUFFER,
            mimetype: 'video/mp4',
            size: VALID_MP4_BUFFER.byteLength,
          },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // 5. Consultant CANNOT upload, update, or delete background-videos
      await expect(
        payload.create({
          collection: 'background-videos',
          data: { title: 'Tư vấn thử tải', alt: 'Tư vấn viên không có quyền tải' },
          file: {
            name: 'consultant-blocked.mp4',
            data: VALID_MP4_BUFFER,
            mimetype: 'video/mp4',
            size: VALID_MP4_BUFFER.byteLength,
          },
          user: consultant,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // 6. Editor CAN upload, update, and delete; duration/dimensions auto-populated & content-hashed filename
      const editorVideo = await payload.create({
        collection: 'background-videos',
        data: {
          title: 'Showreel Hero Desktop',
          alt: 'Cảnh bay FPV qua sân tập BAY Academy',
        },
        file: {
          name: 'ux04-hero-desktop.mp4',
          data: VALID_MP4_BUFFER,
          mimetype: 'video/mp4',
          size: VALID_MP4_BUFFER.byteLength,
        },
        user: editor,
        overrideAccess: false,
      })
      createdVideoIds.push(editorVideo.id)

      expect(editorVideo.durationSeconds).toBe(2)
      expect(editorVideo.width).toBe(64)
      expect(editorVideo.height).toBe(36)
      expect(editorVideo.mimeType).toBe('video/mp4')
      expect(editorVideo.filename).toMatch(/^ux04-hero-desktop-[0-9a-f]{8}\.mp4$/)

      // Consultant CAN read uploaded video metadata
      const consultantRead = await payload.find({
        collection: 'background-videos',
        user: consultant,
        overrideAccess: false,
      })
      expect(consultantRead.totalDocs).toBe(1)

      // Consultant CANNOT update or delete
      await expect(
        payload.update({
          collection: 'background-videos',
          id: editorVideo.id,
          data: { title: 'Hacked' },
          user: consultant,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.delete({
          collection: 'background-videos',
          id: editorVideo.id,
          user: consultant,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Anonymous CANNOT list collection metadata via API
      await expect(
        payload.find({
          collection: 'background-videos',
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Editor CAN update title without overwriting auto-computed durationSeconds/dimensions
      const updated = await payload.update({
        collection: 'background-videos',
        id: editorVideo.id,
        data: { title: 'Showreel Hero Desktop v2' },
        user: editor,
        overrideAccess: false,
      })
      expect(updated.title).toBe('Showreel Hero Desktop v2')
      expect(updated.durationSeconds).toBe(2)
      expect(updated.width).toBe(64)
      expect(updated.height).toBe(36)

      // Editor CAN delete
      await payload.delete({
        collection: 'background-videos',
        id: editorVideo.id,
        user: editor,
        overrideAccess: false,
      })
      createdVideoIds.length = 0
    } finally {
      for (const id of createdVideoIds) {
        await payload
          .delete({ collection: 'background-videos', id, overrideAccess: true })
          .catch(() => {})
      }
    }
  })

  it('serves uploaded MP4 via HTTP Range (206 Partial Content) with exact Content-Range & long-term Cache-Control, while blocking anonymous collection listing', async () => {
    const createdVideoIds: number[] = []
    try {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Quản trị Range' })
      const saved = await payload.create({
        collection: 'background-videos',
        data: {
          title: 'Range Test Video',
          alt: 'Video kiểm thử HTTP Range 206',
        },
        file: {
          name: 'ux04-range-test.mp4',
          data: VALID_MP4_BUFFER,
          mimetype: 'video/mp4',
          size: VALID_MP4_BUFFER.byteLength,
        },
        user: admin,
        overrideAccess: false,
      })
      createdVideoIds.push(saved.id)

      expect(saved.filename).toBeTruthy()
      const totalSize = VALID_MP4_BUFFER.byteLength
      const getHandler = REST_GET(configPromise)

      // Public request WITH Range header -> 206 Partial Content
      const rangeReq = new Request(
        `http://localhost:3000/api/background-videos/file/${encodeURIComponent(saved.filename!)}`,
        {
          method: 'GET',
          headers: { Range: 'bytes=0-1023' },
        },
      )
      const rangeRes = await getHandler(rangeReq, {
        params: Promise.resolve({
          slug: ['background-videos', 'file', saved.filename!],
        }),
      })

      expect(rangeRes.status).toBe(206)
      expect(rangeRes.headers.get('content-type')).toBe('video/mp4')
      expect(rangeRes.headers.get('accept-ranges')).toBe('bytes')
      expect(rangeRes.headers.get('content-range')).toBe(`bytes 0-1023/${totalSize}`)
      expect(rangeRes.headers.get('content-length')).toBe('1024')
      expect(rangeRes.headers.get('cache-control')).toBe(BACKGROUND_VIDEO_CACHE_CONTROL)
      expect(rangeRes.headers.get('x-content-type-options')).toBe('nosniff')

      const chunk = Buffer.from(await rangeRes.arrayBuffer())
      expect(chunk.byteLength).toBe(1024)
      expect(chunk.equals(VALID_MP4_BUFFER.subarray(0, 1024))).toBe(true)

      // Public request to collection metadata endpoint -> 403 Forbidden
      const listReq = new Request('http://localhost:3000/api/background-videos', {
        method: 'GET',
      })
      const listRes = await getHandler(listReq, {
        params: Promise.resolve({ slug: ['background-videos'] }),
      })
      expect(listRes.status).toBe(403)
    } finally {
      for (const id of createdVideoIds) {
        await payload
          .delete({ collection: 'background-videos', id, overrideAccess: true })
          .catch(() => {})
      }
    }
  })

  it('connects backgroundVideo & backgroundVideoMobile on home.showreel placement item and resolves them into HeroBlockProps', async () => {
    const createdVideoIds: number[] = []
    const createdMediaIds: number[] = []
    try {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Quản trị Placement' })
      const projectCover = await createMedia(payload, { alt: 'Ảnh bìa Showreel BAY' })
      createdMediaIds.push(projectCover.id)

      const desktopVideo = await payload.create({
        collection: 'background-videos',
        data: { title: 'Hero Desktop', alt: 'Video nền máy tính BAY Academy' },
        file: {
          name: 'ux04-desktop.mp4',
          data: VALID_MP4_BUFFER,
          mimetype: 'video/mp4',
          size: VALID_MP4_BUFFER.byteLength,
        },
        user: admin,
        overrideAccess: false,
      })
      createdVideoIds.push(desktopVideo.id)

      const mobileVideo = await payload.create({
        collection: 'background-videos',
        data: { title: 'Hero Mobile', alt: 'Video nền điện thoại BAY Academy' },
        file: {
          name: 'ux04-mobile.mp4',
          data: VALID_MP4_BUFFER,
          mimetype: 'video/mp4',
          size: VALID_MP4_BUFFER.byteLength,
        },
        user: admin,
        overrideAccess: false,
      })
      createdVideoIds.push(mobileVideo.id)

      const showreelSlot = await payload.create({
        collection: 'slots',
        data: {
          key: 'home.showreel',
          label: 'Showreel trang chủ',
          title: 'Showreel 2026',
          enabled: true,
          mode: 'manual',
          allowedTypes: ['projects'],
          limit: 1,
          emptyBehavior: 'hide',
        },
        user: admin,
        overrideAccess: false,
      })

      const hotTrendSlot = await payload.create({
        collection: 'slots',
        data: {
          key: 'home.hot_trend',
          label: 'Hot trend',
          title: 'Đang được quan tâm',
          enabled: true,
          mode: 'manual',
          allowedTypes: ['projects'],
          limit: 3,
          emptyBehavior: 'hide',
        },
        user: admin,
        overrideAccess: false,
      })

      const project = await payload.create({
        collection: 'projects',
        data: {
          title: 'Dự án Showreel BAY',
          slug: 'du-an-showreel-bay',
          summary: 'Tổng hợp các cảnh quay thực tế.',
          cover: projectCover.id,
          _status: 'published',
          videos: [
            {
              provider: 'youtube',
              videoId: 'dQw4w9WgXcQ',
              url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
              title: 'Showreel đầy đủ có tiếng',
              durationSec: 45,
              featured: true,
            },
          ],
        },
        user: admin,
        overrideAccess: false,
      })

      // Rejects setting mobile video without desktop video
      await expectValidationError(
        payload.create({
          collection: 'placement-items',
          data: {
            slot: showreelSlot.id,
            content: { relationTo: 'projects', value: project.id },
            order: 1,
            enabled: true,
            backgroundVideoMobile: mobileVideo.id,
          },
          user: admin,
          overrideAccess: false,
        }),
        { path: 'backgroundVideo', message: /bản máy tính/i },
      )

      // Rejects setting backgroundVideo on non-hero slot
      await expectValidationError(
        payload.create({
          collection: 'placement-items',
          data: {
            slot: hotTrendSlot.id,
            content: { relationTo: 'projects', value: project.id },
            order: 1,
            enabled: true,
            backgroundVideo: desktopVideo.id,
          },
          user: admin,
          overrideAccess: false,
        }),
        { path: 'backgroundVideo', message: /home\.showreel|home\.hero/i },
      )

      // Attaches both desktop & mobile video to home.showreel placement item
      const item = await payload.create({
        collection: 'placement-items',
        data: {
          slot: showreelSlot.id,
          content: { relationTo: 'projects', value: project.id },
          order: 1,
          enabled: true,
          backgroundVideo: desktopVideo.id,
          backgroundVideoMobile: mobileVideo.id,
        },
        user: admin,
        overrideAccess: false,
      })
      expect(item.id).toBeTruthy()

      const resolvedShowreel = await resolveSlotFromDb(payload, 'home.showreel', { depth: 2 })
      const heroProps = mapHeroBlockProps({
        siteName: 'BAY Academy',
        heroSlot: null,
        heroItems: [],
        showreelSlot: resolvedShowreel.slot,
        showreelItems: resolvedShowreel.items,
      })

      expect(heroProps?.clipUrl).toContain('/api/background-videos/file/ux04-desktop-')
      expect(heroProps?.clipMobileUrl).toContain('/api/background-videos/file/ux04-mobile-')
      expect(heroProps?.clipAlt).toBe('Video nền máy tính BAY Academy')
      expect(heroProps?.showreelLabel).toBe('Showreel 2026')
      expect(heroProps?.showreelVideo?.embedUrl).toContain('youtube-nocookie.com')

      // Clear placement item and project references before cleanup
      await payload.update({
        collection: 'placement-items',
        id: item.id,
        data: { backgroundVideo: null, backgroundVideoMobile: null },
        overrideAccess: true,
      })
      await payload.delete({ collection: 'projects', id: project.id, overrideAccess: true })
    } finally {
      for (const id of createdVideoIds) {
        await payload
          .delete({ collection: 'background-videos', id, overrideAccess: true })
          .catch(() => {})
      }
      for (const id of createdMediaIds) {
        await payload.delete({ collection: 'media', id, overrideAccess: true }).catch(() => {})
      }
    }
  })
})
