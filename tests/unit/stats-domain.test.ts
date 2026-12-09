import { describe, expect, it } from 'vitest'

import {
  buildConsultantsCsv,
  buildCoursesCsv,
  buildCsvWithBom,
  buildSourcesCsv,
  computePercentage,
  formatPercentVi,
  MAX_CUSTOM_RANGE_DAYS,
  parseStatsQueryParams,
  resolveStatsDateRange,
  resolveTimeGranularity,
  UTF8_BOM,
} from '@/domain/stats'

describe('E5-12 — Stats domain pure helpers (VN timezone ranges, query whitelist, rates, CSV)', () => {
  describe('resolveStatsDateRange (VN → UTC conversions)', () => {
    it('converts today preset using exact Asia/Ho_Chi_Minh midnight boundaries', () => {
      // 2026-12-09 00:30:00 VN = 2026-12-08T17:30:00.000Z (still Dec 8 in UTC, Dec 9 in VN!)
      const now = new Date('2026-12-08T17:30:00.000Z')
      const range = resolveStatsDateRange({ preset: 'today' }, now)

      expect(range.preset).toBe('today')
      expect(range.fromDateKey).toBe('2026-12-09')
      expect(range.toDateKey).toBe('2026-12-09')
      expect(range.dayCount).toBe(1)
      expect(range.startUtcIso).toBe('2026-12-08T17:00:00.000Z')
      expect(range.endExclusiveUtcIso).toBe('2026-12-09T17:00:00.000Z')
    })

    it('handles 23:30 VN before midnight as the same VN calendar day', () => {
      // 2026-12-08 23:30:00 VN = 2026-12-08T16:30:00.000Z
      const now = new Date('2026-12-08T16:30:00.000Z')
      const range = resolveStatsDateRange({ preset: 'today' }, now)

      expect(range.fromDateKey).toBe('2026-12-08')
      expect(range.toDateKey).toBe('2026-12-08')
      expect(range.startUtcIso).toBe('2026-12-07T17:00:00.000Z')
      expect(range.endExclusiveUtcIso).toBe('2026-12-08T17:00:00.000Z')
    })

    it('computes 7d and 30d inclusive rolling ranges ending today VN', () => {
      const now = new Date('2026-12-09T03:00:00.000Z') // 2026-12-09 10:00 VN

      const r7 = resolveStatsDateRange({ preset: '7d' }, now)
      expect(r7.fromDateKey).toBe('2026-12-03')
      expect(r7.toDateKey).toBe('2026-12-09')
      expect(r7.dayCount).toBe(7)
      expect(r7.startUtcIso).toBe('2026-12-02T17:00:00.000Z')
      expect(r7.endExclusiveUtcIso).toBe('2026-12-09T17:00:00.000Z')

      const r30 = resolveStatsDateRange({ preset: '30d' }, now)
      expect(r30.fromDateKey).toBe('2026-11-10')
      expect(r30.toDateKey).toBe('2026-12-09')
      expect(r30.dayCount).toBe(30)
      expect(r30.startUtcIso).toBe('2026-11-09T17:00:00.000Z')
      expect(r30.endExclusiveUtcIso).toBe('2026-12-09T17:00:00.000Z')
    })

    it('computes this_month and last_month across month boundaries, year rollover, and leap Feb', () => {
      // 2026-01-15 10:00 VN -> last_month = Dec 2025
      const janNow = new Date('2026-01-15T03:00:00.000Z')
      const thisJan = resolveStatsDateRange({ preset: 'this_month' }, janNow)
      expect(thisJan.fromDateKey).toBe('2026-01-01')
      expect(thisJan.toDateKey).toBe('2026-01-31')
      expect(thisJan.dayCount).toBe(31)
      expect(thisJan.startUtcIso).toBe('2025-12-31T17:00:00.000Z')
      expect(thisJan.endExclusiveUtcIso).toBe('2026-01-31T17:00:00.000Z')

      const lastDec = resolveStatsDateRange({ preset: 'last_month' }, janNow)
      expect(lastDec.fromDateKey).toBe('2025-12-01')
      expect(lastDec.toDateKey).toBe('2025-12-31')
      expect(lastDec.dayCount).toBe(31)
      expect(lastDec.startUtcIso).toBe('2025-11-30T17:00:00.000Z')
      expect(lastDec.endExclusiveUtcIso).toBe('2025-12-31T17:00:00.000Z')

      // 2024-03-05 10:00 VN -> last_month = Feb 2024 (leap year = 29 days)
      const marLeap = new Date('2024-03-05T03:00:00.000Z')
      const febLeap = resolveStatsDateRange({ preset: 'last_month' }, marLeap)
      expect(febLeap.fromDateKey).toBe('2024-02-01')
      expect(febLeap.toDateKey).toBe('2024-02-29')
      expect(febLeap.dayCount).toBe(29)

      // 2026-03-05 10:00 VN -> last_month = Feb 2026 (non-leap = 28 days)
      const marNonLeap = new Date('2026-03-05T03:00:00.000Z')
      const febNonLeap = resolveStatsDateRange({ preset: 'last_month' }, marNonLeap)
      expect(febNonLeap.fromDateKey).toBe('2026-02-01')
      expect(febNonLeap.toDateKey).toBe('2026-02-28')
      expect(febNonLeap.dayCount).toBe(28)
    })

    it('accepts custom ranges up to 366 days inclusive and rejects > 366 days', () => {
      const now = new Date('2026-12-09T03:00:00.000Z')

      // Leap year 2024-01-01 .. 2024-12-31 = 366 days (allowed)
      const leapFull = resolveStatsDateRange(
        { preset: 'custom', from: '2024-01-01', to: '2024-12-31' },
        now,
      )
      expect(leapFull.preset).toBe('custom')
      expect(leapFull.dayCount).toBe(MAX_CUSTOM_RANGE_DAYS)
      expect(leapFull.fallbackApplied).toBe(false)

      // 367 days -> falls back to default 30d
      const tooLong = resolveStatsDateRange(
        { preset: 'custom', from: '2024-01-01', to: '2025-01-01' },
        now,
      )
      expect(tooLong.preset).toBe('30d')
      expect(tooLong.dayCount).toBe(30)
      expect(tooLong.fallbackApplied).toBe(true)
    })
  })

  describe('parseStatsQueryParams (strict whitelist)', () => {
    const fixedNow = new Date('2026-12-09T03:00:00.000Z')

    it('defaults to 30d and auto granularity when query is empty', () => {
      const parsed = parseStatsQueryParams({}, fixedNow)
      expect(parsed.range.preset).toBe('30d')
      expect(parsed.range.fallbackApplied).toBe(false)
      expect(parsed.requestedGroup).toBe('auto')
      expect(parsed.effectiveGranularity).toBe('day')
    })

    it('ignores unknown/tracking params and falls back to 30d on invalid preset or dates', () => {
      const badPreset = parseStatsQueryParams(
        {
          preset: 'all_time; DROP TABLE registrations;',
          utm_source: 'fb',
          group: 'hourly',
        },
        fixedNow,
      )
      expect(badPreset.range.preset).toBe('30d')
      expect(badPreset.range.fallbackApplied).toBe(true)
      expect(badPreset.requestedGroup).toBe('auto')

      const reversedCustom = parseStatsQueryParams(
        {
          preset: 'custom',
          from: '2026-12-10',
          to: '2026-12-01',
        },
        fixedNow,
      )
      expect(reversedCustom.range.preset).toBe('30d')
      expect(reversedCustom.range.fallbackApplied).toBe(true)

      const impossibleDate = parseStatsQueryParams(
        {
          preset: 'custom',
          from: '2026-02-30',
          to: '2026-03-05',
        },
        fixedNow,
      )
      expect(impossibleDate.range.preset).toBe('30d')
      expect(impossibleDate.range.fallbackApplied).toBe(true)
    })

    it('takes first value when query param is an array and preserves valid whitelisted params', () => {
      const parsed = parseStatsQueryParams(
        {
          preset: ['custom', 'today'],
          from: ['2026-10-01', '2026-01-01'],
          to: '2026-12-09',
          group: ['week', 'month'],
          fbclid: 'abc123',
        },
        fixedNow,
      )
      expect(parsed.range.preset).toBe('custom')
      expect(parsed.range.fromDateKey).toBe('2026-10-01')
      expect(parsed.range.toDateKey).toBe('2026-12-09')
      expect(parsed.range.fallbackApplied).toBe(false)
      expect(parsed.requestedGroup).toBe('week')
      expect(parsed.effectiveGranularity).toBe('week')
    })
  })

  describe('resolveTimeGranularity & computePercentage (divide-by-zero safety)', () => {
    it('auto-selects day <= 31d, week <= 120d, month > 120d', () => {
      expect(resolveTimeGranularity(1, 'auto')).toBe('day')
      expect(resolveTimeGranularity(31, 'auto')).toBe('day')
      expect(resolveTimeGranularity(32, 'auto')).toBe('week')
      expect(resolveTimeGranularity(120, 'auto')).toBe('week')
      expect(resolveTimeGranularity(121, 'auto')).toBe('month')
      expect(resolveTimeGranularity(366, 'auto')).toBe('month')
      expect(resolveTimeGranularity(7, 'month')).toBe('month')
    })

    it('handles divide-by-zero and formats Vietnamese percentages safely', () => {
      expect(computePercentage(0, 0)).toBe(0)
      expect(computePercentage(5, 0)).toBe(0)
      expect(computePercentage(5, -3)).toBe(0)
      expect(computePercentage(-1, 10)).toBe(0)
      expect(computePercentage(1, 3)).toBe(33.3)
      expect(computePercentage(2, 4)).toBe(50)
      expect(computePercentage(4, 4)).toBe(100)

      expect(formatPercentVi(0)).toBe('0%')
      expect(formatPercentVi(33.3)).toBe('33,3%')
      expect(formatPercentVi(50)).toBe('50%')
      expect(formatPercentVi(100)).toBe('100%')
    })
  })

  describe('CSV builders (UTF-8 BOM, Vietnamese encoding, formula injection safety, zero PII)', () => {
    it('prepends UTF-8 BOM, escapes quotes/commas/newlines, and neutralizes formula injection', () => {
      const csv = buildCsvWithBom(
        ['Tên khóa học', 'Số phiếu', 'Ghi chú'],
        [
          ['FPV "Cơ bản", Khóa 1', 12, 'Bình thường'],
          ['=CMD|"/C calc"!A0', 3, '+1+2'],
          ['@SUM(A1:A2)', 1, '-malicious'],
        ],
      )

      expect(csv.startsWith(UTF8_BOM)).toBe(true)
      expect(csv).toContain('"FPV ""Cơ bản"", Khóa 1",12,Bình thường')
      expect(csv).toContain(`"'=CMD|""/C calc""!A0",3,'+1+2`)
      expect(csv).toContain("'@SUM(A1:A2),1,'-malicious")
    })

    it('exports aggregated tables without any customer PII columns', () => {
      const coursesCsv = buildCoursesCsv([
        {
          courseId: 1,
          courseTitle: 'FPV Cơ Bản',
          totalCount: 10,
          paidCount: 4,
          conversionRate: 40,
          sharePercent: 100,
        },
      ])
      expect(coursesCsv.startsWith(UTF8_BOM)).toBe(true)
      expect(coursesCsv).toContain(
        'Khóa học,Số phiếu,Đã thanh toán,Tỷ lệ chuyển đổi (%),Tỷ trọng (%)',
      )
      expect(coursesCsv).toContain('FPV Cơ Bản,10,4,40,100')

      const sourcesCsv = buildSourcesCsv([
        {
          source: 'web',
          label: 'Website',
          totalCount: 6,
          paidCount: 2,
          conversionRate: 33.3,
          sharePercent: 60,
        },
      ])
      expect(sourcesCsv.startsWith(UTF8_BOM)).toBe(true)
      expect(sourcesCsv).toContain(
        'Nguồn tiếp nhận,Số phiếu,Đã thanh toán,Tỷ lệ chuyển đổi (%),Tỷ trọng (%)',
      )

      const consultantsCsv = buildConsultantsCsv([
        {
          consultantId: 2,
          consultantName: 'Nguyễn Minh',
          active: true,
          isUnassigned: false,
          assignedCount: 8,
          paidCount: 3,
          conversionRate: 37.5,
          revenueVnd: 15_000_000,
          overdueFollowUpCount: 2,
        },
      ])
      expect(consultantsCsv.startsWith(UTF8_BOM)).toBe(true)
      expect(consultantsCsv).toContain(
        'Tư vấn viên,Số phiếu được giao,Đã thanh toán,Tỷ lệ chuyển đổi (%),Doanh thu đã thu (VND),Quá hạn gọi lại hiện tại',
      )
      expect(consultantsCsv).toContain('Nguyễn Minh,8,3,37.5,15000000,2')
    })
  })
})
