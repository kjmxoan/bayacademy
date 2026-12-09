import { describe, expect, it } from 'vitest'

import {
  buildClassPrefillFromWaitlistGroup,
  groupWaitlistRegistrations,
  isPastWaitlistMonth,
  parseCreateClassFromWaitlistParams,
  signWaitlistOriginToken,
  verifyWaitlistOriginToken,
  type WaitlistRegistrationInput,
} from '@/domain/waitlist'
import {
  buildCreateClassFromWaitlistHref,
  buildPastMonthWaitlistHref,
  parseRegistrationListSearchParams,
} from '@/lib/list-query'
import { toVnDateKey } from '@/lib/time'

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

describe('E6-03 — Class prefill builder from waitlist group (BR-WL-03, AC-WL-04)', () => {
  it('builds prefill with course, location, and day-1 VN startDate for a specific month', () => {
    const prefill = buildClassPrefillFromWaitlistGroup({
      courseId: 7,
      locationId: 2,
      preferredMonth: '2027-01',
    })

    expect(prefill.courseId).toBe(7)
    expect(prefill.locationId).toBe(2)
    expect(prefill.originMonth).toBe('2027-01')
    expect(prefill.originMonthLabel).toBe('Tháng 01/2027')
    expect(prefill.suggestedStartDateIso).not.toBeNull()
    expect(toVnDateKey(prefill.suggestedStartDateIso!)).toBe('2027-01-01')
    // Noon VN (05:00 UTC) ensures day 1 displays as 01/01/2027 in both UTC and Asia/Ho_Chi_Minh browsers
    expect(prefill.suggestedStartDateIso).toBe('2027-01-01T05:00:00.000Z')
    expect(prefill.defaultDraftStatus).toBe('draft')
  })

  it('builds prefill without location when group has no preferredLocation', () => {
    const prefill = buildClassPrefillFromWaitlistGroup({
      courseId: 7,
      locationId: null,
      preferredMonth: '2027-02',
    })

    expect(prefill.courseId).toBe(7)
    expect(prefill.locationId).toBeNull()
    expect(prefill.originMonth).toBe('2027-02')
    expect(prefill.suggestedStartDateIso).toBe('2027-02-01T05:00:00.000Z')
  })

  it('leaves suggestedStartDateIso null when group is "Bất kỳ tháng" (with or without location)', () => {
    const withLoc = buildClassPrefillFromWaitlistGroup({
      courseId: 7,
      locationId: 2,
      preferredMonth: null,
    })
    expect(withLoc.locationId).toBe(2)
    expect(withLoc.originMonth).toBeNull()
    expect(withLoc.originMonthLabel).toBe('Bất kỳ tháng')
    expect(withLoc.suggestedStartDateIso).toBeNull()

    const withoutLoc = buildClassPrefillFromWaitlistGroup({
      courseId: 7,
      locationId: null,
      preferredMonth: '',
    })
    expect(withoutLoc.locationId).toBeNull()
    expect(withoutLoc.originMonth).toBeNull()
    expect(withoutLoc.suggestedStartDateIso).toBeNull()
  })

  it('parses & sanitizes create-class URL params strictly and ignores invalid params without throwing', () => {
    expect(
      parseCreateClassFromWaitlistParams({
        fromWaitlist: '1',
        course: '12',
        location: '3',
        month: '2027-03',
      }),
    ).toEqual({
      courseId: 12,
      locationId: 3,
      preferredMonth: '2027-03',
    })

    // Flexible month + missing location
    expect(
      parseCreateClassFromWaitlistParams({
        fromWaitlist: '1',
        course: '12',
        location: 'none',
        month: 'any',
      }),
    ).toEqual({
      courseId: 12,
      locationId: null,
      preferredMonth: null,
    })

    // Bad optional params are silently ignored rather than throwing
    expect(
      parseCreateClassFromWaitlistParams({
        fromWaitlist: '1',
        course: '12',
        location: 'abc-invalid',
        month: '2027-13',
      }),
    ).toEqual({
      courseId: 12,
      locationId: null,
      preferredMonth: null,
    })

    // Missing fromWaitlist flag or invalid course -> null
    expect(parseCreateClassFromWaitlistParams({ course: '12', location: '3' })).toBeNull()
    expect(
      parseCreateClassFromWaitlistParams({ fromWaitlist: '1', course: '-5', location: '3' }),
    ).toBeNull()
    expect(parseCreateClassFromWaitlistParams(undefined)).toBeNull()

    // Link builders
    expect(
      buildCreateClassFromWaitlistHref({ courseId: 7, locationId: 2, preferredMonth: '2027-01' }),
    ).toBe('/admin/collections/classes/create?fromWaitlist=1&course=7&location=2&month=2027-01')

    expect(
      buildCreateClassFromWaitlistHref({ courseId: 7, locationId: null, preferredMonth: null }),
    ).toBe('/admin/collections/classes/create?fromWaitlist=1&course=7&month=any')

    expect(buildPastMonthWaitlistHref()).toBe(
      '/admin/collections/registrations?status=WAITING&month=past',
    )
  })

  it('signs and verifies server-only waitlistOrigin HMAC tokens and rejects tampering, wrong binding, or expiry', () => {
    const secret = 'test-payload-secret-key-at-least-32-chars'
    const nowMs = Date.UTC(2026, 11, 9, 10, 0, 0)

    const token = signWaitlistOriginToken(
      {
        userId: 1,
        courseId: 7,
        locationId: 2,
        month: '2027-01',
        exp: nowMs + 3_600_000,
      },
      secret,
    )

    // Valid verification
    const verified = verifyWaitlistOriginToken(token, {
      secret,
      expectedUserId: 1,
      expectedCourseId: 7,
      expectedLocationId: 2,
      nowMs,
    })
    expect(verified).toEqual({
      userId: 1,
      courseId: 7,
      locationId: 2,
      month: '2027-01',
      exp: nowMs + 3_600_000,
    })

    // Tampered token rejected
    expect(
      verifyWaitlistOriginToken(`${token}x`, {
        secret,
        expectedUserId: 1,
        expectedCourseId: 7,
        expectedLocationId: 2,
        nowMs,
      }),
    ).toBeNull()

    // Wrong user rejected
    expect(
      verifyWaitlistOriginToken(token, {
        secret,
        expectedUserId: 2,
        expectedCourseId: 7,
        expectedLocationId: 2,
        nowMs,
      }),
    ).toBeNull()

    // Wrong course rejected
    expect(
      verifyWaitlistOriginToken(token, {
        secret,
        expectedUserId: 1,
        expectedCourseId: 99,
        expectedLocationId: 2,
        nowMs,
      }),
    ).toBeNull()

    // Wrong location rejected when token bound a specific location
    expect(
      verifyWaitlistOriginToken(token, {
        secret,
        expectedUserId: 1,
        expectedCourseId: 7,
        expectedLocationId: 9,
        nowMs,
      }),
    ).toBeNull()

    // Expired token rejected
    expect(
      verifyWaitlistOriginToken(token, {
        secret,
        expectedUserId: 1,
        expectedCourseId: 7,
        expectedLocationId: 2,
        nowMs: nowMs + 3_600_001,
      }),
    ).toBeNull()

    // Unspecified-location token (locationId: null) accepts any real location chosen on the class form
    const noLocToken = signWaitlistOriginToken(
      {
        userId: 1,
        courseId: 7,
        locationId: null,
        month: null,
        exp: nowMs + 3_600_000,
      },
      secret,
    )
    expect(
      verifyWaitlistOriginToken(noLocToken, {
        secret,
        expectedUserId: 1,
        expectedCourseId: 7,
        expectedLocationId: 5,
        nowMs,
      }),
    ).toMatchObject({ courseId: 7, locationId: null, month: null })
  })
})

