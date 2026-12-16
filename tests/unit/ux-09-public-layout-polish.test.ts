import { describe, expect, it } from 'vitest'

import { resolveCourseCardPriceDisplay } from '@/components/course/course-card-price'
import { keepVndSymbolTogether, resolvePriceDisplay } from '@/components/ui/Price'
import {
  computeContrastRatio,
  DARK_TOKENS,
  LIGHT_TOKENS,
  WCAG_AA_NORMAL_TEXT_RATIO,
} from '@/lib/design-tokens'
import { getClassStatusBadgeSpec } from '@/lib/layout-props'

describe('UX-09 — Public layout polish helpers (Price, unified badge palette, CourseCard price)', () => {
  it('replaces spaces before ₫ with non-breaking spaces so currency symbol never wraps alone', () => {
    expect(keepVndSymbolTogether('6.500.000 ₫')).toBe('6.500.000\u00A0₫')
    expect(keepVndSymbolTogether('Từ 7.500.000 ₫')).toBe('Từ 7.500.000\u00A0₫')
    expect(keepVndSymbolTogether('Học phí tham khảo 24.000.000 ₫')).toBe(
      'Học phí tham khảo 24.000.000\u00A0₫',
    )
    expect(keepVndSymbolTogether('Liên hệ')).toBe('Liên hệ')

    expect(resolvePriceDisplay({ amountVnd: 6_500_000 })).toBe('6.500.000\u00A0₫')
    expect(resolvePriceDisplay({ amountVnd: 6_500_000, from: true })).toBe('Từ 6.500.000\u00A0₫')
    expect(resolvePriceDisplay({ value: 'Từ 7.500.000 ₫' })).toBe('Từ 7.500.000\u00A0₫')
    expect(resolvePriceDisplay({ value: null, amountVnd: null })).toBe('Liên hệ')
  })

  it('formats resolvePriceDisplay with NBSP before ₫ matching /Từ [\\d.]+\\s₫/ without a regular space before ₫', () => {
    const fromAmount = resolvePriceDisplay({ amountVnd: 7_500_000, from: true })
    const fromValue = resolvePriceDisplay({ value: 'Từ 7.500.000 ₫' })

    for (const formatted of [fromAmount, fromValue]) {
      expect(formatted).toBe('Từ 7.500.000\u00A0₫')
      expect(formatted).toMatch(/Từ [\d.]+\s₫/)
      expect(formatted).not.toContain(' ₫')
    }
  })

  it('unifies ClassStatusBadge tones: open=success, almost_full=warning, full/closed=danger, postponed=orange, waitlist=info', () => {
    expect(getClassStatusBadgeSpec({ status: 'open', seatsLeft: 6 })).toEqual({
      label: 'Còn 6 chỗ',
      tone: 'success',
    })
    expect(getClassStatusBadgeSpec({ status: 'almost_full', seatsLeft: 2 })).toEqual({
      label: 'Còn 2 chỗ',
      tone: 'warning',
    })
    expect(getClassStatusBadgeSpec({ status: 'full' })).toEqual({
      label: 'Đã đủ chỗ',
      tone: 'danger',
    })
    expect(getClassStatusBadgeSpec({ status: 'closed' })).toEqual({
      label: 'Đóng đăng ký',
      tone: 'danger',
    })
    expect(getClassStatusBadgeSpec({ status: 'closed', postponed: true })).toEqual({
      label: 'Tạm hoãn',
      tone: 'orange',
    })
    expect(getClassStatusBadgeSpec({ status: 'waitlist' })).toEqual({
      label: 'Đăng ký sớm',
      tone: 'info',
    })
  })

  it('guarantees WCAG AA (>= 4.5:1) contrast for orange badge tokens in both Light and Dark themes', () => {
    const lightPostponedRatio = computeContrastRatio(
      LIGHT_TOKENS.accentText,
      LIGHT_TOKENS.accentSoft,
    )
    expect(lightPostponedRatio).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT_RATIO)

    const lightEarlyRatio = computeContrastRatio(LIGHT_TOKENS.accentText, LIGHT_TOKENS.bg)
    expect(lightEarlyRatio).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT_RATIO)

    const darkPostponedRatio = computeContrastRatio(DARK_TOKENS.accentText, DARK_TOKENS.accentSoft)
    expect(darkPostponedRatio).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT_RATIO)
  })

  it('always resolves a CourseCard price line: Từ X ₫, Học phí tham khảo X ₫, or Liên hệ', () => {
    expect(
      resolveCourseCardPriceDisplay({
        hasDisplayedClasses: true,
        effectivePriceVnd: 6_900_000,
        referencePriceVnd: 8_000_000,
      }),
    ).toEqual({
      prefix: null,
      amountText: 'Từ 6.900.000 ₫',
      fullText: 'Từ 6.900.000 ₫',
    })

    expect(
      resolveCourseCardPriceDisplay({
        hasDisplayedClasses: false,
        effectivePriceVnd: 24_000_000,
        referencePriceVnd: 24_000_000,
      }),
    ).toEqual({
      prefix: 'Học phí tham khảo',
      amountText: '24.000.000 ₫',
      fullText: 'Học phí tham khảo 24.000.000 ₫',
    })

    expect(
      resolveCourseCardPriceDisplay({
        hasDisplayedClasses: false,
        effectivePriceVnd: null,
        referencePriceVnd: null,
      }),
    ).toEqual({
      prefix: null,
      amountText: 'Liên hệ',
      fullText: 'Liên hệ',
    })
  })
})
