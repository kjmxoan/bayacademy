import { createHmac } from 'node:crypto'

import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'

import { isAdminUser } from '@/access'
import { DomainError } from '@/domain/errors'
import {
  type ActivityPiiSubjectContext,
  ANONYMIZED_FULL_NAME,
  buildPrivacyExportCsv,
  buildPrivacyExportJson,
  containsActivityPii,
  evaluatePrivacyActionEligibility,
  formatMaskedPhoneForAudit,
  hashPhoneWithSalt,
  PRIVACY_AUDIT_ACTION_LABELS,
  type PrivacyAuditAction,
  type PrivacyAuditLogSummaryRow,
  type PrivacyExecutionMode,
  type PrivacyExportActivityRow,
  type PrivacyExportBundle,
  type PrivacyExportContactRequestRow,
  type PrivacyExportPaymentRow,
  type PrivacyExportRegistrationRow,
  type PrivacyExportStudentStoryRow,
  type PrivacyLookupSummary,
  REDACTED_ACTIVITY_NOTE,
  redactPhonesInText,
  validateConfirmationInput,
} from '@/domain/privacy'
import { OPEN_REGISTRATION_STATUSES, SlidingWindowRateLimiter } from '@/domain/registration'
import { revalidatePublicCache } from '@/lib/cache'
import { DbTransactionUnavailableError, requireTxDb } from '@/lib/db-tx'
import { tryNormalizePhone } from '@/lib/phone'
import { isProductionSiteEnv } from '@/lib/robots'
import { extractRelationId } from '@/lib/seo'
import { formatVnDateTime, toUtcIso, toVnDateKey } from '@/lib/time'
import type {
  ContactRequest,
  Payment,
  PrivacyAuditLog,
  Registration,
  RegistrationActivity,
  StudentStory,
} from '@/payload-types'

export type PrivacyRequestErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INVALID_PHONE'
  | 'INVALID_CONFIRMATION'
  | 'REASON_REQUIRED'
  | 'RATE_LIMITED'
  | 'NO_DATA_FOUND'
  | 'DELETE_BLOCKED_HAS_PAYMENTS'
  | 'PRIVACY_SALT_MISSING'
  | 'LOCK_UNAVAILABLE'

export class PrivacyRequestError extends DomainError<PrivacyRequestErrorCode> {
  readonly statusCode: number
  readonly field?: 'phone' | 'confirmLast4' | 'reason'

  constructor(
    code: PrivacyRequestErrorCode,
    message: string,
    statusCode: number,
    field?: 'phone' | 'confirmLast4' | 'reason',
  ) {
    super(code, message)
    this.name = 'PrivacyRequestError'
    this.statusCode = statusCode
    this.field = field
  }
}

export interface PrivacyActorUser {
  id?: number | string
  email?: string | null
  name?: string | null
  roles?: unknown
  active?: unknown
}

export const PRIVACY_LOOKUP_RATE_LIMIT_MAX = 20
export const PRIVACY_LOOKUP_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000

const lookupRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: PRIVACY_LOOKUP_RATE_LIMIT_MAX,
  windowMs: PRIVACY_LOOKUP_RATE_LIMIT_WINDOW_MS,
})

export function resetPrivacyLookupRateLimiter(): void {
  lookupRateLimiter.reset()
}

export function assertAdminPrivacyAccess(
  user: PrivacyActorUser | null | undefined,
): asserts user is PrivacyActorUser & { id: number | string } {
  if (!user || user.id === undefined || user.id === null) {
    throw new PrivacyRequestError(
      'UNAUTHORIZED',
      'Vui lòng đăng nhập tài khoản Quản trị viên để tiếp tục.',
      401,
    )
  }
  if (user.active === false || !isAdminUser(user)) {
    throw new PrivacyRequestError(
      'FORBIDDEN',
      'Chỉ Quản trị viên mới có quyền tra cứu, xuất, ẩn danh hoặc xóa dữ liệu cá nhân.',
      403,
    )
  }
}

function assertLookupRateLimit(actorId: number | string, now: Date): void {
  const result = lookupRateLimiter.consume(`privacy-admin:${String(actorId)}`, now.getTime())
  if (!result.allowed) {
    throw new PrivacyRequestError(
      'RATE_LIMITED',
      'Bạn đã tra cứu quá số lượt cho phép trong 5 phút. Vui lòng đợi một lát rồi thử lại.',
      429,
    )
  }
}

export function resolvePrivacyHashSalt(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.PRIVACY_HASH_SALT?.trim()
  if (configured && configured.length >= 8) {
    return configured
  }

  if (isProductionSiteEnv(env)) {
    throw new PrivacyRequestError(
      'PRIVACY_SALT_MISSING',
      'Thiếu biến môi trường PRIVACY_HASH_SALT (tối thiểu 8 ký tự) trên môi trường production.',
      500,
    )
  }

  const secretFallback = env.PAYLOAD_SECRET?.trim()
  if (secretFallback && secretFallback.length >= 8) {
    return createHmac('sha256', secretFallback)
      .update('bay:privacy-hash-salt-dev-fallback:v1')
      .digest('hex')
  }

  throw new PrivacyRequestError(
    'PRIVACY_SALT_MISSING',
    'Chưa cấu hình PRIVACY_HASH_SALT để băm số điện thoại ẩn danh.',
    500,
  )
}

function resolveActorName(user: PrivacyActorUser): string {
  const name = typeof user.name === 'string' ? user.name.trim() : ''
  const email = typeof user.email === 'string' ? user.email.trim() : ''
  if (name && email) {
    return `${name} (${email})`
  }
  return name || email || `Quản trị viên #${String(user.id ?? '')}`
}

