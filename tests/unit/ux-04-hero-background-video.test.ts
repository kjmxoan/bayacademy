import fs from 'node:fs'
import path from 'node:path'

import type { AccessArgs, PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'

import { backgroundVideoAccess } from '@/access'
import {
  applyBackgroundVideoResponseHeaders,
  BACKGROUND_VIDEO_CACHE_CONTROL,
  BackgroundVideos,
  buildContentHashedMp4Filename,
  resolveBackgroundVideosDir,
} from '@/collections/BackgroundVideos'
import { Media, MEDIA_UPLOAD_MIME_TYPES } from '@/collections/Media'
import {
  HERO_MOBILE_VIDEO_BREAKPOINT_PX,
  mapHeroBlockProps,
  selectHeroBackgroundClipUrl,
} from '@/lib/home-props'
import {
  MAX_BACKGROUND_VIDEO_DURATION_SECONDS,
  MAX_BACKGROUND_VIDEO_FILE_SIZE_BYTES,
  parseMp4Metadata,
  validateBackgroundVideoUpload,
} from '@/lib/mp4-metadata'

const FIXTURE_MP4_PATH = path.resolve(import.meta.dirname, '../fixtures/hero-sample.mp4')

function makeBox(type: string, ...parts: Buffer[]): Buffer {
  const payload = Buffer.concat(parts)
  const header = Buffer.alloc(8)
  header.writeUInt32BE(8 + payload.length, 0)
  header.write(type, 4, 4, 'latin1')
  return Buffer.concat([header, payload])
}

function makeFullBox(type: string, version: number, flags: number, ...parts: Buffer[]): Buffer {
  const vf = Buffer.alloc(4)
  vf.writeUInt8(version, 0)
  vf.writeUInt8((flags >>> 16) & 0xff, 1)
  vf.writeUInt8((flags >>> 8) & 0xff, 2)
  vf.writeUInt8(flags & 0xff, 3)
  return makeBox(type, vf, ...parts)
}

function patchFixtureMvhdDuration(baseMp4: Buffer, durationSeconds: number): Buffer {
  const copy = Buffer.from(baseMp4)
  const mvhdIndex = copy.indexOf(Buffer.from('mvhd', 'latin1'))
  if (mvhdIndex < 4) {
    throw new Error('Fixture MP4 missing mvhd box')
  }
  const payloadStart = mvhdIndex + 4
  const version = copy.readUInt8(payloadStart)
  if (version !== 0) {
    throw new Error(`Expected mvhd version 0 in fixture, got ${version}`)
  }
  const timescale = copy.readUInt32BE(payloadStart + 12)
  copy.writeUInt32BE(Math.round(durationSeconds * timescale), payloadStart + 16)
  return copy
}

function makeAccessArgs(
  user: { id: number; roles: string[]; active: boolean } | null,
  isReadingStaticFile?: boolean,
): AccessArgs {
  return {
    isReadingStaticFile,
    req: { user } as unknown as PayloadRequest,
  }
}

describe('UX-04 — Hero Background Video (MP4 mvhd parser, mobile/desktop selection, collection config, RBAC)', () => {
  it('provides a compact playable sample MP4 fixture under 200 KB', () => {
    expect(fs.existsSync(FIXTURE_MP4_PATH)).toBe(true)
    const stat = fs.statSync(FIXTURE_MP4_PATH)
    expect(stat.size).toBeGreaterThan(100)
    expect(stat.size).toBeLessThan(200 * 1024)
  })

  describe('Pure TS MP4 mvhd parser & upload validator', () => {
    it('parses duration, dimensions, and H.264 codec from a valid MP4 fixture', () => {
      const mp4 = fs.readFileSync(FIXTURE_MP4_PATH)
      const parsed = parseMp4Metadata(mp4)
      expect(parsed.ok).toBe(true)
      if (!parsed.ok) return

      expect(parsed.metadata.durationSeconds).toBe(2)
      expect(parsed.metadata.width).toBe(64)
      expect(parsed.metadata.height).toBe(36)
      expect(parsed.metadata.videoCodec).toBe('avc1')
      expect(parsed.metadata.hasVideoTrack).toBe(true)

      const validated = validateBackgroundVideoUpload({
        mimeType: 'video/mp4',
        sizeBytes: mp4.byteLength,
        data: mp4,
      })
      expect(validated.ok).toBe(true)
    })

    it('parses 64-bit mvhd version 1 durations cleanly', () => {
      const ftyp = makeBox(
        'ftyp',
        Buffer.from('isom', 'latin1'),
        Buffer.from([0, 0, 2, 0]),
        Buffer.from('isommp41', 'latin1'),
      )
      const mvhdPayload = Buffer.alloc(28)
      // creation (8B), modification (8B), timescale (4B at offset 16), duration (8B at offset 20)
      mvhdPayload.writeUInt32BE(1000, 16)
      mvhdPayload.writeBigUInt64BE(12_500n, 20)
      const mvhd = makeFullBox('mvhd', 1, 0, mvhdPayload)
      const moov = makeBox('moov', mvhd)
      const mp4 = Buffer.concat([ftyp, moov])

      const parsed = parseMp4Metadata(mp4)
      expect(parsed.ok).toBe(true)
      if (!parsed.ok) return
      expect(parsed.metadata.durationSeconds).toBe(12.5)
    })

    it('rejects MP4 exceeding 35 seconds duration', () => {
      const baseMp4 = fs.readFileSync(FIXTURE_MP4_PATH)
      const tooLong36s = patchFixtureMvhdDuration(baseMp4, 36)
      const tooLong35Point1s = patchFixtureMvhdDuration(baseMp4, 35.1)
      const exact35s = patchFixtureMvhdDuration(baseMp4, 35)

      const res36 = validateBackgroundVideoUpload({
        mimeType: 'video/mp4',
        sizeBytes: tooLong36s.byteLength,
        data: tooLong36s,
      })
      expect(res36.ok).toBe(false)
      if (!res36.ok) {
        expect(res36.message).toMatch(/35 giây/i)
      }

      const res35Point1 = validateBackgroundVideoUpload({
        mimeType: 'video/mp4',
        sizeBytes: tooLong35Point1s.byteLength,
        data: tooLong35Point1s,
      })
      expect(res35Point1.ok).toBe(false)

      const resExact35 = validateBackgroundVideoUpload({
        mimeType: 'video/mp4',
        sizeBytes: exact35s.byteLength,
        data: exact35s,
      })
      expect(resExact35.ok).toBe(true)
    })

    it('rejects files over 15 MB, non-MP4 files, corrupt MP4 boxes, missing mvhd, and non-H.264 codecs', () => {
      const validMp4 = fs.readFileSync(FIXTURE_MP4_PATH)

      // Over 15 MB
      const oversize = validateBackgroundVideoUpload({
        mimeType: 'video/mp4',
        sizeBytes: MAX_BACKGROUND_VIDEO_FILE_SIZE_BYTES + 1,
        data: validMp4,
      })
      expect(oversize.ok).toBe(false)
      if (!oversize.ok) {
        expect(oversize.message).toMatch(/15 MB/i)
      }
      expect(MAX_BACKGROUND_VIDEO_DURATION_SECONDS).toBe(35)

      // Wrong MIME type
      const webmMime = validateBackgroundVideoUpload({
        mimeType: 'video/webm',
        sizeBytes: validMp4.byteLength,
        data: validMp4,
      })
      expect(webmMime.ok).toBe(false)

      // Non-MP4 (plain text / PNG header)
      expect(parseMp4Metadata(Buffer.from('not an mp4 file at all!!', 'utf8')).ok).toBe(false)
      const pngMagic = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0,
        0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0,
      ])
      expect(parseMp4Metadata(pngMagic).ok).toBe(false)

      // Truncated / corrupt box size
      const truncated = validMp4.subarray(0, 64)
      expect(parseMp4Metadata(truncated).ok).toBe(false)

      // Valid ftyp but missing moov
      const ftypOnly = makeBox(
        'ftyp',
        Buffer.from('isom', 'latin1'),
        Buffer.from([0, 0, 2, 0]),
        Buffer.from('isommp41', 'latin1'),
      )
      const ftypPlusMdat = Buffer.concat([ftypOnly, makeBox('mdat', Buffer.alloc(16))])
      const missingMoov = parseMp4Metadata(ftypPlusMdat)
      expect(missingMoov.ok).toBe(false)
      if (!missingMoov.ok) {
        expect(missingMoov.code).toBe('MISSING_DURATION')
      }

      // Valid ftyp + moov without mvhd
      const noMvhd = Buffer.concat([ftypOnly, makeBox('moov', makeBox('free', Buffer.alloc(16)))])
      const missingMvhd = parseMp4Metadata(noMvhd)
      expect(missingMvhd.ok).toBe(false)
      if (!missingMvhd.ok) {
        expect(missingMvhd.code).toBe('MISSING_DURATION')
      }

      // Non-H.264 codec (patch 'avc1' inside stsd to 'hvc1')
      const hevcMp4 = Buffer.from(validMp4)
      const stsdIdx = hevcMp4.indexOf(Buffer.from('stsd', 'latin1'))
      const avc1Idx = hevcMp4.indexOf(Buffer.from('avc1', 'latin1'), stsdIdx)
      expect(avc1Idx).toBeGreaterThan(stsdIdx)
      hevcMp4.write('hvc1', avc1Idx, 4, 'latin1')
      const hevcRes = parseMp4Metadata(hevcMp4)
      expect(hevcRes.ok).toBe(false)
      if (!hevcRes.ok) {
        expect(hevcRes.code).toBe('UNSUPPORTED_CODEC')
        expect(hevcRes.message).toMatch(/H\.264/i)
      }
    })
  })

  describe('Mobile vs desktop hero video selection & HeroBlock props mapping', () => {
    it('selects mobile video strictly below 768px and falls back to desktop when mobile is absent', () => {
      expect(HERO_MOBILE_VIDEO_BREAKPOINT_PX).toBe(768)

      expect(
        selectHeroBackgroundClipUrl({
          desktopUrl: '/api/background-videos/file/desktop.mp4',
          mobileUrl: '/api/background-videos/file/mobile.mp4',
          viewportWidth: 375,
        }),
      ).toBe('/api/background-videos/file/mobile.mp4')

      expect(
        selectHeroBackgroundClipUrl({
          desktopUrl: '/api/background-videos/file/desktop.mp4',
          mobileUrl: '/api/background-videos/file/mobile.mp4',
          viewportWidth: 767,
        }),
      ).toBe('/api/background-videos/file/mobile.mp4')

      expect(
        selectHeroBackgroundClipUrl({
          desktopUrl: '/api/background-videos/file/desktop.mp4',
          mobileUrl: '/api/background-videos/file/mobile.mp4',
          viewportWidth: 768,
        }),
      ).toBe('/api/background-videos/file/desktop.mp4')

      expect(
        selectHeroBackgroundClipUrl({
          desktopUrl: '/api/background-videos/file/desktop.mp4',
          mobileUrl: null,
          viewportWidth: 375,
        }),
      ).toBe('/api/background-videos/file/desktop.mp4')

      expect(
        selectHeroBackgroundClipUrl({
          desktopUrl: null,
          mobileUrl: '/api/background-videos/file/mobile.mp4',
          viewportWidth: 375,
        }),
      ).toBeNull()
    })

    it('maps backgroundVideo & backgroundVideoMobile from home.showreel (or home.hero fallback) while preserving Showreel label & modal trigger', () => {
      const samplePoster = {
        url: '/api/media/file/poster.webp',
        alt: 'Poster BAY Academy',
        width: 1600,
        height: 900,
      }

      const mapped = mapHeroBlockProps({
        siteName: 'BAY Academy',
        heroSlot: { key: 'home.hero', title: 'Đào tạo bay UAV thực chiến' },
        heroItems: [
          {
            source: 'manual',
            contentType: 'courses',
            contentId: 1,
            data: { id: 1, title: 'Khóa FPV', slug: 'khoa-fpv', heroImage: samplePoster },
          },
        ],
        showreelSlot: { key: 'home.showreel', title: 'Showreel BAY Academy' },
        showreelItems: [
          {
            source: 'manual',
            contentType: 'projects',
            contentId: 2,
            backgroundVideo: {
              url: '/api/background-videos/file/showreel-desktop-12345678.mp4',
              alt: 'Cảnh bay flycam qua sườn núi',
            },
            backgroundVideoMobile: {
              url: '/api/background-videos/file/showreel-mobile-abcdef01.mp4',
              alt: 'Cảnh bay flycam bản di động',
            },
            data: {
              id: 2,
              title: 'Dự án Showreel',
              slug: 'du-an-showreel',
              cover: samplePoster,
              videos: [
                {
                  provider: 'youtube',
                  videoId: 'dQw4w9WgXcQ',
                  title: 'Showreel đầy đủ',
                  durationSec: 60,
                  featured: true,
                },
              ],
            },
          },
        ],
      })

      expect(mapped?.clipUrl).toBe('/api/background-videos/file/showreel-desktop-12345678.mp4')
      expect(mapped?.clipMobileUrl).toBe('/api/background-videos/file/showreel-mobile-abcdef01.mp4')
      expect(mapped?.clipAlt).toBe('Cảnh bay flycam qua sườn núi')
      expect(mapped?.showreelLabel).toBe('Showreel BAY Academy')
      expect(mapped?.showreelVideo?.embedUrl).toContain('youtube-nocookie.com')
    })
  })

  describe('Collection isolation, caching headers, hashed filenames, and RBAC matrix', () => {
    it('keeps video/mp4 out of image media collection and configures background-videos under MEDIA_DIR/background-videos', () => {
      expect(MEDIA_UPLOAD_MIME_TYPES as readonly string[]).not.toContain('video/mp4')
      expect(Media.slug).toBe('media')
      expect(BackgroundVideos.slug).toBe('background-videos')
      expect(resolveBackgroundVideosDir({ MEDIA_DIR: '/app/media' })).toBe(
        path.join('/app/media', 'background-videos'),
      )

      const mp4 = fs.readFileSync(FIXTURE_MP4_PATH)
      const hashed = buildContentHashedMp4Filename('Hero Showreel 2026.mp4', mp4)
      expect(hashed).toMatch(/^hero-showreel-2026-[0-9a-f]{8}\.mp4$/)
      // Calling again with already-hashed name does not double-append the hash
      expect(buildContentHashedMp4Filename(hashed, mp4)).toBe(hashed)

      const headers = new Headers({ 'Content-Type': 'video/mp4' })
      applyBackgroundVideoResponseHeaders(headers)
      expect(headers.get('content-type')).toBe('video/mp4')
      expect(headers.get('cache-control')).toBe(BACKGROUND_VIDEO_CACHE_CONTROL)
      expect(headers.get('accept-ranges')).toBe('bytes')
      expect(headers.get('x-content-type-options')).toBe('nosniff')
    })

    it('enforces Admin/Editor CRUD, Consultant read-only, and Public file-URL-only access', () => {
      const admin = { id: 1, roles: ['admin'], active: true }
      const editor = { id: 2, roles: ['editor'], active: true }
      const consultant = { id: 3, roles: ['consultant'], active: true }

      for (const actor of [admin, editor]) {
        expect(backgroundVideoAccess.read(makeAccessArgs(actor))).toBe(true)
        expect(backgroundVideoAccess.create(makeAccessArgs(actor))).toBe(true)
        expect(backgroundVideoAccess.update(makeAccessArgs(actor))).toBe(true)
        expect(backgroundVideoAccess.delete(makeAccessArgs(actor))).toBe(true)
      }

      expect(backgroundVideoAccess.read(makeAccessArgs(consultant))).toBe(true)
      expect(backgroundVideoAccess.create(makeAccessArgs(consultant))).toBe(false)
      expect(backgroundVideoAccess.update(makeAccessArgs(consultant))).toBe(false)
      expect(backgroundVideoAccess.delete(makeAccessArgs(consultant))).toBe(false)

      // Public cannot browse collection API, ONLY fetch static file by URL
      expect(backgroundVideoAccess.read(makeAccessArgs(null, false))).toBe(false)
      expect(backgroundVideoAccess.read(makeAccessArgs(null, true))).toBe(true)
      expect(backgroundVideoAccess.create(makeAccessArgs(null))).toBe(false)
      expect(backgroundVideoAccess.update(makeAccessArgs(null))).toBe(false)
      expect(backgroundVideoAccess.delete(makeAccessArgs(null))).toBe(false)
    })
  })
})
