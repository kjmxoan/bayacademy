import { type DateInput, formatVnDate, toVnDateKey } from '@/lib/time'

export const GOOGLE_MAPS_EMBED_PREFIX = 'https://www.google.com/maps/embed?pb='
export const DEFAULT_FOOTER_MAP_TITLE = 'Vị trí'

export const BANK_VIETQR_WARNING_MESSAGE =
  'Chưa có tài khoản nhận chuyển khoản – mã VietQR trên phiếu đăng ký sẽ không hiển thị.'

export interface FooterCompanyInput {
  companyName?: string | null
  tagline?: string | null
  businessRegNumber?: string | null
  firstIssuedDate?: DateInput | null
  lastAmendedDate?: DateInput | null
  amendmentCount?: number | null
  issuingAuthority?: string | null
}

export interface FooterMapInput {
  mapEmbedUrl?: string | null
  mapTitle?: string | null
}

export interface FooterBusinessRegRow {
  key: 'businessRegNumber' | 'firstIssuedDate' | 'lastAmendedDate' | 'issuingAuthority'
  label: string
  value: string
}

export interface FooterBusinessRegCard {
  key: 'registration' | 'authority'
  label: string
  value: string
  detail: string | null
}

export interface FooterCompanyProps {
  companyName: string | null
  tagline: string | null
  businessRegRows: FooterBusinessRegRow[]
  businessRegCards: FooterBusinessRegCard[]
}

export interface FooterMapProps {
  title: string
  embedUrl: string
}

const INVALID_SCHEME_MESSAGE =
  'Đường dẫn bản đồ chỉ chấp nhận giao thức HTTPS bắt đầu bằng https://www.google.com/maps/embed?pb=.'

const INVALID_EMBED_URL_MESSAGE =
  'Đường dẫn bản đồ không hợp lệ. Vui lòng dán liên kết nhúng Google Maps bắt đầu bằng https://www.google.com/maps/embed?pb=.'

const INVALID_SOCIAL_SCHEME_MESSAGE =
  'Đường dẫn mạng xã hội chỉ chấp nhận giao thức http:// hoặc https://.'

const INVALID_SOCIAL_URL_MESSAGE =
  'Đường dẫn mạng xã hội không hợp lệ (ví dụ: https://facebook.com/... hoặc zalo.me/...).'

const INVALID_MOIT_URL_MESSAGE =
  'Liên kết xác nhận Bộ Công Thương phải là đường dẫn HTTPS hợp lệ (ví dụ: https://online.gov.vn/...).'

const INVALID_MESSENGER_URL_MESSAGE =
  'Liên kết Messenger chỉ chấp nhận đường dẫn HTTPS bắt đầu bằng https://m.me/... hoặc https://www.messenger.com/...'

function hasValidPublicHost(parsed: URL): boolean {
  const host = parsed.hostname
  return Boolean(
    host &&
    host.includes('.') &&
    !host.startsWith('.') &&
    !host.endsWith('.') &&
    parsed.username === '' &&
    parsed.password === '',
  )
}

/**
 * Strict server-side validator for MOIT (Bộ Công Thương) notification confirmation URLs (UI-01).
 * Optional; when provided, MUST use `https://` with a valid public hostname and zero embedded credentials.
 */
export function validateMoitNoticeUrl(value: string | null | undefined): true | string {
  if (value === null || value === undefined || value.trim() === '') {
    return true
  }

  const trimmed = value.trim()
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed) || trimmed.startsWith('//')) {
    return INVALID_MOIT_URL_MESSAGE
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return INVALID_MOIT_URL_MESSAGE
  }

  if (parsed.protocol !== 'https:' || !hasValidPublicHost(parsed)) {
    return INVALID_MOIT_URL_MESSAGE
  }

  return true
}

export function normalizeMoitNoticeUrl(value: string | null | undefined): string | null {
  if (!value || value.trim() === '') {
    return null
  }
  return validateMoitNoticeUrl(value) === true ? value.trim() : null
}