function parseNormalizedPhoneOrThrow(rawPhone: string): string {
  const normalized = tryNormalizePhone(rawPhone)
  if (!normalized) {
    throw new PrivacyRequestError(
      'INVALID_PHONE',
      'Số điện thoại di động Việt Nam không hợp lệ (ví dụ: 0912345678 hoặc +84 912 345 678).',
      400,
      'phone',
    )
  }
  return normalized
}

function extractRelationTitle(value: unknown, field: 'title' | 'name'): string | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const raw = (value as Record<string, unknown>)[field]
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null
}

function toNumericId(raw: unknown): number | null {
  const id = extractRelationId(raw)
  if (typeof id === 'number' && Number.isInteger(id) && id > 0) {
    return id
  }
  if (typeof id === 'string' && /^\d+$/.test(id)) {
    const parsed = Number(id)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null
  }
  return null
}

function extractSqlRows(rawResult: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(rawResult)) {
    return rawResult as Array<Record<string, unknown>>
  }
  if (rawResult && typeof rawResult === 'object' && 'rows' in rawResult) {
    const rows = (rawResult as { rows?: unknown }).rows
    if (Array.isArray(rows)) {
      return rows as Array<Record<string, unknown>>
    }
  }
  return []
}

interface SubjectRecords {
  registrations: Registration[]
  activities: RegistrationActivity[]
  payments: Payment[]
  studentStories: StudentStory[]
  contactRequests: ContactRequest[]
  codeByRegistrationId: Map<number, string>
  paymentCountByRegistrationId: Map<number, number>
}

async function loadSubjectRecords(
  payload: Payload,
  normalizedPhone: string,
  req?: Partial<PayloadRequest>,
): Promise<SubjectRecords> {
  const [regsRes, storiesRes, contactRes] = await Promise.all([
    payload.find({
      collection: 'registrations',
      where: { phone: { equals: normalizedPhone } },
      sort: '-createdAt',
      limit: 500,
      depth: 1,
      overrideAccess: true,
      req,
    }),
    payload.find({
      collection: 'student-stories',
      where: { studentPhone: { equals: normalizedPhone } },
      sort: '-updatedAt',
      limit: 200,
      depth: 0,
      draft: true,
      overrideAccess: true,
      req,
    }),
    payload.find({
      collection: 'contact-requests',
      where: { phone: { equals: normalizedPhone } },
      sort: '-createdAt',
      limit: 500,
      depth: 0,
      overrideAccess: true,
      req,
    }),
  ])

  const registrations = regsRes.docs
  const studentStories = storiesRes.docs
  const contactRequests = contactRes.docs
  const regIds = registrations.map((r) => r.id)
  const codeByRegistrationId = new Map<number, string>()
  for (const reg of registrations) {
    codeByRegistrationId.set(reg.id, reg.code)
  }

  let activities: RegistrationActivity[] = []
  let payments: Payment[] = []

  if (regIds.length > 0) {
    const [actRes, payRes] = await Promise.all([
      payload.find({
        collection: 'registration-activities',
        where: { registration: { in: regIds } },
        sort: 'at',
        limit: 2000,
        depth: 0,
        overrideAccess: true,
        req,
      }),
      payload.find({
        collection: 'payments',
        where: { registration: { in: regIds } },
        sort: 'paidAt',
        limit: 1000,
        depth: 0,
        overrideAccess: true,
        req,
      }),
    ])
    activities = actRes.docs
    payments = payRes.docs
  }

  const paymentCountByRegistrationId = new Map<number, number>()
  for (const pay of payments) {
    const regId = toNumericId(pay.registration)
    if (regId !== null) {
      paymentCountByRegistrationId.set(regId, (paymentCountByRegistrationId.get(regId) ?? 0) + 1)
    }
  }

  return {
    registrations,
    activities,
    payments,
    studentStories,
    contactRequests,
    codeByRegistrationId,
    paymentCountByRegistrationId,
  }
}

async function writePrivacyAuditLog(
  payload: Payload,
  params: {
    user: PrivacyActorUser & { id: number | string }
    action: PrivacyAuditAction
    normalizedPhone: string
    reason: string
    affectedRegistrations: number
    affectedActivities: number
    affectedPayments: number
    affectedStudentStories: number
    affectedContactRequests?: number
    affectedCodes: readonly string[]
    now: Date
  },
  req?: Partial<PayloadRequest>,
): Promise<PrivacyAuditLog> {
  const actorNumericId = toNumericId(params.user.id)
  const affectedTotal =
    params.affectedRegistrations +
    params.affectedActivities +
    params.affectedPayments +
    params.affectedStudentStories +
    (params.affectedContactRequests ?? 0)
  const sanitizedReason =
    redactPhonesInText(params.reason.trim()) || 'Xử lý yêu cầu dữ liệu cá nhân theo BR-PRV-02.'

  return payload.create({
    collection: 'privacy-audit-logs',
    data: {
      ...(actorNumericId !== null ? { actor: actorNumericId } : {}),
      actorName: resolveActorName(params.user),
      at: toUtcIso(params.now),
      action: params.action,
      maskedPhone: formatMaskedPhoneForAudit(params.normalizedPhone),
      reason: sanitizedReason,
      affectedRegistrations: params.affectedRegistrations,
      affectedActivities: params.affectedActivities,
      affectedPayments: params.affectedPayments,
      affectedStudentStories: params.affectedStudentStories,
      affectedTotal,
      affectedCodes: params.affectedCodes.length > 0 ? params.affectedCodes.join(', ') : null,
    },
    overrideAccess: true,
    req,
  })
}

