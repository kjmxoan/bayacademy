export interface ParsedAnimatedMetric {
  prefix: string
  target: number
  suffix: string
  useGrouping: boolean
  decimals: number
}

export function parseAnimatedMetricValue(raw: string): ParsedAnimatedMetric | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }
  // Matches optional prefix, Vietnamese/ASCII grouped or decimal number, and optional suffix (e.g. "1.200+", "350+", "98%", "Top 1")
  const match = /^([^\d]*?)(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?)(.*)$/.exec(trimmed)
  if (!match || !match[2]) {
    return null
  }

  const prefix = match[1] ?? ''
  const numericToken = match[2]
  const suffix = match[3] ?? ''

  const hasDotGrouping = /^\d{1,3}(?:\.\d{3})+$/.test(numericToken)
  const commaParts = numericToken.split(',')
  const hasCommaDecimal = !hasDotGrouping && commaParts.length === 2

  let normalizedNumberStr = numericToken
  let decimals = 0
  if (hasDotGrouping) {
    normalizedNumberStr = numericToken.replace(/\./g, '')
  } else if (hasCommaDecimal) {
    normalizedNumberStr = `${commaParts[0]}.${commaParts[1]}`
    decimals = commaParts[1]?.length ?? 0
  }

  const target = Number(normalizedNumberStr)
  if (!Number.isFinite(target) || target < 0) {
    return null
  }

  return {
    prefix,
    target,
    suffix,
    useGrouping: hasDotGrouping,
    decimals,
  }
}

export function formatAnimatedMetricValue(
  parsed: ParsedAnimatedMetric,
  currentValue: number,
): string {
  const safeValue = Number.isFinite(currentValue) ? Math.max(0, currentValue) : 0
  const formattedNumber =
    parsed.decimals > 0
      ? safeValue.toLocaleString('vi-VN', {
          minimumFractionDigits: parsed.decimals,
          maximumFractionDigits: parsed.decimals,
          useGrouping: parsed.useGrouping,
        })
      : Math.round(safeValue).toLocaleString('vi-VN', {
          useGrouping: parsed.useGrouping,
        })
  return `${parsed.prefix}${formattedNumber}${parsed.suffix}`
}