/**
 * Strict server-side validator for Facebook Messenger floating button URLs (UI-01).
 * Optional; when provided, MUST be `https://m.me/<path>` or `https://www.messenger.com/<path>`.
 */
export function validateMessengerUrl(value: string | null | undefined): true | string {
  if (value === null || value === undefined || value.trim() === '') {
    return true
  }

  const trimmed = value.trim()
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed) || trimmed.startsWith('//')) {
    return INVALID_MESSENGER_URL_MESSAGE
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return INVALID_MESSENGER_URL_MESSAGE
  }

  if (
    parsed.protocol !== 'https:' ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    return INVALID_MESSENGER_URL_MESSAGE
  }

  const host = parsed.hostname.toLowerCase()
  if (host !== 'm.me' && host !== 'www.messenger.com') {
    return INVALID_MESSENGER_URL_MESSAGE
  }

  if (
    !parsed.pathname ||
    parsed.pathname === '/' ||
    parsed.pathname.replace(/\//g, '').length === 0
  ) {
    return INVALID_MESSENGER_URL_MESSAGE
  }

  return true
}

export function normalizeMessengerUrl(value: string | null | undefined): string | null {
  if (!value || value.trim() === '') {
    return null
  }
  return validateMessengerUrl(value) === true ? value.trim() : null
}

/**
 * Formats 10-digit Vietnamese phone numbers as `0919 789 683` while preserving other hotline formats.
 */
export function formatDisplayPhone(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) {
    return null
  }
  const trimmed = rawPhone.trim()
  if (!trimmed) {
    return null
  }

  const digits = trimmed.replace(/[^\d+]/g, '')
  let normalized = digits
  if (normalized.startsWith('+84') && normalized.length === 12) {
    normalized = `0${normalized.slice(3)}`
  } else if (normalized.startsWith('84') && normalized.length === 11) {
    normalized = `0${normalized.slice(2)}`
  }

  if (/^0\d{9}$/.test(normalized)) {
    return `${normalized.slice(0, 4)} ${normalized.slice(4, 7)} ${normalized.slice(7)}`
  }

  return trimmed
}

/**
 * Strict server-side validator for Google Maps embed iframe URLs (UX-11).
 * Accepts empty values (optional field) or HTTPS URLs strictly starting with
 * `https://www.google.com/maps/embed?pb=` with a non-empty `pb` parameter.
 */
export function validateGoogleMapsEmbedUrl(value: string | null | undefined): true | string {
  if (value === null || value === undefined || value.trim() === '') {
    return true
  }

  const trimmed = value.trim()
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) {
    return INVALID_EMBED_URL_MESSAGE
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return INVALID_EMBED_URL_MESSAGE
  }

  if (parsed.protocol !== 'https:') {
    return INVALID_SCHEME_MESSAGE
  }

  if (
    parsed.hostname !== 'www.google.com' ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.pathname !== '/maps/embed'
  ) {
    return INVALID_EMBED_URL_MESSAGE
  }

  if (!trimmed.startsWith(GOOGLE_MAPS_EMBED_PREFIX)) {
    return INVALID_EMBED_URL_MESSAGE
  }

  const pbParam = parsed.searchParams.get('pb')
  if (!pbParam || pbParam.trim().length === 0) {
    return INVALID_EMBED_URL_MESSAGE
  }

  return true
}

export function normalizeGoogleMapsEmbedUrl(value: string | null | undefined): string | null {
  if (!value || value.trim() === '') {
    return null
  }
  return validateGoogleMapsEmbedUrl(value) === true ? value.trim() : null
}

/**
 * Normalizes and validates social links (`zaloUrl`, `fanpageUrl`, `youtubeUrl`, `tiktokUrl`)
 * inside SiteSettings `beforeValidate` (UX-12):
 * - Auto-prepends `https://` when protocol is omitted (e.g. `zalo.me/0900...` -> `https://zalo.me/0900...`).
 * - Strictly accepts only `http:` or `https:` URLs with a valid public hostname.
 */
