import type { Payload, Where } from 'payload'

import { isAdminUser, isConsultantUser } from '@/access'
import {
  isValidPreferredMonth,
  REGISTRATION_STATUS_LABELS,
  type ActivityKind,
  type RegistrationStatus,
} from '@/domain/registration'
import { formatAdminVnDateTime } from '@/lib/admin-format'
import { formatVnd } from '@/lib/money'
import { tryNormalizePhone } from '@/lib/phone'
import {
  buildRegistrationQuickFilterWhere,
  getRegistrationAssignmentPanelState,
  type RegistrationAssignmentPanelState,
  type RegistrationQuickFilterKey,
} from '@/lib/registration-assignment'
import {
  getRegistrationPaymentPanelState,
  type RegistrationPaymentPanelState,
} from '@/lib/registration-payments'
import {
  getRegistrationTransitionPanelState,
  type RegistrationTransitionPanelState,
  type TransitionActorUser,
} from '@/lib/registration-transition'
import { extractRelationId } from '@/lib/seo'
import { formatVnDate, formatVnDateTime, getVnDateParts, toUtcIso, toVnYearMonth } from '@/lib/time'
import { parseBankTransferConfig, resolveNapasBankName } from '@/lib/vietqr'

export type RegistrationSearchQuery =
  | { kind: 'empty' }
  | { kind: 'phone_exact'; normalizedPhone: string }
  | { kind: 'phone_partial'; digits: string }
  | { kind: 'code'; codeQuery: string }
  | { kind: 'general'; query: string; codeQuery: string }

export interface RegistrationZaloMessageInput {
  code: string
  courseTitle: string
  className?: string | null
  classStartDateLabel?: string | null
  amountVnd?: number | null
  bankName?: string | null
  accountNumber?: string | null
  accountName?: string | null
}

export interface RegistrationRemainingSummary {
  amountDueVnd: number
  totalPaidVnd: number
  remainingVnd: number
}

export interface RegistrationListFilterInput {
  quickFilter?: RegistrationQuickFilterKey
  status?: RegistrationStatus | ''
  courseId?: number | null
  classId?: number | null
  preferredLocationId?: number | 'none' | null
  preferredMonth?: string | 'any' | 'past' | null
  includeAnyMonth?: boolean
  assigneeId?: number | null
  search?: string
  page?: number
  limit?: number
}

export interface RegistrationListRow {
  id: number
  code: string
  fullName: string
  phone: string
  status: RegistrationStatus
  statusLabel: string
  typeLabel: string
  courseTitle: string
  className: string | null
  assigneeName: string | null
  assigneeInactive: boolean
  lastActivityAtLabel: string
  remainingVnd: number | null
  remainingLabel: string
  isPaidUnderfunded: boolean
  needsRefundOrTransfer: boolean
}

export interface RegistrationListFilterOptions {
  courses: Array<{ id: number; title: string }>
  classes: Array<{ id: number; name: string; courseId: number | null }>
  locations: Array<{ id: number; name: string }>
  assignees: Array<{ id: number; name: string; active: boolean }>
}

export interface RegistrationQuickFilterCounts {
  all: number
  mine: number
  unassigned: number
  inactiveAssignee: number
}

export interface RegistrationListWorkspaceResult {
  docs: RegistrationListRow[]
  totalDocs: number
  page: number
  limit: number
  totalPages: number
  hasNextPage: boolean
  hasPrevPage: boolean
  counts: RegistrationQuickFilterCounts
  isAdmin: boolean
  currentUserId: number
}

export interface RegistrationTimelineItem {
  id: number
  kind: ActivityKind
  kindLabel: string
  actorName: string
  at: string
  atLabel: string
  fromStatusLabel: string | null
  toStatusLabel: string | null
  note: string
}

export interface RegistrationLinkedStudentSummary {
  id: number
  fullName: string
  email: string
}

