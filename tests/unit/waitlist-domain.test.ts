import { describe, expect, it } from 'vitest'

import {
  ANY_MONTH_LABEL,
  buildWaitlistGroupKey,
  DEFAULT_WAITLIST_THRESHOLD,
  formatWaitlistMonthLabel,
  groupWaitlistRegistrations,
  normalizeWaitlistMonth,
  resolveWaitlistThreshold,
  UNSPECIFIED_LOCATION_LABEL,
  type WaitlistRegistrationInput,
} from '@/domain/waitlist'
import { buildWaitlistRegistrationsHref, parseRegistrationListSearchParams } from '@/lib/list-query'

function makeRec(overrides: Partial<WaitlistRegistrationInput> = {}): WaitlistRegistrationInput {
  return {
    id: 1,
    status: 'WAITING',
    phone: '0912345678',
    courseId: 10,
    courseTitle: 'FPV Cơ bản',
    courseWaitlistThreshold: null,
    locationId: 1,
    locationName: 'Hà Nội',
    preferredMonth: '2027-01',
    ...overrides,
  }
}

describe('E6-01 — Waitlist grouping pure domain (BR-WL-01, BR-WL-02, AC-WL-02, AC-WL-03, AC-WL-05)', () => {
  it('AC-WL-02: counts 4 tickets in 2027-01 + 1 "Bất kỳ" ticket for same course + location as 5 members', () => {
    const records: WaitlistRegistrationInput[] = [
      makeRec({ id: 1, phone: '0911000001', preferredMonth: '2027-01' }),
      makeRec({ id: 2, phone: '0911000002', preferredMonth: '2027-01' }),
      makeRec({ id: 3, phone: '0911000003', preferredMonth: '2027-01' }),
      makeRec({ id: 4, phone: '0911000004', preferredMonth: '2027-01' }),
      makeRec({ id: 5, phone: '0911000005', preferredMonth: null }),
    ]

    const result = groupWaitlistRegistrations(records, { defaultThreshold: 5 })

    expect(result.allGroups).toHaveLength(1)
    expect(result.readyGroups).toHaveLength(1)
    expect(result.almostReadyGroups).toHaveLength(0)

    const group = result.readyGroups[0]!
    expect(group.courseId).toBe(10)
    expect(group.locationId).toBe(1)
    expect(group.preferredMonth).toBe('2027-01')
    expect(group.monthLabel).toBe('Tháng 01/2027')
    expect(group.memberCount).toBe(5)
    expect(group.threshold).toBe(5)
    expect(group.isReady).toBe(true)
    expect(group.isAlmostReady).toBe(false)
  })

  it('adds "Bất kỳ" tickets into every specific month of same course + location without double-counting same phone', () => {
    const records: WaitlistRegistrationInput[] = [
      // Month 2027-01: P1, P2
      makeRec({ id: 1, phone: '0912000001', preferredMonth: '2027-01' }),
      makeRec({ id: 2, phone: '0912000002', preferredMonth: '2027-01' }),
      // Month 2027-02: P3, P4, P5
      makeRec({ id: 3, phone: '0912000003', preferredMonth: '2027-02' }),
      makeRec({ id: 4, phone: '0912000004', preferredMonth: '2027-02' }),
      makeRec({ id: 5, phone: '0912000005', preferredMonth: '2027-02' }),
      // "Bất kỳ" tickets: P1 (already in 2027-01!) + P6 (brand new) + empty string ''
      makeRec({ id: 6, phone: '+84 912 000 001', preferredMonth: null }),
      makeRec({ id: 7, phone: '0912000006', preferredMonth: '' }),
    ]

    const result = groupWaitlistRegistrations(records, { defaultThreshold: 5 })

    expect(result.allGroups).toHaveLength(2)
    // 2027-01 has {P1, P2} U {P1, P6} = 3 (NOT 4 — P1 is not double-counted!)
    const jan = result.allGroups.find((g) => g.preferredMonth === '2027-01')
    expect(jan?.memberCount).toBe(3)
    expect(jan?.isReady).toBe(false)
    expect(jan?.isAlmostReady).toBe(true) // 3/5 = 60%

    // 2027-02 has {P3, P4, P5} U {P1, P6} = 5 (ready!)
    const feb = result.allGroups.find((g) => g.preferredMonth === '2027-02')
    expect(feb?.memberCount).toBe(5)
    expect(feb?.isReady).toBe(true)
    expect(feb?.isAlmostReady).toBe(false)
  })

  it('keeps a single "Bất kỳ tháng" group when course + location ONLY has flexible-month tickets', () => {
    const records: WaitlistRegistrationInput[] = [
      makeRec({ id: 1, phone: '0913000001', preferredMonth: null }),
      makeRec({ id: 2, phone: '0913000002', preferredMonth: '' }),
      makeRec({ id: 3, phone: '0913000003', preferredMonth: '   ' }),
    ]

    const result = groupWaitlistRegistrations(records, { defaultThreshold: 3 })

    expect(result.readyGroups).toHaveLength(1)
    expect(result.readyGroups[0]).toMatchObject({
      courseId: 10,
      locationId: 1,
      preferredMonth: null,
      monthLabel: ANY_MONTH_LABEL,
      memberCount: 3,
      threshold: 3,
      isReady: true,
    })
  })

  it('AC-WL-03: deduplicates identical phones inside a group (including +84 formatting) and separates different courses', () => {
    const records: WaitlistRegistrationInput[] = [
      // Same phone twice in course 10 (different formatting) -> counts as 1
      makeRec({ id: 1, courseId: 10, courseTitle: 'FPV Cơ bản', phone: '0914000001' }),
      makeRec({ id: 2, courseId: 10, courseTitle: 'FPV Cơ bản', phone: '+84 914 000 001' }),
      makeRec({ id: 3, courseId: 10, courseTitle: 'FPV Cơ bản', phone: '0914000002' }),
      // Different course 20 with same phone -> separate group, does NOT inflate course 10
      makeRec({ id: 4, courseId: 20, courseTitle: 'Flycam Pro', phone: '0914000001' }),
      makeRec({ id: 5, courseId: 20, courseTitle: 'Flycam Pro', phone: '0914000003' }),
    ]

    const result = groupWaitlistRegistrations(records, { defaultThreshold: 5 })

    expect(result.allGroups).toHaveLength(2)
    const course10 = result.allGroups.find((g) => g.courseId === 10)
    const course20 = result.allGroups.find((g) => g.courseId === 20)

    expect(course10?.memberCount).toBe(2)
    expect(course20?.memberCount).toBe(2)
  })

  it('AC-WL-05: course waitlistThreshold = 3 overrides default system threshold = 5', () => {
    const records: WaitlistRegistrationInput[] = [
      makeRec({ id: 1, phone: '0915000001', courseWaitlistThreshold: 3 }),
      makeRec({ id: 2, phone: '0915000002', courseWaitlistThreshold: 3 }),
      makeRec({ id: 3, phone: '0915000003', courseWaitlistThreshold: 3 }),
    ]

    const result = groupWaitlistRegistrations(records, { defaultThreshold: 5 })

    expect(result.readyGroups).toHaveLength(1)
    expect(result.readyGroups[0]?.threshold).toBe(3)
    expect(result.readyGroups[0]?.memberCount).toBe(3)
    expect(result.readyGroups[0]?.isReady).toBe(true)
  })

  it('excludes all non-WAITING statuses completely', () => {
    const records: WaitlistRegistrationInput[] = [
      makeRec({ id: 1, status: 'NEW', phone: '0916000001' }),
      makeRec({ id: 2, status: 'CONTACTED', phone: '0916000002' }),
      makeRec({ id: 3, status: 'HELD', phone: '0916000003' }),
      makeRec({ id: 4, status: 'PAID', phone: '0916000004' }),
      makeRec({ id: 5, status: 'COMPLETED', phone: '0916000005' }),
      makeRec({ id: 6, status: 'CANCELLED', phone: '0916000006' }),
      makeRec({ id: 7, status: 'WAITING', phone: '0916000007' }),
    ]

    const result = groupWaitlistRegistrations(records, { defaultThreshold: 5 })

    expect(result.allGroups).toHaveLength(1)
    expect(result.allGroups[0]?.memberCount).toBe(1)
    expect(result.readyGroups).toHaveLength(0)
  })

  it('groups WAITING tickets with missing preferredLocation under "Chưa chọn địa điểm" for that course', () => {
    const records: WaitlistRegistrationInput[] = [
      makeRec({
        id: 1,
        phone: '0917000001',
        locationId: null,
        locationName: null,
        preferredMonth: '2027-02',
      }),
      makeRec({
        id: 2,
        phone: '0917000002',
        locationId: null,
        locationName: null,
        preferredMonth: '2027-02',
      }),
      makeRec({
        id: 3,
        phone: '0917000003',
        locationId: null,
        locationName: null,
        preferredMonth: null, // flexible month merges into the same (course, null) bucket
      }),
      // Ticket WITH a location must NOT absorb no-location tickets
      makeRec({
        id: 4,
        phone: '0917000004',
        locationId: 1,
        locationName: 'Hà Nội',
        preferredMonth: '2027-02',
      }),
    ]

    const result = groupWaitlistRegistrations(records, { defaultThreshold: 3 })

    expect(result.readyGroups).toHaveLength(1)
    expect(result.readyGroups[0]).toMatchObject({
      courseId: 10,
      locationId: null,
      locationName: UNSPECIFIED_LOCATION_LABEL,
      preferredMonth: '2027-02',
      monthLabel: 'Tháng 02/2027',
      memberCount: 3,
      threshold: 3,
      isReady: true,
    })

    const hanoiGroup = result.allGroups.find((g) => g.locationId === 1)
    expect(hanoiGroup?.memberCount).toBe(1)
  })

  it('sorts ready groups by nearest month ascending (specific months before "Bất kỳ tháng"), then memberCount descending', () => {
    const records: WaitlistRegistrationInput[] = [
      // Group A: 2027-03, 4 members (threshold 2)
      makeRec({
        id: 1,
        courseId: 1,
        courseTitle: 'A',
        preferredMonth: '2027-03',
        phone: '0918000001',
      }),
      makeRec({
        id: 2,
        courseId: 1,
        courseTitle: 'A',
        preferredMonth: '2027-03',
        phone: '0918000002',
      }),
      makeRec({
        id: 3,
        courseId: 1,
        courseTitle: 'A',
        preferredMonth: '2027-03',
        phone: '0918000003',
      }),
      makeRec({
        id: 4,
        courseId: 1,
        courseTitle: 'A',
        preferredMonth: '2027-03',
        phone: '0918000004',
      }),
      // Group B: 2027-01, 2 members
      makeRec({
        id: 5,
        courseId: 2,
        courseTitle: 'B',
        preferredMonth: '2027-01',
        phone: '0918000005',
      }),
      makeRec({
        id: 6,
        courseId: 2,
        courseTitle: 'B',
        preferredMonth: '2027-01',
        phone: '0918000006',
      }),
      // Group C: 2027-01, 3 members (same month as B, higher memberCount -> comes before B)
      makeRec({
        id: 7,
        courseId: 3,
        courseTitle: 'C',
        preferredMonth: '2027-01',
        phone: '0918000007',
      }),
      makeRec({
        id: 8,
        courseId: 3,
        courseTitle: 'C',
        preferredMonth: '2027-01',
        phone: '0918000008',
      }),
      makeRec({
        id: 9,
        courseId: 3,
        courseTitle: 'C',
        preferredMonth: '2027-01',
        phone: '0918000009',
      }),
      // Group D: Bất kỳ tháng, 5 members -> comes AFTER all specific months
      makeRec({ id: 10, courseId: 4, courseTitle: 'D', preferredMonth: null, phone: '0918000010' }),
      makeRec({ id: 11, courseId: 4, courseTitle: 'D', preferredMonth: null, phone: '0918000011' }),
      makeRec({ id: 12, courseId: 4, courseTitle: 'D', preferredMonth: null, phone: '0918000012' }),
      makeRec({ id: 13, courseId: 4, courseTitle: 'D', preferredMonth: null, phone: '0918000013' }),
      makeRec({ id: 14, courseId: 4, courseTitle: 'D', preferredMonth: null, phone: '0918000014' }),
    ]

    const result = groupWaitlistRegistrations(records, { defaultThreshold: 2 })

    expect(result.readyGroups.map((g) => g.courseTitle)).toEqual(['C', 'B', 'A', 'D'])
  })

  it('classifies almost-ready groups (>= 60% threshold, below 100%) capped at 5 groups and emits zero phone PII', () => {
    const records: WaitlistRegistrationInput[] = []
    // Create 6 almost-ready groups (each has 3/5 = 60%) across 6 courses
    for (let c = 1; c <= 6; c += 1) {
      const month = `2027-0${c}`
      for (let p = 1; p <= 3; p += 1) {
        records.push(
          makeRec({
            id: c * 10 + p,
            courseId: c,
            courseTitle: `Khóa ${c}`,
            preferredMonth: month,
            phone: `0919000${c}${p}0`,
          }),
        )
      }
    }
    // Create 1 below-threshold group (2/5 = 40% -> excluded from almostReady)
    records.push(
      makeRec({
        id: 901,
        courseId: 99,
        courseTitle: 'Khóa Thấp',
        preferredMonth: '2027-01',
        phone: '0919999001',
      }),
      makeRec({
        id: 902,
        courseId: 99,
        courseTitle: 'Khóa Thấp',
        preferredMonth: '2027-01',
        phone: '0919999002',
      }),
    )

    const result = groupWaitlistRegistrations(records, { defaultThreshold: 5 })

    expect(result.readyGroups).toHaveLength(0)
    expect(result.almostReadyGroups).toHaveLength(5)
    expect(result.almostReadyGroups.map((g) => g.courseId)).toEqual([1, 2, 3, 4, 5])
    expect(result.almostReadyGroups.every((g) => g.isAlmostReady && !g.isReady)).toBe(true)

    // Ensure no customer phones are ever embedded in output
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('0919000')
    expect(serialized).not.toContain('0919999')
  })

  it('provides clean helper functions for threshold fallback, month formatting, and group keys', () => {
    expect(resolveWaitlistThreshold(null, undefined)).toBe(DEFAULT_WAITLIST_THRESHOLD)
    expect(resolveWaitlistThreshold(0, -1)).toBe(DEFAULT_WAITLIST_THRESHOLD)
    expect(resolveWaitlistThreshold(undefined, 7)).toBe(7)
    expect(resolveWaitlistThreshold(3, 7)).toBe(3)

    expect(normalizeWaitlistMonth('2027-01')).toBe('2027-01')
    expect(normalizeWaitlistMonth(' 2027-12 ')).toBe('2027-12')
    expect(normalizeWaitlistMonth('')).toBeNull()
    expect(normalizeWaitlistMonth(null)).toBeNull()
    expect(normalizeWaitlistMonth('2027-13')).toBeNull()

    expect(formatWaitlistMonthLabel('2027-01')).toBe('Tháng 01/2027')
    expect(formatWaitlistMonthLabel(null)).toBe('Bất kỳ tháng')

    expect(buildWaitlistGroupKey(10, 2, '2027-01')).toBe('10:2:2027-01')
    expect(buildWaitlistGroupKey(10, null, null)).toBe('10:none:any')
  })
})

