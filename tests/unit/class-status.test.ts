import type { CollectionBeforeValidateHook, PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'

import {
  buildSuggestedClassName,
  CLASS_ENROLLMENT_STATUSES,
  CLASS_ERROR_CODES,
  CLASS_PROGRESS_STATUSES,
  CLASS_PUBLISH_STATUSES,
  computeClassStatus,
  computeEnrollmentStatus,
  computeProgressStatus,
  computeSeatsLeft,
  hasCourseDisplayedClasses,
  isClassAcceptingRegistration,
  isClassPubliclyListed,
  resolvePublishStatus,
  validateClassCapacity,
  validateClassDateRange,
  validateClassPriceVnd,
} from '@/domain/class'
import { createClassBeforeValidateHook } from '@/hooks/class'
import { parseVnDateTime } from '@/lib/time'

describe('E1-03 — src/domain/class (BR-CLS status decision table, VN boundaries & validation)', () => {
  it('exposes canonical status enums matching BR-CLS-01', () => {
    expect(CLASS_PUBLISH_STATUSES).toEqual(['draft', 'published', 'hidden', 'cancelled'])
    expect(CLASS_ENROLLMENT_STATUSES).toEqual(['open', 'almost_full', 'full', 'closed'])
    expect(CLASS_PROGRESS_STATUSES).toEqual(['upcoming', 'ongoing', 'finished'])
  })

  it('AC-CLS-01: returns almost_full with seatsLeft=2 when capacity=10, seatsTaken=8, almostFullSeats=2', () => {
    const result = computeClassStatus(
      {
        _status: 'published',
        startDate: parseVnDateTime('2027-04-10'),
        endDate: parseVnDateTime('2027-04-12'),
        capacity: 10,
        manuallyClosed: false,
        postponed: false,
      },
      {
        now: parseVnDateTime('2027-04-01', '10:00:00'),
        seatsTaken: 8,
        almostFullSeats: 2,
      },
    )

    expect(result.publishStatus).toBe('published')
    expect(result.progressStatus).toBe('upcoming')
    expect(result.enrollmentStatus).toBe('almost_full')
    expect(result.seatsTaken).toBe(8)
    expect(result.seatsLeft).toBe(2)
    expect(isClassAcceptingRegistration(result.enrollmentStatus)).toBe(true)
    expect(isClassPubliclyListed(result)).toBe(true)
  })

  it('AC-CLS-02: marks class closed once registrationDeadline passed at 00:00 Asia/Ho_Chi_Minh', () => {
    const classInput = {
      _status: 'published' as const,
      startDate: parseVnDateTime('2027-04-20'),
      registrationDeadline: parseVnDateTime('2027-04-15'),
      capacity: 10,
    }

    // 23:59:59 VN on the deadline day itself (16:59:59 UTC) -> still open
    const lastSecondOnDeadlineDay = computeClassStatus(classInput, {
      now: '2027-04-15T16:59:59.000Z',
      seatsTaken: 0,
      almostFullSeats: 2,
    })
    expect(lastSecondOnDeadlineDay.enrollmentStatus).toBe('open')

    // 00:00:00 VN on the day after deadline (17:00:00 UTC) -> deadline is yesterday -> closed
    const midnightAfterDeadline = computeClassStatus(classInput, {
      now: '2027-04-15T17:00:00.000Z',
      seatsTaken: 0,
      almostFullSeats: 2,
    })
    expect(midnightAfterDeadline.progressStatus).toBe('upcoming')
    expect(midnightAfterDeadline.enrollmentStatus).toBe('closed')
    expect(isClassAcceptingRegistration(midnightAfterDeadline.enrollmentStatus)).toBe(false)
  })

  describe('BR-CLS-04 — progressStatus transitions at exact 00:00 Asia/Ho_Chi_Minh', () => {
    it('transitions upcoming -> ongoing -> finished at VN midnight for multi-day classes', () => {
      const startDate = parseVnDateTime('2027-05-10')
      const endDate = parseVnDateTime('2027-05-12')

      // 2027-05-09 23:59:59 VN = 2027-05-09T16:59:59Z -> upcoming
      expect(computeProgressStatus({ startDate, endDate, now: '2027-05-09T16:59:59.000Z' })).toBe(
        'upcoming',
      )

      // 2027-05-10 00:00:00 VN = 2027-05-09T17:00:00Z -> ongoing
      expect(computeProgressStatus({ startDate, endDate, now: '2027-05-09T17:00:00.000Z' })).toBe(
        'ongoing',
      )

      // 2027-05-12 23:59:59 VN = 2027-05-12T16:59:59Z -> ongoing (inclusive of endDate)
      expect(computeProgressStatus({ startDate, endDate, now: '2027-05-12T16:59:59.000Z' })).toBe(
        'ongoing',
      )

      // 2027-05-13 00:00:00 VN = 2027-05-12T17:00:00Z -> finished
      expect(computeProgressStatus({ startDate, endDate, now: '2027-05-12T17:00:00.000Z' })).toBe(
        'finished',
      )
    })

    it('uses startDate as end of class when endDate is omitted', () => {
      const startDate = parseVnDateTime('2027-05-10')

      // Day before at 23:59:59 VN -> upcoming
      expect(computeProgressStatus({ startDate, now: '2027-05-09T16:59:59.000Z' })).toBe('upcoming')
      // Start day 00:00:00 VN -> ongoing
      expect(computeProgressStatus({ startDate, now: '2027-05-09T17:00:00.000Z' })).toBe('ongoing')
      // Start day 23:59:59 VN -> ongoing
      expect(computeProgressStatus({ startDate, now: '2027-05-10T16:59:59.000Z' })).toBe('ongoing')
      // Next day 00:00:00 VN -> finished
      expect(computeProgressStatus({ startDate, now: '2027-05-10T17:00:00.000Z' })).toBe('finished')
    })
  })

  describe('BR-CLS-01 / BR-CLS-02 / BR-CLS-03 — full enrollmentStatus decision table', () => {
    const baseClass = {
      _status: 'published' as const,
      startDate: parseVnDateTime('2027-06-20'),
      endDate: parseVnDateTime('2027-06-22'),
      registrationDeadline: parseVnDateTime('2027-06-18'),
      capacity: 10,
      manuallyClosed: false,
      postponed: false,
    }
    const beforeDeadlineNow = parseVnDateTime('2027-06-10', '09:00:00')

    it('resolves publishStatus from _status and optional explicit publishStatus', () => {
      expect(resolvePublishStatus({ _status: 'published' })).toBe('published')
      expect(resolvePublishStatus({ _status: 'draft' })).toBe('draft')
      expect(resolvePublishStatus({})).toBe('draft')
      expect(resolvePublishStatus({ _status: 'published', publishStatus: 'hidden' })).toBe('hidden')
      expect(resolvePublishStatus({ _status: 'published', publishStatus: 'cancelled' })).toBe(
        'cancelled',
      )
      expect(resolvePublishStatus({ _status: 'draft', publishStatus: 'published' })).toBe('draft')
      expect(resolvePublishStatus({ _status: 'draft', publishStatus: 'cancelled' })).toBe(
        'cancelled',
      )
    })

    it('returns closed whenever publishStatus is not published (draft, hidden, cancelled)', () => {
      for (const publishStatus of ['draft', 'hidden', 'cancelled'] as const) {
        const res = computeClassStatus(
          {
            ...baseClass,
            _status: publishStatus === 'draft' ? 'draft' : 'published',
            publishStatus,
          },
          { now: beforeDeadlineNow, seatsTaken: 0, almostFullSeats: 2 },
        )
        expect(res.publishStatus).toBe(publishStatus)
        expect(res.enrollmentStatus).toBe('closed')
        expect(isClassPubliclyListed(res)).toBe(false)
      }
    })

    it('returns closed whenever progressStatus is ongoing or finished', () => {
      const ongoing = computeClassStatus(baseClass, {
        now: parseVnDateTime('2027-06-20', '00:00:00'),
        seatsTaken: 0,
        almostFullSeats: 2,
      })
      expect(ongoing.progressStatus).toBe('ongoing')
      expect(ongoing.enrollmentStatus).toBe('closed')
      expect(isClassPubliclyListed(ongoing)).toBe(false)

      const finished = computeClassStatus(baseClass, {
        now: parseVnDateTime('2027-06-23', '00:00:00'),
        seatsTaken: 0,
        almostFullSeats: 2,
      })
      expect(finished.progressStatus).toBe('finished')
      expect(finished.enrollmentStatus).toBe('closed')
      expect(isClassPubliclyListed(finished)).toBe(false)
    })

    it('returns closed when manuallyClosed or postponed is true, taking priority over full', () => {
      const manual = computeClassStatus(
        { ...baseClass, manuallyClosed: true },
        { now: beforeDeadlineNow, seatsTaken: 10, almostFullSeats: 2 },
      )
      expect(manual.enrollmentStatus).toBe('closed')
      expect(manual.seatsLeft).toBe(0)

      const postponed = computeClassStatus(
        { ...baseClass, postponed: true },
        { now: beforeDeadlineNow, seatsTaken: 10, almostFullSeats: 2 },
      )
      expect(postponed.enrollmentStatus).toBe('closed')
      expect(postponed.postponed).toBe(true)
    })

    it('computes open, almost_full, and full accurately across seatsLeft and thresholds.almostFullSeats', () => {
      // threshold = 2, capacity = 10
      expect(
        computeClassStatus(baseClass, {
          now: beforeDeadlineNow,
          seatsTaken: 0,
          almostFullSeats: 2,
        }),
      ).toMatchObject({ enrollmentStatus: 'open', seatsLeft: 10 })

      expect(
        computeClassStatus(baseClass, {
          now: beforeDeadlineNow,
          seatsTaken: 7,
          almostFullSeats: 2,
        }),
      ).toMatchObject({ enrollmentStatus: 'open', seatsLeft: 3 })

      expect(
        computeClassStatus(baseClass, {
          now: beforeDeadlineNow,
          seatsTaken: 8,
          almostFullSeats: 2,
        }),
      ).toMatchObject({ enrollmentStatus: 'almost_full', seatsLeft: 2 })

      expect(
        computeClassStatus(baseClass, {
          now: beforeDeadlineNow,
          seatsTaken: 9,
          almostFullSeats: 2,
        }),
      ).toMatchObject({ enrollmentStatus: 'almost_full', seatsLeft: 1 })

      const full = computeClassStatus(baseClass, {
        now: beforeDeadlineNow,
        seatsTaken: 10,
        almostFullSeats: 2,
      })
      expect(full).toMatchObject({ enrollmentStatus: 'full', seatsLeft: 0 })
      expect(isClassAcceptingRegistration(full.enrollmentStatus)).toBe(false)
      expect(isClassPubliclyListed(full)).toBe(true)

      // Custom threshold = 3 shifts boundary from 2 to 3
      expect(
        computeClassStatus(baseClass, {
          now: beforeDeadlineNow,
          seatsTaken: 7,
          almostFullSeats: 3,
        }),
      ).toMatchObject({ enrollmentStatus: 'almost_full', seatsLeft: 3 })

      expect(
        computeClassStatus(baseClass, {
          now: beforeDeadlineNow,
          seatsTaken: 6,
          almostFullSeats: 3,
        }),
      ).toMatchObject({ enrollmentStatus: 'open', seatsLeft: 4 })

      // Small class where capacity <= almostFullSeats: full still wins at 0 seatsLeft
      expect(
        computeEnrollmentStatus({
          publishStatus: 'published',
          progressStatus: 'upcoming',
          manuallyClosed: false,
          postponed: false,
          registrationDeadline: null,
          now: beforeDeadlineNow,
          seatsLeft: 0,
          almostFullSeats: 2,
        }),
      ).toBe('full')

      expect(
        computeEnrollmentStatus({
          publishStatus: 'published',
          progressStatus: 'upcoming',
          manuallyClosed: false,
          postponed: false,
          registrationDeadline: null,
          now: beforeDeadlineNow,
          seatsLeft: 2,
          almostFullSeats: 2,
        }),
      ).toBe('almost_full')
    })

    it('never allows seatsLeft to go negative (BR-CLS-02)', () => {
      expect(computeSeatsLeft(10, 0)).toBe(10)
      expect(computeSeatsLeft(10, 10)).toBe(0)
      expect(computeSeatsLeft(10, 12)).toBe(0)

      const overbooked = computeClassStatus(baseClass, {
        now: beforeDeadlineNow,
        seatsTaken: 12,
        almostFullSeats: 2,
      })
      expect(overbooked.seatsLeft).toBe(0)
      expect(overbooked.enrollmentStatus).toBe('full')
    })

    it('E4-03 (BR-CLS-05 / BR-CRS-02): determines whether a course has publicly displayed classes', () => {
      // Empty list -> no displayed classes
      expect(hasCourseDisplayedClasses([], { now: beforeDeadlineNow })).toBe(false)

      // Draft, hidden, cancelled classes -> not displayed
      expect(
        hasCourseDisplayedClasses(
          [
            { ...baseClass, _status: 'draft' },
            { ...baseClass, _status: 'published', publishStatus: 'hidden' },
            { ...baseClass, _status: 'published', publishStatus: 'cancelled' },
          ],
          { now: beforeDeadlineNow },
        ),
      ).toBe(false)

      // Ongoing and finished classes -> not displayed
      expect(
        hasCourseDisplayedClasses([baseClass], {
          now: parseVnDateTime('2027-06-20', '00:00:00'),
        }),
      ).toBe(false)
      expect(
        hasCourseDisplayedClasses([baseClass], {
          now: parseVnDateTime('2027-06-25', '09:00:00'),
        }),
      ).toBe(false)

      // Exact Asia/Ho_Chi_Minh midnight boundary (2027-06-19 23:59:59 VN = 16:59:59Z -> upcoming; +1s -> ongoing)
      expect(hasCourseDisplayedClasses([baseClass], { now: '2027-06-19T16:59:59.000Z' })).toBe(true)
      expect(hasCourseDisplayedClasses([baseClass], { now: '2027-06-19T17:00:00.000Z' })).toBe(
        false,
      )

      // Open / almost_full upcoming published class -> displayed
      expect(
        hasCourseDisplayedClasses([{ ...baseClass, seatsTaken: 0 }], {
          now: beforeDeadlineNow,
          almostFullSeats: 2,
        }),
      ).toBe(true)
      expect(
        hasCourseDisplayedClasses([{ ...baseClass, seatsTaken: 8 }], {
          now: beforeDeadlineNow,
          almostFullSeats: 2,
        }),
      ).toBe(true)

      // Full upcoming published class stays publicly listed per BR-CLS-05 / AC-CLS-03
      expect(
        hasCourseDisplayedClasses([{ ...baseClass, seatsTaken: 10 }], {
          now: beforeDeadlineNow,
          almostFullSeats: 2,
        }),
      ).toBe(true)

      // Postponed upcoming published class stays publicly listed per BR-CLS-04 / BR-CLS-05
      expect(
        hasCourseDisplayedClasses([{ ...baseClass, postponed: true, seatsTaken: 0 }], {
          now: beforeDeadlineNow,
          almostFullSeats: 2,
        }),
      ).toBe(true)

      // Invalid startDate is skipped safely without throwing
      expect(
        hasCourseDisplayedClasses([{ ...baseClass, startDate: 'not-a-valid-date' }], {
          now: beforeDeadlineNow,
        }),
      ).toBe(false)

      // Mixed non-displayed + 1 valid published upcoming class -> displayed
      expect(
        hasCourseDisplayedClasses(
          [
            { ...baseClass, _status: 'draft' },
            {
              ...baseClass,
              startDate: parseVnDateTime('2027-06-01'),
              endDate: parseVnDateTime('2027-06-02'),
            },
            { ...baseClass, seatsTaken: 3 },
          ],
          { now: beforeDeadlineNow },
        ),
      ).toBe(true)
    })
  })

  describe('validation helpers & suggested class name', () => {
    it('validates endDate >= startDate using Vietnam calendar day boundaries', () => {
      expect(
        validateClassDateRange({
          startDate: parseVnDateTime('2027-07-10'),
          endDate: null,
        }),
      ).toEqual({ valid: true })

      expect(
        validateClassDateRange({
          startDate: parseVnDateTime('2027-07-10', '09:00:00'),
          endDate: parseVnDateTime('2027-07-10', '08:00:00'),
        }),
      ).toEqual({ valid: true })

      expect(
        validateClassDateRange({
          startDate: parseVnDateTime('2027-07-10'),
          endDate: parseVnDateTime('2027-07-12'),
        }),
      ).toEqual({ valid: true })

      const invalidRange = validateClassDateRange({
        startDate: parseVnDateTime('2027-07-10'),
        endDate: parseVnDateTime('2027-07-09'),
      })
      expect(invalidRange.valid).toBe(false)
      if (!invalidRange.valid) {
        expect(invalidRange.code).toBe(CLASS_ERROR_CODES.INVALID_DATE_RANGE)
      }
    })

    it('validates capacity >= 1 integer and capacity >= seatsTaken', () => {
      expect(validateClassCapacity({ capacity: 1, seatsTaken: 0 })).toEqual({ valid: true })
      expect(validateClassCapacity({ capacity: 8, seatsTaken: 8 })).toEqual({ valid: true })

      for (const badCapacity of [0, -1, -10, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
        const res = validateClassCapacity({ capacity: badCapacity, seatsTaken: 0 })
        expect(res.valid).toBe(false)
        if (!res.valid) {
          expect(res.code).toBe(CLASS_ERROR_CODES.INVALID_CAPACITY)
        }
      }

      const belowTaken = validateClassCapacity({ capacity: 5, seatsTaken: 6 })
      expect(belowTaken.valid).toBe(false)
      if (!belowTaken.valid) {
        expect(belowTaken.code).toBe(CLASS_ERROR_CODES.CAPACITY_BELOW_SEATS_TAKEN)
      }
    })

    it('validates priceVnd as non-negative integer VND', () => {
      expect(validateClassPriceVnd(0)).toEqual({ valid: true })
      expect(validateClassPriceVnd(7500000)).toEqual({ valid: true })

      for (const badPrice of [-1, -500000, 1500.5, Number.NaN]) {
        const res = validateClassPriceVnd(badPrice)
        expect(res.valid).toBe(false)
        if (!res.valid) {
          expect(res.code).toBe(CLASS_ERROR_CODES.INVALID_PRICE)
        }
      }
    })

    it('builds suggested class name "{Course} – {Location} – {MM/YYYY}" in Vietnam timezone', () => {
      // 2026-12-31T17:00:00Z = 2027-01-01 00:00:00 Asia/Ho_Chi_Minh -> 01/2027
      expect(
        buildSuggestedClassName({
          courseTitle: 'FPV Cinematic Cơ Bản',
          locationName: 'Sân bay Hòa Lạc',
          startDate: '2026-12-31T17:00:00.000Z',
        }),
      ).toBe('FPV Cinematic Cơ Bản – Sân bay Hòa Lạc – 01/2027')
    })

    it('blocks reducing capacity below held seats in createClassBeforeValidateHook when seatsTaken > 0', async () => {
      const hook = createClassBeforeValidateHook({
        getSeatsTaken: async () => 5,
      })

      type HookArgs = Parameters<CollectionBeforeValidateHook>[0]
      const baseArgs = {
        collection: { slug: 'classes' },
        context: {},
        operation: 'update',
        originalDoc: { id: 42, capacity: 10, startDate: '2027-05-10T00:00:00.000Z' },
        req: {} as PayloadRequest,
      } as unknown as HookArgs

      await expect(
        hook({
          ...baseArgs,
          data: { capacity: 4 },
        }),
      ).rejects.toThrow()

      const allowed = await hook({
        ...baseArgs,
        data: { capacity: 5, name: 'FPV K01' },
      })
      expect(allowed?.capacity).toBe(5)
    })

    it('BR-CLS-06 / E4-04: rejects direct publishStatus=cancelled when HELD/PAID tickets exist or actor is non-admin, allows with allowClassCancellation context', async () => {
      const hook = createClassBeforeValidateHook({
        getAffectedRegistrationCounts: async () => ({ heldCount: 1, paidCount: 2 }),
      })

      type HookArgs = Parameters<CollectionBeforeValidateHook>[0]
      const adminUser = { id: 1, roles: ['admin'], active: true }
      const editorUser = { id: 2, roles: ['editor'], active: true }
      const baseArgs = {
        collection: { slug: 'classes' },
        context: {},
        operation: 'update',
        originalDoc: {
          id: 42,
          capacity: 10,
          publishStatus: 'published',
          startDate: '2027-05-10T00:00:00.000Z',
        },
        req: { user: adminUser, context: {} } as unknown as PayloadRequest,
      } as unknown as HookArgs

      // Direct Admin update without confirmation context -> ValidationError listing affected counts
      let caughtMessage = ''
      try {
        await hook({
          ...baseArgs,
          data: { publishStatus: 'cancelled' },
        })
      } catch (err) {
        caughtMessage = JSON.stringify(err)
      }
      expect(caughtMessage).toContain('3')
      expect(caughtMessage).toContain('1')
      expect(caughtMessage).toContain('2')

      // Non-admin trying to cancel even with 0 affected registrations -> Forbidden
      const zeroHook = createClassBeforeValidateHook({
        getAffectedRegistrationCounts: async () => ({ heldCount: 0, paidCount: 0 }),
      })
      await expect(
        zeroHook({
          ...baseArgs,
          req: { user: editorUser, context: {}, t: (k: string) => k } as unknown as PayloadRequest,
          data: { publishStatus: 'cancelled' },
        }),
      ).rejects.toThrow()

      // Confirmed flow with req.context.allowClassCancellation = true -> allowed
      const confirmed = await hook({
        ...baseArgs,
        req: {
          user: adminUser,
          context: { allowClassCancellation: true },
        } as unknown as PayloadRequest,
        data: { publishStatus: 'cancelled', name: 'FPV K01' },
      })
      expect(confirmed?.publishStatus).toBe('cancelled')
    })
  })
})
