import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import type { ResolvedPlacementItem } from '@/domain/placement'
import { CACHE_TAGS, getRevalidationTargets, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import {
  computeCourseDisplayPrice,
  mapCommunityBlockProps,
  mapCourseGridBlockProps,
  mapHeroBlockProps,
  mapHotTrendBlockProps,
  mapProjectFeatureGridProps,
  mapScheduleListBlockProps,
  mapStudentStoriesBlockProps,
  mapWhyBayBlockProps,
  shouldAutoplayShowreel,
} from '@/lib/home-props'
import { buildProjectSeoMetadata, mapProjectDetailProps } from '@/lib/project-props'
import { formatVnDayMonth, formatVnMonthYear, formatVnWeekday, parseVnDateTime } from '@/lib/time'
import { buildAutoplayEmbedUrl, formatVideoDuration } from '@/lib/video'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function collectTsxFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return []
  }
  const files: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectTsxFiles(full))
    } else if (entry.name.endsWith('.tsx')) {
      files.push(full)
    }
  }
  return files
}

const sampleMedia = {
  id: 1,
  url: '/api/media/file/sample.png',
  alt: 'Ảnh mẫu BAY Academy',
  width: 640,
  height: 360,
  sizes: {
    card: { url: '/api/media/file/sample-card.webp', width: 800, height: 600 },
    hero: { url: '/api/media/file/sample-hero.webp', width: 1600, height: 900 },
  },
}

const lexicalSample = {
  root: {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: [{ type: 'text', text: 'Huấn luyện thực hành trên sân bay chuẩn an toàn.' }],
      },
    ],
  },
}

