import { describe, expect, it } from 'vitest'

import {
  formatVnDate,
  formatVnDateTime,
  formatVnLongDate,
  getVnDateParts,
  isAfterVnDay,
  isBeforeVnDay,
  isExpired,
  isSameVnDay,
  parseVnDateTime,
  toUtcIso,
  toVnDateKey,
  toVnYearMonth,
  VN_TIMEZONE,
} from '@/lib/time'

describe('E0-06 — src/lib/time.ts (UTC storage, Asia/Ho_Chi_Minh display & boundaries)', () => {
  it('exposes Asia/Ho_Chi_Minh timezone and converts valid inputs to UTC ISO', () => {
    expect(VN_TIMEZONE).toBe('Asia/Ho_Chi_Minh')
    expect(toUtcIso('2026-12-31T17:00:00Z')).toBe('2026-12-31T17:00:00.000Z')
    expect(toUtcIso(Date.UTC(2026, 11, 31, 17, 0, 0))).toBe('2026-12-31T17:00:00.000Z')
    expect(toUtcIso(new Date('2026-12-31T23:59:00+07:00'))).toBe('2026-12-31T16:59:00.000Z')
  })

  it('handles Vietnam midnight boundary (00:00 VN = 17:00 UTC previous day)', () => {
    const beforeMidnight = new Date('2026-12-31T16:59:59.999Z') // 2026-12-31 23:59:59.999 VN
    const exactMidnight = new Date('2026-12-31T17:00:00.000Z') // 2027-01-01 00:00:00.000 VN

    expect(toVnDateKey(beforeMidnight)).toBe('2026-12-31')
    expect(toVnDateKey(exactMidnight)).toBe('2027-01-01')
    expect(toVnYearMonth(beforeMidnight)).toBe('2026-12')
    expect(toVnYearMonth(exactMidnight)).toBe('2027-01')

    expect(getVnDateParts(exactMidnight)).toEqual({
      year: 2027,
      month: 1,
      day: 1,
      hour: 0,
      minute: 0,
      second: 0,
    })

    expect(isSameVnDay(beforeMidnight, exactMidnight)).toBe(false)
    expect(isBeforeVnDay(beforeMidnight, exactMidnight)).toBe(true)
    expect(isAfterVnDay(exactMidnight, beforeMidnight)).toBe(true)
  })

  it('parses Vietnam wall-clock dates into exact UTC timestamps and rejects invalid calendar dates', () => {
    const endAt = parseVnDateTime('2026-12-31', '23:59')
    const midnightNextDay = parseVnDateTime('2027-01-01', '00:00')

    expect(toUtcIso(endAt)).toBe('2026-12-31T16:59:00.000Z')
    expect(toUtcIso(midnightNextDay)).toBe('2026-12-31T17:00:00.000Z')

    // AC-PLC-02 boundary check: expired at 01/01/2027 00:00 VN
    expect(isExpired(endAt, midnightNextDay)).toBe(true)
    expect(isExpired(endAt, parseVnDateTime('2026-12-31', '23:58:59'))).toBe(false)
    expect(isExpired(endAt, endAt)).toBe(true)
    expect(isExpired(null, midnightNextDay)).toBe(false)
    expect(isExpired(undefined, midnightNextDay)).toBe(false)

    // Leap year valid vs invalid
    expect(toVnDateKey(parseVnDateTime('2028-02-29'))).toBe('2028-02-29')
    expect(() => parseVnDateTime('2026-02-29')).toThrow(RangeError)
    expect(() => parseVnDateTime('2026-02-30')).toThrow(RangeError)
    expect(() => parseVnDateTime('2026-13-01')).toThrow(RangeError)
    expect(() => parseVnDateTime('31-12-2026')).toThrow(RangeError)
    expect(() => parseVnDateTime('2026-12-31', '25:00')).toThrow(RangeError)
  })

  it('formats Vietnamese date, datetime, and long weekday labels deterministically in Asia/Ho_Chi_Minh', () => {
    const newYearMidnightVn = '2026-12-31T17:00:00.000Z' // Friday 01/01/2027 00:00 VN
    const sundayAfternoonVn = '2026-12-06T08:30:00.000Z' // Sunday 06/12/2026 15:30 VN

    expect(formatVnDate(newYearMidnightVn)).toBe('01/01/2027')
    expect(formatVnDateTime(newYearMidnightVn)).toBe('00:00 01/01/2027')
    expect(formatVnLongDate(newYearMidnightVn)).toBe('Thứ Sáu, 01/01/2027')

    expect(formatVnDate(sundayAfternoonVn)).toBe('06/12/2026')
    expect(formatVnDateTime(sundayAfternoonVn)).toBe('15:30 06/12/2026')
    expect(formatVnLongDate(sundayAfternoonVn)).toBe('Chủ Nhật, 06/12/2026')
  })

  it('throws RangeError for invalid date inputs', () => {
    expect(() => toUtcIso('not-a-date')).toThrow(RangeError)
    expect(() => formatVnDate(Number.NaN)).toThrow(RangeError)
    expect(() => toVnDateKey(new Date('invalid'))).toThrow(RangeError)
  })
})