export interface RegistrationDetailWorkspaceData {
  id: number
  code: string
  status: RegistrationStatus
  statusLabel: string
  type: string
  typeLabel: string
  fullName: string
  phone: string
  telHref: string
  email: string | null
  zalo: string | null
  zaloHref: string | null
  linkedStudent: RegistrationLinkedStudentSummary | null
  studentOptions: RegistrationLinkedStudentSummary[]
  sourceLabel: string
  courseTitle: string
  className: string | null
  classStartDateLabel: string | null
  preferredLocationName: string | null
  preferredMonth: string | null
  preferredSlotLabel: string | null
  note: string | null
  internalNote: string | null
  consentAtLabel: string | null
  nextFollowUpAtLabel: string | null
  nextFollowUpAtInput: string | null
  lastActivityAtLabel: string
  needsRefundOrTransfer: boolean
  certificateNumber: string | null
  isAdmin: boolean
  zaloMessage: string
  canAddQuickNote: boolean
  needsClaim: boolean
  assignmentState: RegistrationAssignmentPanelState | null
  transitionState: RegistrationTransitionPanelState | null
  paymentState: RegistrationPaymentPanelState | null
  timeline: RegistrationTimelineItem[]
}

export const REGISTRATION_TYPE_LABELS: Record<string, string> = {
  class: 'Đăng ký lớp',
  waitlist: 'Chờ đợt sau',
  early_bird: 'Đăng ký sớm',
}

export const REGISTRATION_SOURCE_LABELS: Record<string, string> = {
  web: 'Website',
  phone: 'Gọi điện',
  zalo: 'Zalo',
  facebook: 'Facebook',
  manual: 'Nhập tay',
  walk_in: 'Trực tiếp',
  other: 'Nguồn khác',
}

export const PREFERRED_SLOT_LABELS: Record<string, string> = {
  weekend: 'Cuối tuần (T7–CN)',
  weekday: 'Ngày thường (T2–T6)',
  flexible: 'Linh hoạt',
}

export const ACTIVITY_KIND_LABELS: Record<ActivityKind, string> = {
  status_change: 'Chuyển trạng thái',
  call: 'Cuộc gọi tư vấn',
  note: 'Ghi chú chăm sóc',
  resubmit: 'Khách gửi lại biểu mẫu',
  assign: 'Phân công phụ trách',
  payment: 'Khoản thu học phí',
}

function extractNumericId(raw: unknown): number | undefined {
  const id = extractRelationId(raw)
  if (typeof id === 'number' && Number.isInteger(id)) {
    return id
  }
  if (typeof id === 'string' && /^\d+$/.test(id.trim())) {
    return Number(id.trim())
  }
  return undefined
}

/**
 * Normalizes a raw admin search input into a structured query:
 * - Vietnamese mobile phones in any format (`0912 345 678`, `+84912345678`, `84 912-345.678`)
 *   normalize to canonical `0xxxxxxxxx` for exact match.
 * - Partial phone strings (`+84 912 345`, `0912 345`) normalize prefix `+84`/`84` -> `0` and strip separators.
 * - Registration codes (`bay-2612-a2b3`, `BAY-2612`) normalize to uppercase.
 */
export function parseRegistrationSearchQuery(raw: string): RegistrationSearchQuery {
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return { kind: 'empty' }
  }

  // 1. Exact Vietnamese mobile phone via canonical normalizer
  const normalizedPhone = tryNormalizePhone(trimmed)
  if (normalizedPhone) {
    return { kind: 'phone_exact', normalizedPhone }
  }

  // 2. Partial phone fragment (only digits, +, spaces, dashes, dots, parens)
  if (/^[+\d\s().-]+$/.test(trimmed)) {
    let digits = trimmed.replace(/\D/g, '')
    if (trimmed.startsWith('+') && digits.startsWith('84')) {
      digits = `0${digits.slice(2)}`
    } else if (digits.startsWith('84') && digits.length >= 6) {
      digits = `0${digits.slice(2)}`
    }
    if (digits.length >= 3) {
      return { kind: 'phone_partial', digits }
    }
  }

  // 3. Registration code prefix (BAY-...)
  const upper = trimmed.toUpperCase()
  if (upper.startsWith('BAY')) {
    return { kind: 'code', codeQuery: upper }
  }

  return {
    kind: 'general',
    query: trimmed,
    codeQuery: upper,
  }
}

/**
 * Builds a clean Vietnamese Zalo message ready to send to the student containing:
 * course title, class name, start date (VN), amount to transfer, bank account,
 * account holder name, and transfer content = registration code.
 * Never includes customer phone, email, or name PII.
 */
