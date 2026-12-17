import { tryNormalizePhone } from '@/lib/phone'

export const ANONYMIZED_FULL_NAME = 'Đã ẩn danh'
export const ANONYMIZED_PHONE_PREFIX = 'anon_'
export const REDACTED_ACTIVITY_NOTE = '[đã xóa]'
export const PRIVACY_UTF8_BOM = '\uFEFF'

export const MIN_PRIVACY_REASON_LENGTH = 5
export const MAX_PRIVACY_REASON_LENGTH = 1000

export const PRIVACY_AUDIT_ACTIONS = [
  'lookup',
  'export_json',
  'export_csv',
  'anonymize',
  'delete',
] as const

export type PrivacyAuditAction = (typeof PRIVACY_AUDIT_ACTIONS)[number]

export const PRIVACY_AUDIT_ACTION_OPTIONS: ReadonlyArray<{
  label: string
  value: PrivacyAuditAction
}> = [
  { label: 'Tra cứu dữ liệu theo SĐT', value: 'lookup' },
  { label: 'Xuất dữ liệu (JSON)', value: 'export_json' },
  { label: 'Xuất dữ liệu (CSV)', value: 'export_csv' },
  { label: 'Ẩn danh dữ liệu cá nhân', value: 'anonymize' },
  { label: 'Xóa vĩnh viễn dữ liệu', value: 'delete' },
]

export const PRIVACY_AUDIT_ACTION_LABELS: Record<PrivacyAuditAction, string> = {
  lookup: 'Tra cứu dữ liệu',
  export_json: 'Xuất JSON',
  export_csv: 'Xuất CSV',
  anonymize: 'Ẩn danh dữ liệu',
  delete: 'Xóa vĩnh viễn',
}

export type PrivacyExecutionMode = 'anonymize' | 'delete'

const MASKED_AUDIT_PHONE_PATTERN = /^\d{2}xx xxx \d{3}$/
const ANONYMIZED_PHONE_HASH_PATTERN = /^anon_[0-9a-f]{32}$/

/**
 * Formats a Vietnamese mobile phone into audit-safe masked display: `09xx xxx 123`.
 * Never returns middle digits.
 */
export function formatMaskedPhoneForAudit(raw: string): string {
  const normalized = tryNormalizePhone(raw)
  if (!normalized) {
    return '***'
  }
  return `${normalized.slice(0, 2)}xx xxx ${normalized.slice(-3)}`
}

export function isMaskedAuditPhone(value: string): boolean {
  return MASKED_AUDIT_PHONE_PATTERN.test(value.trim())
}

export function isAnonymizedPhoneHash(value: string): boolean {
  return ANONYMIZED_PHONE_HASH_PATTERN.test(value.trim())
}

const EMBEDDED_VN_PHONE_PATTERN = /(?:\+?84|0084|0)[\s.-]*(?:3|5|7|8|9)(?:[\s.-]*\d){8}/g

/**
 * Masks any Vietnamese mobile phone numbers embedded inside free text (e.g. audit reasons)
 * so full customer phone numbers are never stored in audit logs.
 */
export function redactPhonesInText(text: string): string {
  return text.replace(EMBEDDED_VN_PHONE_PATTERN, (match) => {
    const normalized = tryNormalizePhone(match)
    return normalized ? formatMaskedPhoneForAudit(normalized) : '[SĐT đã che]'
  })
}

export interface PrivacyActionEligibility {
  hasData: boolean
  defaultMode: PrivacyExecutionMode
  canHardDelete: boolean
  deleteBlockReason: string | null
}

/**
 * BR-PRV-02 / E7-03:
 * - Default mode is always `anonymize` (keeps registrations, statuses, payments, and stats intact).
 * - Hard `delete` is allowed ONLY when there are zero payment records associated with the phone.
 *   If any payment record exists, hard deletion is strictly blocked for accounting compliance.
 */