function buildLookupSummary(
  normalizedPhone: string,
  records: SubjectRecords,
): PrivacyLookupSummary {
  const maskedPhone = formatMaskedPhoneForAudit(normalizedPhone)
  const regCount = records.registrations.length
  const actCount = records.activities.length
  const payCount = records.payments.length
  const storyCount = records.studentStories.length
  const contactCount = records.contactRequests.length

  const eligibility = evaluatePrivacyActionEligibility({
    registrationCount: regCount,
    paymentCount: payCount,
    studentStoryCount: storyCount,
    contactRequestCount: contactCount,
  })

  return {
    normalizedPhone,
    maskedPhone,
    last4: normalizedPhone.slice(-4),
    counts: {
      registrations: regCount,
      activities: actCount,
      payments: payCount,
      studentStories: storyCount,
      ...(contactCount > 0 ? { contactRequests: contactCount } : {}),
      total: regCount + actCount + payCount + storyCount + contactCount,
    },
    registrations: records.registrations.map((reg) => {
      const regPayCount = records.paymentCountByRegistrationId.get(reg.id) ?? 0
      return {
        id: reg.id,
        code: reg.code,
        status: reg.status,
        type: reg.type,
        courseTitle: extractRelationTitle(reg.course, 'title'),
        className: extractRelationTitle(reg.class, 'name'),
        hasPayments: regPayCount > 0,
        paymentCount: regPayCount,
        createdAt: typeof reg.createdAt === 'string' ? reg.createdAt : null,
      }
    }),
    studentStories: records.studentStories.map((story) => ({
      id: story.id,
      title: story.title,
      slug: story.slug,
      status: story._status ?? 'draft',
    })),
    eligibility,
  }
}

/**
 * Step 1 of Privacy Data Rights tool (BR-PRV-02):
 * Looks up related records by phone number, returns counts + registration codes ONLY
 * (never full PII prior to export/confirmation), and writes an immutable `lookup` audit log.
 */
export async function lookupPrivacyDataByPhone(
  payload: Payload,
  params: {
    phone: string
    reason?: string | null
    user: PrivacyActorUser | null | undefined
    now?: Date
    skipRateLimit?: boolean
  },
): Promise<PrivacyLookupSummary> {
  assertAdminPrivacyAccess(params.user)
  const now = params.now ?? new Date()
  if (!params.skipRateLimit) {
    assertLookupRateLimit(params.user.id, now)
  }

  const normalizedPhone = parseNormalizedPhoneOrThrow(params.phone)
  const records = await loadSubjectRecords(payload, normalizedPhone)
  const summary = buildLookupSummary(normalizedPhone, records)

  await writePrivacyAuditLog(payload, {
    user: params.user,
    action: 'lookup',
    normalizedPhone,
    reason: params.reason?.trim() || 'Tra cứu dữ liệu cá nhân theo yêu cầu chủ thể dữ liệu.',
    affectedRegistrations: summary.counts.registrations,
    affectedActivities: summary.counts.activities,
    affectedPayments: summary.counts.payments,
    affectedStudentStories: summary.counts.studentStories,
    affectedContactRequests: summary.counts.contactRequests ?? 0,
    affectedCodes: [
      ...summary.registrations.map((r) => r.code),
      ...records.contactRequests.map((c) => c.code),
    ],
    now,
  })

  return summary
}

export interface PrivacyExportResult {
  filename: string
  mimeType: string
  content: string
  maskedPhone: string
  counts: PrivacyLookupSummary['counts']
}

/**
 * Exports all records linked to a phone number as formatted JSON or UTF-8 BOM CSV
 * and writes an immutable `export_json` / `export_csv` audit log.
 */
