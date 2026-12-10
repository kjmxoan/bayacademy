import { describe, expect, it } from 'vitest'

import {
  buildVideoObjectJsonLd,
  buildVideoObjectJsonLdList,
  extractCmsVideoJsonLdInputs,
  serializeJsonLd,
} from '@/lib/jsonld'

describe('E7-05 — JSON-LD VideoObject builder (AC-SEO-04)', () => {
  const SITE_URL = 'https://bayacademy.com.vn'

  it('builds complete VideoObject for YouTube with absolute poster, embedUrl, contentUrl, uploadDate, and ISO duration', () => {
    const ld = buildVideoObjectJsonLd(
      {
        provider: 'youtube',
        videoId: 'dQw4w9WgXcQ',
        title: 'Highlight dự án FPV Lễ hội Âm nhạc',
        description: 'Góc quay one-shot FPV xuyên sân khấu 12.000 khán giả.',
        posterUrl: '/api/media/file/project-hero.jpg',
        uploadDate: '2026-11-15T00:00:00.000Z',
        durationSec: 125,
      },
      { siteUrl: SITE_URL },
    )

    expect(ld).toEqual({
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: 'Highlight dự án FPV Lễ hội Âm nhạc',
      description: 'Góc quay one-shot FPV xuyên sân khấu 12.000 khán giả.',
      thumbnailUrl: 'https://bayacademy.com.vn/api/media/file/project-hero.jpg',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      contentUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      uploadDate: '2026-11-15T00:00:00.000Z',
      duration: 'PT2M5S',
    })
  })

  it('falls back to standard YouTube thumbnail URL when poster and fallback cover are missing', () => {
    const ld = buildVideoObjectJsonLd(
      {
        url: 'https://youtu.be/M7lc1UVf-VE',
        title: 'Thực hành bay UAV',
        description: 'Bài bay thực hành ngoài trời.',
      },
      { siteUrl: SITE_URL },
    )

    expect(ld).toEqual({
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: 'Thực hành bay UAV',
      description: 'Bài bay thực hành ngoài trời.',
      thumbnailUrl: 'https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg',
      embedUrl: 'https://www.youtube-nocookie.com/embed/M7lc1UVf-VE',
      contentUrl: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    })
  })

  it('builds valid Vimeo VideoObject when poster or fallback cover is present, and omits Vimeo without any thumbnail', () => {
    const validVimeo = buildVideoObjectJsonLd(
      {
        provider: 'vimeo',
        videoId: '76979871',
        title: 'Hậu trường khảo sát UAV Đà Nẵng',
        fallbackThumbnailUrl: '/api/media/file/cover.jpg',
      },
      {
        siteUrl: SITE_URL,
        fallbackDescription: 'Dự án khảo sát địa hình ven biển Đà Nẵng.',
      },
    )

    expect(validVimeo).toEqual({
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: 'Hậu trường khảo sát UAV Đà Nẵng',
      description: 'Dự án khảo sát địa hình ven biển Đà Nẵng.',
      thumbnailUrl: 'https://bayacademy.com.vn/api/media/file/cover.jpg',
      embedUrl: 'https://player.vimeo.com/video/76979871',
      contentUrl: 'https://vimeo.com/76979871',
    })

    // Vimeo without poster or fallbackThumbnailUrl MUST be omitted (never emit invalid VideoObject)
    const missingThumbVimeo = buildVideoObjectJsonLd(
      {
        provider: 'vimeo',
        videoId: '76979871',
        title: 'Vimeo thiếu ảnh bìa',
        description: 'Có mô tả nhưng thiếu thumbnailUrl.',
      },
      { siteUrl: SITE_URL },
    )
    expect(missingThumbVimeo).toBeNull()
  })

  it('omits videos missing required name, description, or valid YouTube/Vimeo identifier, and deduplicates duplicates', () => {
    const list = buildVideoObjectJsonLdList(
      [
        // Valid YouTube
        {
          provider: 'youtube',
          videoId: 'aqz-KE-bpKQ',
          title: 'Video 1',
          description: 'Mô tả hợp lệ',
        },
        // Duplicate of Video 1 -> deduplicated
        {
          url: 'https://youtu.be/aqz-KE-bpKQ',
          title: 'Video 1 trùng',
          description: 'Mô tả trùng',
        },
        // Missing name & no fallbackName -> skipped
        {
          provider: 'youtube',
          videoId: 'dQw4w9WgXcQ',
          title: '   ',
          description: 'Thiếu tiêu đề',
        },
        // Missing description & no fallbackDescription -> skipped
        {
          provider: 'youtube',
          videoId: 'M7lc1UVf-VE',
          title: 'Thiếu mô tả',
          description: '',
        },
        // Invalid provider / malformed URL -> skipped
        {
          provider: 'tiktok',
          url: 'https://example.com/video/123',
          title: 'Không hỗ trợ',
          description: 'URL lạ',
        },
      ],
      { siteUrl: SITE_URL },
    )

    expect(list).toHaveLength(1)
    expect(list[0]?.name).toBe('Video 1')
    expect(list[0]?.embedUrl).toBe('https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ')
  })

  it('safely escapes script-injection payloads via serializeJsonLd', () => {
    const ld = buildVideoObjectJsonLd(
      {
        provider: 'youtube',
        videoId: 'dQw4w9WgXcQ',
        title: '</script><script>alert("xss")</script>',
        description: 'Mô tả chứa <tag> & ký tự đặc biệt',
      },
      { siteUrl: SITE_URL },
    )
    expect(ld).not.toBeNull()
    const serialized = serializeJsonLd(ld!)
    expect(serialized).not.toContain('</script>')
    expect(JSON.parse(serialized)).toEqual(ld)
  })

  it('extracts CMS videos featured-first and omits entries missing title without inventing defaults', () => {
    const inputs = extractCmsVideoJsonLdInputs({
      rawVideos: [
        {
          provider: 'youtube',
          url: 'https://youtu.be/M7lc1UVf-VE',
          title: 'Video phụ',
          featured: false,
        },
        {
          provider: 'youtube',
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          title: 'Video nổi bật',
          caption: 'Chú thích riêng của video nổi bật',
          poster: { url: '/api/media/file/poster.jpg', alt: 'Poster', width: 1200, height: 675 },
          durationSec: 3665,
          featured: true,
        },
        {
          provider: 'youtube',
          url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
          title: '   ',
          featured: false,
        },
      ],
      fallbackDescription: 'Mô tả dự án mẫu',
      uploadDate: '2026-12-01T00:00:00.000Z',
    })

    const list = buildVideoObjectJsonLdList(inputs, { siteUrl: SITE_URL })
    expect(list).toHaveLength(2)
    expect(list[0]).toMatchObject({
      '@type': 'VideoObject',
      name: 'Video nổi bật',
      description: 'Chú thích riêng của video nổi bật',
      thumbnailUrl: 'https://bayacademy.com.vn/api/media/file/poster.jpg',
      duration: 'PT1H1M5S',
    })
    expect(list[1]).toMatchObject({
      '@type': 'VideoObject',
      name: 'Video phụ',
      description: 'Mô tả dự án mẫu',
      thumbnailUrl: 'https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg',
    })
  })
})