export function buildRegistrationZaloMessage(input: RegistrationZaloMessageInput): string {
  const lines: string[] = [
    'BAY Academy xin gửi thông tin đăng ký khóa học:',
    `- Khóa học: ${input.courseTitle.trim()}`,
  ]

  const className = input.className?.trim()
  const startDate = input.classStartDateLabel?.trim()
  if (className && startDate) {
    lines.push(`- Lớp học: ${className} (Khai giảng: ${startDate})`)
  } else if (className) {
    lines.push(`- Lớp học: ${className}`)
  } else if (startDate) {
    lines.push(`- Ngày khai giảng: ${startDate}`)
  }

  if (
    typeof input.amountVnd === 'number' &&
    Number.isSafeInteger(input.amountVnd) &&
    input.amountVnd > 0
  ) {
    lines.push(`- Số tiền cần chuyển: ${formatVnd(input.amountVnd)}`)
  }

  const bankName = input.bankName?.trim()
  const accountNumber = input.accountNumber?.trim()
  const accountName = input.accountName?.trim()
  if (bankName) {
    lines.push(`- Ngân hàng: ${bankName}`)
  }
  if (accountNumber) {
    lines.push(`- Số tài khoản: ${accountNumber}`)
  }
  if (accountName) {
    lines.push(`- Tên chủ tài khoản: ${accountName}`)
  }

  lines.push(`- Nội dung chuyển khoản: ${input.code.trim()}`)

  return lines.join('\n')
}

/**
 * Builds a safe `https://zalo.me/...` link from either a Vietnamese phone number
 * or an existing `zalo.me` URL. Rejects arbitrary schemes (e.g. `javascript:`).
 */
export function buildZaloContactUrl(raw: string | null | undefined): string | null {
  if (!raw) {
    return null
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return null
  }

  const normalizedPhone = tryNormalizePhone(trimmed)
  if (normalizedPhone) {
    return `https://zalo.me/${normalizedPhone}`
  }

  if (/^https?:\/\/(www\.)?zalo\.me\/[A-Za-z0-9._-]+$/i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, 'https://')
  }

  return null
}

/**
 * Computes remaining tuition VND for display in list rows and workspace headers.
 * Returns null for pre-hold registrations that do not yet have an assigned `amountDueVnd`.
 */
export function computeRegistrationRemainingSummary(params: {
  status: RegistrationStatus
  amountDueVnd?: number | null
  classPriceVnd?: number | null
  totalRecordedPaidVnd: number
}): RegistrationRemainingSummary | null {
  const totalPaidVnd = Math.max(0, Math.trunc(params.totalRecordedPaidVnd))
  const hasExplicitDue =
    typeof params.amountDueVnd === 'number' &&
    Number.isSafeInteger(params.amountDueVnd) &&
    params.amountDueVnd >= 0

  if (params.status === 'HELD' || params.status === 'PAID') {
    const fallbackClassPrice =
      typeof params.classPriceVnd === 'number' &&
      Number.isSafeInteger(params.classPriceVnd) &&
      params.classPriceVnd >= 0
        ? params.classPriceVnd
        : 0
    const amountDueVnd = hasExplicitDue ? (params.amountDueVnd as number) : fallbackClassPrice
    return {
      amountDueVnd,
      totalPaidVnd,
      remainingVnd: Math.max(0, amountDueVnd - totalPaidVnd),
    }
  }

  if (hasExplicitDue && (params.amountDueVnd as number) > 0) {
    const amountDueVnd = params.amountDueVnd as number
    return {
      amountDueVnd,
      totalPaidVnd,
      remainingVnd: Math.max(0, amountDueVnd - totalPaidVnd),
    }
  }

  return null
}

function isAuthorizedCrmUser(user: TransitionActorUser | null | undefined): boolean {
  if (!user || user.active === false) {
    return false
  }
  return isAdminUser(user) || isConsultantUser(user)
}