export async function exportPrivacyDataByPhone(
  payload: Payload,
  params: {
    phone: string
    format: 'json' | 'csv'
    reason?: string | null
    user: PrivacyActorUser | null | undefined
    now?: Date
  },
): Promise<PrivacyExportResult> {
  assertAdminPrivacyAccess(params.user)
  const now = params.now ?? new Date()
  assertLookupRateLimit(params.user.id, now)

  const normalizedPhone = parseNormalizedPhoneOrThrow(params.phone)
  const records = await loadSubjectRecords(payload, normalizedPhone)
  const maskedPhone = formatMaskedPhoneForAudit(normalizedPhone)

  const registrations: PrivacyExportRegistrationRow[] = records.registrations.map((reg) => ({
    id: reg.id,
    code: reg.code,
    type: reg.type,
    status: reg.status,
    fullName: reg.fullName,
    phone: reg.phone,
    email: reg.email ?? null,
    zalo: reg.zalo ?? null,
    courseTitle: extractRelationTitle(reg.course, 'title'),
    className: extractRelationTitle(reg.class, 'name'),
    preferredLocationName: extractRelationTitle(reg.preferredLocation, 'name'),
    preferredMonth: reg.preferredMonth ?? null,
    preferredSlot: reg.preferredSlot ?? null,
    source: reg.source,
    note: reg.note ?? null,
    consentConfirmed: reg.consentConfirmed === true,
    consentAt: typeof reg.consentAt === 'string' ? reg.consentAt : null,
    amountDueVnd: typeof reg.amountDueVnd === 'number' ? reg.amountDueVnd : null,
    heldAt: typeof reg.heldAt === 'string' ? reg.heldAt : null,
    paidAt: typeof reg.paidAt === 'string' ? reg.paidAt : null,
    createdAt: typeof reg.createdAt === 'string' ? reg.createdAt : null,
  }))

  const activities: PrivacyExportActivityRow[] = records.activities.map((act) => {
    const regId = toNumericId(act.registration)
    return {
      id: act.id,
      registrationCode: (regId !== null ? records.codeByRegistrationId.get(regId) : null) ?? '',
      kind: act.kind,
      fromStatus: act.fromStatus ?? null,
      toStatus: act.toStatus ?? null,
      note: act.note,
      at: typeof act.at === 'string' ? act.at : null,
    }
  })

  const payments: PrivacyExportPaymentRow[] = records.payments.map((pay) => {
    const regId = toNumericId(pay.registration)
    return {
      id: pay.id,
      registrationCode: (regId !== null ? records.codeByRegistrationId.get(regId) : null) ?? '',
      amountVnd: pay.amountVnd,
      method: pay.method,
      status: pay.status,
      paidAt: typeof pay.paidAt === 'string' ? pay.paidAt : null,
      bankRef: pay.bankRef ?? null,
      note: pay.note ?? null,
    }
  })

  const studentStories: PrivacyExportStudentStoryRow[] = records.studentStories.map((story) => ({
    id: story.id,
    title: story.title,
    slug: story.slug,
    studentName: story.studentName,
    status: story._status ?? 'draft',
    consentConfirmed: story.consentConfirmed === true,
    consentNote: story.consentNote ?? null,
  }))

  const contactRequests: PrivacyExportContactRequestRow[] = records.contactRequests.map((cr) => ({
    id: cr.id,
    code: cr.code,
    type: cr.type,
    status: cr.status,
    fullName: cr.fullName,
    phone: cr.phone,
    email: cr.email ?? null,
    subject: cr.subject,
    message: cr.message,
    relatedRegistrationCode: cr.relatedRegistrationCode ?? null,
    source: cr.source,
    consentConfirmed: cr.consentConfirmed === true,
    consentAt: typeof cr.consentAt === 'string' ? cr.consentAt : null,
    createdAt: typeof cr.createdAt === 'string' ? cr.createdAt : null,
  }))

  const bundle: PrivacyExportBundle = {
    exportedAtUtc: toUtcIso(now),
    exportedAtVn: formatVnDateTime(now),
    phone: normalizedPhone,
    maskedPhone,
    summary: {
      registrations: registrations.length,
      activities: activities.length,
      payments: payments.length,
      studentStories: studentStories.length,
      ...(contactRequests.length > 0 ? { contactRequests: contactRequests.length } : {}),
    },
    registrations,
    activities,
    payments,
    studentStories,
    ...(contactRequests.length > 0 ? { contactRequests } : {}),
  }

  const content =
    params.format === 'csv' ? buildPrivacyExportCsv(bundle) : buildPrivacyExportJson(bundle)
  const dateStamp = toVnDateKey(now).replace(/-/g, '')
  const safeMaskedSlug = maskedPhone.replace(/\s+/g, '-')
  const filename =
    params.format === 'csv'
      ? `du-lieu-ca-nhan-${safeMaskedSlug}-${dateStamp}.csv`
      : `du-lieu-ca-nhan-${safeMaskedSlug}-${dateStamp}.json`
  const mimeType =
    params.format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8'

  await writePrivacyAuditLog(payload, {
    user: params.user,
    action: params.format === 'csv' ? 'export_csv' : 'export_json',
    normalizedPhone,
    reason:
      params.reason?.trim() ||
      `Xuất dữ liệu cá nhân định dạng ${params.format.toUpperCase()} theo yêu cầu chủ thể dữ liệu.`,
    affectedRegistrations: registrations.length,
    affectedActivities: activities.length,
    affectedPayments: payments.length,
    affectedStudentStories: studentStories.length,
    affectedContactRequests: contactRequests.length,
    affectedCodes: [...registrations.map((r) => r.code), ...contactRequests.map((c) => c.code)],
    now,
  })

  return {
    filename,
    mimeType,
    content,
    maskedPhone,
    counts: {
      registrations: registrations.length,
      activities: activities.length,
      payments: payments.length,
      studentStories: studentStories.length,
      ...(contactRequests.length > 0 ? { contactRequests: contactRequests.length } : {}),
      total:
        registrations.length +
        activities.length +
        payments.length +
        studentStories.length +
        contactRequests.length,
    },
  }
}

export interface PrivacyExecutionResult {
  mode: PrivacyExecutionMode
  maskedPhone: string
  affectedRegistrations: number
  affectedActivities: number
  affectedPayments: number
  affectedStudentStories: number
  affectedContactRequests?: number
  affectedCodes: string[]
  auditLogId: number
  message: string
}

