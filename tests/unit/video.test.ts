import { describe, expect, it } from 'vitest'

import { STORY_ERROR_CODES, validateStudentStoryPublishConsent } from '@/domain/story/consent'
import { buildVideoEmbedUrl, parseVideoUrl } from '@/lib/video'

describe('E1-07 — src/lib/video.ts (BR-VID-01/02) & student story consent (BR-STY-01)', () => {
  it('AC-VID-01: parses and normalizes valid YouTube and Vimeo URLs into provider + videoId', () => {
    const ytWatch = parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')
    expect(ytWatch).toEqual({
      valid: true,
      provider: 'youtube',
      videoId: 'dQw4w9WgXcQ',
      normalizedUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    })

    const ytShortLink = parseVideoUrl('https://youtu.be/AbCdEf12_34?si=abc')
    expect(ytShortLink).toMatchObject({
      valid: true,
      provider: 'youtube',
      videoId: 'AbCdEf12_34',
    })

    const ytShorts = parseVideoUrl('https://youtube.com/shorts/ZyXwVu98-76')
    expect(ytShorts).toMatchObject({
      valid: true,
      provider: 'youtube',
      videoId: 'ZyXwVu98-76',
    })

    const ytEmbed = parseVideoUrl('https://www.youtube-nocookie.com/embed/12345678901')
    expect(ytEmbed).toMatchObject({
      valid: true,
      provider: 'youtube',
      videoId: '12345678901',
    })

    const ytLive = parseVideoUrl('https://m.youtube.com/live/aBcDeFgHiJk')
    expect(ytLive).toMatchObject({
      valid: true,
      provider: 'youtube',
      videoId: 'aBcDeFgHiJk',
    })

    const vimeoMain = parseVideoUrl('https://vimeo.com/123456789')
    expect(vimeoMain).toEqual({
      valid: true,
      provider: 'vimeo',
      videoId: '123456789',
      normalizedUrl: 'https://vimeo.com/123456789',
      embedUrl: 'https://player.vimeo.com/video/123456789',
    })

    const vimeoPlayer = parseVideoUrl('https://player.vimeo.com/video/987654321?h=abcdef')
    expect(vimeoPlayer).toMatchObject({
      valid: true,
      provider: 'vimeo',
      videoId: '987654321',
    })

    expect(buildVideoEmbedUrl('youtube', 'dQw4w9WgXcQ')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    )
    expect(buildVideoEmbedUrl('vimeo', '123456789')).toBe(
      'https://player.vimeo.com/video/123456789',
    )
  })

  it('AC-VID-01: rejects unsupported providers, unsafe schemes, malformed IDs, and provider mismatches', () => {
    const invalidUrls = [
      '',
      '   ',
      'not-a-url',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'ftp://youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.tiktok.com/@bayacademy/video/1234567890',
      'https://www.facebook.com/watch/?v=123456789',
      'https://evil-youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=too-short',
      'https://www.youtube.com/watch?v=invalid!chars',
      'https://vimeo.com/not-a-number',
      'https://vimeo.com/123',
    ]

    for (const url of invalidUrls) {
      const res = parseVideoUrl(url)
      expect(res.valid, `Expected URL to be rejected: ${url}`).toBe(false)
    }

    // Provider mismatch rejected
    expect(parseVideoUrl('https://vimeo.com/123456789', 'youtube').valid).toBe(false)
    expect(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ', 'vimeo').valid).toBe(false)
    expect(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ', 'tiktok').valid).toBe(false)
  })

  it('BR-STY-01: allows saving draft without consent, blocks publishing without consentConfirmed + consentNote with CONSENT_REQUIRED', () => {
    // Drafts allowed without consent
    expect(
      validateStudentStoryPublishConsent({
        status: 'draft',
        consentConfirmed: false,
        consentNote: '',
      }),
    ).toEqual({ valid: true })

    // Published without checkbox -> CONSENT_REQUIRED
    const missingCheckbox = validateStudentStoryPublishConsent({
      status: 'published',
      consentConfirmed: false,
      consentNote: 'Tin nhắn Zalo ngày 07/12/2026',
    })
    expect(missingCheckbox.valid).toBe(false)
    if (!missingCheckbox.valid) {
      expect(missingCheckbox.code).toBe(STORY_ERROR_CODES.CONSENT_REQUIRED)
    }

    // Published without note -> CONSENT_REQUIRED
    const missingNote = validateStudentStoryPublishConsent({
      status: 'published',
      consentConfirmed: true,
      consentNote: '   ',
    })
    expect(missingNote.valid).toBe(false)
    if (!missingNote.valid) {
      expect(missingNote.code).toBe(STORY_ERROR_CODES.CONSENT_REQUIRED)
    }

    // Published with both checkbox and note -> allowed
    expect(
      validateStudentStoryPublishConsent({
        status: 'published',
        consentConfirmed: true,
        consentNote: 'Xác nhận qua Zalo ngày 07/12/2026',
      }),
    ).toEqual({ valid: true })
  })
})
