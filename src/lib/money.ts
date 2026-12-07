export function isValidVnd(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function assertValidVnd(amount: number): number {
  if (!isValidVnd(amount)) {
    throw new RangeError(
      `Invalid VND amount "${String(amount)}": amount must be a non-negative safe integer.`,
    )
  }
  return amount === 0 ? 0 : amount
}

export function formatVnd(amount: number): string {
  const valid = assertValidVnd(amount)
  const grouped = String(valid).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${grouped} ₫`
}

export function formatFromVnd(minPriceVnd: number): string {
  return `Từ ${formatVnd(minPriceVnd)}`
}

export function parseVndInput(raw: string): number {
  const cleaned = raw
    .trim()
    .replace(/\s*₫\s*$/u, '')
    .trim()
  if (!cleaned) {
    throw new RangeError('VND input cannot be empty.')
  }

  const isPlainDigits = /^\d+$/.test(cleaned)
  const isDotGrouped = /^\d{1,3}(\.\d{3})*$/.test(cleaned)
  if (!isPlainDigits && !isDotGrouped) {
    throw new RangeError(`Invalid VND formatted string: "${raw}"`)
  }

  const parsed = Number(cleaned.replace(/\./g, ''))
  return assertValidVnd(parsed)
}
