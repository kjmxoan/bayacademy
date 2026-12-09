import {
  getVnDateParts,
  parseVnDateTime,
  toVnDateKey,
  toVnYearMonth,
  VN_UTC_OFFSET_HOURS,
} from '@/lib/time'

export const DEFAULT_STATS_PRESET = '30d' as const
export const MAX_CUSTOM_RANGE_DAYS = 366
export const UTF8_BOM = '\uFEFF'

const DAY_MS = 24 * 60 * 60 * 1000

export const STATS_PERIOD_PRESETS = [
  'today',
  '7d',
  '30d',
  'this_month',
  'last_month',
  'custom',
] as const

export type StatsPeriodPreset = (typeof STATS_PERIOD_PRESETS)[number]

export const STATS_PRESET_LABELS: Record<StatsPeriodPreset, string> = {
  today: 'Hôm nay',
  '7d': '7 ngày',
  '30d': '30 ngày',
  this_month: 'Tháng này',
  last_month: 'Tháng trước',
  custom: 'Tùy chọn',
}

export const STATS_GROUP_OPTIONS = ['auto', 'day', 'week', 'month'] as const
export type StatsGroupParam = (typeof STATS_GROUP_OPTIONS)[number]
export type StatsTimeGranularity = 'day' | 'week' | 'month'

export const STATS_GROUP_LABELS: Record<StatsGroupParam, string> = {
  auto: 'Tự động',
  day: 'Theo ngày',
  week: 'Theo tuần',
  month: 'Theo tháng',
}

export const STATS_GRANULARITY_LABELS: Record<StatsTimeGranularity, string> = {
  day: 'Theo ngày',
  week: 'Theo tuần',
  month: 'Theo tháng',
}

export const REGISTRATION_SOURCE_LABELS: Record<string, string> = {
  web: 'Website',
  phone: 'Gọi điện',
  zalo: 'Zalo',
  facebook: 'Facebook',
  manual: 'Nhập tay quản trị',
  walk_in: 'Tại trung tâm',
  other: 'Nguồn khác',
}

export interface StatsRangeInput {
  preset?: string | null
  from?: string | null
  to?: string | null
}

export interface ResolvedStatsDateRange {
  preset: StatsPeriodPreset
  presetLabel: string
  fromDateKey: string
  toDateKey: string
  dayCount: number
  startUtcIso: string
  endExclusiveUtcIso: string
  fallbackApplied: boolean
}

export interface ParsedStatsQuery {
  range: ResolvedStatsDateRange
  requestedGroup: StatsGroupParam
  effectiveGranularity: StatsTimeGranularity
}

export interface StatsSummaryMetrics {
  totalNew: number
  paidCount: number
  conversionRate: number
  revenueVnd: number
  paymentCount: number
}

export type PeriodDeltaDirection = 'up' | 'down' | 'flat' | 'na'

export interface PeriodDelta {
  direction: PeriodDeltaDirection
  percent: number | null
  arrow: '↑' | '↓' | '→' | ''
  displayLabel: string
}

export interface StatsSummaryDeltas {
  totalNew: PeriodDelta
  paidCount: PeriodDelta
  conversionRate: PeriodDelta
  revenueVnd: PeriodDelta
}

export interface PreviousStatsDateRange {
  fromDateKey: string
  toDateKey: string
  dayCount: number
  startUtcIso: string
  endExclusiveUtcIso: string
}

export interface StatsTimeSeriesPoint {
  bucketKey: string
  label: string
  totalCount: number
  paidCount: number
}

export interface StatsCourseRow {
  courseId: number
  courseTitle: string
  totalCount: number
  paidCount: number
  conversionRate: number
  sharePercent: number
}

export interface StatsSourceRow {
  source: string
  label: string
  totalCount: number
  paidCount: number
  conversionRate: number
  sharePercent: number
}

export type StatsFunnelStageKey = 'NEW' | 'CONTACTED' | 'HELD' | 'PAID'

export interface StatsFunnelStage {
  stage: StatsFunnelStageKey
  label: string
  count: number
  rateFromPrevious: number
  rateFromStart: number
}