export function evaluatePrivacyActionEligibility(counts: {
  registrationCount: number
  paymentCount: number
  studentStoryCount: number
  contactRequestCount?: number
}): PrivacyActionEligibility {
  const hasData =
    counts.registrationCount > 0 ||
    counts.studentStoryCount > 0 ||
    (counts.contactRequestCount ?? 0) > 0
  if (!hasData) {
    return {
      hasData: false,
      defaultMode: 'anonymize',
      canHardDelete: false,
      deleteBlockReason: 'Không có dữ liệu liên quan để xử lý.',
    }
  }

  if (counts.paymentCount > 0) {
    return {
      hasData: true,
      defaultMode: 'anonymize',
      canHardDelete: false,
      deleteBlockReason: `Không thể xóa hẳn vì số điện thoại này có ${counts.paymentCount} khoản thu học phí đã ghi nhận (chứng từ kế toán bắt buộc lưu trữ). Vui lòng dùng chế độ Ẩn danh để xóa thông tin cá nhân mà vẫn bảo toàn báo cáo doanh thu và sĩ số.`,
    }
  }

  return {
    hasData: true,
    defaultMode: 'anonymize',
    canHardDelete: true,
    deleteBlockReason: null,
  }
}

export type ConfirmationValidationResult =
  | { valid: true; reason: string }
  | { valid: false; message: string; field: 'confirmLast4' | 'reason' }

/**
 * 2-step confirmation check for destructive privacy actions (anonymize / delete):
 * - Admin must re-type the exact last 4 digits of the normalized phone number.
 * - Admin must provide a mandatory reason (>= 5 characters).
 */
export function validateConfirmationInput(params: {
  normalizedPhone: string
  confirmLast4: string
  reason: string
}): ConfirmationValidationResult {
  const expectedLast4 = params.normalizedPhone.slice(-4)
  const providedLast4 = params.confirmLast4.trim().replace(/\s+/g, '')
  if (providedLast4 !== expectedLast4) {
    return {
      valid: false,
      field: 'confirmLast4',
      message: '4 số cuối của số điện thoại xác nhận chưa chính xác.',
    }
  }

  const trimmedReason = params.reason.trim()
  if (trimmedReason.length < MIN_PRIVACY_REASON_LENGTH) {
    return {
      valid: false,
      field: 'reason',
      message: `Vui lòng nhập lý do thực hiện (tối thiểu ${MIN_PRIVACY_REASON_LENGTH} ký tự).`,
    }
  }
  if (trimmedReason.length > MAX_PRIVACY_REASON_LENGTH) {
    return {
      valid: false,
      field: 'reason',
      message: `Lý do không được vượt quá ${MAX_PRIVACY_REASON_LENGTH} ký tự.`,
    }
  }

  return {
    valid: true,
    reason: trimmedReason,
  }
}

export interface ActivityPiiSubjectContext {
  normalizedPhone: string
  fullNames: readonly string[]
  emails: readonly string[]
  zalos: readonly string[]
}

const GENERIC_EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i
const GENERIC_PII_LABEL_PATTERN = /(?:^|\s)(?:sđt|sdt|zalo|email|họ tên|ho ten)\s*:/i

function normalizeForSearch(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

/**
 * Determines whether a registration activity or payment note contains personal identifiable
 * information (PII) that must be replaced with `[đã xóa]` during anonymization.
 */
export function containsActivityPii(
  activity: { kind?: string | null; note?: string | null },
  subject: ActivityPiiSubjectContext,
): boolean {
  if (activity.kind === 'resubmit') {
    return true
  }

  const rawNote = typeof activity.note === 'string' ? activity.note.trim() : ''
  if (!rawNote || rawNote === REDACTED_ACTIVITY_NOTE) {
    return false
  }

  if (EMBEDDED_VN_PHONE_PATTERN.test(rawNote)) {
    EMBEDDED_VN_PHONE_PATTERN.lastIndex = 0
    return true
  }
  EMBEDDED_VN_PHONE_PATTERN.lastIndex = 0

  if (GENERIC_EMAIL_PATTERN.test(rawNote) || GENERIC_PII_LABEL_PATTERN.test(rawNote)) {
    return true
  }

  const digitsOnly = rawNote.replace(/\D/g, '')
  if (digitsOnly.includes(subject.normalizedPhone)) {
    return true
  }
  if (subject.normalizedPhone.startsWith('0')) {
    const intlSuffix = `84${subject.normalizedPhone.slice(1)}`
    if (digitsOnly.includes(intlSuffix)) {
      return true
    }
  }

  const normalizedNote = normalizeForSearch(rawNote)

  for (const name of subject.fullNames) {
    const cleanName = normalizeForSearch(name)
    if (cleanName.length >= 3 && cleanName !== normalizeForSearch(ANONYMIZED_FULL_NAME)) {
      if (normalizedNote.includes(cleanName)) {
        return true
      }
      // Also catch `[Mẫu] Nguyễn Văn An` -> `nguyễn văn an` without bracketed tag
      const strippedName = cleanName.replace(/^\[[^\]]+\]\s*/, '').trim()
      if (strippedName.length >= 3 && normalizedNote.includes(strippedName)) {
        return true
      }
    }
  }

  for (const email of subject.emails) {
    const cleanEmail = normalizeForSearch(email)
    if (cleanEmail.length >= 4 && normalizedNote.includes(cleanEmail)) {
      return true
    }
  }

  for (const zalo of subject.zalos) {
    const cleanZalo = normalizeForSearch(zalo)
    if (cleanZalo.length >= 4 && normalizedNote.includes(cleanZalo)) {
      return true
    }
  }

  return false
}