async function revalidateAffectedPrivacyCaches(
  payload: Payload,
  params: {
    affectedCourseIds: ReadonlySet<number>
    hadClassSeatRelease: boolean
    unpublishedStories: ReadonlyArray<{ slug?: string | null; courseId?: number | null }>
  },
): Promise<void> {
  const courseIdsToRevalidate = new Set<number>(params.affectedCourseIds)
  for (const st of params.unpublishedStories) {
    if (st.courseId && Number.isInteger(st.courseId) && st.courseId > 0) {
      courseIdsToRevalidate.add(st.courseId)
    }
  }

  let courseSlugs: string[] = []
  if (courseIdsToRevalidate.size > 0) {
    const coursesRes = await payload
      .find({
        collection: 'courses',
        where: { id: { in: Array.from(courseIdsToRevalidate) } },
        select: { slug: true },
        limit: 100,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => ({ docs: [] }))
    courseSlugs = coursesRes.docs
      .map((doc) => (typeof doc.slug === 'string' ? doc.slug.trim() : ''))
      .filter((slug) => slug.length > 0)
  }

  if (params.hadClassSeatRelease) {
    revalidatePublicCache('classes')
    revalidatePublicCache('courses')
  }
  revalidatePublicCache('waitlist')

  for (const slug of courseSlugs) {
    if (params.hadClassSeatRelease) {
      revalidatePublicCache('classes', { slug })
    }
    revalidatePublicCache('courses', { slug })
    revalidatePublicCache('waitlist', { slug })
  }

  for (const st of params.unpublishedStories) {
    revalidatePublicCache('student-stories', st.slug ? { slug: st.slug } : undefined)
  }
}

async function runAnonymizeTransaction(
  payload: Payload,
  params: {
    normalizedPhone: string
    reason: string
    user: PrivacyActorUser & { id: number | string }
    now: Date
  },
): Promise<{
  result: PrivacyExecutionResult
  affectedCourseIds: Set<number>
  unpublishedStories: Array<{ slug: string | null; courseId: number | null }>
}> {
  const salt = resolvePrivacyHashSalt()
  const primaryPhoneHash = hashPhoneWithSalt(params.normalizedPhone, salt)
  const nowIso = toUtcIso(params.now)
  const maskedPhone = formatMaskedPhoneForAudit(params.normalizedPhone)

  const transactionID = await payload.db.beginTransaction()
  if (transactionID === null || transactionID === undefined) {
    throw new PrivacyRequestError(
      'LOCK_UNAVAILABLE',
      'Không thể khởi tạo giao dịch cơ sở dữ liệu.',
      503,
    )
  }

  const txReq: Partial<PayloadRequest> = { transactionID }
  const openStatusSet = new Set<string>(OPEN_REGISTRATION_STATUSES)

  try {
    const txDb = requireTxDb(payload, transactionID)

    // 1. Find & lock matching registrations in ascending ID order
    const rawMatchedRegs = await txDb.execute(sql`
      SELECT id, code, status, course_id, full_name, email, zalo
      FROM "registrations"
      WHERE phone = ${params.normalizedPhone}
      ORDER BY id ASC
      FOR UPDATE
    `)
    const lockedRegs = extractSqlRows(rawMatchedRegs).map((row) => ({
      id: Number(row.id),
      code: String(row.code ?? ''),
      status: String(row.status ?? ''),
      courseId: toNumericId(row.course_id),
      fullName: typeof row.full_name === 'string' ? row.full_name : '',
      email: typeof row.email === 'string' ? row.email : '',
      zalo: typeof row.zalo === 'string' ? row.zalo : '',
    }))

    const storiesRes = await payload.find({
      collection: 'student-stories',
      where: { studentPhone: { equals: params.normalizedPhone } },
      limit: 200,
      depth: 0,
      draft: true,
      overrideAccess: true,
      req: txReq,
    })
    const matchedStories = storiesRes.docs

    const rawMatchedContactReqs = await txDb.execute(sql`
      SELECT id, code
      FROM "contact_requests"
      WHERE phone = ${params.normalizedPhone}
      ORDER BY id ASC
      FOR UPDATE
    `)
    const lockedContactReqs = extractSqlRows(rawMatchedContactReqs).map((row) => ({
      id: Number(row.id),
      code: String(row.code ?? ''),
    }))

    if (lockedRegs.length === 0 && matchedStories.length === 0 && lockedContactReqs.length === 0) {
      throw new PrivacyRequestError(
        'NO_DATA_FOUND',
        'Không tìm thấy phiếu đăng ký, yêu cầu liên hệ hoặc câu chuyện học viên nào gắn với số điện thoại này.',
        404,
      )
    }

    const regIds = lockedRegs.map((r) => r.id)
    const affectedCodes = [
      ...lockedRegs.map((r) => r.code).filter(Boolean),
      ...lockedContactReqs.map((c) => c.code).filter(Boolean),
    ]
    const affectedCourseIds = new Set<number>()
    for (const r of lockedRegs) {
      if (r.courseId !== null) {
        affectedCourseIds.add(r.courseId)
      }
    }

    const subjectPii: ActivityPiiSubjectContext = {
      normalizedPhone: params.normalizedPhone,
      fullNames: lockedRegs.map((r) => r.fullName).filter(Boolean),
      emails: lockedRegs.map((r) => r.email).filter(Boolean),
      zalos: lockedRegs.map((r) => r.zalo).filter(Boolean),
    }

    // Track already-occupied open `(phoneHash, courseId)` pairs to avoid partial unique index collision
    // when the same person registers again and requests a second anonymization later.
    const existingOpenHashCourses = new Set<string>()
    if (affectedCourseIds.size > 0) {
      const existingOpenRes = await txDb.execute(sql`
        SELECT id, course_id
        FROM "registrations"
        WHERE phone = ${primaryPhoneHash}
          AND status IN ('NEW', 'CONTACTED', 'WAITING', 'HELD')
      `)
      for (const row of extractSqlRows(existingOpenRes)) {
        const cid = toNumericId(row.course_id)
        if (cid !== null) {
          existingOpenHashCourses.add(`${primaryPhoneHash}:${cid}`)
        }
      }
    }

    // 2. Anonymize registration PII while keeping status, class, course, amountDueVnd, timestamps & accounting intact
    for (const reg of lockedRegs) {
      let targetHash = primaryPhoneHash
      if (openStatusSet.has(reg.status) && reg.courseId !== null) {
        const pairKey = `${primaryPhoneHash}:${reg.courseId}`
        if (existingOpenHashCourses.has(pairKey)) {
          targetHash = hashPhoneWithSalt(`${params.normalizedPhone}#${reg.id}`, salt)
        } else {
          existingOpenHashCourses.add(pairKey)
        }
      }

      await txDb.execute(sql`
        UPDATE "registrations"
        SET
          full_name = ${ANONYMIZED_FULL_NAME},
          phone = ${targetHash},
          email = NULL,
          zalo = NULL,
          note = NULL,
          internal_note = NULL,
          anonymized_at = ${nowIso}::timestamptz,
          updated_at = ${nowIso}::timestamptz
        WHERE id = ${reg.id}
      `)
    }

    // 3. Redact PII notes in registration_activities (preserve kind, fromStatus, toStatus, at for E5-12 funnel!)
    let redactedActivitiesCount = 0
    let paymentsCount = 0

    if (regIds.length > 0) {
      const [actRes, payRes] = await Promise.all([
        payload.find({
          collection: 'registration-activities',
          where: { registration: { in: regIds } },
          limit: 2000,
          depth: 0,
          overrideAccess: true,
          req: txReq,
        }),
        payload.find({
          collection: 'payments',
          where: { registration: { in: regIds } },
          limit: 1000,
          depth: 0,
          overrideAccess: true,
          req: txReq,
        }),
      ])

      for (const act of actRes.docs) {
        if (containsActivityPii({ kind: act.kind, note: act.note }, subjectPii)) {
          await txDb.execute(sql`
            UPDATE "registration_activities"
            SET note = ${REDACTED_ACTIVITY_NOTE}, updated_at = ${nowIso}::timestamptz
            WHERE id = ${act.id}
          `)
          redactedActivitiesCount += 1
        }
      }

      paymentsCount = payRes.docs.length
      // Keep payment ledger intact (amount, status, method, paidAt, bankRef); only redact PII if present in free-text note
      for (const pay of payRes.docs) {
        if (
          typeof pay.note === 'string' &&
          pay.note.trim().length > 0 &&
          containsActivityPii({ kind: 'payment', note: pay.note }, subjectPii)
        ) {
          await txDb.execute(sql`
            UPDATE "payments"
            SET note = ${REDACTED_ACTIVITY_NOTE}, updated_at = ${nowIso}::timestamptz
            WHERE id = ${pay.id}
          `)
        }
      }
    }

    // 4. Unpublish related student stories (BR-STY-01 / BR-PRV-02)
    const unpublishedStories: Array<{ slug: string | null; courseId: number | null }> = []
    for (const story of matchedStories) {
      await payload.update({
        collection: 'student-stories',
        id: story.id,
        data: {
          _status: 'draft',
          consentConfirmed: false,
          studentPhone: null,
          consentNote:
            'Đã gỡ xuất bản theo yêu cầu ẩn danh dữ liệu cá nhân (BR-PRV-02 / BR-STY-01).',
        },
        overrideAccess: true,
        req: txReq,
      })
      unpublishedStories.push({
        slug: story.slug ?? null,
        courseId: toNumericId(story.course),
      })
    }

    // 4b. Anonymize related ContactRequests PII while retaining code, type, status, timestamps
    for (const cr of lockedContactReqs) {
      await txDb.execute(sql`
        UPDATE "contact_requests"
        SET
          full_name = ${ANONYMIZED_FULL_NAME},
          phone = ${primaryPhoneHash},
          email = NULL,
          subject = '[Đã ẩn danh]',
          message = '[Nội dung đã được ẩn danh theo yêu cầu]',
          internal_note = NULL,
          anonymized_at = ${nowIso}::timestamptz,
          updated_at = ${nowIso}::timestamptz
        WHERE id = ${cr.id}
      `)
    }

    // 5. Write immutable audit log inside the same transaction
    const auditLog = await writePrivacyAuditLog(
      payload,
      {
        user: params.user,
        action: 'anonymize',
        normalizedPhone: params.normalizedPhone,
        reason: params.reason,
        affectedRegistrations: lockedRegs.length,
        affectedActivities: redactedActivitiesCount,
        affectedPayments: paymentsCount,
        affectedStudentStories: unpublishedStories.length,
        affectedContactRequests: lockedContactReqs.length,
        affectedCodes,
        now: params.now,
      },
      txReq,
    )

    await payload.db.commitTransaction(transactionID)

    return {
      result: {
        mode: 'anonymize',
        maskedPhone,
        affectedRegistrations: lockedRegs.length,
        affectedActivities: redactedActivitiesCount,
        affectedPayments: paymentsCount,
        affectedStudentStories: unpublishedStories.length,
        affectedContactRequests: lockedContactReqs.length,
        affectedCodes,
        auditLogId: auditLog.id,
        message: `Đã ẩn danh thành công ${lockedRegs.length} phiếu đăng ký, ${lockedContactReqs.length} yêu cầu liên hệ, che PII trên ${redactedActivitiesCount} nhật ký hoạt động và chuyển ${unpublishedStories.length} câu chuyện học viên về bản nháp (giữ nguyên ${paymentsCount} khoản thu và số liệu thống kê).`,
      },
      affectedCourseIds,
      unpublishedStories,
    }
  } catch (err) {
    await payload.db.rollbackTransaction(transactionID)
    if (err instanceof DbTransactionUnavailableError) {
      throw new PrivacyRequestError('LOCK_UNAVAILABLE', err.message, 503)
    }
    throw err
  }
}

async function runDeleteTransaction(
  payload: Payload,
  params: {
    normalizedPhone: string
    reason: string
    user: PrivacyActorUser & { id: number | string }
    now: Date
  },
): Promise<{
  result: PrivacyExecutionResult
  affectedCourseIds: Set<number>
  hadClassSeatRelease: boolean
  unpublishedStories: Array<{ slug: string | null; courseId: number | null }>
}> {
  const maskedPhone = formatMaskedPhoneForAudit(params.normalizedPhone)

  // Retry once if a concurrent seat hold assigns a new class_id between pre-read and locking,
  // preserving strict global lock ordering: classes (ASC) -> registrations (ASC).
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const transactionID = await payload.db.beginTransaction()
    if (transactionID === null || transactionID === undefined) {
      throw new PrivacyRequestError(
        'LOCK_UNAVAILABLE',
        'Không thể khởi tạo giao dịch cơ sở dữ liệu.',
        503,
      )
    }

    const txReq: Partial<PayloadRequest> = { transactionID }

    try {
      const txDb = requireTxDb(payload, transactionID)

      // Step 1: Discover candidate registrations & class IDs
      const preScanRes = await txDb.execute(sql`
        SELECT id, class_id
        FROM "registrations"
        WHERE phone = ${params.normalizedPhone}
        ORDER BY id ASC
      `)
      const preScanRows = extractSqlRows(preScanRes)

      const candidateClassIds = Array.from(
        new Set(
          preScanRows.map((r) => toNumericId(r.class_id)).filter((id): id is number => id !== null),
        ),
      ).sort((a, b) => a - b)

      // Step 2: Lock classes in ascending ID order FIRST (matching registration-transition.ts BR-REG-05!)
      const lockedClassIds = new Set<number>()
      for (const classId of candidateClassIds) {
        await txDb.execute(sql`SELECT id FROM "classes" WHERE id = ${classId} FOR UPDATE`)
        lockedClassIds.add(classId)
      }

      // Step 3: Lock all matching registrations in ascending ID order SECOND
      const lockedRegsRes = await txDb.execute(sql`
        SELECT id, code, status, course_id, class_id
        FROM "registrations"
        WHERE phone = ${params.normalizedPhone}
        ORDER BY id ASC
        FOR UPDATE
      `)
      const lockedRegs = extractSqlRows(lockedRegsRes).map((row) => ({
        id: Number(row.id),
        code: String(row.code ?? ''),
        status: String(row.status ?? ''),
        courseId: toNumericId(row.course_id),
        classId: toNumericId(row.class_id),
      }))

      // Verify every referenced class was locked before the registration lock (deadlock-free invariant)
      const hasUnlockedClass = lockedRegs.some(
        (r) => r.classId !== null && !lockedClassIds.has(r.classId),
      )
      if (hasUnlockedClass && attempt === 0) {
        await payload.db.rollbackTransaction(transactionID)
        continue
      }

      const storiesRes = await payload.find({
        collection: 'student-stories',
        where: { studentPhone: { equals: params.normalizedPhone } },
        limit: 200,
        depth: 0,
        draft: true,
        overrideAccess: true,
        req: txReq,
      })
      const matchedStories = storiesRes.docs

      const lockedContactReqsRes = await txDb.execute(sql`
        SELECT id, code
        FROM "contact_requests"
        WHERE phone = ${params.normalizedPhone}
        ORDER BY id ASC
        FOR UPDATE
      `)
      const lockedContactReqs = extractSqlRows(lockedContactReqsRes).map((row) => ({
        id: Number(row.id),
        code: String(row.code ?? ''),
      }))

      if (
        lockedRegs.length === 0 &&
        matchedStories.length === 0 &&
        lockedContactReqs.length === 0
      ) {
        throw new PrivacyRequestError(
          'NO_DATA_FOUND',
          'Không tìm thấy phiếu đăng ký, yêu cầu liên hệ hoặc câu chuyện học viên nào gắn với số điện thoại này.',
          404,
        )
      }

      // Step 4: Re-verify ZERO payments inside the locked transaction (BR-PRV-02 / BR-REG-08 accounting guard)
      let totalPaymentsInTx = 0
      for (const reg of lockedRegs) {
        const payCountRes = await txDb.execute(sql`
          SELECT COUNT(*)::int AS cnt
          FROM "payments"
          WHERE registration_id = ${reg.id}
        `)
        const cnt = Number(extractSqlRows(payCountRes)[0]?.cnt ?? 0)
        if (Number.isFinite(cnt) && cnt > 0) {
          totalPaymentsInTx += Math.trunc(cnt)
        }
      }

      if (totalPaymentsInTx > 0) {
        throw new PrivacyRequestError(
          'DELETE_BLOCKED_HAS_PAYMENTS',
          `Không thể xóa vĩnh viễn vì đã có ${totalPaymentsInTx} khoản thu học phí được ghi nhận (bắt buộc giữ chứng từ kế toán). Vui lòng dùng chế độ Ẩn danh.`,
          409,
        )
      }

      // Step 5: Delete child registration_activities, then delete locked registrations
      let deletedActivitiesCount = 0
      const affectedCourseIds = new Set<number>()
      let hadClassSeatRelease = false

      for (const reg of lockedRegs) {
        if (reg.courseId !== null) {
          affectedCourseIds.add(reg.courseId)
        }
        if (reg.classId !== null && (reg.status === 'HELD' || reg.status === 'PAID')) {
          hadClassSeatRelease = true
        }

        const delActRes = await txDb.execute(sql`
          DELETE FROM "registration_activities"
          WHERE registration_id = ${reg.id}
          RETURNING id
        `)
        deletedActivitiesCount += extractSqlRows(delActRes).length

        await txDb.execute(sql`
          DELETE FROM "registrations"
          WHERE id = ${reg.id}
        `)
      }

      // Step 6: Unpublish related student stories (BR-STY-01)
      const unpublishedStories: Array<{ slug: string | null; courseId: number | null }> = []
      for (const story of matchedStories) {
        await payload.update({
          collection: 'student-stories',
          id: story.id,
          data: {
            _status: 'draft',
            consentConfirmed: false,
            studentPhone: null,
            consentNote: 'Đã gỡ xuất bản theo yêu cầu xóa dữ liệu cá nhân (BR-PRV-02 / BR-STY-01).',
          },
          overrideAccess: true,
          req: txReq,
        })
        unpublishedStories.push({
          slug: story.slug ?? null,
          courseId: toNumericId(story.course),
        })
      }

      // Step 6b: Delete related ContactRequests (child status_history cascades on FK)
      for (const cr of lockedContactReqs) {
        await txDb.execute(sql`
          DELETE FROM "contact_requests"
          WHERE id = ${cr.id}
        `)
      }

      const affectedCodes = [
        ...lockedRegs.map((r) => r.code).filter(Boolean),
        ...lockedContactReqs.map((c) => c.code).filter(Boolean),
      ]

      // Step 7: Write immutable audit log inside the same transaction
      const auditLog = await writePrivacyAuditLog(
        payload,
        {
          user: params.user,
          action: 'delete',
          normalizedPhone: params.normalizedPhone,
          reason: params.reason,
          affectedRegistrations: lockedRegs.length,
          affectedActivities: deletedActivitiesCount,
          affectedPayments: 0,
          affectedStudentStories: unpublishedStories.length,
          affectedContactRequests: lockedContactReqs.length,
          affectedCodes,
          now: params.now,
        },
        txReq,
      )

      await payload.db.commitTransaction(transactionID)

      return {
        result: {
          mode: 'delete',
          maskedPhone,
          affectedRegistrations: lockedRegs.length,
          affectedActivities: deletedActivitiesCount,
          affectedPayments: 0,
          affectedStudentStories: unpublishedStories.length,
          affectedContactRequests: lockedContactReqs.length,
          affectedCodes,
          auditLogId: auditLog.id,
          message: `Đã xóa vĩnh viễn ${lockedRegs.length} phiếu đăng ký, ${lockedContactReqs.length} yêu cầu liên hệ, ${deletedActivitiesCount} nhật ký hoạt động${hadClassSeatRelease ? ' (đã trả lại chỗ trống cho lớp)' : ''} và chuyển ${unpublishedStories.length} câu chuyện học viên về bản nháp.`,
        },
        affectedCourseIds,
        hadClassSeatRelease,
        unpublishedStories,
      }
    } catch (err) {
      await payload.db.rollbackTransaction(transactionID)
      if (err instanceof DbTransactionUnavailableError) {
        throw new PrivacyRequestError('LOCK_UNAVAILABLE', err.message, 503)
      }
      throw err
    }
  }

  throw new PrivacyRequestError(
    'LOCK_UNAVAILABLE',
    'Dữ liệu lớp học vừa thay đổi đồng thời. Vui lòng thử lại thao tác.',
    409,
  )
}