export async function loadRegistrationQuickFilterCounts(
  payload: Payload,
  user: TransitionActorUser,
): Promise<RegistrationQuickFilterCounts> {
  const isAdmin = isAdminUser(user)
  const userId = extractNumericId(user.id) ?? 0

  const [allRes, mineRes, unassignedRes, inactiveRes] = await Promise.all([
    payload.count({
      collection: 'registrations',
      user: user as never,
      overrideAccess: false,
    }),
    payload.count({
      collection: 'registrations',
      where: buildRegistrationQuickFilterWhere('mine', { userId }),
      user: user as never,
      overrideAccess: false,
    }),
    payload.count({
      collection: 'registrations',
      where: buildRegistrationQuickFilterWhere('unassigned', { userId }),
      user: user as never,
      overrideAccess: false,
    }),
    isAdmin
      ? payload.count({
          collection: 'registrations',
          where: buildRegistrationQuickFilterWhere('inactive_assignee', {
            userId,
            isAdmin: true,
          }),
          user: user as never,
          overrideAccess: false,
        })
      : Promise.resolve({ totalDocs: 0 }),
  ])

  return {
    all: allRes.totalDocs,
    mine: mineRes.totalDocs,
    unassigned: unassignedRes.totalDocs,
    inactiveAssignee: inactiveRes.totalDocs,
  }
}

export async function loadRegistrationListFilterOptions(
  payload: Payload,
  user: TransitionActorUser | null | undefined,
): Promise<RegistrationListFilterOptions> {
  if (!isAuthorizedCrmUser(user)) {
    return { courses: [], classes: [], locations: [], assignees: [] }
  }

  const isAdmin = isAdminUser(user)

  const [coursesRes, classesRes, locationsRes, usersRes] = await Promise.all([
    payload.find({
      collection: 'courses',
      sort: 'title',
      limit: 200,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'classes',
      sort: '-startDate',
      limit: 300,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'locations',
      sort: 'name',
      limit: 200,
      depth: 0,
      overrideAccess: true,
    }),
    isAdmin
      ? payload.find({
          collection: 'users',
          where: {
            roles: { in: ['admin', 'consultant'] },
          },
          sort: 'name',
          limit: 100,
          depth: 0,
          overrideAccess: true,
        })
      : Promise.resolve({ docs: [] }),
  ])

  return {
    courses: coursesRes.docs.map((c) => ({ id: c.id, title: c.title })),
    classes: classesRes.docs.map((cls) => ({
      id: cls.id,
      name: cls.name,
      courseId: extractNumericId(cls.course) ?? null,
    })),
    locations: locationsRes.docs.map((loc) => ({ id: loc.id, name: loc.name })),
    assignees: usersRes.docs.map((u) => ({
      id: u.id,
      name: (typeof u.name === 'string' && u.name.trim()) || u.email,
      active: u.active !== false,
    })),
  }
}

/**
 * Server-side paginated registration list query respecting Payload access control (`overrideAccess: false`),
 * normalized phone / code search (without exposing PII in URLs), filters, default `-lastActivityAt` sort,
 * and batch-calculated remaining VND per row.
 */
