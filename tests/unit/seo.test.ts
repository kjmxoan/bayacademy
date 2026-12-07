import { describe, expect, it } from 'vitest'

import {
  applySeoFallback,
  buildContentCanonicalUrl,
  buildCourseCanonicalUrl,
  buildDefaultSeoDescription,
  buildDefaultSeoTitle,
} from '@/lib/seo'

describe('E1-02 — src/lib/seo.ts (SEO fallback & canonical URL helpers)', () => {
  it('builds default SEO title with BAY Academy suffix without duplicating it', () => {
    expect(buildDefaultSeoTitle('FPV Cinematic Cơ Bản')).toBe('FPV Cinematic Cơ Bản | BAY Academy')
    expect(buildDefaultSeoTitle('  Flycam Ready to Fly  ')).toBe(
      'Flycam Ready to Fly | BAY Academy',
    )
    expect(buildDefaultSeoTitle('Khóa học UAV | BAY Academy')).toBe('Khóa học UAV | BAY Academy')
    expect(buildDefaultSeoTitle('   ')).toBe('BAY Academy')
  })

  it('builds clean SEO description trimmed and capped at 160 characters', () => {
    expect(buildDefaultSeoDescription('  Học bay FPV\n thực chiến  từ cơ bản.  ')).toBe(
      'Học bay FPV thực chiến từ cơ bản.',
    )

    const longText = 'Khóa học đào tạo bay UAV chuyên nghiệp '.repeat(10)
    const desc = buildDefaultSeoDescription(longText)
    expect(desc.length).toBeLessThanOrEqual(160)
    expect(desc.endsWith('…')).toBe(true)

    expect(buildDefaultSeoDescription('')).toBe('')
    expect(buildDefaultSeoDescription(null)).toBe('')
  })

  it('builds flat canonical URLs with trailing slash per BR-URL-01', () => {
    expect(buildCourseCanonicalUrl('fpv-cinematic', 'https://bayacademy.com.vn')).toBe(
      'https://bayacademy.com.vn/courses/fpv-cinematic/',
    )
    expect(buildCourseCanonicalUrl('fpv-cinematic', 'https://bayacademy.com.vn/')).toBe(
      'https://bayacademy.com.vn/courses/fpv-cinematic/',
    )
    expect(buildContentCanonicalUrl('courses', 'fpv-cinematic', 'https://bayacademy.com.vn')).toBe(
      'https://bayacademy.com.vn/courses/fpv-cinematic/',
    )
    expect(
      buildContentCanonicalUrl('posts', 'kinh-nghiem-bay-fpv', 'https://bayacademy.com.vn'),
    ).toBe('https://bayacademy.com.vn/blog/kinh-nghiem-bay-fpv/')
    expect(
      buildContentCanonicalUrl('services', 'xin-giay-phep-bay', 'https://bayacademy.com.vn'),
    ).toBe('https://bayacademy.com.vn/service/xin-giay-phep-bay/')
    expect(
      buildContentCanonicalUrl('pages', 'chinh-sach-bao-mat', 'https://bayacademy.com.vn'),
    ).toBe('https://bayacademy.com.vn/p/chinh-sach-bao-mat/')
    expect(
      buildContentCanonicalUrl('projects', 'quay-fpv-su-kien', 'https://bayacademy.com.vn'),
    ).toBe('https://bayacademy.com.vn/projects/quay-fpv-su-kien/')
  })

  it('fills missing meta fields from title, summary, and heroImage while preserving explicit custom values', () => {
    const derived = applySeoFallback({
      title: 'FPV Cinematic',
      summary: 'Làm chủ kỹ thuật bay FPV quay phim chuyên nghiệp.',
      image: 42,
      meta: {},
    })
    expect(derived).toEqual({
      title: 'FPV Cinematic | BAY Academy',
      description: 'Làm chủ kỹ thuật bay FPV quay phim chuyên nghiệp.',
      image: 42,
    })

    const derivedFromPopulatedImage = applySeoFallback({
      title: 'Flycam Cơ Bản',
      summary: 'Khóa học cho người mới.',
      image: { id: 99 },
      meta: { title: '   ', description: '' },
    })
    expect(derivedFromPopulatedImage).toEqual({
      title: 'Flycam Cơ Bản | BAY Academy',
      description: 'Khóa học cho người mới.',
      image: 99,
    })

    const preserved = applySeoFallback({
      title: 'FPV Cinematic',
      summary: 'Mô tả gốc.',
      image: 42,
      meta: {
        title: 'Tiêu đề SEO tùy chỉnh',
        description: 'Mô tả SEO tùy chỉnh',
        image: 77,
      },
    })
    expect(preserved).toEqual({
      title: 'Tiêu đề SEO tùy chỉnh',
      description: 'Mô tả SEO tùy chỉnh',
      image: 77,
    })
  })
})
