import { describe, expect, it } from 'vitest'

import { sortAdminClassesForList } from '@/domain/class'
import {
  computePeriodDelta,
  resolvePreviousStatsDateRange,
  resolveStatsDateRange,
} from '@/domain/stats'
import { buildClassListHref, parseClassListSearchParams } from '@/lib/list-query'

describe('UX-02 — Admin Dashboard KPI delta, previous period range, and classes list sorting', () => {
  describe('computePeriodDelta', () => {
    it('returns upward percentage with arrow for positive growth (integer and Vietnamese decimal)', () => {
      expect(computePeriodDelta(15, 10)).toEqual({
        direction: 'up',
        percent: 50,
        arrow: '↑',
        displayLabel: '↑ +50%',
      })

      expect(computePeriodDelta(11, 8)).toEqual({
        direction: 'up',
        percent: 37.5,
        arrow: '↑',
        displayLabel: '↑ +37,5%',
      })
    })

    it('returns downward percentage with arrow for negative change', () => {
      expect(computePeriodDelta(6, 10)).toEqual({
        direction: 'down',
        percent: -40,
        arrow: '↓',
        displayLabel: '↓ -40%',
      })

      expect(computePeriodDelta(0, 5)).toEqual({
        direction: 'down',
        percent: -100,
        arrow: '↓',
        displayLabel: '↓ -100%',
      })
    })

    it('returns 0% flat when current equals previous (> 0)', () => {
      expect(computePeriodDelta(12, 12)).toEqual({
        direction: 'flat',
        percent: 0,
        arrow: '→',
        displayLabel: '0%',
      })
    })

    it('returns em-dash "—" when previous period is 0, negative, or non-finite (divide by zero guard)', () => {
      expect(computePeriodDelta(5, 0)).toEqual({
        direction: 'na',
        percent: null,
        arrow: '',
        displayLabel: '—',
      })
      expect(computePeriodDelta(0, 0)).toEqual({
        direction: 'na',
        percent: null,
        arrow: '',
        displayLabel: '—',
      })
      expect(computePeriodDelta(10, -2)).toEqual({
        direction: 'na',
        percent: null,
        arrow: '',
        displayLabel: '—',
      })
      expect(computePeriodDelta(Number.NaN, 10)).toEqual({
        direction: 'na',
        percent: null,
        arrow: '',
        displayLabel: '—',
      })
    })
  })

  describe('resolvePreviousStatsDateRange', () => {
    it('resolves exact preceding 30-day and 7-day VN rolling ranges', () => {
      // 2026-12-09 10:00 VN
      const now = new Date('2026-12-09T03:00:00.000Z')

      const cur30 = resolveStatsDateRange({ preset: '30d' }, now)
      const prev30 = resolvePreviousStatsDateRange(cur30)
      expect(prev30.fromDateKey).toBe('2026-10-11')
      expect(prev30.toDateKey).toBe('2026-11-09')
      expect(prev30.dayCount).toBe(30)
      expect(prev30.endExclusiveUtcIso).toBe(cur30.startUtcIso)

      const cur7 = resolveStatsDateRange({ preset: '7d' }, now)
      const prev7 = resolvePreviousStatsDateRange(cur7)
      expect(prev7.fromDateKey).toBe('2026-11-26')
      expect(prev7.toDateKey).toBe('2026-12-02')
      expect(prev7.dayCount).toBe(7)
      expect(prev7.endExclusiveUtcIso).toBe(cur7.startUtcIso)
    })

    it('resolves preceding calendar month for this_month and last_month (including leap Feb)', () => {
      const janNow = new Date('2026-01-15T03:00:00.000Z')
      const curThisMonth = resolveStatsDateRange({ preset: 'this_month' }, janNow)
      const prevMonth = resolvePreviousStatsDateRange(curThisMonth)
      expect(prevMonth.fromDateKey).toBe('2025-12-01')
      expect(prevMonth.toDateKey).toBe('2025-12-31')
      expect(prevMonth.dayCount).toBe(31)
      expect(prevMonth.endExclusiveUtcIso).toBe(curThisMonth.startUtcIso)

      const marLeapNow = new Date('2024-03-10T03:00:00.000Z')
      const curMarLeap = resolveStatsDateRange({ preset: 'this_month' }, marLeapNow)
      const prevFebLeap = resolvePreviousStatsDateRange(curMarLeap)
      expect(prevFebLeap.fromDateKey).toBe('2024-02-01')
      expect(prevFebLeap.toDateKey).toBe('2024-02-29')
      expect(prevFebLeap.dayCount).toBe(29)
    })
  })

  describe('sortAdminClassesForList', () => {
    it('sorts upcoming classes nearest-first at top, ongoing next, finished below, and cancelled last', () => {
      // Anchor: 2026-12-09 10:00 VN
      const now = new Date('2026-12-09T03:00:00.000Z')

      const input = [
        {
          id: 'finished-old',
          _status: 'published' as const,
          publishStatus: 'published' as const,
          startDate: '2026-09-01T01:00:00.000Z',
          endDate: '2026-09-03T01:00:00.000Z',
        },
        {
          id: 'cancelled-future',
          _status: 'published' as const,
          publishStatus: 'cancelled' as const,
          startDate: '2027-01-05T01:00:00.000Z',
          endDate: '2027-01-07T01:00:00.000Z',
        },
        {
          id: 'upcoming-far',
          _status: 'published' as const,
          publishStatus: 'published' as const,
          startDate: '2027-02-15T01:00:00.000Z',
          endDate: '2027-02-17T01:00:00.000Z',
        },
        {
          id: 'ongoing-now',
          _status: 'published' as const,
          publishStatus: 'published' as const,
          startDate: '2026-12-08T01:00:00.000Z',
          endDate: '2026-12-11T01:00:00.000Z',
        },
        {
          id: 'finished-recent',
          _status: 'published' as const,
          publishStatus: 'published' as const,
          startDate: '2026-11-20T01:00:00.000Z',
          endDate: '2026-11-22T01:00:00.000Z',
        },
        {
          id: 'upcoming-soon',
          _status: 'draft' as const,
          publishStatus: 'draft' as const,
          startDate: '2026-12-20T01:00:00.000Z',
          endDate: '2026-12-22T01:00:00.000Z',
        },
      ]

      const sorted = sortAdminClassesForList(input, now)
      expect(sorted.map((c) => c.id)).toEqual([
        'upcoming-soon',
        'upcoming-far',
        'ongoing-now',
        'finished-recent',
        'finished-old',
        'cancelled-future',
      ])
    })
  })

  describe('parseClassListSearchParams & buildClassListHref (whitelist)', () => {
    it('parses whitelisted phase, course, location, q, page, view params and ignores unknown/invalid params', () => {
      expect(
        parseClassListSearchParams({
          phase: 'upcoming',
          course: '12',
          location: '5',
          q: '  FPV   Hà Nội  ',
          page: '2',
          view: 'full',
          utm_source: 'spam',
          limit: '9999',
          evil: '<script>',
        }),
      ).toEqual({
        phase: 'upcoming',
        courseId: 12,
        locationId: 5,
        q: 'FPV Hà Nội',
        page: 2,
        view: 'full',
      })

      expect(
        parseClassListSearchParams({
          phase: 'invalid_phase',
          course: '0',
          location: 'abc',
          q: '   ',
          page: '-3',
          view: 'raw',
        }),
      ).toEqual({
        phase: 'all',
        page: 1,
        view: 'progress',
      })

      const longQuery = 'A'.repeat(150)
      expect(parseClassListSearchParams({ q: longQuery }).q).toHaveLength(100)
    })

    it('builds clean class list URLs omitting defaults and supporting full table toggle', () => {
      expect(buildClassListHref({})).toBe('/admin/collections/classes')
      expect(buildClassListHref({ phase: 'all', page: 1, view: 'progress' })).toBe(
        '/admin/collections/classes',
      )
      expect(
        buildClassListHref({
          phase: 'finished',
          courseId: 7,
          locationId: 3,
          q: 'UAV Hạng A',
          page: 2,
        }),
      ).toBe(
        '/admin/collections/classes?phase=finished&course=7&location=3&q=UAV+H%E1%BA%A1ng+A&page=2',
      )
      expect(buildClassListHref({ view: 'full' })).toBe('/admin/collections/classes?view=full')
    })
  })

  describe('parseClassListSearchParams & buildClassListHref (whitelist)', () => {
    it('parses whitelisted phase, course, location, q, page, view params and ignores unknown/invalid params', () => {
      expect(
        parseClassListSearchParams({
          phase: 'upcoming',
          course: '12',
          location: '5',
          q: '  FPV   Hà Nội  ',
          page: '2',
          view: 'full',
          utm_source: 'spam',
          limit: '9999',
          evil: '<script>',
        }),
      ).toEqual({
        phase: 'upcoming',
        courseId: 12,
        locationId: 5,
        q: 'FPV Hà Nội',
        page: 2,
        view: 'full',
      })

      expect(
        parseClassListSearchParams({
          phase: 'invalid_phase',
          course: '0',
          location: 'abc',
          q: '   ',
          page: '-3',
          view: 'raw',
        }),
      ).toEqual({
        phase: 'all',
        page: 1,
        view: 'progress',
      })

      const longQuery = 'A'.repeat(150)
      expect(parseClassListSearchParams({ q: longQuery }).q).toHaveLength(100)
    })

    it('builds clean class list URLs omitting defaults and supporting full table toggle', () => {
      expect(buildClassListHref({})).toBe('/admin/collections/classes')
      expect(buildClassListHref({ phase: 'all', page: 1, view: 'progress' })).toBe(
        '/admin/collections/classes',
      )
      expect(
        buildClassListHref({
          phase: 'finished',
          courseId: 7,
          locationId: 3,
          q: 'UAV Hạng A',
          page: 2,
        }),
      ).toBe(
        '/admin/collections/classes?phase=finished&course=7&location=3&q=UAV+H%E1%BA%A1ng+A&page=2',
      )
      expect(buildClassListHref({ view: 'full' })).toBe('/admin/collections/classes?view=full')
    })
  })
})