export interface StatsMonthlyRevenuePoint {
  monthKey: string
  label: string
  revenueVnd: number
  paymentCount: number
}

export interface StatsConsultantRow {
  consultantId: number | null
  consultantName: string
  active: boolean
  isUnassigned: boolean
  assignedCount: number
  paidCount: number
  conversionRate: number
  revenueVnd: number
  overdueFollowUpCount: number
}

export interface AdminStatsData {
  range: ResolvedStatsDateRange
  previousRange: PreviousStatsDateRange
  requestedGroup: StatsGroupParam
  effectiveGranularity: StatsTimeGranularity
  generatedAtIso: string
  summary: StatsSummaryMetrics
  previousSummary: StatsSummaryMetrics
  deltas: StatsSummaryDeltas
  timeSeries: StatsTimeSeriesPoint[]
  byCourse: StatsCourseRow[]
  bySource: StatsSourceRow[]
  funnel: StatsFunnelStage[]
  monthlyRevenue: StatsMonthlyRevenuePoint[]
  consultants: StatsConsultantRow[]
}

const PRESET_SET = new Set<string>(STATS_PERIOD_PRESETS)
const GROUP_SET = new Set<string>(STATS_GROUP_OPTIONS)

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatDateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function startOfVnDayUtcDate(date: Date): Date {
  const { year, month, day } = getVnDateParts(date)
  return new Date(Date.UTC(year, month - 1, day, -VN_UTC_OFFSET_HOURS, 0, 0, 0))
}

function addDaysToUtcDate(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS)
}

function buildRangeResult(
  preset: StatsPeriodPreset,
  startUtc: Date,
  endExclusiveUtc: Date,
  fallbackApplied: boolean,
): ResolvedStatsDateRange {
  const fromDateKey = toVnDateKey(startUtc)
  const toDateKey = toVnDateKey(new Date(endExclusiveUtc.getTime() - DAY_MS))
  const dayCount = Math.max(
    1,
    Math.round((endExclusiveUtc.getTime() - startUtc.getTime()) / DAY_MS),
  )

  return {
    preset,
    presetLabel: STATS_PRESET_LABELS[preset],
    fromDateKey,
    toDateKey,
    dayCount,
    startUtcIso: startUtc.toISOString(),
    endExclusiveUtcIso: endExclusiveUtc.toISOString(),
    fallbackApplied,
  }
}

function resolveDefault30dRange(now: Date, fallbackApplied: boolean): ResolvedStatsDateRange {
  const todayStartUtc = startOfVnDayUtcDate(now)
  const startUtc = addDaysToUtcDate(todayStartUtc, -29)
  const endExclusiveUtc = addDaysToUtcDate(todayStartUtc, 1)
  return buildRangeResult(DEFAULT_STATS_PRESET, startUtc, endExclusiveUtc, fallbackApplied)
}

/**
 * Resolves a Vietnam timezone (`Asia/Ho_Chi_Minh`) period preset or custom range into
 * exact UTC half-open interval `[startUtcIso, endExclusiveUtcIso)`.
 * Any invalid preset, invalid date, reversed custom range, or span > 366 days falls back
 * safely to the default 30-day range (`30d`) with `fallbackApplied = true`.
 */
