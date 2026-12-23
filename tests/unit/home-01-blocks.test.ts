import { describe, expect, it } from 'vitest'

import { buildZones } from '@/lib/bay-world'
import {
  type CourseClassSummaryInput,
  findNearestAcceptingClass,
  HOME_SLOT_KEYS,
  mapCampaignBlockProps,
  mapExploreBlockProps,
  mapProofBlockProps,
  mapScheduleListBlockProps,
  sortHomepageSlotKeys,
} from '@/lib/home-props'
import {
  buildHomepageEditorViewData,
  type HomepageEditorRawBlockInput,
} from '@/lib/homepage-editor-shared'
import { parseVnDateTime } from '@/lib/time'

const NOW = parseVnDateTime('2026-12-10', '09:00:00')

const SAMPLE_MEDIA = {
  id: 1,
  url: '/api/media/file/sample.png',
  alt: 'Ảnh mẫu',
  width: 800,
  height: 600,
  sizes: {
    card: { url: '/api/media/file/sample-card.webp', width: 800, height: 600 },
    hero: { url: '/api/media/file/sample-hero.webp', width: 1600, height: 900 },
    thumbnail: { url: '/api/media/file/sample-thumb.webp', width: 200, height: 200 },
  },
}

const SAMPLE_ZONES = buildZones(
  {
    bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
    header: [
      {
        id: 'nav-courses',
        label: 'Khóa học',
        linkType: 'url',
        url: '/courses/',
        visible: true,
        zoneCode: 'TRAINING ZONE',
        distanceM: 450,
        headingDeg: 315,
        mapLabelSide: 'right',
      },
      {
        id: 'nav-projects',
        label: 'Dự án thực tế',
        linkType: 'url',
        url: '/projects/',
        visible: true,
        zoneCode: 'MISSION FIELD',
        distanceM: 650,
        headingDeg: 40,
        mapLabelSide: 'right',
      },
      {
        id: 'nav-blog',
        label: 'Cộng đồng',
        linkType: 'url',
        url: '/blog/',
        visible: true,
        zoneCode: 'PILOT NETWORK',
        distanceM: 800,
        headingDeg: 110,
        mapLabelSide: 'right',
      },
      {
        id: 'nav-about',
        label: 'Giới thiệu',
        linkType: 'url',
        url: '/about/',
        visible: true,
        zoneCode: 'ORIGIN POINT',
        distanceM: 250,
        headingDeg: 170,
        mapLabelSide: 'right',
      },
    ],
  },
  { store: false },
)