/**
 * Step 2 of Privacy Data Rights tool (BR-PRV-02 / BR-STY-01):
 * Validates 2-step confirmation (exact last 4 phone digits + mandatory reason),
 * executes transactional `anonymize` (default) or `delete` (only when 0 payments exist),
 * writes immutable audit log, and revalidates affected public caches.
 */
export async function executePrivacyDataRequest(
  payload: Payload,
  params: {
    phone: string
    mode: PrivacyExecutionMode
    confirmLast4: string
    reason: string
    user: PrivacyActorUser | null | undefined
    now?: Date
  },
): Promise<PrivacyExecutionResult> {
  assertAdminPrivacyAccess(params.user)
  const now = params.now ?? new Date()
  const normalizedPhone = parseNormalizedPhoneOrThrow(params.phone)

  const confirmCheck = validateConfirmationInput({
    normalizedPhone,
    confirmLast4: params.confirmLast4,
    reason: params.reason,
  })
  if (!confirmCheck.valid) {
    throw new PrivacyRequestError(
      confirmCheck.field === 'confirmLast4' ? 'INVALID_CONFIRMATION' : 'REASON_REQUIRED',
      confirmCheck.message,
      400,
      confirmCheck.field,
    )
  }

  if (params.mode === 'delete') {
    const { result, affectedCourseIds, hadClassSeatRelease, unpublishedStories } =
      await runDeleteTransaction(payload, {
        normalizedPhone,
        reason: confirmCheck.reason,
        user: params.user,
        now,
      })

    await revalidateAffectedPrivacyCaches(payload, {
      affectedCourseIds,
      hadClassSeatRelease,
      unpublishedStories,
    })

    return result
  }

  const { result, affectedCourseIds, unpublishedStories } = await runAnonymizeTransaction(payload, {
    normalizedPhone,
    reason: confirmCheck.reason,
    user: params.user,
    now,
  })

  await revalidateAffectedPrivacyCaches(payload, {
    affectedCourseIds,
    hadClassSeatRelease: false,
    unpublishedStories,
  })

  return result
}

