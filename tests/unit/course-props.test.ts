import { describe, expect, it } from 'vitest'

import { computeClassStatus } from '@/domain/class'
import { resolveRegistrationSubmissionType } from '@/domain/registration/public-form'
import { getRevalidationTargets } from '@/lib/cache'
import {
  buildCourseSeoMetadata,
  getCourseClassBadgeSpec,
  mapCourseClassesToProps,
  mapCourseDetailProps,
} from '@/lib/course-props'
import {
  computeCourseCardPriceLabel,
  computeCourseDisplayPrice,
  EARLY_SIGNUP_LABEL,
} from '@/lib/home-props'
import { parseVnDateTime } from '@/lib/time'

const NOW = parseVnDateTime('2026-12-10', '10:00:00')

describe('E4-01 & E4-02 — Course detail props, AC-CRS-01 pricing, class status labels, and SEO', () => {
  it('AC-CRS-01: computes "Từ {min}" from listed classes, falling back to referencePriceVnd and "Liên hệ"', () => {
    expect(
      computeCourseDisplayPrice({
        classPrices: [9_000_000, 7_500_000],
        referencePriceVnd: 10_000_000,
      }),
    ).toBe('Từ 7.500.000 ₫')

    expect(
      computeCourseDisplayPrice({
        classPrices: [],
        referencePriceVnd: 9_500_000,
      }),
    ).toBe('9.500.000 ₫')

    expect(
      computeCourseDisplayPrice({
        classPrices: [],
        referencePriceVnd: null,
      }),
    ).toBe('Liên hệ')
  })

  it('maps computed class statuses to exact Vietnamese badge labels (Còn chỗ / Còn N chỗ / Đã đủ chỗ / Tạm hoãn / Đóng đăng ký)', () => {
    const openComputed = computeClassStatus(
      {
        _status: 'published',
        startDate: '2026-12-25T00:00:00+07:00',
        capacity: 12,
      },
      { now: NOW, seatsTaken: 2, almostFullSeats: 2 },
    )
    expect(getCourseClassBadgeSpec(openComputed)).toEqual({
      label: 'Còn chỗ',
      tone: 'success',
    })

    const almostFullComputed = computeClassStatus(
      {
        _status: 'published',
        startDate: '2026-12-25T00:00:00+07:00',
        capacity: 10,
      },
      { now: NOW, seatsTaken: 8, almostFullSeats: 2 },
    )
    expect(getCourseClassBadgeSpec(almostFullComputed)).toEqual({
      label: 'Còn 2 chỗ',
      tone: 'warning',
    })

    const fullComputed = computeClassStatus(
      {
        _status: 'published',
        startDate: '2026-12-25T00:00:00+07:00',
        capacity: 10,
      },
      { now: NOW, seatsTaken: 10, almostFullSeats: 2 },
    )
    expect(getCourseClassBadgeSpec(fullComputed)).toEqual({
      label: 'Đã đủ chỗ',
      tone: 'danger',
    })

    const postponedComputed = computeClassStatus(
      {
        _status: 'published',
        startDate: '2026-12-25T00:00:00+07:00',
        capacity: 10,
        postponed: true,
      },
      { now: NOW, seatsTaken: 0, almostFullSeats: 2 },
    )
    expect(getCourseClassBadgeSpec(postponedComputed)).toEqual({
      label: 'Tạm hoãn',
      tone: 'warning',
    })

    const closedComputed = computeClassStatus(
      {
        _status: 'published',
        startDate: '2026-12-25T00:00:00+07:00',
        capacity: 10,
        manuallyClosed: true,
      },
      { now: NOW, seatsTaken: 0, almostFullSeats: 2 },
    )
    expect(getCourseClassBadgeSpec(closedComputed)).toEqual({
      label: 'Đóng đăng ký',
      tone: 'danger',
    })
  })

  it('BR-CLS-05 & AC-CLS-03: lists only published upcoming classes sorted by startDate asc and switches full classes to waitlist CTA', () => {
    const mapped = mapCourseClassesToProps({
      classes: [
        {
          id: 1,
          name: 'Lớp tháng 1 (mở)',
          _status: 'published',
          startDate: '2027-01-15T00:00:00+07:00',
          endDate: '2027-01-17T00:00:00+07:00',
          scheduleNote: 'T6–CN, 08:00–17:00',
          locationName: 'Sân bay Hòa Lạc',
          locationCity: 'Hà Nội',
          capacity: 12,
          priceVnd: 9_000_000,
          seatsTaken: 2,
        },
        {
          id: 2,
          name: 'Lớp tháng 12 (đầy)',
          _status: 'published',
          startDate: '2026-12-20T00:00:00+07:00',
          endDate: null,
          scheduleNote: 'T7–CN, 08:00–11:30',
          locationName: 'Cơ sở TP.HCM',
          locationCity: 'TP.HCM',
          capacity: 8,
          priceVnd: 7_500_000,
          seatsTaken: 8,
        },
        {
          id: 3,
          name: 'Lớp đang diễn ra (ẩn)',
          _status: 'published',
          startDate: '2026-12-09T00:00:00+07:00',
          endDate: '2026-12-12T00:00:00+07:00',
          locationName: 'Hà Nội',
          locationCity: 'Hà Nội',
          capacity: 10,
          priceVnd: 5_000_000,
          seatsTaken: 0,
        },
        {
          id: 4,
          name: 'Lớp bản nháp (ẩn)',
          _status: 'draft',
          startDate: '2026-12-25T00:00:00+07:00',
          locationName: 'Hà Nội',
          locationCity: 'Hà Nội',
          capacity: 10,
          priceVnd: 4_000_000,
          seatsTaken: 0,
        },
      ],
      now: NOW,
      almostFullSeats: 2,
    })

    // Only upcoming published classes, sorted by startDate asc (id 2 before id 1)
    expect(mapped.map((c) => c.id)).toEqual(['2', '1'])

    // Full class (AC-CLS-03): badge "Đã đủ chỗ", waitlist CTA "Đăng ký chờ đợt sau", canRegister=false
    expect(mapped[0]).toMatchObject({
      startDateLabel: '20/12/2026',
      priceLabel: '7.500.000 ₫',
      enrollmentStatus: 'full',
      badge: { label: 'Đã đủ chỗ', tone: 'danger' },
      canRegister: false,
      ctaMode: 'waitlist',
      ctaLabel: 'Đăng ký chờ đợt sau',
    })

    // Open class: badge "Còn chỗ", class CTA "Đăng ký", canRegister=true
    expect(mapped[1]).toMatchObject({
      startDateLabel: '15/01/2027',
      priceLabel: '9.000.000 ₫',
      enrollmentStatus: 'open',
      badge: { label: 'Còn chỗ', tone: 'success' },
      canRegister: true,
      ctaMode: 'class',
      ctaLabel: 'Đăng ký',
    })
  })

  it('maps full course detail props including AC-CRS-01 price, instructors, FAQ, and testimonial slot', () => {
    const detail = mapCourseDetailProps({
      course: {
        id: 10,
        title: 'Khóa học FPV Thực chiến',
        slug: 'fpv-thuc-chien',
        summary: 'Làm chủ FPV từ mô phỏng tới sân bay.',
        learningMode: 'offline',
        referencePriceVnd: 12_000_000,
        acceptsWaitlist: true,
        faq: [
          { id: 'f1', question: 'Có cấp thiết bị không?', answer: 'Có đầy đủ thiết bị thực hành.' },
        ],
        instructors: [
          {
            id: 5,
            name: 'Nguyễn Văn Quân',
            roleTitle: 'Giảng viên trưởng',
            bio: '10 năm kinh nghiệm bay UAV.',
            _status: 'published',
          },
          {
            id: 6,
            name: 'Giảng viên nháp',
            _status: 'draft',
          },
        ],
      },
      classes: [
        {
          id: 101,
          name: 'Đợt 1',
          _status: 'published',
          startDate: '2027-01-10T00:00:00+07:00',
          locationName: 'Hà Nội',
          locationCity: 'Hà Nội',
          capacity: 10,
          priceVnd: 9_000_000,
          seatsTaken: 0,
        },
        {
          id: 102,
          name: 'Đợt 2',
          _status: 'published',
          startDate: '2027-01-20T00:00:00+07:00',
          locationName: 'TP.HCM',
          locationCity: 'TP.HCM',
          capacity: 10,
          priceVnd: 7_500_000,
          seatsTaken: 0,
        },
      ],
      testimonialsSlot: {
        key: 'course.testimonials',
        title: 'Học viên nói gì về khóa học này',
        subtitle: null,
      },
      testimonialsItems: [
        {
          source: 'auto',
          contentType: 'testimonials',
          contentId: 201,
          data: {
            id: 201,
            quote: 'Khóa học cực kỳ thực tế, bay thật ngay từ buổi đầu.',
            authorName: 'Trần Minh Anh',
            rating: 5,
          },
        },
      ],
      contact: {
        zaloUrl: 'https://zalo.me/0900123456',
        hotline: '0900 123 456',
        hotlineHref: 'tel:0900123456',
      },
      now: NOW,
    })

    expect(detail.priceLabel).toBe('Từ 7.500.000 ₫')
    expect(detail.hasDisplayedClasses).toBe(true)
    expect(detail.learningModeLabel).toBe('Trực tiếp (Offline)')
    expect(detail.instructors.map((i) => i.name)).toEqual(['Nguyễn Văn Quân'])
    expect(detail.faq).toHaveLength(1)
    expect(detail.testimonials?.slotKey).toBe('course.testimonials')
    expect(detail.testimonials?.items).toHaveLength(1)
    expect(detail.stories).toBeNull()
  })

  it('AC-STY-02: maps course.stories slot with video facade, filters out draft/other-course stories, and hides when empty', () => {
    const withStories = mapCourseDetailProps({
      course: {
        id: 10,
        title: 'FPV Cinematic',
        slug: 'fpv-cinematic',
        _status: 'published',
      },
      classes: [],
      storiesSlot: {
        key: 'course.stories',
        title: '',
        subtitle: 'Hành trình thực tế của học viên sau tốt nghiệp',
      },
      storiesItems: [
        {
          source: 'auto',
          contentType: 'student-stories',
          contentId: 301,
          data: {
            id: 301,
            _status: 'published',
            title: 'Anh Minh nhận job quay FPV sự kiện',
            studentName: 'Nguyễn Đức Minh',
            outcomeHeadline: 'Nhận dự án thương mại sau 8 tuần',
            summary: 'Từ người mới đến phi công sự kiện.',
            course: { id: 10, title: 'FPV Cinematic', slug: 'fpv-cinematic' },
            videos: [
              {
                provider: 'youtube',
                url: 'https://youtu.be/M7lc1UVf-VE',
                videoId: 'M7lc1UVf-VE',
                title: 'Sản phẩm của anh Minh',
                featured: true,
              },
            ],
          },
        },
        {
          source: 'manual',
          contentType: 'student-stories',
          contentId: 302,
          data: {
            id: 302,
            _status: 'draft',
            title: 'Câu chuyện nháp',
            studentName: 'Lê Văn Nháp',
            outcomeHeadline: 'Chưa xuất bản',
            course: { id: 10, title: 'FPV Cinematic', slug: 'fpv-cinematic' },
          },
        },
        {
          source: 'manual',
          contentType: 'student-stories',
          contentId: 303,
          data: {
            id: 303,
            _status: 'published',
            title: 'Câu chuyện khóa khác',
            studentName: 'Trần Ngọc Lan',
            outcomeHeadline: 'Gắn khóa Flycam',
            course: { id: 99, title: 'Flycam Cinematic', slug: 'flycam-cinematic' },
          },
        },
      ],
      contact: { zaloUrl: null, hotline: null, hotlineHref: null },
      now: NOW,
    })

    expect(withStories.stories).not.toBeNull()
    expect(withStories.stories?.slotKey).toBe('course.stories')
    expect(withStories.stories?.title).toBe('Học viên khóa này đang làm gì')
    expect(withStories.stories?.stories).toHaveLength(1)
    expect(withStories.stories?.stories[0]).toMatchObject({
      id: '301',
      studentName: 'Nguyễn Đức Minh',
      outcomeHeadline: 'Nhận dự án thương mại sau 8 tuần',
      video: {
        provider: 'youtube',
        videoId: 'M7lc1UVf-VE',
      },
    })

    const emptyStories = mapCourseDetailProps({
      course: {
        id: 10,
        title: 'FPV Cinematic',
        slug: 'fpv-cinematic',
        _status: 'published',
      },
      classes: [],
      storiesSlot: {
        key: 'course.stories',
        title: 'Học viên khóa này đang làm gì',
      },
      storiesItems: [],
      contact: { zaloUrl: null, hotline: null, hotlineHref: null },
      now: NOW,
    })
    expect(emptyStories.stories).toBeNull()
  })

  it('builds SEO metadata from meta fields and falls back to course title, summary, and heroImage', () => {
    const fallbackSeo = buildCourseSeoMetadata({
      course: {
        title: 'Chứng chỉ UAV Hạng A',
        slug: 'chung-chi-uav-hang-a',
        summary: 'Đào tạo và thi chứng chỉ điều khiển UAV Hạng A.',
        heroImage: {
          url: '/api/media/file/uav.webp',
          alt: 'Ảnh khóa học UAV',
        },
      },
      siteUrl: 'https://bayacademy.com.vn',
    })

    expect(fallbackSeo.title).toContain('Chứng chỉ UAV Hạng A')
    expect(fallbackSeo.description).toContain('Đào tạo và thi chứng chỉ')
    expect(fallbackSeo.canonical).toBe('https://bayacademy.com.vn/courses/chung-chi-uav-hang-a/')
    expect(fallbackSeo.ogImageUrl).toBe('/api/media/file/uav.webp')

    const customSeo = buildCourseSeoMetadata({
      course: {
        title: 'Chứng chỉ UAV Hạng A',
        slug: 'chung-chi-uav-hang-a',
        meta: {
          title: 'Tiêu đề SEO tùy chỉnh',
          description: 'Mô tả SEO tùy chỉnh',
        },
      },
      siteUrl: 'https://bayacademy.com.vn',
    })

    expect(customSeo.title).toBe('Tiêu đề SEO tùy chỉnh')
    expect(customSeo.description).toBe('Mô tả SEO tùy chỉnh')
  })

  it('includes /courses/[slug] revalidation targets when courses, classes, or instructors change', () => {
    const courseTargets = getRevalidationTargets('courses', { slug: 'fpv-cinematic' })
    expect(courseTargets.paths).toContainEqual({ path: '/courses/[slug]', type: 'page' })
    expect(courseTargets.paths).toContainEqual({ path: '/courses/fpv-cinematic' })

    const classTargets = getRevalidationTargets('classes')
    expect(classTargets.paths).toContainEqual({ path: '/courses/[slug]', type: 'page' })

    const peopleTargets = getRevalidationTargets('people')
    expect(peopleTargets.paths).toContainEqual({ path: '/courses/[slug]', type: 'page' })
  })

  it('E4-03 (AC-CRS-02 / BR-CRS-02): resolves early-signup mode, card label, and course detail state when no classes are displayed', () => {
    expect(EARLY_SIGNUP_LABEL).toBe('Đăng ký sớm')

    // Card price label replaces "Từ ..." with "Đăng ký sớm" when no displayed classes & acceptsWaitlist=true
    expect(
      computeCourseCardPriceLabel({
        hasDisplayedClasses: true,
        classPrices: [9_000_000, 7_500_000],
        acceptsWaitlist: true,
        referencePriceVnd: 10_000_000,
      }),
    ).toBe('Từ 7.500.000 ₫')

    expect(
      computeCourseCardPriceLabel({
        hasDisplayedClasses: false,
        classPrices: [],
        acceptsWaitlist: true,
        referencePriceVnd: 10_000_000,
      }),
    ).toBe('Đăng ký sớm')

    expect(
      computeCourseCardPriceLabel({
        hasDisplayedClasses: false,
        classPrices: [],
        acceptsWaitlist: false,
        referencePriceVnd: 10_000_000,
      }),
    ).toBe('10.000.000 ₫')

    expect(
      computeCourseCardPriceLabel({
        hasDisplayedClasses: false,
        classPrices: [],
        acceptsWaitlist: false,
        referencePriceVnd: null,
      }),
    ).toBe('Liên hệ')

    // Submission type mapping for reused form/modal
    expect(
      resolveRegistrationSubmissionType({
        mode: 'early_bird',
        hasAcceptingClasses: false,
        hasDisplayedClasses: false,
      }),
    ).toBe('early_bird')
    expect(
      resolveRegistrationSubmissionType({
        mode: 'waitlist',
        hasAcceptingClasses: false,
        hasDisplayedClasses: false,
      }),
    ).toBe('early_bird')
    expect(
      resolveRegistrationSubmissionType({
        mode: 'waitlist',
        hasAcceptingClasses: false,
        hasDisplayedClasses: true,
        initialClassId: '42',
      }),
    ).toBe('waitlist')
    expect(
      resolveRegistrationSubmissionType({
        mode: 'course',
        hasAcceptingClasses: true,
        hasDisplayedClasses: true,
      }),
    ).toBe('class')
    expect(
      resolveRegistrationSubmissionType({
        mode: 'course',
        hasAcceptingClasses: false,
        hasDisplayedClasses: false,
      }),
    ).toBe('early_bird')

    // Course with only finished/draft classes -> hasDisplayedClasses = false
    const earlyDetail = mapCourseDetailProps({
      course: {
        id: 20,
        title: 'Dù lượn Paramotor',
        slug: 'du-luon-paramotor',
        referencePriceVnd: 24_000_000,
        acceptsWaitlist: true,
        availableLocations: [
          { id: 1, name: 'Sân bay Hòa Lạc', city: 'Hà Nội', active: true },
          { id: 2, name: 'Cơ sở đã dừng', city: 'Huế', active: false },
        ],
        _status: 'published',
      },
      classes: [
        {
          id: 99,
          name: 'Đợt cũ đã kết thúc',
          _status: 'published',
          startDate: '2026-11-01T00:00:00+07:00',
          endDate: '2026-11-03T00:00:00+07:00',
          capacity: 8,
          priceVnd: 24_000_000,
        },
      ],
      contact: {
        zaloUrl: 'https://zalo.me/0900123456',
        hotline: '0900 123 456',
        hotlineHref: 'tel:0900123456',
      },
      now: NOW,
    })

    expect(earlyDetail.hasDisplayedClasses).toBe(false)
    expect(earlyDetail.hasAcceptingClasses).toBe(false)
    expect(earlyDetail.acceptsWaitlist).toBe(true)
    expect(earlyDetail.classes).toHaveLength(0)
    expect(earlyDetail.availableLocations.map((l) => l.id)).toEqual(['1'])
    expect(earlyDetail.nowIso).toBe(NOW.toISOString())
  })
})