export function resolveStatsDateRange(
  input: StatsRangeInput,
  now: Date = new Date(),
): ResolvedStatsDateRange {
  const rawPreset = typeof input.preset === 'string' ? input.preset.trim() : ''
  if (!rawPreset) {
    return resolveDefault30dRange(now, false)
  }

  if (!PRESET_SET.has(rawPreset)) {
    return resolveDefault30dRange(now, true)
  }

  const preset = rawPreset as StatsPeriodPreset
  const todayStartUtc = startOfVnDayUtcDate(now)

  switch (preset) {
    case 'today': {
      return buildRangeResult('today', todayStartUtc, addDaysToUtcDate(todayStartUtc, 1), false)
    }
    case '7d': {
      return buildRangeResult(
        '7d',
        addDaysToUtcDate(todayStartUtc, -6),
        addDaysToUtcDate(todayStartUtc, 1),
        false,
      )
    }
    case '30d': {
      return resolveDefault30dRange(now, false)
    }
    case 'this_month': {
      const { year, month } = getVnDateParts(now)
      const firstKey = formatDateKey(year, month, 1)
      const lastDay = getDaysInMonth(year, month)
      const lastKey = formatDateKey(year, month, lastDay)
      const startUtc = parseVnDateTime(firstKey, '00:00:00')
      const endExclusiveUtc = addDaysToUtcDate(parseVnDateTime(lastKey, '00:00:00'), 1)
      return buildRangeResult('this_month', startUtc, endExclusiveUtc, false)
    }
    case 'last_month': {
      const { year, month } = getVnDateParts(now)
      const prevYear = month === 1 ? year - 1 : year
      const prevMonth = month === 1 ? 12 : month - 1
      const firstKey = formatDateKey(prevYear, prevMonth, 1)
      const lastDay = getDaysInMonth(prevYear, prevMonth)
      const lastKey = formatDateKey(prevYear, prevMonth, lastDay)
      const startUtc = parseVnDateTime(firstKey, '00:00:00')
      const endExclusiveUtc = addDaysToUtcDate(parseVnDateTime(lastKey, '00:00:00'), 1)
      return buildRangeResult('last_month', startUtc, endExclusiveUtc, false)
    }
    case 'custom': {
      const rawFrom = typeof input.from === 'string' ? input.from.trim() : ''
      const rawTo = typeof input.to === 'string' ? input.to.trim() : ''
      if (!rawFrom || !rawTo) {
        return resolveDefault30dRange(now, true)
      }
      let startUtc: Date
      let toDayStartUtc: Date
      try {
        startUtc = parseVnDateTime(rawFrom, '00:00:00')
        toDayStartUtc = parseVnDateTime(rawTo, '00:00:00')
      } catch {
        return resolveDefault30dRange(now, true)
      }
      if (startUtc.getTime() > toDayStartUtc.getTime()) {
        return resolveDefault30dRange(now, true)
      }
      const endExclusiveUtc = addDaysToUtcDate(toDayStartUtc, 1)
      const dayCount = Math.round((endExclusiveUtc.getTime() - startUtc.getTime()) / DAY_MS)
      if (dayCount < 1 || dayCount > MAX_CUSTOM_RANGE_DAYS) {
        return resolveDefault30dRange(now, true)
      }
      return buildRangeResult('custom', startUtc, endExclusiveUtc, false)
    }
  }
}

export function resolveTimeGranularity(
  dayCount: number,
  requestedGroup: StatsGroupParam,
): StatsTimeGranularity {
  if (requestedGroup === 'day' || requestedGroup === 'week' || requestedGroup === 'month') {
    return requestedGroup
  }
  if (dayCount <= 31) {
    return 'day'
  }
  if (dayCount <= 120) {
    return 'week'
  }
  return 'month'
}