describe('E6-03 #6 — Past-month filtering on Vietnam timezone end-of-month boundaries', () => {
  it('evaluates exact VN month boundary between 23:59:59 VN Dec 31 and 00:00:00 VN Jan 01', () => {
    // 2026-12-31 23:59:59 VN === 2026-12-31T16:59:59.000Z
    const beforeMidnightVn = new Date('2026-12-31T16:59:59.000Z')
    expect(isPastWaitlistMonth('2026-11', beforeMidnightVn)).toBe(true)
    expect(isPastWaitlistMonth('2026-12', beforeMidnightVn)).toBe(false)
    expect(isPastWaitlistMonth('2027-01', beforeMidnightVn)).toBe(false)
    expect(isPastWaitlistMonth(null, beforeMidnightVn)).toBe(false)

    // 2027-01-01 00:00:00 VN === 2026-12-31T17:00:00.000Z (1 second later!)
    const atMidnightVn = new Date('2026-12-31T17:00:00.000Z')
    expect(isPastWaitlistMonth('2026-12', atMidnightVn)).toBe(true)
    expect(isPastWaitlistMonth('2027-01', atMidnightVn)).toBe(false)
    expect(isPastWaitlistMonth(null, atMidnightVn)).toBe(false)
  })

  it('excludes past-month groups from readyGroups & almostReadyGroups, counts them in pastMonthCount, and preserves "Bất kỳ tháng" tickets', () => {
    const nowAtJan1Vn = new Date('2026-12-31T17:00:00.000Z') // 2027-01-01 00:00:00 VN

    const records: WaitlistRegistrationInput[] = [
      // 5 tickets in 2026-12 (PAST as of 2027-01-01 00:00 VN!) -> MUST NOT be in readyGroups or almostReadyGroups
      makeRec({ id: 1, phone: '0911000001', preferredMonth: '2026-12' }),
      makeRec({ id: 2, phone: '0911000002', preferredMonth: '2026-12' }),
      makeRec({ id: 3, phone: '0911000003', preferredMonth: '2026-12' }),
      makeRec({ id: 4, phone: '0911000004', preferredMonth: '2026-12' }),
      makeRec({ id: 5, phone: '0911000005', preferredMonth: '2026-12' }),
      // 3 tickets in 2026-11 (PAST, would have been 60% almostReady) -> MUST NOT be in almostReadyGroups
      makeRec({
        id: 6,
        courseId: 20,
        courseTitle: 'Flycam',
        phone: '0912000001',
        preferredMonth: '2026-11',
      }),
      makeRec({
        id: 7,
        courseId: 20,
        courseTitle: 'Flycam',
        phone: '0912000002',
        preferredMonth: '2026-11',
      }),
      makeRec({
        id: 8,
        courseId: 20,
        courseTitle: 'Flycam',
        phone: '0912000003',
        preferredMonth: '2026-11',
      }),
      // 3 flexible-month tickets in same course 10 + location 1 -> since 2026-12 was past, these form a "Bất kỳ tháng" group (3/5 = 60% almostReady!)
      makeRec({ id: 9, phone: '0913000001', preferredMonth: null }),
      makeRec({ id: 10, phone: '0913000002', preferredMonth: null }),
      makeRec({ id: 11, phone: '0913000003', preferredMonth: null }),
    ]

    const result = groupWaitlistRegistrations(records, {
      defaultThreshold: 5,
      now: nowAtJan1Vn,
    })

    expect(result.readyGroups).toHaveLength(0)
    expect(result.pastMonthCount).toBe(8)
    expect(result.almostReadyGroups).toHaveLength(1)
    expect(result.almostReadyGroups[0]).toMatchObject({
      courseId: 10,
      preferredMonth: null,
      monthLabel: 'Bất kỳ tháng',
      memberCount: 3,
      threshold: 5,
    })
  })

  it('whitelists month=past in parseRegistrationListSearchParams', () => {
    expect(
      parseRegistrationListSearchParams({
        status: 'WAITING',
        month: 'past',
        includeAnyMonth: '1', // ignored when month is "past"
      }),
    ).toEqual({
      status: 'WAITING',
      preferredMonth: 'past',
    })
  })
})