export function normalizeSocialUrl(
  raw: unknown,
): { ok: true; value: string | null | undefined } | { ok: false; message: string } {
  if (raw === null) return { ok: true, value: null }
  if (raw === undefined) return { ok: true, value: undefined }
  if (typeof raw !== 'string') {
    return { ok: false, message: INVALID_SOCIAL_URL_MESSAGE }
  }

  const trimmed = raw.trim()
  if (trimmed === '') {
    return { ok: true, value: '' }
  }

  if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) {
    return { ok: false, message: INVALID_SOCIAL_URL_MESSAGE }
  }

  if (trimmed.startsWith('//')) {
    return { ok: false, message: INVALID_SOCIAL_SCHEME_MESSAGE }
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
  let candidate = trimmed

  if (hasScheme) {
    if (!/^https?:\/\//i.test(trimmed)) {
      return { ok: false, message: INVALID_SOCIAL_SCHEME_MESSAGE }
    }
  } else {
    candidate = `https://${trimmed}`
  }

  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return { ok: false, message: INVALID_SOCIAL_URL_MESSAGE }
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, message: INVALID_SOCIAL_SCHEME_MESSAGE }
  }

  const host = parsed.hostname
  if (
    !host ||
    !host.includes('.') ||
    host.startsWith('.') ||
    host.endsWith('.') ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    return { ok: false, message: INVALID_SOCIAL_URL_MESSAGE }
  }

  return { ok: true, value: candidate }
}

export function validateAmendmentCount(value: number | null | undefined): true | string {
  if (value === null || value === undefined) {
    return true
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return 'Lần thay đổi thứ phải là số nguyên lớn hơn hoặc bằng 1.'
  }
  return true
}

function safeFormatVnDate(input: DateInput | null | undefined): string | null {
  if (input === null || input === undefined) {
    return null
  }
  if (typeof input === 'string' && input.trim() === '') {
    return null
  }
  try {
    return formatVnDate(input)
  } catch {
    return null
  }
}

function safeToVnDateKey(input: DateInput | null | undefined): string | null {
  if (input === null || input === undefined) {
    return null
  }
  if (typeof input === 'string' && input.trim() === '') {
    return null
  }
  try {
    return toVnDateKey(input)
  } catch {
    return null
  }
}

/**
 * Validates `company.lastAmendedDate` in Vietnam timezone (`Asia/Ho_Chi_Minh`) (UX-12):
 * - Cannot be in the future.
 * - Cannot be earlier than `company.firstIssuedDate`.
 */
export function validateLastAmendedDate(params: {
  lastAmendedDate?: DateInput | null
  firstIssuedDate?: DateInput | null
  now?: DateInput
}): true | string {
  const { lastAmendedDate, firstIssuedDate, now = new Date() } = params
  if (
    lastAmendedDate === null ||
    lastAmendedDate === undefined ||
    (typeof lastAmendedDate === 'string' && lastAmendedDate.trim() === '')
  ) {
    return true
  }

  const amendedKey = safeToVnDateKey(lastAmendedDate)
  if (!amendedKey) {
    return 'Ngày đăng ký thay đổi gần nhất không hợp lệ.'
  }

  const todayKey = toVnDateKey(now)
  if (amendedKey > todayKey) {
    return 'Ngày đăng ký thay đổi gần nhất không được ở tương lai.'
  }

  const firstIssuedKey = safeToVnDateKey(firstIssuedDate)
  if (firstIssuedKey && amendedKey < firstIssuedKey) {
    return 'Ngày đăng ký thay đổi gần nhất không được trước ngày cấp lần đầu.'
  }

  return true
}

export function isBankVietQrIncomplete(
  bank?: {
    bankBin?: string | null
    accountNumber?: string | null
    accountName?: string | null
  } | null,
): boolean {
  if (!bank) {
    return true
  }
  return !bank.bankBin?.trim() || !bank.accountNumber?.trim() || !bank.accountName?.trim()
}