function takeFirstQueryValue(raw: string | string[] | undefined): string | undefined {
  const first = Array.isArray(raw) ? raw[0] : raw
  if (typeof first !== 'string') {
    return undefined
  }
  const trimmed = first.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

/**
 * Whitelist-only query parameter parser for `/admin/thong-ke`.
 * Accepts ONLY `preset`, `from`, `to`, `group`; discards every unknown/tracking parameter.
 * Invalid values fall back cleanly to default `30d` and `auto`.
 */
export function parseStatsQueryParams(
  searchParams: Record<string, string | string[] | undefined> | undefined,
  now: Date = new Date(),
): ParsedStatsQuery {
  const safeParams = searchParams ?? {}
  const preset = takeFirstQueryValue(safeParams.preset)
  const from = takeFirstQueryValue(safeParams.from)
  const to = takeFirstQueryValue(safeParams.to)
  const rawGroup = takeFirstQueryValue(safeParams.group)

  const range = resolveStatsDateRange({ preset, from, to }, now)
  const requestedGroup: StatsGroupParam =
    rawGroup && GROUP_SET.has(rawGroup) ? (rawGroup as StatsGroupParam) : 'auto'
  const effectiveGranularity = resolveTimeGranularity(range.dayCount, requestedGroup)

  return {
    range,
    requestedGroup,
    effectiveGranularity,
  }
}

export function buildStatsQueryString(params: {
  preset: StatsPeriodPreset
  from?: string
  to?: string
  group?: StatsGroupParam
}): string {
  const qs = new URLSearchParams()
  if (params.preset !== DEFAULT_STATS_PRESET) {
    qs.set('preset', params.preset)
  }
  if (params.preset === 'custom' && params.from && params.to) {
    qs.set('preset', 'custom')
    qs.set('from', params.from)
    qs.set('to', params.to)
  }
  if (params.group && params.group !== 'auto') {
    qs.set('group', params.group)
  }
  const str = qs.toString()
  return str ? `?${str}` : ''
}

/**
 * Safe percentage calculator (returns 0 on zero/negative denominators or invalid numbers).
 */
export function computePercentage(numerator: number, denominator: number, decimals = 1): number {
  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    denominator <= 0 ||
    numerator <= 0
  ) {
    return 0
  }
  const factor = 10 ** Math.max(0, Math.trunc(decimals))
  return Math.round((numerator / denominator) * 100 * factor) / factor
}

export function formatPercentVi(percent: number): string {
  if (!Number.isFinite(percent) || percent <= 0) {
    return '0%'
  }
  const rounded = Math.round(percent * 10) / 10
  if (Number.isInteger(rounded)) {
    return `${rounded}%`
  }
  return `${rounded.toFixed(1).replace('.', ',')}%`
}

/**
 * UX-02: Computes percentage change from `previous` period to `current` period.
 * Guards against divide-by-zero, negative baselines, and non-finite inputs by returning "—".
 */
export function computePeriodDelta(current: number, previous: number): PeriodDelta {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) {
    return {
      direction: 'na',
      percent: null,
      arrow: '',
      displayLabel: '—',
    }
  }

  const rawPercent = ((current - previous) / previous) * 100
  const roundedRaw = Math.round(rawPercent * 10) / 10
  const rounded = Object.is(roundedRaw, -0) ? 0 : roundedRaw

  if (rounded === 0) {
    return {
      direction: 'flat',
      percent: 0,
      arrow: '→',
      displayLabel: '0%',
    }
  }

  const abs = Math.abs(rounded)
  const absStr = Number.isInteger(abs) ? String(abs) : abs.toFixed(1).replace('.', ',')

  if (rounded > 0) {
    return {
      direction: 'up',
      percent: rounded,
      arrow: '↑',
      displayLabel: `↑ +${absStr}%`,
    }
  }

  return {
    direction: 'down',
    percent: rounded,
    arrow: '↓',
    displayLabel: `↓ -${absStr}%`,
  }
}

/**
 * UX-02: Resolves the immediate preceding period in Asia/Ho_Chi_Minh timezone.
 * - `this_month` / `last_month` -> exact previous calendar month (handling Jan->Dec and leap Feb).
 * - `today` / `7d` / `30d` / `custom` -> equal-length span directly before `[startUtcIso, endExclusiveUtcIso)`.
 */
export function resolvePreviousStatsDateRange(
  range: ResolvedStatsDateRange,
): PreviousStatsDateRange {
  const endExclusiveUtc = new Date(range.startUtcIso)

  if (range.preset === 'this_month' || range.preset === 'last_month') {
    const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(range.fromDateKey)
    if (match) {
      const year = Number(match[1])
      const month = Number(match[2])
      const prevYear = month === 1 ? year - 1 : year
      const prevMonth = month === 1 ? 12 : month - 1
      const lastDay = getDaysInMonth(prevYear, prevMonth)
      const fromDateKey = formatDateKey(prevYear, prevMonth, 1)
      const toDateKey = formatDateKey(prevYear, prevMonth, lastDay)
      const startUtc = parseVnDateTime(fromDateKey, '00:00:00')
      return {
        fromDateKey,
        toDateKey,
        dayCount: lastDay,
        startUtcIso: startUtc.toISOString(),
        endExclusiveUtcIso: endExclusiveUtc.toISOString(),
      }
    }
  }

  const startUtc = addDaysToUtcDate(endExclusiveUtc, -range.dayCount)
  const fromDateKey = toVnDateKey(startUtc)
  const toDateKey = toVnDateKey(addDaysToUtcDate(endExclusiveUtc, -1))
  return {
    fromDateKey,
    toDateKey,
    dayCount: range.dayCount,
    startUtcIso: startUtc.toISOString(),
    endExclusiveUtcIso: endExclusiveUtc.toISOString(),
  }
}

