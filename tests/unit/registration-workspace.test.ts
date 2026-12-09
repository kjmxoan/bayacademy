import { describe, expect, it } from 'vitest'

import {
  buildRegistrationZaloMessage,
  buildZaloContactUrl,
  computeRegistrationRemainingSummary,
  parseRegistrationSearchQuery,
} from '@/lib/registration-workspace'

describe('E5-08 — Registration workspace search normalization, Zalo message builder & remaining VND helper', () => {
  it('normalizes Vietnamese phone numbers across formats before searching (spaces, dashes, dots, +84, 84)', () => {
    expect(parseRegistrationSearchQuery('   ')).toEqual({ kind: 'empty' })
    expect(parseRegistrationSearchQuery('0912 345 678')).toEqual({
      kind: 'phone_exact',
      normalizedPhone: '0912345678',
    })
    expect(parseRegistrationSearchQuery('+84912345678')).toEqual({
      kind: 'phone_exact',
      normalizedPhone: '0912345678',
    })
    expect(parseRegistrationSearchQuery('+84 912-345.678')).toEqual({
      kind: 'phone_exact',
      normalizedPhone: '0912345678',
    })
    expect(parseRegistrationSearchQuery('84912345678')).toEqual({
      kind: 'phone_exact',
      normalizedPhone: '0912345678',
    })

    // Partial phone fragments normalize +84/84 prefix and strip separators
    expect(parseRegistrationSearchQuery('+84 912 345')).toEqual({
      kind: 'phone_partial',
      digits: '0912345',
    })
    expect(parseRegistrationSearchQuery('0912 345')).toEqual({
      kind: 'phone_partial',
      digits: '0912345',
    })
  })

  it('recognizes BAY registration codes case-insensitively and handles generic queries', () => {
    expect(parseRegistrationSearchQuery('bay-2612-a2b3')).toEqual({
      kind: 'code',
      codeQuery: 'BAY-2612-A2B3',
    })
    expect(parseRegistrationSearchQuery('  BAY-2612  ')).toEqual({
      kind: 'code',
      codeQuery: 'BAY-2612',
    })
    expect(parseRegistrationSearchQuery('Nguyễn Văn An')).toEqual({
      kind: 'general',
      query: 'Nguyễn Văn An',
      codeQuery: 'NGUYỄN VĂN AN',
    })
  })

  it('builds complete Vietnamese Zalo transfer message with course, class, start date, amount, bank details, and code (zero PII)', () => {
    const msg = buildRegistrationZaloMessage({
      code: 'BAY-2612-A2B3',
      courseTitle: 'Khóa FPV Cinematic Chuyên Sâu',
      className: 'FPV K08 Hà Nội',
      classStartDateLabel: '20/02/2027',
      amountVnd: 2_500_000,
      bankName: 'Vietcombank',
      accountNumber: '0123456789',
      accountName: 'CONG TY BAY ACADEMY',
    })

    expect(msg).toContain('Khóa FPV Cinematic Chuyên Sâu')
    expect(msg).toContain('FPV K08 Hà Nội')
    expect(msg).toContain('20/02/2027')
    expect(msg).toContain('2.500.000 ₫')
    expect(msg).toContain('Vietcombank')
    expect(msg).toContain('0123456789')
    expect(msg).toContain('CONG TY BAY ACADEMY')
    expect(msg).toContain('BAY-2612-A2B3')

    // When bank is unconfigured and class not assigned yet, still builds clean message with course & code
    const waitlistMsg = buildRegistrationZaloMessage({
      code: 'BAY-2612-W1X2',
      courseTitle: 'Khóa Flycam Cơ Bản',
      amountVnd: null,
    })
    expect(waitlistMsg).toContain('Khóa Flycam Cơ Bản')
    expect(waitlistMsg).toContain('BAY-2612-W1X2')
    expect(waitlistMsg).not.toContain('Số tài khoản:')
  })

  it('builds safe zalo.me links from phone numbers or full Zalo URLs', () => {
    expect(buildZaloContactUrl('0912 345 678')).toBe('https://zalo.me/0912345678')
    expect(buildZaloContactUrl('+84912345678')).toBe('https://zalo.me/0912345678')
    expect(buildZaloContactUrl('https://zalo.me/0912345678')).toBe('https://zalo.me/0912345678')
    expect(buildZaloContactUrl('http://zalo.me/bayacademy')).toBe('https://zalo.me/bayacademy')
    expect(buildZaloContactUrl('javascript:alert(1)')).toBeNull()
    expect(buildZaloContactUrl('')).toBeNull()
  })

  it('computes remaining VND accurately for HELD, PAID, and pre-hold statuses', () => {
    expect(
      computeRegistrationRemainingSummary({
        status: 'HELD',
        amountDueVnd: 7_500_000,
        totalRecordedPaidVnd: 5_000_000,
      }),
    ).toEqual({
      amountDueVnd: 7_500_000,
      totalPaidVnd: 5_000_000,
      remainingVnd: 2_500_000,
    })

    expect(
      computeRegistrationRemainingSummary({
        status: 'PAID',
        amountDueVnd: 7_500_000,
        totalRecordedPaidVnd: 7_500_000,
      }),
    ).toEqual({
      amountDueVnd: 7_500_000,
      totalPaidVnd: 7_500_000,
      remainingVnd: 0,
    })

    expect(
      computeRegistrationRemainingSummary({
        status: 'NEW',
        amountDueVnd: null,
        classPriceVnd: 7_500_000,
        totalRecordedPaidVnd: 0,
      }),
    ).toBeNull()
  })
})