export function buildFooterBusinessRegRows(
  company?: FooterCompanyInput | null,
): FooterBusinessRegRow[] {
  if (!company) {
    return []
  }

  const rows: FooterBusinessRegRow[] = []

  const regNumber = company.businessRegNumber?.trim()
  if (regNumber) {
    rows.push({
      key: 'businessRegNumber',
      label: 'Giấy chứng nhận ĐKKD số',
      value: regNumber,
    })
  }

  const firstIssued = safeFormatVnDate(company.firstIssuedDate)
  if (firstIssued) {
    rows.push({
      key: 'firstIssuedDate',
      label: 'Cấp lần đầu ngày',
      value: firstIssued,
    })
  }

  const lastAmended = safeFormatVnDate(company.lastAmendedDate)
  if (lastAmended) {
    const count =
      typeof company.amendmentCount === 'number' &&
      Number.isInteger(company.amendmentCount) &&
      company.amendmentCount >= 1
        ? company.amendmentCount
        : null
    rows.push({
      key: 'lastAmendedDate',
      label:
        count !== null
          ? `Đăng ký thay đổi lần thứ ${count} ngày`
          : 'Đăng ký thay đổi gần nhất ngày',
      value: lastAmended,
    })
  }

  const authority = company.issuingAuthority?.trim()
  if (authority) {
    rows.push({
      key: 'issuingAuthority',
      label: 'Cơ quan cấp',
      value: authority,
    })
  }

  return rows
}

/**
 * UX-12: Merges business registration details into at most 2 uniform footer info cards:
 * 1. "Giấy chứng nhận ĐKKD" (number + "Cấp lần đầu dd/MM/yyyy · Thay đổi lần N dd/MM/yyyy")
 * 2. "Cơ quan cấp"
 * Empty cards are omitted cleanly.
 */
export function buildFooterBusinessRegCards(
  company?: FooterCompanyInput | null,
): FooterBusinessRegCard[] {
  if (!company) {
    return []
  }

  const cards: FooterBusinessRegCard[] = []

  const regNumber = company.businessRegNumber?.trim() || null
  const firstIssued = safeFormatVnDate(company.firstIssuedDate)
  const lastAmended = safeFormatVnDate(company.lastAmendedDate)
  const count =
    typeof company.amendmentCount === 'number' &&
    Number.isInteger(company.amendmentCount) &&
    company.amendmentCount >= 1
      ? company.amendmentCount
      : null

  const dateParts: string[] = []
  if (firstIssued) {
    dateParts.push(`Cấp lần đầu ${firstIssued}`)
  }
  if (lastAmended) {
    dateParts.push(
      count !== null ? `Thay đổi lần ${count} ${lastAmended}` : `Thay đổi gần nhất ${lastAmended}`,
    )
  }
  const detailLine = dateParts.length > 0 ? dateParts.join(' · ') : null

  if (regNumber || detailLine) {
    cards.push({
      key: 'registration',
      label: 'Giấy chứng nhận ĐKKD',
      value: regNumber ?? detailLine!,
      detail: regNumber ? detailLine : null,
    })
  }

  const authority = company.issuingAuthority?.trim() || null
  if (authority) {
    cards.push({
      key: 'authority',
      label: 'Cơ quan cấp',
      value: authority,
      detail: null,
    })
  }

  return cards
}

export function buildFooterCompanyProps(company?: FooterCompanyInput | null): FooterCompanyProps {
  return {
    companyName: company?.companyName?.trim() || null,
    tagline: company?.tagline?.trim() || null,
    businessRegRows: buildFooterBusinessRegRows(company),
    businessRegCards: buildFooterBusinessRegCards(company),
  }
}

export function buildFooterMapProps(map?: FooterMapInput | null): FooterMapProps | null {
  const embedUrl = normalizeGoogleMapsEmbedUrl(map?.mapEmbedUrl)
  if (!embedUrl) {
    return null
  }
  const title = map?.mapTitle?.trim() || DEFAULT_FOOTER_MAP_TITLE
  return {
    title,
    embedUrl,
  }
}