describe('E3-03 / E3-04 / E3-07 — Pure data -> props mappers, video façade, and revalidation', () => {
  it('formats video duration and builds privacy-enhanced autoplay embed URLs (BR-VID-02)', () => {
    expect(formatVideoDuration(95)).toBe('1:35')
    expect(formatVideoDuration(120)).toBe('2:00')
    expect(formatVideoDuration(3661)).toBe('1:01:01')
    expect(formatVideoDuration(0)).toBeNull()
    expect(formatVideoDuration(null)).toBeNull()
    expect(formatVideoDuration(undefined)).toBeNull()

    expect(buildAutoplayEmbedUrl('youtube', 'dQw4w9WgXcQ')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0',
    )
    expect(buildAutoplayEmbedUrl('vimeo', '76979871')).toBe(
      'https://player.vimeo.com/video/76979871?autoplay=1',
    )
  })

  it('formats VN short day/month, weekday, and month/year strictly in Asia/Ho_Chi_Minh', () => {
    // 2026-12-20T17:00:00Z = 2026-12-21 00:00:00 VN (Monday)
    const vnMondayMidnight = '2026-12-20T17:00:00.000Z'
    expect(formatVnDayMonth(vnMondayMidnight)).toBe('21/12')
    expect(formatVnWeekday(vnMondayMidnight)).toBe('Thứ Hai')
    expect(formatVnMonthYear(vnMondayMidnight)).toBe('12/2026')
  })

  it('respects prefers-reduced-motion, Save-Data, and slow connections for Hero showreel (BR-VID-02)', () => {
    expect(
      shouldAutoplayShowreel({
        prefersReducedMotion: true,
        saveData: false,
        effectiveType: '4g',
      }),
    ).toBe(false)

    expect(
      shouldAutoplayShowreel({
        prefersReducedMotion: false,
        saveData: true,
        effectiveType: '4g',
      }),
    ).toBe(false)

    expect(
      shouldAutoplayShowreel({
        prefersReducedMotion: false,
        saveData: false,
        effectiveType: '2g',
      }),
    ).toBe(false)

    expect(
      shouldAutoplayShowreel({
        prefersReducedMotion: false,
        saveData: false,
        effectiveType: 'slow-2g',
      }),
    ).toBe(false)

    expect(
      shouldAutoplayShowreel({
        prefersReducedMotion: false,
        saveData: false,
        effectiveType: '4g',
      }),
    ).toBe(true)
  })

  it('AC-CRS-01: computes BR-CRS-01 course display price from upcoming classes, reference price, or contact fallback', () => {
    expect(
      computeCourseDisplayPrice({
        classPrices: [9_000_000, 7_500_000],
        referencePriceVnd: 10_000_000,
      }),
    ).toBe('Từ 7.500.000 ₫')

    expect(
      computeCourseDisplayPrice({
        classPrices: [],
        referencePriceVnd: 6_500_000,
      }),
    ).toBe('6.500.000 ₫')

    expect(
      computeCourseDisplayPrice({
        classPrices: [],
        referencePriceVnd: null,
      }),
    ).toBe('Liên hệ')
  })

  it('maps Hero + Showreel slots cleanly and hides block when both slots are empty (BR-PLC-03)', () => {
    expect(
      mapHeroBlockProps({
        siteName: 'BAY Academy',
        heroSlot: null,
        heroItems: [],
        showreelSlot: null,
        showreelItems: [],
      }),
    ).toBeNull()

    const mapped = mapHeroBlockProps({
      siteName: 'BAY Academy',
      heroSlot: {
        key: 'home.hero',
        title: 'Học bay thực chiến',
        subtitle: 'Lộ trình từ cơ bản đến làm job thực tế.',
      },
      heroItems: [
        {
          source: 'manual',
          contentType: 'courses',
          contentId: 10,
          data: {
            id: 10,
            title: 'Khóa A',
            slug: 'khoa-a',
            summary: 'Tóm tắt khóa A',
            heroImage: sampleMedia,
          },
        },
      ],
      showreelSlot: {
        key: 'home.showreel',
        title: 'Showreel 2026',
      },
      showreelItems: [
        {
          source: 'manual',
          contentType: 'projects',
          contentId: 20,
          data: {
            id: 20,
            title: 'Dự án Showreel',
            slug: 'du-an-showreel',
            cover: sampleMedia,
            videos: [
              {
                provider: 'youtube',
                videoId: 'dQw4w9WgXcQ',
                url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                title: 'Highlight BAY',
                poster: sampleMedia,
                durationSec: 15,
                featured: true,
              },
            ],
          },
        },
      ],
    })

    expect(mapped).not.toBeNull()
    expect(mapped?.eyebrow).toBe('BAY Academy')
    expect(mapped?.title).toBe('Học bay thực chiến')
    expect(mapped?.primaryCtaHref).toBe('/courses/khoa-a/')
    expect(mapped?.poster?.url).toBe('/api/media/file/sample-hero.webp')
    expect(mapped?.showreelVideo?.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    )
    expect(mapped?.showreelVideo?.durationLabel).toBe('0:15')
  })

  it('maps HotTrend polymorphic items with Vietnamese type badges and flat canonical URLs', () => {
    expect(
      mapHotTrendBlockProps({
        slot: { key: 'home.hot_trend', title: 'Đang được quan tâm' },
        items: [],
      }),
    ).toBeNull()

    const items: ResolvedPlacementItem<Record<string, unknown>>[] = [
      {
        source: 'manual',
        contentType: 'courses',
        contentId: 1,
        data: {
          id: 1,
          title: 'Khóa thực chiến 1',
          slug: 'khoa-thuc-chien-1',
          summary: 'Mô tả khóa',
          heroImage: sampleMedia,
          referencePriceVnd: 5_000_000,
        },
      },
      {
        source: 'manual',
        contentType: 'posts',
        contentId: 2,
        data: {
          id: 2,
          title: 'Bài viết pháp lý',
          slug: 'bai-viet-phap-ly',
          excerpt: 'Tóm tắt bài viết',
          cover: sampleMedia,
          publishedAt: '2026-12-01T00:00:00.000Z',
        },
      },
      {
        source: 'manual',
        contentType: 'projects',
        contentId: 3,
        data: {
          id: 3,
          title: 'Dự án khảo sát',
          slug: 'du-an-khao-sat',
          summary: 'Mô tả dự án',
          cover: sampleMedia,
          videos: [
            {
              provider: 'youtube',
              videoId: 'M7lc1UVf-VE',
              title: 'Video dự án',
              durationSec: 160,
            },
          ],
        },
      },
    ]

    const mapped = mapHotTrendBlockProps({
      slot: { key: 'home.hot_trend', title: 'Đang được quan tâm' },
      items,
    })

    expect(mapped?.items).toHaveLength(3)
    expect(mapped?.items.map((i) => i.typeLabel)).toEqual(['Khóa học', 'Bài viết', 'Dự án'])
    expect(mapped?.items.map((i) => i.href)).toEqual([
      '/courses/khoa-thuc-chien-1/',
      '/blog/bai-viet-phap-ly/',
      '/projects/du-an-khao-sat/',
    ])
    expect(mapped?.items[2]?.meta).toContain('2:40')

    // E4-03: When classes are passed to HotTrend, courses without displayed classes show "Đăng ký sớm"
    const withClassContext = mapHotTrendBlockProps({
      slot: { key: 'home.hot_trend', title: 'Đang được quan tâm' },
      items: [
        {
          source: 'manual',
          contentType: 'courses',
          contentId: 10,
          data: {
            id: 10,
            title: 'Khóa có lớp mở',
            slug: 'khoa-co-lop-mo',
            referencePriceVnd: 10_000_000,
            acceptsWaitlist: true,
          },
        },
        {
          source: 'manual',
          contentType: 'courses',
          contentId: 11,
          data: {
            id: 11,
            title: 'Khóa chưa có lớp',
            slug: 'khoa-chua-co-lop',
            referencePriceVnd: 24_000_000,
            acceptsWaitlist: true,
          },
        },
        {
          source: 'manual',
          contentType: 'courses',
          contentId: 12,
          data: {
            id: 12,
            title: 'Khóa chưa có lịch và tắt waitlist',
            slug: 'khoa-tat-waitlist',
            referencePriceVnd: null,
            acceptsWaitlist: false,
          },
        },
      ],
      classes: [
        {
          id: 500,
          courseId: 10,
          _status: 'published',
          startDate: parseVnDateTime('2026-12-25', '00:00:00').toISOString(),
          capacity: 10,
          priceVnd: 7_200_000,
          seatsTaken: 0,
        },
      ],
      now: parseVnDateTime('2026-12-10', '09:00:00'),
    })
    expect(withClassContext?.items[0]?.meta).toBe('Từ 7.200.000 ₫')
    expect(withClassContext?.items[1]?.meta).toBe('Đăng ký sớm')
    expect(withClassContext?.items[2]?.meta).toBe('Liên hệ')
  })

  it('maps CourseGrid dynamically from arbitrary CMS taxonomy tree with class status badges and BR-CRS-01 "Từ" price', () => {
    const now = parseVnDateTime('2026-12-10', '09:00:00')

    const mapped = mapCourseGridBlockProps({
      slot: { key: 'home.courses', title: 'Chương trình đào tạo' },
      items: [
        {
          source: 'auto',
          contentType: 'courses',
          contentId: 101,
          data: {
            id: 101,
            title: 'Khóa Alpha 1',
            slug: 'khoa-alpha-1',
            referencePriceVnd: 8_000_000,
            acceptsWaitlist: true,
            terms: [{ id: 11 }],
          },
        },
        {
          source: 'auto',
          contentType: 'courses',
          contentId: 102,
          data: {
            id: 102,
            title: 'Khóa Alpha 2',
            slug: 'khoa-alpha-2',
            referencePriceVnd: 9_000_000,
            acceptsWaitlist: true,
            terms: [{ id: 12 }],
          },
        },
        {
          source: 'auto',
          contentType: 'courses',
          contentId: 103,
          data: {
            id: 103,
            title: 'Khóa Beta 1',
            slug: 'khoa-beta-1',
            referencePriceVnd: 14_000_000,
            acceptsWaitlist: true,
            terms: [{ id: 20 }],
          },
        },
        {
          source: 'auto',
          contentType: 'courses',
          contentId: 104,
          data: {
            id: 104,
            title: 'Khóa Gamma 1',
            slug: 'khoa-gamma-1',
            referencePriceVnd: null,
            acceptsWaitlist: false,
            terms: [{ id: 30 }],
          },
        },
      ],
      terms: [
        {
          id: 10,
          name: 'Nhóm Alpha Tùy Chỉnh',
          slug: 'nhom-alpha',
          description: 'Mô tả nhóm Alpha',
          parentId: null,
          order: 1,
          visible: true,
          vocabularyKey: 'linh-vuc',
        },
        {
          id: 11,
          name: 'Nhánh 1',
          slug: 'nhanh-1',
          parentId: 10,
          order: 1,
          visible: true,
          vocabularyKey: 'linh-vuc',
        },
        {
          id: 12,
          name: 'Nhánh 2',
          slug: 'nhanh-2',
          parentId: 10,
          order: 2,
          visible: true,
          vocabularyKey: 'linh-vuc',
        },
        {
          id: 20,
          name: 'Nhóm Beta Tùy Chỉnh',
          slug: 'nhom-beta',
          description: 'Mô tả nhóm Beta',
          parentId: null,
          order: 2,
          visible: true,
          vocabularyKey: 'linh-vuc',
        },
        {
          id: 30,
          name: 'Nhóm Gamma Tùy Chỉnh',
          slug: 'nhom-gamma',
          description: 'Mô tả nhóm Gamma',
          parentId: null,
          order: 3,
          visible: true,
          vocabularyKey: 'linh-vuc',
        },
      ],
      classes: [
        {
          id: 1,
          courseId: 101,
          _status: 'published',
          startDate: parseVnDateTime('2026-12-25', '00:00:00').toISOString(),
          capacity: 10,
          priceVnd: 7_500_000,
          seatsTaken: 0,
        },
        {
          id: 2,
          courseId: 102,
          _status: 'published',
          startDate: parseVnDateTime('2026-12-26', '00:00:00').toISOString(),
          capacity: 2,
          priceVnd: 9_000_000,
          seatsTaken: 0,
        },
      ],
      now,
      almostFullSeats: 2,
    })

    expect(mapped).not.toBeNull()
    expect(mapped?.groups).toHaveLength(3)

    const alpha = mapped?.groups[0]
    expect(alpha?.title).toBe('Nhóm Alpha Tùy Chỉnh')
    expect(alpha?.href).toBe('/courses/?linh-vuc=nhom-alpha')
    expect(alpha?.priceLabel).toBe('Từ 7.500.000 ₫')
    expect(alpha?.courses[0]?.status).toBe('open')
    expect(alpha?.courses[1]?.status).toBe('almost_full')
    expect(alpha?.courses[1]?.seatsLeft).toBe(2)

    const beta = mapped?.groups[1]
    expect(beta?.title).toBe('Nhóm Beta Tùy Chỉnh')
    expect(beta?.priceLabel).toBe('Đăng ký sớm')
    expect(beta?.courses[0]?.status).toBe('waitlist')

    const gamma = mapped?.groups[2]
    expect(gamma?.title).toBe('Nhóm Gamma Tùy Chỉnh')
    expect(gamma?.priceLabel).toBe('Liên hệ')
    expect(gamma?.courses[0]?.status).toBeNull()
  })

  it('maps ScheduleList upcoming classes with Đăng ký / Đăng ký đợt sau pointing to course URL', () => {
    const now = parseVnDateTime('2026-12-10', '09:00:00')

    const mapped = mapScheduleListBlockProps({
      slot: { key: 'home.schedule', title: 'Lịch khai giảng' },
      items: [
        {
          source: 'auto',
          contentType: 'classes',
          contentId: 1,
          data: {
            id: 1,
            name: 'Lớp K01',
            _status: 'published',
            startDate: parseVnDateTime('2026-12-21', '00:00:00').toISOString(),
            capacity: 10,
            priceVnd: 6_500_000,
            scheduleNote: 'Cuối tuần',
            course: { id: 50, title: 'Khóa K01', slug: 'khoa-k01' },
            location: { id: 1, name: 'Sân bay HN', city: 'Hà Nội' },
          },
        },
        {
          source: 'auto',
          contentType: 'classes',
          contentId: 2,
          data: {
            id: 2,
            name: 'Lớp K02 Đóng',
            _status: 'published',
            startDate: parseVnDateTime('2026-12-28', '00:00:00').toISOString(),
            capacity: 6,
            priceVnd: 7_500_000,
            manuallyClosed: true,
            scheduleNote: 'Tối 2-4-6',
            course: { id: 51, title: 'Khóa K02', slug: 'khoa-k02' },
            location: { id: 2, name: 'Sân bay HCM', city: 'TP.HCM' },
          },
        },
        {
          source: 'auto',
          contentType: 'classes',
          contentId: 3,
          data: {
            id: 3,
            name: 'Lớp đã qua',
            _status: 'published',
            startDate: parseVnDateTime('2026-12-01', '00:00:00').toISOString(),
            capacity: 6,
            priceVnd: 5_000_000,
            course: { id: 52, title: 'Khóa cũ', slug: 'khoa-cu' },
            location: { id: 1, name: 'Sân bay HN', city: 'Hà Nội' },
          },
        },
      ],
      now,
      almostFullSeats: 2,
    })

    expect(mapped?.rows).toHaveLength(2)
    expect(mapped?.rows[0]).toMatchObject({
      dayMonth: '21/12',
      weekday: 'Thứ Hai',
      locationLabel: 'Hà Nội',
      priceLabel: '6.500.000 ₫',
      status: 'open',
      ctaLabel: 'Đăng ký',
      ctaVariant: 'primary',
      ctaHref: '/courses/khoa-k01/',
    })
    expect(mapped?.rows[1]).toMatchObject({
      status: 'closed',
      ctaLabel: 'Đăng ký đợt sau',
      ctaVariant: 'secondary',
      ctaHref: '/courses/khoa-k02/',
    })

    // E5-05: ScheduleList reflects live seatsTakenByClassId (almost_full -> Còn N chỗ, full -> Đăng ký đợt sau)
    const withSeats = mapScheduleListBlockProps({
      slot: { key: 'home.schedule', title: 'Lịch khai giảng' },
      items: [
        {
          source: 'auto',
          contentType: 'classes',
          contentId: 1,
          data: {
            id: 1,
            name: 'Lớp K01',
            _status: 'published',
            startDate: parseVnDateTime('2026-12-21', '00:00:00').toISOString(),
            capacity: 10,
            priceVnd: 6_500_000,
            course: { id: 50, title: 'Khóa K01', slug: 'khoa-k01' },
            location: { id: 1, name: 'Sân bay HN', city: 'Hà Nội' },
          },
        },
      ],
      now,
      almostFullSeats: 2,
      seatsTakenByClassId: new Map([['1', 8]]),
    })
    expect(withSeats?.rows[0]).toMatchObject({
      status: 'almost_full',
      seatsLeft: 2,
      ctaLabel: 'Đăng ký',
    })
  })

  it('maps ProjectFeatureGrid (1 featured + up to 2 secondary) with façade video props', () => {
    const makeProject = (
      id: number,
      slug: string,
    ): ResolvedPlacementItem<Record<string, unknown>> => ({
      source: 'auto',
      contentType: 'projects',
      contentId: id,
      data: {
        id,
        title: `Dự án ${id}`,
        slug,
        summary: `Tóm tắt dự án ${id}`,
        clientName: `Đối tác ${id}`,
        projectDate: '2026-10-15T00:00:00.000Z',
        cover: sampleMedia,
        terms: [{ id: 1, name: 'Sự kiện', visible: true }],
        videos: [
          {
            provider: 'youtube',
            videoId: 'dQw4w9WgXcQ',
            title: `Video ${id}`,
            poster: sampleMedia,
            durationSec: 185,
            featured: true,
          },
        ],
      },
    })

    const mapped = mapProjectFeatureGridProps({
      slot: { key: 'home.projects', title: 'Dự án thực tế' },
      items: [
        makeProject(1, 'du-an-1'),
        makeProject(2, 'du-an-2'),
        makeProject(3, 'du-an-3'),
        makeProject(4, 'du-an-4'),
      ],
    })

    expect(mapped?.featured.href).toBe('/projects/du-an-1/')
    expect(mapped?.featured.video?.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    )
    expect(mapped?.featured.video?.durationLabel).toBe('3:05')
    expect(mapped?.featured.meta).toContain('Đối tác 1')
    expect(mapped?.featured.meta).toContain('10/2026')
    expect(mapped?.secondary).toHaveLength(2)
    expect(mapped?.secondary.map((p) => p.href)).toEqual([
      '/projects/du-an-2/',
      '/projects/du-an-3/',
    ])
  })

  it('maps StudentStories (course -> job journey), WhyBay, and Community blocks', () => {
    const stories = mapStudentStoriesBlockProps({
      slot: { key: 'home.student_stories', title: 'Câu chuyện học viên' },
      items: [
        {
          source: 'auto',
          contentType: 'student-stories',
          contentId: 1,
          data: {
            id: 1,
            title: 'Hành trình nhận job đầu tiên',
            studentName: 'Nguyễn Đức Minh',
            outcomeHeadline: 'Nhận job sự kiện sau 8 tuần',
            summary: 'Luyện tập đều đặn tại sân bay.',
            course: { id: 10, title: 'Khóa Thực Chiến', slug: 'khoa-thuc-chien' },
            avatar: sampleMedia,
            videos: [
              {
                provider: 'youtube',
                videoId: 'M7lc1UVf-VE',
                title: 'Clip học viên',
                durationSec: 108,
                featured: true,
              },
            ],
          },
        },
      ],
    })

    expect(stories?.stories[0]).toMatchObject({
      courseTitle: 'Khóa Thực Chiến',
      courseHref: '/courses/khoa-thuc-chien/',
      outcomeHeadline: 'Nhận job sự kiện sau 8 tuần',
      studentInitials: 'NM',
    })
    expect(stories?.stories[0]?.video?.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/M7lc1UVf-VE',
    )

    const whyBay = mapWhyBayBlockProps({
      slot: { key: 'home.why_bay', title: 'Học để bay thật, không chỉ để có chứng chỉ' },
      items: [
        {
          source: 'manual',
          contentType: 'pages',
          contentId: 1,
          data: {
            id: 1,
            title: 'Bay thật mỗi buổi',
            slug: 'bay-that-moi-buoi',
            summary: 'Tối đa 6 học viên mỗi huấn luyện viên.',
          },
        },
        {
          source: 'manual',
          contentType: 'services',
          contentId: 2,
          data: {
            id: 2,
            title: 'Hỗ trợ pháp lý bay',
            slug: 'ho-tro-phap-ly-bay',
            summary: 'Tư vấn thủ tục và hồ sơ bay hợp pháp.',
          },
        },
      ],
    })

    expect(whyBay?.cards).toHaveLength(2)
    expect(whyBay?.cards[0]).toMatchObject({
      indexLabel: '01',
      iconKey: 'flight',
      title: 'Bay thật mỗi buổi',
      description: 'Tối đa 6 học viên mỗi huấn luyện viên.',
    })
    expect(whyBay?.cards[1]).toMatchObject({
      indexLabel: '02',
      iconKey: 'legal',
      href: '/service/ho-tro-phap-ly-bay/',
    })

    const whyBayPeopleFallback = mapWhyBayBlockProps({
      slot: { key: 'home.why_bay', title: 'Vì sao chọn BAY' },
      items: [
        {
          source: 'manual',
          contentType: 'people',
          contentId: 1,
          data: {
            id: 1,
            name: 'Nguyễn Văn A',
            roleTitle: 'Giảng viên trưởng',
            bio: lexicalSample,
            avatar: sampleMedia,
          },
        },
      ],
    })
    expect(whyBayPeopleFallback?.cards[0]?.description).toContain('sân bay chuẩn an toàn')

    const community = mapCommunityBlockProps({
      slot: { key: 'home.community', title: 'Cộng đồng BAY' },
      items: [
        {
          source: 'auto',
          contentType: 'posts',
          contentId: 1,
          data: {
            id: 1,
            title: 'Kinh nghiệm chọn thiết bị',
            slug: 'kinh-nghiem-chon-thiet-bi',
            excerpt: 'Góc nhìn thực tế cho người mới.',
            cover: sampleMedia,
            author: { id: 1, name: 'Nguyễn Văn A' },
            publishedAt: '2026-12-01T00:00:00.000Z',
          },
        },
        {
          source: 'manual',
          contentType: 'testimonials',
          contentId: 2,
          data: {
            id: 2,
            quote: 'Thực hành rất sát thực tế.',
            authorName: 'Học viên B',
            rating: 5,
            course: { id: 10, title: 'Khóa Thực Chiến', slug: 'khoa-thuc-chien' },
          },
        },
      ],
    })

    expect(community?.items).toHaveLength(2)
    expect(community?.items[0]).toMatchObject({ kind: 'post', typeLabel: 'Bài viết' })
    expect(community?.items[1]).toMatchObject({ kind: 'testimonial', typeLabel: 'Cảm nhận' })
  })

  it('maps Project detail props and basic SEO metadata (E3-07)', () => {
    const detail = mapProjectDetailProps({
      project: {
        id: 1,
        title: 'Quay sự kiện lớn',
        slug: 'quay-su-kien-lon',
        summary: 'Dự án quay toàn cảnh kết hợp góc nhìn thứ nhất.',
        clientName: 'Đối tác ABC',
        projectDate: '2026-11-10T00:00:00.000Z',
        cover: sampleMedia,
        videos: [
          {
            provider: 'youtube',
            videoId: 'dQw4w9WgXcQ',
            title: 'Highlight chính',
            poster: sampleMedia,
            durationSec: 120,
            featured: true,
          },
        ],
        gallery: [{ image: sampleMedia, caption: 'Hậu trường sân khấu' }],
        terms: [{ id: 1, name: 'Sự kiện', slug: 'su-kien', visible: true }],
        crew: [{ id: 5, name: 'Phi công A', roleTitle: 'Pilot chính', avatar: sampleMedia }],
        relatedCourses: [
          {
            id: 10,
            title: 'Khóa liên quan',
            slug: 'khoa-lien-quan',
            summary: 'Tóm tắt khóa',
            referencePriceVnd: 7_000_000,
            _status: 'published',
          },
          {
            id: 11,
            title: 'Khóa nháp ẩn',
            slug: 'khoa-nhap-an',
            _status: 'draft',
          },
        ],
        meta: {
          title: 'Quay sự kiện lớn | BAY Academy',
          description: 'Mô tả SEO tùy chỉnh',
          image: sampleMedia,
        },
      },
      classPricesByCourseId: new Map([[10, [6_500_000]]]),
    })

    expect(detail.primaryVideo?.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(detail.relatedCourses).toHaveLength(1)
    expect(detail.relatedCourses[0]?.href).toBe('/courses/khoa-lien-quan/')
    expect(detail.relatedCourses[0]?.priceLabel).toBe('Từ 6.500.000 ₫')

    const seo = buildProjectSeoMetadata({
      project: {
        title: 'Quay sự kiện lớn',
        slug: 'quay-su-kien-lon',
        summary: 'Tóm tắt dự án',
        cover: sampleMedia,
        meta: {
          title: 'Quay sự kiện lớn | BAY Academy',
          description: 'Mô tả SEO tùy chỉnh',
          image: sampleMedia,
        },
      },
      siteUrl: 'https://bayacademy.com.vn',
    })

    expect(seo.title).toBe('Quay sự kiện lớn | BAY Academy')
    expect(seo.description).toBe('Mô tả SEO tùy chỉnh')
    expect(seo.canonical).toBe('https://bayacademy.com.vn/projects/quay-su-kien-lon/')
    expect(seo.ogImageUrl).toBe('/api/media/file/sample-hero.webp')
  })

  it('enforces BR-PLC-04 revalidation interval <= 5 minutes and maps collection invalidation targets', () => {
    expect(HOME_REVALIDATE_SECONDS).toBeGreaterThan(0)
    expect(HOME_REVALIDATE_SECONDS).toBeLessThanOrEqual(300)

    const placementTargets = getRevalidationTargets('placement-items')
    expect(placementTargets.tags).toContain(CACHE_TAGS.home)
    expect(placementTargets.tags).toContain(CACHE_TAGS.placement)
    expect(placementTargets.paths).toContainEqual({ path: '/' })

    const courseTargets = getRevalidationTargets('courses')
    expect(courseTargets.tags).toContain(CACHE_TAGS.home)
    expect(courseTargets.tags).toContain(CACHE_TAGS.courses)
    expect(courseTargets.paths).toContainEqual({ path: '/' })

    const projectTargets = getRevalidationTargets('projects', { slug: 'du-an-a' })
    expect(projectTargets.tags).toContain(CACHE_TAGS.home)
    expect(projectTargets.tags).toContain(CACHE_TAGS.projects)
    expect(projectTargets.paths).toContainEqual({ path: '/' })
    expect(projectTargets.paths).toContainEqual({ path: '/projects' })
    expect(projectTargets.paths).toContainEqual({ path: '/projects/du-an-a' })
  })

  it('enforces zero hardcoded business group/course names in homepage blocks and page', () => {
    const forbiddenTerms = [
      'Chứng chỉ UAV',
      'Chứng chỉ điều khiển UAV',
      'Ready to Fly',
      'FPV Cinematic',
      'Dù lượn',
      'Paramotor',
      'Flycam',
    ]

    const files = [
      ...collectTsxFiles(path.join(ROOT_DIR, 'src/blocks')),
      path.join(ROOT_DIR, 'src/app/(site)/page.tsx'),
    ].filter((filePath) => fs.existsSync(filePath))

    const violations: Array<{ file: string; term: string }> = []
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8')
      for (const term of forbiddenTerms) {
        if (content.includes(term)) {
          violations.push({ file: path.relative(ROOT_DIR, file), term })
        }
      }
    }

    expect(violations).toEqual([])
  })
})
