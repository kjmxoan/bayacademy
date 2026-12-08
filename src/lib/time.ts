export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh'
export const VN_UTC_OFFSET_HOURS = 7

export type DateInput = Date | string | number

export interface VnDateParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const VN_WEEKDAYS = [
  'Chủ Nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
] as const

const vnPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: VN_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function toDate(input: DateInput): Date {
  const date = input instanceof Date ? new Date(input.getTime()) : new Date(input)
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid date input: ${String(input)}`)
  }
  return date
}

export function toUtcIso(input: DateInput): string {
  return toDate(input).toISOString()
}

export function getVnDateParts(input: DateInput): VnDateParts {
  const date = toDate(input)
  const parts = vnPartsFormatter.formatToParts(date)
  const values: Record<string, number> = {}

  for (const part of parts) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value)
    }
  }

  const rawHour = values.hour ?? 0
  return {
    year: values.year ?? 0,
    month: values.month ?? 0,
    day: values.day ?? 0,
    hour: rawHour === 24 ? 0 : rawHour,
    minute: values.minute ?? 0,
    second: values.second ?? 0,
  }
}

export function parseVnDateTime(dateStr: string, timeStr = '00:00:00'): Date {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!dateMatch) {
    throw new RangeError(`Invalid Vietnam date string (expected YYYY-MM-DD): ${dateStr}`)
  }

  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim())
  if (!timeMatch) {
    throw new RangeError(`Invalid Vietnam time string (expected HH:mm or HH:mm:ss): ${timeStr}`)
  }

  const year = Number(dateMatch[1])
  const month = Number(dateMatch[2])
  const day = Number(dateMatch[3])
  const hour = Number(timeMatch[1])
  const minute = Number(timeMatch[2])
  const second = Number(timeMatch[3] ?? '0')

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    throw new RangeError(`Out-of-range Vietnam date/time: ${dateStr} ${timeStr}`)
  }

  const utcDate = new Date(
    Date.UTC(year, month - 1, day, hour - VN_UTC_OFFSET_HOURS, minute, second),
  )
  const roundTrip = getVnDateParts(utcDate)
  if (roundTrip.year !== year || roundTrip.month !== month || roundTrip.day !== day) {
    throw new RangeError(`Non-existent Vietnam calendar date: ${dateStr}`)
  }

  return utcDate
}

export function toVnDateKey(input: DateInput): string {
  const { year, month, day } = getVnDateParts(input)
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
}

export function toVnYearMonth(input: DateInput): string {
  const { year, month } = getVnDateParts(input)
  return `${String(year).padStart(4, '0')}-${pad2(month)}`
}

export function formatVnDate(input: DateInput): string {
  const { year, month, day } = getVnDateParts(input)
  return `${pad2(day)}/${pad2(month)}/${String(year).padStart(4, '0')}`
}

export function formatVnDateTime(input: DateInput): string {
  const { year, month, day, hour, minute } = getVnDateParts(input)
  return `${pad2(hour)}:${pad2(minute)} ${pad2(day)}/${pad2(month)}/${String(year).padStart(4, '0')}`
}

export function formatVnLongDate(input: DateInput): string {
  const { year, month, day } = getVnDateParts(input)
  const weekdayIndex = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  const weekday = VN_WEEKDAYS[weekdayIndex] ?? ''
  return `${weekday}, ${pad2(day)}/${pad2(month)}/${String(year).padStart(4, '0')}`
}

export function formatVnDayMonth(input: DateInput): string {
  const { month, day } = getVnDateParts(input)
  return `${pad2(day)}/${pad2(month)}`
}

export function formatVnWeekday(input: DateInput): string {
  const { year, month, day } = getVnDateParts(input)
  const weekdayIndex = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return VN_WEEKDAYS[weekdayIndex] ?? ''
}

export function formatVnMonthYear(input: DateInput): string {
  const { year, month } = getVnDateParts(input)
  return `${pad2(month)}/${String(year).padStart(4, '0')}`
}

export function isSameVnDay(a: DateInput, b: DateInput): boolean {
  return toVnDateKey(a) === toVnDateKey(b)
}

export function isBeforeVnDay(target: DateInput, referenceNow: DateInput): boolean {
  return toVnDateKey(target) < toVnDateKey(referenceNow)
}

export function isAfterVnDay(target: DateInput, referenceNow: DateInput): boolean {
  return toVnDateKey(target) > toVnDateKey(referenceNow)
}

export function isExpired(endAt: DateInput | null | undefined, now: DateInput): boolean {
  if (endAt === null || endAt === undefined) {
    return false
  }
  return toDate(now).getTime() >= toDate(endAt).getTime()
}