describe('E6-02 — Registration list query whitelist & waitlist link builder', () => {
  it('retains only safe whitelisted non-PII params and strips phone/search/unknown params', () => {
    const parsed = parseRegistrationListSearchParams({
      status: 'WAITING',
      course: '12',
      class: '4',
      location: '3',
      month: '2027-01',
      includeAnyMonth: '1',
      page: '2',
      phone: '0912345678',
      search: '0912345678',
      email: 'khach@example.com',
      utm_source: 'fb',
    })

    expect(parsed).toEqual({
      status: 'WAITING',
      courseId: 12,
      classId: 4,
      preferredLocationId: 3,
      preferredMonth: '2027-01',
      includeAnyMonth: true,
      page: 2,
    })
  })

  it('supports location=none, month=any, rejects invalid values, and builds clean waitlist hrefs', () => {
    const parsedSpecial = parseRegistrationListSearchParams({
      status: 'WAITING',
      course: '15',
      location: 'none',
      month: 'any',
      includeAnyMonth: '1', // ignored when month is "any"
    })
    expect(parsedSpecial).toEqual({
      status: 'WAITING',
      courseId: 15,
      preferredLocationId: 'none',
      preferredMonth: 'any',
    })

    const parsedInvalid = parseRegistrationListSearchParams({
      status: 'HACKED',
      course: '-5',
      location: 'abc',
      month: '2027-99',
      page: '999',
    })
    expect(parsedInvalid).toEqual({})

    expect(
      buildWaitlistRegistrationsHref({ courseId: 7, locationId: 2, preferredMonth: '2027-01' }),
    ).toBe(
      '/admin/collections/registrations?status=WAITING&course=7&location=2&month=2027-01&includeAnyMonth=1',
    )

    expect(
      buildWaitlistRegistrationsHref({ courseId: 7, locationId: null, preferredMonth: null }),
    ).toBe('/admin/collections/registrations?status=WAITING&course=7&location=none&month=any')
  })
})