export async function queryRegistrationListWorkspace(
  payload: Payload,
  params: {
    user: TransitionActorUser | null | undefined
    filters?: RegistrationListFilterInput
    now?: Date
  },
): Promise<RegistrationListWorkspaceResult | null> {
  if (!isAuthorizedCrmUser(params.user) || !params.user) {
    return null
  }

  const user = params.user
  const isAdmin = isAdminUser(user)
  const currentUserId = extractNumericId(user.id)
  if (currentUserId === undefined) {
    return null
  }

  const filters = params.filters ?? {}
  const page = Math.max(1, Math.trunc(filters.page ?? 1))
  const limit = Math.min(50, Math.max(1, Math.trunc(filters.limit ?? 20)))
  const quickFilter: RegistrationQuickFilterKey = filters.quickFilter ?? 'all'

  const conditions: Where[] = []

  // Quick assignment filter (reuses E5-06 helper)
  const quickWhere = buildRegistrationQuickFilterWhere(quickFilter, {
    userId: currentUserId,
    isAdmin,
  })
  if (Object.keys(quickWhere).length > 0) {
    conditions.push(quickWhere)
  }

  if (filters.status) {
    conditions.push({ status: { equals: filters.status } })
  }
  if (typeof filters.courseId === 'number' && Number.isInteger(filters.courseId)) {
    conditions.push({ course: { equals: filters.courseId } })
  }
  if (typeof filters.classId === 'number' && Number.isInteger(filters.classId)) {
    conditions.push({ class: { equals: filters.classId } })
  }
  if (
    typeof filters.preferredLocationId === 'number' &&
    Number.isInteger(filters.preferredLocationId) &&
    filters.preferredLocationId > 0
  ) {
    conditions.push({ preferredLocation: { equals: filters.preferredLocationId } })
  } else if (filters.preferredLocationId === 'none') {
    conditions.push({ preferredLocation: { exists: false } })
  }

  if (filters.preferredMonth === 'any') {
    conditions.push({
      or: [{ preferredMonth: { exists: false } }, { preferredMonth: { equals: '' } }],
    })
  } else if (filters.preferredMonth === 'past') {
    const currentVnMonth = toVnYearMonth(params.now ?? new Date())
    conditions.push({
      and: [
        { preferredMonth: { exists: true } },
        { preferredMonth: { not_equals: '' } },
        { preferredMonth: { less_than: currentVnMonth } },
      ],
    })
  } else if (
    typeof filters.preferredMonth === 'string' &&
    isValidPreferredMonth(filters.preferredMonth)
  ) {
    const normalizedMonth = filters.preferredMonth.trim()
    if (filters.includeAnyMonth === true) {
      conditions.push({
        or: [
          { preferredMonth: { equals: normalizedMonth } },
          { preferredMonth: { exists: false } },
          { preferredMonth: { equals: '' } },
        ],
      })
    } else {
      conditions.push({ preferredMonth: { equals: normalizedMonth } })
    }
  }
  if (
    quickFilter === 'all' &&
    isAdmin &&
    typeof filters.assigneeId === 'number' &&
    Number.isInteger(filters.assigneeId)
  ) {
    conditions.push({ assignedTo: { equals: filters.assigneeId } })
  }

  const parsedSearch = parseRegistrationSearchQuery(filters.search ?? '')
  if (parsedSearch.kind === 'phone_exact') {
    conditions.push({ phone: { equals: parsedSearch.normalizedPhone } })
  } else if (parsedSearch.kind === 'phone_partial') {
    conditions.push({ phone: { contains: parsedSearch.digits } })
  } else if (parsedSearch.kind === 'code') {
    conditions.push({ code: { contains: parsedSearch.codeQuery } })
  } else if (parsedSearch.kind === 'general') {
    conditions.push({
      or: [
        { code: { contains: parsedSearch.codeQuery } },
        { fullName: { contains: parsedSearch.query } },
      ],
    })
  }

  const where: Where | undefined =
    conditions.length === 0
      ? undefined
      : conditions.length === 1
        ? conditions[0]
        : { and: conditions }

  const [listRes, counts] = await Promise.all([
    payload.find({
      collection: 'registrations',
      where,
      sort: '-lastActivityAt',
      page,
      limit,
      depth: 1,
      user: user as never,
      overrideAccess: false,
    }),
    loadRegistrationQuickFilterCounts(payload, user),
  ])

  const pageIds = listRes.docs.map((doc) => doc.id)
  const paidByRegId = new Map<number, number>()

  if (pageIds.length > 0) {
    const paymentsRes = await payload.find({
      collection: 'payments',
      where: {
        and: [{ registration: { in: pageIds } }, { status: { equals: 'recorded' } }],
      },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    })
    for (const payment of paymentsRes.docs) {
      const regId = extractNumericId(payment.registration)
      if (regId === undefined) {
        continue
      }
      const amt = typeof payment.amountVnd === 'number' ? Math.trunc(payment.amountVnd) : 0
      paidByRegId.set(regId, (paidByRegId.get(regId) ?? 0) + amt)
    }
  }

  const docs: RegistrationListRow[] = listRes.docs.map((reg) => {
    const status = reg.status as RegistrationStatus
    const courseObj =
      reg.course && typeof reg.course === 'object' ? (reg.course as { title?: string }) : null
    const classObj =
      reg.class && typeof reg.class === 'object'
        ? (reg.class as { name?: string; priceVnd?: number | null })
        : null
    const assigneeObj =
      reg.assignedTo && typeof reg.assignedTo === 'object'
        ? (reg.assignedTo as { name?: string | null; email?: string | null; active?: boolean })
        : null

    const totalPaidVnd = paidByRegId.get(reg.id) ?? 0
    const remainingSummary = computeRegistrationRemainingSummary({
      status,
      amountDueVnd: reg.amountDueVnd,
      classPriceVnd: classObj?.priceVnd ?? null,
      totalRecordedPaidVnd: totalPaidVnd,
    })

    const isPaidUnderfunded =
      status === 'PAID' && remainingSummary !== null && remainingSummary.remainingVnd > 0

    let remainingLabel = '—'
    if (remainingSummary !== null) {
      remainingLabel = isPaidUnderfunded
        ? `Thiếu ${formatVnd(remainingSummary.remainingVnd)}`
        : formatVnd(remainingSummary.remainingVnd)
    }

    const lastActivityIso = reg.lastActivityAt || reg.createdAt

    return {
      id: reg.id,
      code: reg.code,
      fullName: reg.fullName,
      phone: reg.phone,
      status,
      statusLabel: REGISTRATION_STATUS_LABELS[status],
      typeLabel: REGISTRATION_TYPE_LABELS[reg.type] ?? reg.type,
      courseTitle: courseObj?.title?.trim() || '—',
      className: classObj?.name?.trim() || null,
      assigneeName: assigneeObj?.name?.trim() || assigneeObj?.email?.trim() || null,
      assigneeInactive: assigneeObj ? assigneeObj.active === false : false,
      lastActivityAtLabel: formatAdminVnDateTime(lastActivityIso),
      remainingVnd: remainingSummary?.remainingVnd ?? null,
      remainingLabel,
      isPaidUnderfunded,
      needsRefundOrTransfer: reg.needsRefundOrTransfer === true,
    }
  })

  return {
    docs,
    totalDocs: listRes.totalDocs,
    page: listRes.page ?? page,
    limit: listRes.limit,
    totalPages: listRes.totalPages,
    hasNextPage: listRes.hasNextPage,
    hasPrevPage: listRes.hasPrevPage,
    counts,
    isAdmin,
    currentUserId,
  }
}