describe('HOME-01 — Campaign, Explore, Proof pure mappers, class deduplication & slot ordering', () => {
  it('findNearestAcceptingClass selects the earliest upcoming accepting class and skips full/closed/postponed/past classes', () => {
    const classes: CourseClassSummaryInput[] = [
      // Past class -> ignored
      {
        id: 1,
        courseId: 10,
        _status: 'published',
        startDate: parseVnDateTime('2026-12-01', '00:00:00').toISOString(),
        capacity: 10,
        priceVnd: 6_500_000,
        seatsTaken: 0,
      },
      // Earliest upcoming but FULL -> ignored
      {
        id: 2,
        courseId: 10,
        _status: 'published',
        startDate: parseVnDateTime('2026-12-14', '00:00:00').toISOString(),
        capacity: 5,
        priceVnd: 6_500_000,
        seatsTaken: 5,
      },
      // Earliest upcoming but manually closed -> ignored
      {
        id: 3,
        courseId: 10,
        _status: 'published',
        startDate: parseVnDateTime('2026-12-15', '00:00:00').toISOString(),
        capacity: 10,
        priceVnd: 6_500_000,
        manuallyClosed: true,
        seatsTaken: 0,
      },
      // Postponed -> ignored
      {
        id: 4,
        courseId: 10,
        _status: 'published',
        startDate: parseVnDateTime('2026-12-16', '00:00:00').toISOString(),
        capacity: 10,
        priceVnd: 6_500_000,
        postponed: true,
        seatsTaken: 0,
      },
      // Past registration deadline -> ignored
      {
        id: 5,
        courseId: 10,
        _status: 'published',
        startDate: parseVnDateTime('2026-12-17', '00:00:00').toISOString(),
        registrationDeadline: parseVnDateTime('2026-12-09', '00:00:00').toISOString(),
        capacity: 10,
        priceVnd: 6_500_000,
        seatsTaken: 0,
      },
      // Valid later open class (28/12)
      {
        id: 6,
        courseId: 10,
        _status: 'published',
        startDate: parseVnDateTime('2026-12-28', '00:00:00').toISOString(),
        capacity: 10,
        priceVnd: 6_500_000,
        seatsTaken: 2,
      },
      // Valid EARLIER almost_full class (20/12) -> MUST WIN!
      {
        id: 7,
        courseId: 10,
        _status: 'published',
        startDate: parseVnDateTime('2026-12-20', '00:00:00').toISOString(),
        capacity: 10,
        priceVnd: 6_500_000,
        seatsTaken: 8,
      },
      // Different course -> ignored
      {
        id: 8,
        courseId: 99,
        _status: 'published',
        startDate: parseVnDateTime('2026-12-12', '00:00:00').toISOString(),
        capacity: 10,
        priceVnd: 6_500_000,
        seatsTaken: 0,
      },
    ]

    const nearest = findNearestAcceptingClass({
      courseId: 10,
      classes,
      now: NOW,
      almostFullSeats: 2,
    })
    expect(nearest).not.toBeNull()
    expect(nearest?.id).toBe('7')
    expect(nearest?.formattedDate).toBe('20/12/2026')

    expect(
      findNearestAcceptingClass({
        courseId: 20,
        classes,
        now: NOW,
        almostFullSeats: 2,
      }),
    ).toBeNull()
  })

  it('mapCampaignBlockProps maps 1–2 published courses with fallbacks ("Chờ đủ lớp", "Liên hệ") and hides when empty', () => {
    expect(
      mapCampaignBlockProps({
        slot: { key: 'home.campaign', title: 'Chứng chỉ điều khiển UAV' },
        courses: [],
        classes: [],
        now: NOW,
      }),
    ).toBeNull()

    // Draft-only courses -> hides block
    expect(
      mapCampaignBlockProps({
        slot: { key: 'home.campaign', title: 'Chứng chỉ điều khiển UAV' },
        courses: [{ id: 1, title: 'Khóa nháp', slug: 'khoa-nhap', _status: 'draft' }],
        classes: [],
        now: NOW,
      }),
    ).toBeNull()

    const mapped = mapCampaignBlockProps({
      slot: { key: 'home.campaign', title: 'Chứng chỉ điều khiển UAV' },
      config: {
        eyebrow: 'Đang tuyển sinh',
        secondaryCtaLabel: 'So sánh các hạng',
        secondaryCtaHref: '/courses/?linh-vuc=chung-chi-uav',
        footnote: 'Sát hạch theo quy định hiện hành.',
      },
      courses: [
        {
          id: 101,
          title: 'Chứng chỉ UAV Hạng A',
          slug: 'chung-chi-uav-hang-a',
          summary: 'Khóa hạng A cơ bản.',
          referencePriceVnd: 6_500_000,
          _status: 'published',
        },
        {
          id: 102,
          title: 'Chứng chỉ UAV Hạng B',
          slug: 'chung-chi-uav-hang-b',
          summary: 'Khóa hạng B thương mại.',
          referencePriceVnd: null,
          _status: 'published',
        },
        // 3rd course is ignored (max 2)
        {
          id: 103,
          title: 'Khóa thứ 3',
          slug: 'khoa-3',
          referencePriceVnd: 10_000_000,
          _status: 'published',
        },
      ],
      classes: [
        {
          id: 501,
          courseId: 101,
          _status: 'published',
          startDate: parseVnDateTime('2026-12-25', '00:00:00').toISOString(),
          capacity: 12,
          priceVnd: 6_500_000,
          seatsTaken: 2,
        },
      ],
      now: NOW,
    })

    expect(mapped).not.toBeNull()
    expect(mapped?.courses).toHaveLength(2)
    expect(mapped?.courseIds).toEqual(['101', '102'])
    expect(mapped?.courses[0]).toMatchObject({
      title: 'Chứng chỉ UAV Hạng A',
      startDateLabel: '25/12/2026',
      priceLabel: '6.500.000 ₫',
      ctaHref: '/courses/chung-chi-uav-hang-a/',
    })
    expect(mapped?.courses[1]).toMatchObject({
      title: 'Chứng chỉ UAV Hạng B',
      startDateLabel: 'Chờ đủ lớp',
      priceLabel: 'Liên hệ',
      ctaHref: '/courses/chung-chi-uav-hang-b/',
    })
  })

  it('deduplicates home.schedule against active home.campaign courses and hides schedule if all rows are excluded', () => {
    const scheduleItems = [
      {
        source: 'auto' as const,
        contentType: 'classes' as const,
        contentId: 501,
        data: {
          id: 501,
          name: 'Lớp UAV Hạng A Hà Nội',
          _status: 'published',
          startDate: parseVnDateTime('2026-12-25', '00:00:00').toISOString(),
          capacity: 12,
          priceVnd: 6_500_000,
          course: { id: 101, title: 'Chứng chỉ UAV Hạng A', slug: 'chung-chi-uav-hang-a' },
          location: { id: 1, name: 'Sân bay HN', city: 'Hà Nội' },
        },
      },
      {
        source: 'auto' as const,
        contentType: 'classes' as const,
        contentId: 502,
        data: {
          id: 502,
          name: 'Lớp FPV TP.HCM',
          _status: 'published',
          startDate: parseVnDateTime('2026-12-22', '00:00:00').toISOString(),
          capacity: 8,
          priceVnd: 6_900_000,
          course: { id: 201, title: 'FPV Ready to Fly', slug: 'fpv-ready-to-fly' },
          location: { id: 2, name: 'Sân bay HCM', city: 'TP.HCM' },
        },
      },
    ]

    // Without exclusion -> both classes appear
    const allRows = mapScheduleListBlockProps({
      slot: { key: 'home.schedule', title: 'Lịch khai giảng' },
      items: scheduleItems,
      now: NOW,
    })
    expect(allRows?.rows.map((r) => r.id)).toEqual(['501', '502'])

    // With course 101 in active campaign -> Hạng A class 501 is filtered out
    const deduped = mapScheduleListBlockProps({
      slot: { key: 'home.schedule', title: 'Lịch khai giảng' },
      items: scheduleItems,
      now: NOW,
      excludeCourseIds: new Set(['101']),
    })
    expect(deduped?.rows.map((r) => r.id)).toEqual(['502'])

    // If every scheduled class is excluded -> returns null (no empty block)
    const empty = mapScheduleListBlockProps({
      slot: { key: 'home.schedule', title: 'Lịch khai giảng' },
      items: scheduleItems,
      now: NOW,
      excludeCourseIds: new Set(['101', '201']),
    })
    expect(empty).toBeNull()
  })

  it('mapExploreBlockProps hides when < 3 valid tiles and shows BAY World zone line ONLY when bayWorldEnabled = true', () => {
    const rawItems = [
      {
        id: '1',
        image: SAMPLE_MEDIA,
        title: 'Khóa học',
        description: 'Mô tả 1',
        href: '/courses/',
      },
      { id: '2', image: SAMPLE_MEDIA, title: 'Dự án', description: 'Mô tả 2', href: '/projects/' },
      { id: '3', image: SAMPLE_MEDIA, title: 'Cộng đồng', description: 'Mô tả 3', href: '/blog/' },
      { id: '4', image: SAMPLE_MEDIA, title: 'Tìm kiếm', description: 'Mô tả 4', href: '/search/' },
    ]

    // < 3 valid items -> returns null
    expect(
      mapExploreBlockProps({
        slot: { key: 'home.explore', title: 'Khám phá' },
        items: rawItems.slice(0, 2),
        bayWorldEnabled: true,
        zones: SAMPLE_ZONES,
      }),
    ).toBeNull()

    // Invalid external URL causes count to drop below 3 -> returns null
    expect(
      mapExploreBlockProps({
        slot: { key: 'home.explore', title: 'Khám phá' },
        items: [rawItems[0]!, rawItems[1]!, { ...rawItems[2]!, href: 'https://evil.example/' }],
        bayWorldEnabled: true,
        zones: SAMPLE_ZONES,
      }),
    ).toBeNull()

    // BAY World ON -> matched zones get "ZONE CODE · D XXXm", unmatched (/search/) gets null
    const withBayWorld = mapExploreBlockProps({
      slot: { key: 'home.explore', title: 'Khám phá thế giới UAV cùng BAY' },
      items: rawItems,
      bayWorldEnabled: true,
      zones: SAMPLE_ZONES,
    })
    expect(withBayWorld?.items.map((i) => i.zoneTag)).toEqual([
      'TRAINING ZONE · D 450m',
      'MISSION FIELD · D 650m',
      'PILOT NETWORK · D 800m',
      null,
    ])

    // BAY World OFF -> ALL zoneTags are null
    const withoutBayWorld = mapExploreBlockProps({
      slot: { key: 'home.explore', title: 'Khám phá thế giới UAV cùng BAY' },
      items: rawItems,
      bayWorldEnabled: false,
      zones: SAMPLE_ZONES,
    })
    expect(withoutBayWorld?.items.every((i) => i.zoneTag === null)).toBe(true)
  })

  it('mapProofBlockProps hides when story is draft/unconsented/missing media or person is draft/missing, and maps valid pair', () => {
    const validStory = {
      id: 1,
      _status: 'published',
      consentConfirmed: true,
      title: 'Anh Minh làm job sự kiện',
      studentName: 'Nguyễn Đức Minh',
      summary: 'Câu đầu tiên rất thực tế. Câu thứ hai đầy cảm hứng. Câu thứ ba bị lược bớt.',
      course: { id: 10, title: 'FPV Ready to Fly', slug: 'fpv-ready-to-fly' },
      avatar: SAMPLE_MEDIA,
      videos: [
        {
          provider: 'youtube',
          videoId: 'M7lc1UVf-VE',
          title: 'Video học viên',
          poster: SAMPLE_MEDIA,
          durationSec: 95,
          featured: true,
        },
      ],
    }

    const validPerson = {
      id: 2,
      _status: 'published',
      name: 'Nguyễn Minh Quân',
      roleTitle: 'Giảng viên trưởng UAV & Pháp lý bay',
      avatar: SAMPLE_MEDIA,
    }

    const slot = { key: 'home.proof', title: 'Bay thật. Người thật.' }

    // Unconsented story -> null
    expect(
      mapProofBlockProps({
        slot,
        story: { ...validStory, consentConfirmed: false },
        person: validPerson,
      }),
    ).toBeNull()

    // Draft story -> null
    expect(
      mapProofBlockProps({
        slot,
        story: { ...validStory, _status: 'draft' },
        person: validPerson,
      }),
    ).toBeNull()

    // Draft person -> null
    expect(
      mapProofBlockProps({
        slot,
        story: validStory,
        person: { ...validPerson, _status: 'draft' },
      }),
    ).toBeNull()

    // Missing story media -> null
    expect(
      mapProofBlockProps({
        slot,
        story: { ...validStory, avatar: null, gallery: [], videos: [] },
        person: validPerson,
      }),
    ).toBeNull()

    // Valid pair -> maps 2 sentences, video, student info, instructor info + /about/
    const mapped = mapProofBlockProps({
      slot,
      story: validStory,
      person: validPerson,
    })
    expect(mapped).not.toBeNull()
    expect(mapped?.media.video?.embedUrl).toContain('M7lc1UVf-VE')
    expect(mapped?.quote.text).toBe('Câu đầu tiên rất thực tế. Câu thứ hai đầy cảm hứng.')
    expect(mapped?.quote.studentName).toBe('Nguyễn Đức Minh')
    expect(mapped?.quote.courseHref).toBe('/courses/fpv-ready-to-fly/')
    expect(mapped?.instructor).toMatchObject({
      name: 'Nguyễn Minh Quân',
      roleTitle: 'Giảng viên trưởng UAV & Pháp lý bay',
      teamHref: '/about/',
      teamCtaLabel: 'Gặp đội ngũ →',
    })
  })

  it('sortHomepageSlotKeys & buildHomepageEditorViewData keep Hero/Showreel pinned while sorting body slots by displayOrder', () => {
    const defaultOrder = new Map<string, number>(HOME_SLOT_KEYS.map((k, i) => [k, i + 1]))
    const sorted = sortHomepageSlotKeys(
      ['home.hero', 'home.showreel', 'home.campaign', 'home.explore', 'home.proof'],
      new Map([
        ['home.proof', 3],
        ['home.explore', 4],
        ['home.campaign', 5],
      ]),
      defaultOrder,
    )
    expect(sorted).toEqual([
      'home.hero',
      'home.showreel',
      'home.proof',
      'home.explore',
      'home.campaign',
    ])

    const rawBlocks: HomepageEditorRawBlockInput[] = [
      {
        slotKey: 'home.campaign',
        slotId: 3,
        slotLabel: 'Campaign',
        slotTitle: 'Chứng chỉ điều khiển UAV',
        slotSubtitle: null,
        displayOrder: 5,
        enabled: true,
        mode: 'manual',
        limit: 2,
        allowedTypes: ['courses'],
        activeItems: [],
        manualItems: [],
        heroMedia: null,
      },
      {
        slotKey: 'home.explore',
        slotId: 6,
        slotLabel: 'Explore',
        slotTitle: 'Khám phá thế giới UAV cùng BAY',
        slotSubtitle: null,
        displayOrder: 3,
        enabled: true,
        mode: 'manual',
        limit: 4,
        allowedTypes: ['courses', 'projects', 'posts', 'pages'],
        activeItems: [],
        manualItems: [],
        heroMedia: null,
      },
      {
        slotKey: 'home.hero',
        slotId: 1,
        slotLabel: 'Hero',
        slotTitle: 'Hero',
        slotSubtitle: null,
        displayOrder: 99, // hero must stay pinned first even if displayOrder is large
        enabled: true,
        mode: 'manual',
        limit: 1,
        allowedTypes: ['courses'],
        activeItems: [],
        manualItems: [],
        heroMedia: null,
      },
    ]

    const viewData = buildHomepageEditorViewData({
      blocks: rawBlocks,
      backgroundVideos: [],
      mediaItems: [],
      storeFeatureEnabled: false,
    })
    expect(viewData.blocks.map((b) => b.slotKey)).toEqual([
      'home.hero',
      'home.explore',
      'home.campaign',
    ])
    expect(viewData.blocks[0]?.reorderable).toBe(false)
    expect(viewData.blocks[1]?.reorderable).toBe(true)
  })
})
