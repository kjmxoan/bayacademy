import { type DateInput, formatVnDate } from '@/lib/time'

export const GOOGLE_MAPS_EMBED_PREFIX = 'https://www.google.com/maps/embed?pb='
export const DEFAULT_FOOTER_MAP_TITLE = 'Vị trí'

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

export interface FooterCompanyProps {
  companyName: string | null
  tagline: string | null
  businessRegRows: FooterBusinessRegRow[]
}

export interface FooterMapProps {
  title: string
  embedUrl: string
}

const INVALID_SCHEME_MESSAGE =
  'Đường dẫn bản đồ chỉ chấp nhận giao thức HTTPS bắt đầu bằng https://www.google.com/maps/embed?pb=.'

const INVALID_EMBED_URL_MESSAGE =
  'Đường dẫn bản đồ không hợp lệ. Vui lòng dán liên kết nhúng Google Maps bắt đầu bằng https://www.google.com/maps/embed?pb=.'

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

export function buildFooterCompanyProps(company?: FooterCompanyInput | null): FooterCompanyProps {
  return {
    companyName: company?.companyName?.trim() || null,
    tagline: company?.tagline?.trim() || null,
    businessRegRows: buildFooterBusinessRegRows(company),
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