/**
 * Loads the complete 1-screen registration detail workspace state by composing
 * existing E5-04, E5-05, E5-06, and E5-07 read loaders with timeline activities
 * and pre-composed Vietnamese Zalo transfer instructions.
 */
export async function getRegistrationDetailWorkspace(
  payload: Payload,
  params: {
    registrationId: number | string
    user: TransitionActorUser | null | undefined
  },
): Promise<RegistrationDetailWorkspaceData | null> {
  if (!isAuthorizedCrmUser(params.user) || !params.user) {
    return null
  }

  const numericRegId = extractNumericId(params.registrationId)
  if (numericRegId === undefined) {
    return null
  }

  const user = params.user
  const registration = await payload
    .findByID({
      collection: 'registrations',
      id: numericRegId,
      depth: 1,
      user: user as never,
      overrideAccess: false,
    })
    .catch(() => null)

  if (!registration) {
    return null
  }

  const [assignmentState, transitionState, paymentState, activitiesRes, siteSettings, studentsRes] =
    await Promise.all([
      getRegistrationAssignmentPanelState(payload, { registrationId: registration.id, user }),
      getRegistrationTransitionPanelState(payload, { registrationId: registration.id, user }),
      getRegistrationPaymentPanelState(payload, { registrationId: registration.id, user }),
      payload.find({
        collection: 'registration-activities',
        where: {
          registration: { equals: registration.id },
        },
        sort: '-at',
        limit: 100,
        depth: 1,
        user: user as never,
        overrideAccess: false,
      }),
      payload
        .findGlobal({
          slug: 'site-settings',
          depth: 0,
          overrideAccess: true,
        })
        .catch(() => null),
      payload
        .find({
          collection: 'students',
          sort: 'fullName',
          limit: 200,
          depth: 0,
          select: {
            fullName: true,
            email: true,
          },
          user: user as never,
          overrideAccess: false,
        })
        .catch(() => ({ docs: [] })),
    ])

  const status = registration.status as RegistrationStatus
  const courseObj =
    registration.course && typeof registration.course === 'object'
      ? (registration.course as { title?: string })
      : null
  const classObj =
    registration.class && typeof registration.class === 'object'
      ? (registration.class as {
          name?: string
          startDate?: string | null
          priceVnd?: number | null
        })
      : null
  const prefLocObj =
    registration.preferredLocation && typeof registration.preferredLocation === 'object'
      ? (registration.preferredLocation as { name?: string })
      : null

  const courseTitle = courseObj?.title?.trim() || 'Khóa học BAY Academy'
  const className = classObj?.name?.trim() || null
  const classStartDateLabel = classObj?.startDate ? formatVnDate(classObj.startDate) : null

  const bank = parseBankTransferConfig(siteSettings?.bank)
  const bankName = bank ? resolveNapasBankName(bank.bankBin) : null

  // Determine transfer amount for Zalo message:
  // - On HELD/PAID with remaining balance > 0 -> exact remaining VND
  // - Otherwise fallback to explicit amountDueVnd or linked class priceVnd
  let zaloAmountVnd: number | null = null
  if (paymentState && paymentState.summary.remainingVnd > 0) {
    zaloAmountVnd = paymentState.summary.remainingVnd
  } else if (
    typeof registration.amountDueVnd === 'number' &&
    Number.isSafeInteger(registration.amountDueVnd) &&
    registration.amountDueVnd > 0
  ) {
    zaloAmountVnd = registration.amountDueVnd
  } else if (
    typeof classObj?.priceVnd === 'number' &&
    Number.isSafeInteger(classObj.priceVnd) &&
    classObj.priceVnd > 0
  ) {
    zaloAmountVnd = classObj.priceVnd
  }

  const zaloMessage = buildRegistrationZaloMessage({
    code: registration.code,
    courseTitle,
    className,
    classStartDateLabel,
    amountVnd: zaloAmountVnd,
    bankName,
    accountNumber: bank?.accountNumber ?? null,
    accountName: bank?.accountName ?? null,
  })

  const assigneeId = extractNumericId(registration.assignedTo)
  const actorUserId = extractNumericId(user.id)
  const isAdmin = isAdminUser(user)
  const needsClaim = !isAdmin && assigneeId === undefined
  const canAddQuickNote = isAdmin || (assigneeId !== undefined && assigneeId === actorUserId)

  const timeline: RegistrationTimelineItem[] = activitiesRes.docs.map((act) => {
    const kind = act.kind as ActivityKind
    const actorObj =
      act.actor && typeof act.actor === 'object'
        ? (act.actor as { name?: string | null; email?: string | null })
        : null
    const fromStatus = act.fromStatus as RegistrationStatus | null | undefined
    const toStatus = act.toStatus as RegistrationStatus | null | undefined

    return {
      id: act.id,
      kind,
      kindLabel: ACTIVITY_KIND_LABELS[kind] ?? kind,
      actorName: actorObj?.name?.trim() || actorObj?.email?.trim() || 'Hệ thống',
      at: act.at,
      atLabel: formatVnDateTime(act.at),
      fromStatusLabel: fromStatus ? REGISTRATION_STATUS_LABELS[fromStatus] : null,
      toStatusLabel: toStatus ? REGISTRATION_STATUS_LABELS[toStatus] : null,
      note: act.note,
    }
  })

  const normalizedPhone = registration.phone.trim()
  const rawZalo = registration.zalo?.trim() || null

  const studentObj =
    registration.student && typeof registration.student === 'object'
      ? (registration.student as { id?: number; fullName?: string; email?: string })
      : null
  const linkedStudent: RegistrationLinkedStudentSummary | null =
    studentObj && typeof studentObj.id === 'number'
      ? {
          id: studentObj.id,
          fullName:
            studentObj.fullName?.trim() || studentObj.email?.trim() || `Học viên #${studentObj.id}`,
          email: studentObj.email?.trim() || '',
        }
      : null

  const studentOptions: RegistrationLinkedStudentSummary[] = studentsRes.docs.map((doc) => ({
    id: doc.id,
    fullName: doc.fullName?.trim() || doc.email?.trim() || `Học viên #${doc.id}`,
    email: doc.email?.trim() || '',
  }))
  if (linkedStudent && !studentOptions.some((opt) => opt.id === linkedStudent.id)) {
    studentOptions.unshift(linkedStudent)
  }

  return {
    id: registration.id,
    code: registration.code,
    status,
    statusLabel: REGISTRATION_STATUS_LABELS[status],
    type: registration.type,
    typeLabel: REGISTRATION_TYPE_LABELS[registration.type] ?? registration.type,
    fullName: registration.fullName,
    phone: normalizedPhone,
    telHref: `tel:${normalizedPhone}`,
    email: registration.email?.trim() || null,
    zalo: rawZalo,
    zaloHref: buildZaloContactUrl(rawZalo || normalizedPhone),
    linkedStudent,
    studentOptions,
    sourceLabel: REGISTRATION_SOURCE_LABELS[registration.source] ?? registration.source,
    courseTitle,
    className,
    classStartDateLabel,
    preferredLocationName: prefLocObj?.name?.trim() || null,
    preferredMonth: registration.preferredMonth?.trim() || null,
    preferredSlotLabel: registration.preferredSlot
      ? (PREFERRED_SLOT_LABELS[registration.preferredSlot] ?? registration.preferredSlot)
      : null,
    note: registration.note?.trim() || null,
    internalNote: registration.internalNote?.trim() || null,
    consentAtLabel: registration.consentAt ? formatVnDateTime(registration.consentAt) : null,
    nextFollowUpAtLabel: registration.nextFollowUpAt
      ? formatVnDateTime(registration.nextFollowUpAt)
      : null,
    nextFollowUpAtInput: registration.nextFollowUpAt
      ? (() => {
          const p = getVnDateParts(registration.nextFollowUpAt)
          const pad = (n: number) => String(n).padStart(2, '0')
          return `${String(p.year).padStart(4, '0')}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
        })()
      : null,
    lastActivityAtLabel: formatVnDateTime(registration.lastActivityAt || registration.createdAt),
    needsRefundOrTransfer: registration.needsRefundOrTransfer === true,
    certificateNumber:
      typeof registration.certificateNumber === 'string' &&
      registration.certificateNumber.trim().length > 0
        ? registration.certificateNumber.trim()
        : null,
    isAdmin,
    zaloMessage,
    canAddQuickNote,
    needsClaim,
    assignmentState,
    transitionState,
    paymentState,
    timeline,
  }
}

/**
 * Appends a quick `note` or `call` activity directly via Payload's existing
 * `registration-activities` access control and E5-06 ownership hooks (no business logic bypassed),
 * and refreshes `lastActivityAt` on the registration.
 */
export async function addQuickRegistrationActivityNote(
  payload: Payload,
  params: {
    registrationId: number | string
    kind: 'note' | 'call'
    note: string
    user: TransitionActorUser | null | undefined
  },
): Promise<{ item: RegistrationTimelineItem }> {
  if (!isAuthorizedCrmUser(params.user) || !params.user) {
    throw new Error('FORBIDDEN')
  }
  const numericRegId = extractNumericId(params.registrationId)
  if (numericRegId === undefined) {
    throw new Error('NOT_FOUND')
  }

  const trimmedNote = params.note.trim()
  if (trimmedNote.length === 0) {
    throw new Error('EMPTY_NOTE')
  }

  const nowUtcIso = toUtcIso(new Date())

  const created = await payload.create({
    collection: 'registration-activities',
    data: {
      registration: numericRegId,
      kind: params.kind,
      note: trimmedNote,
      at: nowUtcIso,
    },
    depth: 1,
    user: params.user as never,
    overrideAccess: false,
  })

  // Keep list ordering in sync without bypassing registration update access
  await payload
    .update({
      collection: 'registrations',
      id: numericRegId,
      data: {
        lastActivityAt: created.at || nowUtcIso,
      },
      depth: 0,
      user: params.user as never,
      overrideAccess: false,
    })
    .catch(() => {})

  const actorObj =
    created.actor && typeof created.actor === 'object'
      ? (created.actor as { name?: string | null; email?: string | null })
      : null

  return {
    item: {
      id: created.id,
      kind: params.kind,
      kindLabel: ACTIVITY_KIND_LABELS[params.kind],
      actorName: actorObj?.name?.trim() || actorObj?.email?.trim() || 'Nhân sự',
      at: created.at,
      atLabel: formatVnDateTime(created.at),
      fromStatusLabel: null,
      toStatusLabel: null,
      note: created.note,
    },
  }
}
