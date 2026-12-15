import { formatFromVnd, formatVnd, isValidVnd } from '@/lib/money'

export interface CourseCardPriceDisplay {
  prefix: string | null
  amountText: string
  fullText: string
}

/**
 * UX-09 #4: Course cards always display a price line:
 * - Has upcoming/displayed classes -> "Từ X ₫"
 * - No classes + has reference price -> "Học phí tham khảo X ₫"
 * - Neither -> "Liên hệ"
 */
export function resolveCourseCardPriceDisplay(params: {
  hasDisplayedClasses: boolean
  effectivePriceVnd?: number | null
  referencePriceVnd?: number | null
  priceLabel?: string | null
}): CourseCardPriceDisplay {
  if (params.hasDisplayedClasses) {
    if (isValidVnd(params.effectivePriceVnd)) {
      const amountText = formatFromVnd(params.effectivePriceVnd)
      return { prefix: null, amountText, fullText: amountText }
    }
    const raw = params.priceLabel?.trim() ?? ''
    if (raw.startsWith('Từ ')) {
      return { prefix: null, amountText: raw, fullText: raw }
    }
  }

  const refPrice = isValidVnd(params.referencePriceVnd)
    ? params.referencePriceVnd
    : isValidVnd(params.effectivePriceVnd)
      ? params.effectivePriceVnd
      : null

  if (refPrice !== null) {
    const amountText = formatVnd(refPrice)
    return {
      prefix: 'Học phí tham khảo',
      amountText,
      fullText: `Học phí tham khảo ${amountText}`,
    }
  }

  return {
    prefix: null,
    amountText: 'Liên hệ',
    fullText: 'Liên hệ',
  }
}
