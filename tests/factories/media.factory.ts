import type { Payload } from 'payload'
import sharp from 'sharp'

import type { Media } from '@/payload-types'

// Minimal valid 1x1 transparent PNG
const ONE_BY_ONE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

let mediaCounter = 0

export function createTestPngFile(name?: string) {
  mediaCounter += 1
  const data = Buffer.from(ONE_BY_ONE_PNG_BASE64, 'base64')
  return {
    name: name ?? `test-image-${mediaCounter}.png`,
    data,
    mimetype: 'image/png',
    size: data.byteLength,
  }
}

export async function createSizedTestPngFile(width = 1920, height = 1080, name?: string) {
  mediaCounter += 1
  const data = await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 11, g: 13, b: 17 },
    },
  })
    .png()
    .toBuffer()

  return {
    name: name ?? `test-sized-${mediaCounter}.png`,
    data,
    mimetype: 'image/png',
    size: data.byteLength,
  }
}

export async function createMedia(
  payload: Payload,
  overrides: { alt?: string; name?: string } = {},
): Promise<Media> {
  return payload.create({
    collection: 'media',
    data: {
      alt: overrides.alt ?? `Test media ${mediaCounter + 1}`,
    },
    file: createTestPngFile(overrides.name),
    overrideAccess: true,
  })
}