export async function loadRecentPrivacyAuditLogs(
  payload: Payload,
  params: {
    user: PrivacyActorUser | null | undefined
    limit?: number
  },
): Promise<PrivacyAuditLogSummaryRow[]> {
  assertAdminPrivacyAccess(params.user)
  const safeLimit = Math.min(50, Math.max(1, params.limit ?? 15))

  const res = await payload.find({
    collection: 'privacy-audit-logs',
    sort: '-at',
    limit: safeLimit,
    depth: 0,
    overrideAccess: true,
  })

  return res.docs.map((doc) => {
    const action = doc.action as PrivacyAuditAction
    const atIso = typeof doc.at === 'string' ? doc.at : ''
    let atVn = atIso
    if (atIso) {
      try {
        atVn = formatVnDateTime(atIso)
      } catch {
        atVn = atIso
      }
    }
    return {
      id: doc.id,
      action,
      actionLabel: PRIVACY_AUDIT_ACTION_LABELS[action] ?? action,
      maskedPhone: doc.maskedPhone,
      actorName: doc.actorName,
      reason: doc.reason,
      affectedRegistrations: doc.affectedRegistrations,
      affectedActivities: doc.affectedActivities,
      affectedPayments: doc.affectedPayments,
      affectedStudentStories: doc.affectedStudentStories,
      affectedTotal: doc.affectedTotal,
      affectedCodes: doc.affectedCodes ?? null,
      at: atIso,
      atVn,
    }
  })
}