export function formatVnDateKeyDisplay(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) {
    return dateKey
  }
  return `${match[3]}/${match[2]}/${match[1]}`
}

export function formatVnShortDateKey(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) {
    return dateKey
  }
  return `${match[3]}/${match[2]}`
}

export function formatVnMonthKeyDisplay(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey)
  if (!match) {
    return monthKey
  }
  return `${match[2]}/${match[1]}`
}

export function getRegistrationSourceLabel(source: string): string {
  return REGISTRATION_SOURCE_LABELS[source] ?? source
}

/**
 * Computes ISO Monday VN date key (`YYYY-MM-DD`) matching PostgreSQL `date_trunc('week', ...)`
 * (PostgreSQL ISO weeks always start on Monday).
 */
function getIsoWeekMondayVnDateKey(vnDateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(vnDateKey)
  if (!match) {
    return vnDateKey
  }
  const utcMidday = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0),
  )
  const dow = utcMidday.getUTCDay() // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow
  const monday = new Date(utcMidday.getTime() + diffToMonday * DAY_MS)
  return formatDateKey(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate())
}

/**
 * Generates ordered, gap-free VN calendar bucket keys for time-series charts so zero-count
 * days/weeks/months render cleanly along the time axis.
 */
export function densifyTimeSeries(
  range: ResolvedStatsDateRange,
  granularity: StatsTimeGranularity,
  countsByBucket: ReadonlyMap<string, { totalCount: number; paidCount: number }>,
): StatsTimeSeriesPoint[] {
  const startUtc = new Date(range.startUtcIso)
  const endExclusiveUtc = new Date(range.endExclusiveUtcIso)
  const points: StatsTimeSeriesPoint[] = []

  if (granularity === 'day') {
    for (let cursor = startUtc.getTime(); cursor < endExclusiveUtc.getTime(); cursor += DAY_MS) {
      const key = toVnDateKey(cursor)
      const hit = countsByBucket.get(key)
      points.push({
        bucketKey: key,
        label: formatVnShortDateKey(key),
        totalCount: hit?.totalCount ?? 0,
        paidCount: hit?.paidCount ?? 0,
      })
    }
    return points
  }

  if (granularity === 'week') {
    const seen = new Set<string>()
    for (let cursor = startUtc.getTime(); cursor < endExclusiveUtc.getTime(); cursor += DAY_MS) {
      const mondayKey = getIsoWeekMondayVnDateKey(toVnDateKey(cursor))
      if (seen.has(mondayKey)) {
        continue
      }
      seen.add(mondayKey)
      const hit = countsByBucket.get(mondayKey)
      points.push({
        bucketKey: mondayKey,
        label: `T ${formatVnShortDateKey(mondayKey)}`,
        totalCount: hit?.totalCount ?? 0,
        paidCount: hit?.paidCount ?? 0,
      })
    }
    return points
  }

  // granularity === 'month'
  const startYm = toVnYearMonth(startUtc)
  const endYm = toVnYearMonth(new Date(endExclusiveUtc.getTime() - DAY_MS))
  let [year, month] = startYm.split('-').map(Number) as [number, number]
  const [endYear, endMonth] = endYm.split('-').map(Number) as [number, number]

  while (year < endYear || (year === endYear && month <= endMonth)) {
    const key = `${String(year).padStart(4, '0')}-${pad2(month)}`
    const hit = countsByBucket.get(key)
    points.push({
      bucketKey: key,
      label: formatVnMonthKeyDisplay(key),
      totalCount: hit?.totalCount ?? 0,
      paidCount: hit?.paidCount ?? 0,
    })
    if (month === 12) {
      year += 1
      month = 1
    } else {
      month += 1
    }
  }

  return points
}