export interface PrivacyExportRegistrationRow {
  id: number
  code: string
  type: string
  status: string
  fullName: string
  phone: string
  email: string | null
  zalo: string | null
  courseTitle: string | null
  className: string | null
  preferredLocationName: string | null
  preferredMonth: string | null
  preferredSlot: string | null
  source: string
  note: string | null
  consentConfirmed: boolean
  consentAt: string | null
  amountDueVnd: number | null
  heldAt: string | null
  paidAt: string | null
  createdAt: string | null
}

export interface PrivacyExportActivityRow {
  id: number
  registrationCode: string
  kind: string
  fromStatus: string | null
  toStatus: string | null
  note: string
  at: string | null
}

export interface PrivacyExportPaymentRow {
  id: number
  registrationCode: string
  amountVnd: number
  method: string
  status: string
  paidAt: string | null
  bankRef: string | null
  note: string | null
}

export interface PrivacyExportStudentStoryRow {
  id: number
  title: string
  slug: string
  studentName: string
  status: string
  consentConfirmed: boolean
  consentNote: string | null
}

export interface PrivacyExportContactRequestRow {
  id: number
  code: string
  type: string
  status: string
  fullName: string
  phone: string
  email: string | null
  subject: string
  message: string
  relatedRegistrationCode: string | null
  source: string
  consentConfirmed: boolean
  consentAt: string | null
  createdAt: string | null
}

export interface PrivacyExportBundle {
  exportedAtUtc: string
  exportedAtVn: string
  phone: string
  maskedPhone: string
  summary: {
    registrations: number
    activities: number
    payments: number
    studentStories: number
    contactRequests?: number
  }
  registrations: PrivacyExportRegistrationRow[]
  activities: PrivacyExportActivityRow[]
  payments: PrivacyExportPaymentRow[]
  studentStories: PrivacyExportStudentStoryRow[]
  contactRequests?: PrivacyExportContactRequestRow[]
}

export interface PrivacyLookupSummary {
  normalizedPhone: string
  maskedPhone: string
  last4: string
  counts: {
    registrations: number
    activities: number
    payments: number
    studentStories: number
    contactRequests?: number
    total: number
  }
  registrations: Array<{
    id: number
    code: string
    status: string
    type: string
    courseTitle: string | null
    className: string | null
    hasPayments: boolean
    paymentCount: number
    createdAt: string | null
  }>
  studentStories: Array<{
    id: number
    title: string
    slug: string
    status: string
  }>
  eligibility: PrivacyActionEligibility
}

export interface PrivacyAuditLogSummaryRow {
  id: number
  action: PrivacyAuditAction
  actionLabel: string
  maskedPhone: string
  actorName: string
  reason: string
  affectedRegistrations: number
  affectedActivities: number
  affectedPayments: number
  affectedStudentStories: number
  affectedTotal: number
  affectedCodes: string | null
  at: string
  atVn: string
}

