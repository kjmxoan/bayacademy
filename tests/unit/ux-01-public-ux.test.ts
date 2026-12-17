import { describe, expect, it } from 'vitest'

import {
  computeSeatProgress,
  formatClassLocationLabel,
  mapCourseClassesToProps,
  mapPastCourseClassesToProps,
} from '@/lib/course-props'
import {
  buildCoursesFilterHref,
  filterAndSortCourseCatalogCards,
  mapCourseCatalogCard,
  parseCoursesCatalogExtraParams,
} from '@/lib/courses-list-props'
import {
  buildSiteLayoutProps,
  formatAnimatedMetricValue,
  parseAnimatedMetricValue,
} from '@/lib/layout-props'
import { parseVnDateTime } from '@/lib/time'

describe('UX-01 — Public UX unit helpers (filters, sorting, seat progress, counters, mobile contact bar)', () => {
  describe('Seat progress calculation & VN date tile / past classes', () => {
    it('computes occupancy percent, semantic tone, and Vietnamese label accurately', () => {
      const open = computeSeatProgress({
        capacity: 12,
        seatsLeft: 10,
        enrollmentStatus: 'open',
        postponed: false,
      })
      expect(open).toEqual({
        capacity: 12,
        seatsLeft: 10,
        seatsTaken: 2,
        occupancyPercent: 17,
        tone: 'success',
        label: 'Còn 10/12 chỗ',
      })

      const almostFull = computeSeatProgress({
        capacity: 12,
        seatsLeft: 2,
        enrollmentStatus: 'almost_full',
        postponed: false,
      })
      expect(almostFull.occupancyPercent).toBe(83)
      expect(almostFull.tone).toBe('warning')
      expect(almostFull.label).toBe('Còn 2/12 chỗ')

      const highOccupancyOpen = computeSeatProgress({
        capacity: 10,
        seatsLeft: 2,
        enrollmentStatus: 'open',
        postponed: false,
      })
      expect(highOccupancyOpen.occupancyPercent).toBe(80)
      expect(highOccupancyOpen.tone).toBe('warning')

      const full = computeSeatProgress({
        capacity: 8,
        seatsLeft: 0,
        enrollmentStatus: 'full',
        postponed: false,
      })
      expect(full.occupancyPercent).toBe(100)
      expect(full.tone).toBe('danger')
      expect(full.label).toBe('Đã đủ 8/8 chỗ')

      const postponed = computeSeatProgress({
        capacity: 10,
        seatsLeft: 6,
        enrollmentStatus: 'closed',
        postponed: true,
      })
      expect(postponed.tone).toBe('warning')

      // Defensive guard against zero/negative capacity
      const zeroCap = computeSeatProgress({
        capacity: 0,
        seatsLeft: 0,
        enrollmentStatus: 'full',
        postponed: false,
      })
      expect(zeroCap.occupancyPercent).toBe(100)
      expect(Number.isFinite(zeroCap.occupancyPercent)).toBe(true)
    })

    it('formats VN big date tile (DD + THMM) and groups finished/ongoing classes separately while excluding cancelled/hidden/draft', () => {
      const now = parseVnDateTime('2027-01-15', '10:00:00')
      const classes = [
        {
          id: 1,
          name: 'Lớp Sắp Mở',
          _status: 'published' as const,
          publishStatus: 'published' as const,
          // 2027-02-01 01:00 VN
          startDate: '2027-01-31T18:00:00.000Z',
          endDate: '2027-02-02T10:00:00.000Z',
          capacity: 12,
          seatsTaken: 2,
          priceVnd: 6_500_000,
          locationName: 'Hà Nội',
        },
        {
          id: 2,
          name: 'Lớp Đã Kết Thúc',
          _status: 'published' as const,
          publishStatus: 'published' as const,
          startDate: '2026-12-10T01:00:00.000Z',
          endDate: '2026-12-12T10:00:00.000Z',
          capacity: 10,
          seatsTaken: 9,
          priceVnd: 6_000_000,
          locationName: 'TP.HCM',
        },
        {
          id: 3,
          name: 'Lớp Đang Diễn Ra',
          _status: 'published' as const,
          publishStatus: 'published' as const,
          startDate: '2027-01-14T01:00:00.000Z',
          endDate: '2027-01-17T10:00:00.000Z',
          capacity: 10,
          seatsTaken: 8,
          priceVnd: 6_000_000,
          locationName: 'Đà Nẵng',
        },
        {
          id: 4,
          name: 'Lớp Hủy Quá Khứ',
          _status: 'published' as const,
          publishStatus: 'cancelled' as const,
          startDate: '2026-12-01T01:00:00.000Z',
          capacity: 10,
          seatsTaken: 0,
          priceVnd: 6_000_000,
        },
        {
          id: 5,
          name: 'Lớp Ẩn Quá Khứ',
          _status: 'published' as const,
          publishStatus: 'hidden' as const,
          startDate: '2026-12-02T01:00:00.000Z',
          capacity: 10,
          seatsTaken: 0,
          priceVnd: 6_000_000,
        },
        {
          id: 6,
          name: 'Lớp Nháp Quá Khứ',
          _status: 'draft' as const,
          publishStatus: 'draft' as const,
          startDate: '2026-12-03T01:00:00.000Z',
          capacity: 10,
          seatsTaken: 0,
          priceVnd: 6_000_000,
        },
      ]

      const upcoming = mapCourseClassesToProps({ classes, now })
      expect(upcoming).toHaveLength(1)
      expect(upcoming[0]?.startDayNumber).toBe('01')
      expect(upcoming[0]?.startMonthShort).toBe('TH02')
      expect(upcoming[0]?.capacity).toBe(12)
      expect(upcoming[0]?.seatProgressLabel).toBe('Còn 10/12 chỗ')

      const past = mapPastCourseClassesToProps({ classes, now })
      expect(past.map((p) => p.name)).toEqual(['Lớp Đang Diễn Ra', 'Lớp Đã Kết Thúc'])
      expect(past[0]?.statusLabel).toBe('Đang diễn ra')
      expect(past[1]?.statusLabel).toBe('Đã kết thúc')
      expect(past[1]?.startDayNumber).toBe('10')
      expect(past[1]?.startMonthShort).toBe('TH12')
    })

    it('deduplicates repeated city names in class location label while keeping "name · city" when distinct', () => {
      expect(formatClassLocationLabel('[Mẫu] Sân bay thực hành Hòa Lạc — Hà Nội', 'Hà Nội')).toBe(
        '[Mẫu] Sân bay thực hành Hòa Lạc — Hà Nội',
      )
      expect(formatClassLocationLabel('Sân bay Hòa Lạc', 'Hà Nội')).toBe('Sân bay Hòa Lạc · Hà Nội')
      expect(formatClassLocationLabel('Hà Nội', 'Hà Nội')).toBe('Hà Nội')
      expect(formatClassLocationLabel(null, 'Đà Nẵng')).toBe('Đà Nẵng')
      expect(formatClassLocationLabel(null, null)).toBe('Liên hệ')
    })
  })

  describe('/courses filter & sort whitelist parsing and card ranking', () => {
    const locations = [
      { id: 1, slug: 'ha-noi', name: 'Sân bay Hòa Lạc', city: 'Hà Nội' },
      { id: 2, slug: 'tp-hcm', name: 'Sân bay Thủ Đức', city: 'TP.HCM' },
      { id: 3, slug: 'da-nang', name: 'Bãi bay Hòa Vang', city: 'Đà Nẵng' },
    ]

    it('parses whitelisted dia-diem, trinh-do, sap-xep and ignores unknown/invalid values', () => {
      expect(
        parseCoursesCatalogExtraParams({
          searchParams: {
            'dia-diem': 'tp-hcm',
            'trinh-do': 'beginner',
            'sap-xep': 'gia-tang',
            utm_source: 'fb',
            evil: '1',
          },
          locations,
        }),
      ).toEqual({
        locationSlug: 'tp-hcm',
        locationId: '2',
        locationLabel: 'TP.HCM',
        level: 'beginner',
        sort: 'gia-tang',
      })

      // Unknown location, invalid level, invalid sort -> ignored safely
      expect(
        parseCoursesCatalogExtraParams({
          searchParams: {
            'dia-diem': 'khong-ton-tai',
            'trinh-do': 'expert_hack',
            'sap-xep': 'DROP_TABLE',
          },
          locations,
        }),
      ).toEqual({
        locationSlug: null,
        locationId: null,
        locationLabel: null,
        level: null,
        sort: 'noi-bat',
      })
    })

    it('builds clean combined /courses URLs omitting default/empty parameters', () => {
      expect(
        buildCoursesFilterHref({
          vocabKey: 'linh-vuc',
          termSlug: 'flycam',
          locationSlug: 'tp-hcm',
          level: 'beginner',
          sort: 'gia-tang',
        }),
      ).toBe('/courses/?linh-vuc=flycam&dia-diem=tp-hcm&trinh-do=beginner&sap-xep=gia-tang')

      expect(
        buildCoursesFilterHref({
          vocabKey: 'linh-vuc',
          termSlug: null,
          locationSlug: null,
          level: null,
          sort: 'noi-bat',
        }),
      ).toBe('/courses/')
    })

    it('filters by location/level, computes open class summary, and sorts by noi-bat, khai-giang, gia-tang, gia-giam', () => {
      const now = parseVnDateTime('2027-01-10', '09:00:00')

      const courseA = mapCourseCatalogCard({
        course: {
          id: 1,
          title: 'Khóa UAV Cơ Bản',
          slug: 'uav-co-ban',
          level: 'beginner',
          referencePriceVnd: 9_000_000,
          availableLocations: [{ id: 1, slug: 'ha-noi', city: 'Hà Nội' }],
          acceptsWaitlist: true,
        },
        classes: [
          {
            id: 101,
            courseId: 1,
            _status: 'published',
            publishStatus: 'published',
            startDate: parseVnDateTime('2027-03-05', '08:00:00').toISOString(),
            capacity: 10,
            seatsTaken: 2,
            priceVnd: 8_500_000,
            locationId: 1,
          },
        ],
        now,
      })!

      const courseB = mapCourseCatalogCard({
        course: {
          id: 2,
          title: 'Khóa FPV Chuyên Sâu',
          slug: 'fpv-chuyen-sau',
          level: 'advanced',
          referencePriceVnd: 12_000_000,
          availableLocations: [{ id: 2, slug: 'tp-hcm', city: 'TP.HCM' }],
          acceptsWaitlist: true,
        },
        classes: [
          {
            id: 201,
            courseId: 2,
            _status: 'published',
            publishStatus: 'published',
            startDate: parseVnDateTime('2027-02-01', '08:00:00').toISOString(),
            capacity: 10,
            seatsTaken: 3,
            priceVnd: 11_500_000,
            locationId: 2,
          },
          {
            id: 202,
            courseId: 2,
            _status: 'published',
            publishStatus: 'published',
            startDate: parseVnDateTime('2027-02-18', '08:00:00').toISOString(),
            capacity: 10,
            seatsTaken: 1,
            priceVnd: 12_000_000,
            locationId: 2,
          },
        ],
        now,
      })!

      const courseC = mapCourseCatalogCard({
        course: {
          id: 3,
          title: 'Khóa Flycam Nhập Môn',
          slug: 'flycam-nhap-mon',
          level: 'beginner',
          referencePriceVnd: 4_500_000,
          availableLocations: [
            { id: 1, slug: 'ha-noi', city: 'Hà Nội' },
            { id: 2, slug: 'tp-hcm', city: 'TP.HCM' },
          ],
          acceptsWaitlist: true,
        },
        classes: [],
        now,
      })!

      expect(courseB.openClassCount).toBe(2)
      expect(courseB.earliestStartDayMonth).toBe('01/02')
      expect(courseC.openClassCount).toBe(0)
      expect(courseC.earliestStartDayMonth).toBeNull()

      const all = [courseA, courseB, courseC]

      // Location filter
      expect(
        filterAndSortCourseCatalogCards(all, { locationId: '2', level: null, sort: 'noi-bat' }).map(
          (c) => c.slug,
        ),
      ).toEqual(['fpv-chuyen-sau', 'flycam-nhap-mon'])

      // Level filter
      expect(
        filterAndSortCourseCatalogCards(all, {
          locationId: null,
          level: 'beginner',
          sort: 'noi-bat',
        }).map((c) => c.slug),
      ).toEqual(['uav-co-ban', 'flycam-nhap-mon'])

      // Sort: earliest startDate (courses without upcoming classes last)
      expect(
        filterAndSortCourseCatalogCards(all, {
          locationId: null,
          level: null,
          sort: 'khai-giang',
        }).map((c) => c.slug),
      ).toEqual(['fpv-chuyen-sau', 'uav-co-ban', 'flycam-nhap-mon'])

      // Sort: price ascending (4.5M < 8.5M < 11.5M)
      expect(
        filterAndSortCourseCatalogCards(all, {
          locationId: null,
          level: null,
          sort: 'gia-tang',
        }).map((c) => c.slug),
      ).toEqual(['flycam-nhap-mon', 'uav-co-ban', 'fpv-chuyen-sau'])

      // Sort: price descending (11.5M > 8.5M > 4.5M)
      expect(
        filterAndSortCourseCatalogCards(all, {
          locationId: null,
          level: null,
          sort: 'gia-giam',
        }).map((c) => c.slug),
      ).toEqual(['fpv-chuyen-sau', 'uav-co-ban', 'flycam-nhap-mon'])
    })
  })

  describe('TrustStrip animated counter parser & Mobile contact bar props', () => {
    it('parses and formats Vietnamese numeric stat strings cleanly while skipping text-only values', () => {
      const grouped = parseAnimatedMetricValue('1.200+')
      expect(grouped).toEqual({
        prefix: '',
        target: 1200,
        suffix: '+',
        useGrouping: true,
        decimals: 0,
      })
      expect(formatAnimatedMetricValue(grouped!, 1200)).toBe('1.200+')
      expect(formatAnimatedMetricValue(grouped!, 0)).toBe('0+')

      const percent = parseAnimatedMetricValue('98%')
      expect(percent).toEqual({
        prefix: '',
        target: 98,
        suffix: '%',
        useGrouping: false,
        decimals: 0,
      })
      expect(formatAnimatedMetricValue(percent!, 98)).toBe('98%')

      const plain = parseAnimatedMetricValue('4')
      expect(plain?.target).toBe(4)
      expect(formatAnimatedMetricValue(plain!, 4)).toBe('4')

      expect(parseAnimatedMetricValue('Toàn quốc')).toBeNull()
    })

    it('maps messengerUrl and zaloUrl safely into FloatingContactsProps and rejects unsafe URLs', () => {
      const safe = buildSiteLayoutProps({
        navigation: { header: [], footer: [] },
        settings: {
          siteName: 'BAY Academy',
          contact: {
            zaloUrl: 'https://zalo.me/0900000000',
            messengerUrl: 'https://m.me/bayacademy.vn',
            hotline: '0900 000 000',
            fanpageUrl: 'https://facebook.com/bayacademy.vn',
          },
        },
      })
      expect(safe.floating.messengerUrl).toBe('https://m.me/bayacademy.vn')
      expect(safe.floating.zaloUrl).toBe('https://zalo.me/0900000000')
      expect(safe.floating.visible).toBe(true)

      const unsafe = buildSiteLayoutProps({
        navigation: { header: [], footer: [] },
        settings: {
          siteName: 'BAY Academy',
          contact: {
            messengerUrl: 'javascript:alert(1)',
            zaloUrl: 'http://evil.example/zalo',
          },
        },
      })
      expect(unsafe.floating.messengerUrl).toBeNull()
      expect(unsafe.floating.zaloUrl).toBe('http://evil.example/zalo')
      expect(unsafe.floating.visible).toBe(true)

      const unsafeAll = buildSiteLayoutProps({
        navigation: { header: [], footer: [] },
        settings: {
          siteName: 'BAY Academy',
          contact: {
            messengerUrl: 'http://m.me/bayacademy',
            zaloUrl: 'javascript:alert(1)',
          },
        },
      })
      expect(unsafeAll.floating.messengerUrl).toBeNull()
      expect(unsafeAll.floating.zaloUrl).toBeNull()
      expect(unsafeAll.floating.visible).toBe(false)
    })
  })
})