export function densifyMonthlyRevenue(
  range: ResolvedStatsDateRange,
  revenueByMonth: ReadonlyMap<string, { revenueVnd: number; paymentCount: number }>,
): StatsMonthlyRevenuePoint[] {
  const startYm = toVnYearMonth(new Date(range.startUtcIso))
  const endYm = toVnYearMonth(new Date(new Date(range.endExclusiveUtcIso).getTime() - DAY_MS))
  let [year, month] = startYm.split('-').map(Number) as [number, number]
  const [endYear, endMonth] = endYm.split('-').map(Number) as [number, number]

  const out: StatsMonthlyRevenuePoint[] = []
  while (year < endYear || (year === endYear && month <= endMonth)) {
    const key = `${String(year).padStart(4, '0')}-${pad2(month)}`
    const hit = revenueByMonth.get(key)
    out.push({
      monthKey: key,
      label: formatVnMonthKeyDisplay(key),
      revenueVnd: hit?.revenueVnd ?? 0,
      paymentCount: hit?.paymentCount ?? 0,
    })
    if (month === 12) {
      year += 1
      month = 1
    } else {
      month += 1
    }
  }
  return out
}

const PURE_SIGNED_NUMBER_REGEX = /^-\d+(\.\d+)?$/
const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/

export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return ''
  }
  let raw = typeof value === 'number' ? String(value) : value
  if (
    typeof value === 'string' &&
    FORMULA_PREFIX_REGEX.test(raw) &&
    !PURE_SIGNED_NUMBER_REGEX.test(raw)
  ) {
    raw = `'${raw}`
  }
  if (raw.includes('"') || raw.includes(',') || raw.includes('\n') || raw.includes('\r')) {
    return `"${raw.replace(/"/g, '""')}"`
  }
  return raw
}

/**
 * Builds an RFC 4180 CSV string prefixed with UTF-8 BOM (`\uFEFF`) so Microsoft Excel
 * decodes Vietnamese Unicode diacritics cleanly without garbling.
 */
export function buildCsvWithBom(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>,
): string {
  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','))
  return `${UTF8_BOM}${lines.join('\r\n')}\r\n`
}

export function buildCoursesCsv(rows: readonly StatsCourseRow[]): string {
  return buildCsvWithBom(
    ['Khóa học', 'Số phiếu', 'Đã thanh toán', 'Tỷ lệ chuyển đổi (%)', 'Tỷ trọng (%)'],
    rows.map((r) => [r.courseTitle, r.totalCount, r.paidCount, r.conversionRate, r.sharePercent]),
  )
}

export function buildSourcesCsv(rows: readonly StatsSourceRow[]): string {
  return buildCsvWithBom(
    ['Nguồn tiếp nhận', 'Số phiếu', 'Đã thanh toán', 'Tỷ lệ chuyển đổi (%)', 'Tỷ trọng (%)'],
    rows.map((r) => [r.label, r.totalCount, r.paidCount, r.conversionRate, r.sharePercent]),
  )
}

export function buildConsultantsCsv(rows: readonly StatsConsultantRow[]): string {
  return buildCsvWithBom(
    [
      'Tư vấn viên',
      'Số phiếu được giao',
      'Đã thanh toán',
      'Tỷ lệ chuyển đổi (%)',
      'Doanh thu đã thu (VND)',
      'Quá hạn gọi lại hiện tại',
    ],
    rows.map((r) => [
      r.active || r.isUnassigned ? r.consultantName : `${r.consultantName} (Đã nghỉ)`,
      r.assignedCount,
      r.paidCount,
      r.conversionRate,
      r.revenueVnd,
      r.overdueFollowUpCount,
    ]),
  )
}