function escapeCsvCell(raw: string | number | boolean | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw)
  // Guard against spreadsheet formula injection (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`
  }
  return neutralized
}

function toCsvLine(cells: ReadonlyArray<string | number | boolean | null | undefined>): string {
  return cells.map((cell) => escapeCsvCell(cell)).join(',')
}

export function buildPrivacyExportJson(bundle: PrivacyExportBundle): string {
  return JSON.stringify(bundle, null, 2)
}

/**
 * Builds a single UTF-8 BOM CSV file containing all sections (Phiếu đăng ký, Nhật ký hoạt động,
 * Khoản thu học phí, Câu chuyện học viên) so Excel opens Vietnamese text cleanly.
 */
export function buildPrivacyExportCsv(bundle: PrivacyExportBundle): string {
  const lines: string[] = []

  lines.push(
    toCsvLine([
      'Nhóm dữ liệu',
      'ID',
      'Mã phiếu / Slug',
      'Trạng thái / Loại',
      'Họ tên / Tiêu đề',
      'SĐT',
      'Email',
      'Zalo',
      'Khóa học / Lớp / Phương thức',
      'Số tiền (VNĐ)',
      'Thời điểm (UTC)',
      'Chi tiết / Ghi chú / Đồng ý',
    ]),
  )

  for (const reg of bundle.registrations) {
    lines.push(
      toCsvLine([
        'Phiếu đăng ký',
        reg.id,
        reg.code,
        `${reg.status} (${reg.type})`,
        reg.fullName,
        reg.phone,
        reg.email,
        reg.zalo,
        [reg.courseTitle, reg.className, reg.preferredLocationName].filter(Boolean).join(' · '),
        reg.amountDueVnd,
        reg.createdAt,
        [
          reg.note,
          reg.consentConfirmed ? `Đã đồng ý lúc ${reg.consentAt ?? ''}` : 'Chưa đồng ý',
          `Nguồn: ${reg.source}`,
        ]
          .filter(Boolean)
          .join(' | '),
      ]),
    )
  }

  for (const act of bundle.activities) {
    lines.push(
      toCsvLine([
        'Nhật ký hoạt động',
        act.id,
        act.registrationCode,
        act.fromStatus || act.toStatus
          ? `${act.kind} (${act.fromStatus ?? '—'} → ${act.toStatus ?? '—'})`
          : act.kind,
        '',
        '',
        '',
        '',
        '',
        '',
        act.at,
        act.note,
      ]),
    )
  }

  for (const pay of bundle.payments) {
    lines.push(
      toCsvLine([
        'Khoản thu học phí',
        pay.id,
        pay.registrationCode,
        pay.status,
        pay.bankRef ?? '',
        '',
        '',
        '',
        pay.method,
        pay.amountVnd,
        pay.paidAt,
        pay.note,
      ]),
    )
  }

  for (const story of bundle.studentStories) {
    lines.push(
      toCsvLine([
        'Câu chuyện học viên',
        story.id,
        story.slug,
        story.status,
        `${story.title} (${story.studentName})`,
        '',
        '',
        '',
        '',
        '',
        '',
        story.consentConfirmed ? `Đồng ý: ${story.consentNote ?? 'Có'}` : 'Chưa đồng ý / Đã gỡ',
      ]),
    )
  }

  for (const cr of bundle.contactRequests ?? []) {
    lines.push(
      toCsvLine([
        'Yêu cầu liên hệ',
        cr.id,
        cr.code,
        `${cr.status} (${cr.type})`,
        cr.fullName,
        cr.phone,
        cr.email,
        '',
        [cr.subject, cr.relatedRegistrationCode ? `Phiếu: ${cr.relatedRegistrationCode}` : null]
          .filter(Boolean)
          .join(' · '),
        '',
        cr.createdAt,
        [
          cr.message,
          cr.consentConfirmed ? `Đã đồng ý lúc ${cr.consentAt ?? ''}` : 'Chưa đồng ý',
          `Nguồn: ${cr.source}`,
        ]
          .filter(Boolean)
          .join(' | '),
      ]),
    )
  }

  return `${PRIVACY_UTF8_BOM}${lines.join('\r\n')}\r\n`
}
