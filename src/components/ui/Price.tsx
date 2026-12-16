import React from 'react'

import { formatFromVnd, formatVnd, isValidVnd } from '@/lib/money'

export interface PriceProps {
  /** Pre-formatted price string (e.g. "Từ 7.500.000 ₫", "6.500.000 ₫", "Liên hệ"). */
  value?: string | null
  /** Optional integer VND amount when pre-formatted `value` is omitted. */
  amountVnd?: number | null
  /** Prefixes "Từ " when formatting from `amountVnd`. */
  from?: boolean
  /** Fallback text when neither `value` nor a valid `amountVnd` is provided. */
  fallback?: string
  className?: string
  dataTestId?: string
}

/**
 * Replaces spaces directly before `₫` with a non-breaking space (`\u00A0`)
 * so the VND currency symbol never orphans onto a new line.
 */
export function keepVndSymbolTogether(raw: string): string {
  return raw.replace(/\s+₫/gu, '\u00A0₫')
}

export function resolvePriceDisplay(params: {
  value?: string | null
  amountVnd?: number | null
  from?: boolean
  fallback?: string
}): string {
  const fallback = params.fallback ?? 'Liên hệ'
  const rawValue = typeof params.value === 'string' ? params.value.trim() : ''
  if (rawValue.length > 0) {
    return keepVndSymbolTogether(rawValue)
  }
  if (isValidVnd(params.amountVnd)) {
    const formatted = params.from ? formatFromVnd(params.amountVnd) : formatVnd(params.amountVnd)
    return keepVndSymbolTogether(formatted)
  }
  return keepVndSymbolTogether(fallback)
}

/**
 * Shared public price renderer guaranteeing `₫` stays glued to digits with `whitespace-nowrap`
 * and tabular numeral alignment across cards, schedule rows, hero blocks, and modals.
 */
export function Price({
  value,
  amountVnd,
  from = false,
  fallback = 'Liên hệ',
  className = '',
  dataTestId = 'price-value',
}: PriceProps) {
  const text = resolvePriceDisplay({ value, amountVnd, from, fallback })

  // Keep short price phrases ("6.500.000 ₫", "Từ 7.500.000 ₫", "Liên hệ") completely single-line;
  // for compound notes (e.g. "Từ 3.500.000 ₫ / hồ sơ"), wrap each VND token in whitespace-nowrap.
  const isSimplePrice =
    /^(?:Từ\s+)?(?:\d{1,3}(?:\.\d{3})*|\d+)\u00A0₫$|^Liên hệ$|^Đăng ký sớm$/u.test(text)

  if (isSimplePrice) {
    return (
      <span
        data-testid={dataTestId}
        className={`whitespace-nowrap tabular-nums ${className}`.trim()}
      >
        {text}
      </span>
    )
  }

  const parts = text.split(/((?:Từ\s+)?\d[\d.]*\u00A0₫)/gu)

  return (
    <span data-testid={dataTestId} className={`tabular-nums ${className}`.trim()}>
      {parts.map((part, index) =>
        part.includes('\u00A0₫') ? (
          <span key={index} className="whitespace-nowrap">
            {part}
          </span>
        ) : (
          <React.Fragment key={index}>{part}</React.Fragment>
        ),
      )}
    </span>
  )
}
