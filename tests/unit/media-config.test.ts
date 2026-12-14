import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  ADMIN_BRAND_SVG_MIME_TYPE,
  ALLOWED_MEDIA_MIME_TYPES,
  MAX_MEDIA_FILE_SIZE_BYTES,
  Media,
  MEDIA_UPLOAD_MIME_TYPES,
  resolveMediaDir,
} from '@/collections/Media'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

describe('E1-01 & UX-03 — Media upload configuration & MEDIA_DIR environment support', () => {
  it('resolves MEDIA_DIR from env with ./media default', () => {
    expect(resolveMediaDir({ MEDIA_DIR: '/app/media' })).toBe('/app/media')
    expect(resolveMediaDir({ MEDIA_DIR: '  /data/uploads  ' })).toBe('/data/uploads')
    expect(resolveMediaDir({})).toBe('./media')
    expect(resolveMediaDir({ MEDIA_DIR: '   ' })).toBe('./media')
  })

  it('restricts editor MIME types to jpg/png/webp/avif, allows admin-only sanitized SVG for brand assets, and caps file size at 10MB', () => {
    expect(MAX_MEDIA_FILE_SIZE_BYTES).toBe(10 * 1024 * 1024)
    expect(ALLOWED_MEDIA_MIME_TYPES).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/avif',
    ])
    expect(ALLOWED_MEDIA_MIME_TYPES).not.toContain('image/svg+xml')
    expect(ADMIN_BRAND_SVG_MIME_TYPE).toBe('image/svg+xml')
    expect(MEDIA_UPLOAD_MIME_TYPES).toEqual([...ALLOWED_MEDIA_MIME_TYPES, 'image/svg+xml'])

    expect(typeof Media.upload).toBe('object')
    if (typeof Media.upload === 'object' && Media.upload !== null) {
      expect(Media.upload.focalPoint).toBe(true)
      expect(Media.upload.mimeTypes).toEqual(MEDIA_UPLOAD_MIME_TYPES)
      expect(Media.upload.adminThumbnail).toBe('thumbnail')

      const sizes = Media.upload.imageSizes ?? []
      const sizeNames = sizes.map((s) => s.name)
      expect(sizeNames).toEqual(['thumbnail', 'card', 'hero'])
      for (const size of sizes) {
        expect(size.formatOptions?.format).toBe('webp')
      }
    }
  })

  it('declares MEDIA_DIR in .env.example, Dockerfile, and docker-compose.prod.yml with media volume', () => {
    const envExample = fs.readFileSync(path.join(ROOT_DIR, '.env.example'), 'utf8')
    const dockerfile = fs.readFileSync(path.join(ROOT_DIR, 'Dockerfile'), 'utf8')
    const prodCompose = fs.readFileSync(path.join(ROOT_DIR, 'docker-compose.prod.yml'), 'utf8')

    expect(envExample).toContain('MEDIA_DIR=./media')
    expect(dockerfile).toContain('MEDIA_DIR=/app/media')
    expect(prodCompose).toContain('MEDIA_DIR: /app/media')
    expect(prodCompose).toContain('media:/app/media')
  })
})
