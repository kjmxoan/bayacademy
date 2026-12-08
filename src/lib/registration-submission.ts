import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import {
  computeClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
  isClassAcceptingRegistration,
} from '@/domain/class'
import {
  buildResubmitActivityNote,
  computeDedupeLockKeys,
  createPublicRegistrationSchema,
  evaluateAntiSpamSignals,
  GENERIC_ANTI_SPAM_MESSAGE,
  getVnDayStartUtcIso,
  getVnNextDayStartUtcIso,
  IP_RATE_LIMIT_MAX,
  IP_RATE_LIMIT_WINDOW_MS,
  OPEN_REGISTRATION_STATUSES,
  PHONE_DAILY_LIMIT_MAX,
  type PublicRegistrationActionInput,
  type PublicRegistrationActionResult,
  type PublicRegistrationFieldName,
  SlidingWindowRateLimiter,
} from '@/domain/registration'
import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import { requireTxDb } from '@/lib/db-tx'
import { extractRelationId } from '@/lib/seo'
import { formatVnDate, toUtcIso } from '@/lib/time'

const defaultIpRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: IP_RATE_LIMIT_MAX,
  windowMs: IP_RATE_LIMIT_WINDOW_MS,
})

const SUCCESS_CONFIRMATION_MESSAGE =
  'Chưa giữ chỗ — tư vấn viên sẽ gọi xác nhận trong giờ làm việc.'

export function resetRegistrationIpRateLimiter(): void {
  defaultIpRateLimiter.reset()
}

function extractFieldErrors(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
): Partial<Record<PublicRegistrationFieldName, string>> {
  const fieldErrors: Partial<Record<PublicRegistrationFieldName, string>> = {}
  const allowedFields = new Set<PublicRegistrationFieldName>([
    'type',
    'courseId',
    'classId',
    'fullName',
    'phone',
    'email',
    'zalo',
    'preferredLocationId',
    'preferredMonth',
    'preferredSlot',
    'note',
    'consentConfirmed',
  ])

  for (const issue of issues) {
    const firstKey = issue.path[0]
    if (
      typeof firstKey === 'string' &&
      allowedFields.has(firstKey as PublicRegistrationFieldName)
    ) {
      const fieldKey = firstKey as PublicRegistrationFieldName
      if (!fieldErrors[fieldKey]) {
        fieldErrors[fieldKey] = issue.message
      }
    }
  }

  return fieldErrors
}

function extractNumericRelationIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const ids: number[] = []
  for (const entry of raw) {
    const id = extractRelationId(entry)
    if (typeof id === 'number' && Number.isInteger(id)) {
      ids.push(id)
    } else if (typeof id === 'string' && /^\d+$/.test(id)) {
      ids.push(Number(id))
    }
  }
  return ids
}

function extractNumericId(raw: unknown): number | undefined {
  const id = extractRelationId(raw)
  if (typeof id === 'number' && Number.isInteger(id)) {
    return id
  }
  if (typeof id === 'string' && /^\d+$/.test(id)) {
    return Number(id)
  }
  return undefined
}

export async function acquireDedupeAdvisoryLock(
  payload: Payload,
  transactionID: string | number,
  normalizedPhone: string,
  courseId: number,
): Promise<void> {
  const txDb = requireTxDb(payload, transactionID)
  const [key1, key2] = computeDedupeLockKeys(normalizedPhone, courseId)
  await txDb.execute(sql`SELECT pg_advisory_xact_lock(${key1}, ${key2})`)
}

/**
 * E5-02 + E5-03 server-authoritative submission core (BR-REG-01, BR-REG-02, BR-REG-03;
 * AC-REG-01, AC-REG-02, AC-REG-03, AC-REG-04, AC-REG-15).
 *
 * Security & concurrency invariants:
 * - Never trusts client validation, class availability, code, or status.
 * - Uses scoped `overrideAccess: true` strictly inside this controlled submission flow.
 * - Serializes concurrent (phone, course) submissions inside a PostgreSQL transaction with
 *   `pg_advisory_xact_lock` (backed by DB partial unique index) so duplicate open tickets can never exist.
 * - Daily per-phone quota (3/VN day) counts both new registrations and `resubmit` activities.
 * - Never returns PII (phone, email, zalo, fullName) in responses, never reveals prior registration
 *   status or phone existence, and never logs PII.
 */
export async function submitPublicRegistrationCore(params: {
  payload: Payload
  input: PublicRegistrationActionInput
  clientIp: string
  now?: Date
  ipRateLimiter?: SlidingWindowRateLimiter
}): Promise<PublicRegistrationActionResult> {
  const { payload, input, clientIp } = params
  const now = params.now ?? new Date()
  const nowMs = now.getTime()
  const ipLimiter = params.ipRateLimiter ?? defaultIpRateLimiter

  // 1. Pre-check IP rate limit (read-only) before processing further
  if (!ipLimiter.check(clientIp, nowMs).allowed) {
    return { ok: false, error: GENERIC_ANTI_SPAM_MESSAGE }
  }

  // 2. Anti-spam checks: hidden honeypot + minimum 3-second fill time
  const antiSpam = evaluateAntiSpamSignals({
    honeypot: input.honeypot,
    startedAt: input.startedAt,
    nowMs,
  })
  if (!antiSpam.ok) {
    ipLimiter.consume(clientIp, nowMs)
    return { ok: false, error: GENERIC_ANTI_SPAM_MESSAGE }
  }

  // 3. Full server-side Zod validation & VN phone normalization (AC-REG-02, AC-REG-03)
  const schema = createPublicRegistrationSchema(now)
  const parsedResult = schema.safeParse(input)
  if (!parsedResult.success) {
    const fieldErrors = extractFieldErrors(parsedResult.error.issues)
    const firstMessage =
      parsedResult.error.issues[0]?.message ?? 'Vui lòng kiểm tra lại thông tin đã nhập.'
    return {
      ok: false,
      error: firstMessage,
      fieldErrors,
    }
  }

  const parsed = parsedResult.data

  // 4. Consume IP sliding-window quota (AC-REG-15: max 5 per 10 minutes per IP)
  if (!ipLimiter.consume(clientIp, nowMs).allowed) {
    return { ok: false, error: GENERIC_ANTI_SPAM_MESSAGE }
  }

  // 5. Verify target course exists and is published (BR-REG-01)
  const course = await payload
    .findByID({
      collection: 'courses',
      id: parsed.courseId,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!course || course._status !== 'published') {
    return {
      ok: false,
      error: 'Khóa học hiện không mở đăng ký. Vui lòng tải lại trang và thử lại.',
    }
  }

  if (parsed.type !== 'class' && course.acceptsWaitlist === false) {
    return {
      ok: false,
      error:
        'Khóa học hiện chưa mở đăng ký sớm hoặc danh sách chờ. Vui lòng liên hệ trực tiếp qua Zalo/Hotline.',
    }
  }

  let validatedClassId: number | undefined
  let validatedClassName: string | null = null
  let validatedStartDateLabel: string | null = null
  let referencedWaitlistClassName: string | null = null
  let referencedWaitlistLocationId: number | undefined

  if (parsed.type === 'class') {
    if (parsed.classId === undefined) {
      return {
        ok: false,
        error: 'Vui lòng chọn đợt khai giảng bạn muốn đăng ký.',
        fieldErrors: { classId: 'Vui lòng chọn đợt khai giảng bạn muốn đăng ký.' },
      }
    }

    const [targetClass, settings] = await Promise.all([
      payload
        .findByID({
          collection: 'classes',
          id: parsed.classId,
          depth: 0,
          overrideAccess: true,
        })
        .catch(() => null),
      payload.findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      }),
    ])

    if (!targetClass || targetClass._status !== 'published') {
      return {
        ok: false,
        error: 'Đợt khai giảng đã chọn không còn tồn tại. Vui lòng chọn đợt khác.',
        fieldErrors: { classId: 'Đợt khai giảng không hợp lệ.' },
      }
    }

    if (targetClass.publishStatus === 'cancelled') {
      return {
        ok: false,
        error:
          'Đợt khai giảng này đã bị hủy và không còn nhận đăng ký. Vui lòng chọn đợt khác hoặc đăng ký chờ đợt sau.',
        fieldErrors: { classId: 'Đợt khai giảng đã bị hủy.' },
      }
    }

    if (targetClass.publishStatus === 'hidden') {
      return {
        ok: false,
        error: 'Đợt khai giảng đã chọn hiện không còn mở đăng ký. Vui lòng chọn đợt khác.',
        fieldErrors: { classId: 'Đợt khai giảng không khả dụng.' },
      }
    }

    const classCourseId = extractNumericId(targetClass.course)
    if (classCourseId !== course.id) {
      return {
        ok: false,
        error: 'Đợt khai giảng không thuộc khóa học đã chọn.',
        fieldErrors: { classId: 'Đợt khai giảng không hợp lệ.' },
      }
    }

    const seatsTakenMap = await loadSeatsTakenByClassIds(payload, [targetClass.id])
    const seatsTaken = seatsTakenMap.get(String(targetClass.id)) ?? 0
    const almostFullSeats =
      typeof settings.thresholds?.almostFullSeats === 'number'
        ? settings.thresholds.almostFullSeats
        : DEFAULT_ALMOST_FULL_SEATS

    const computed = computeClassStatus(
      {
        _status: targetClass._status,
        publishStatus: targetClass.publishStatus ?? null,
        startDate: targetClass.startDate,
        endDate: targetClass.endDate ?? null,
        registrationDeadline: targetClass.registrationDeadline ?? null,
        capacity: targetClass.capacity,
        manuallyClosed: targetClass.manuallyClosed === true,
        postponed: targetClass.postponed === true,
      },
      {
        now,
        seatsTaken,
        almostFullSeats,
      },
    )

    if (!isClassAcceptingRegistration(computed.enrollmentStatus)) {
      return {
        ok: false,
        error:
          'Đợt khai giảng này đã đủ chỗ hoặc đã đóng đăng ký. Vui lòng chọn đợt khác hoặc đăng ký chờ đợt sau.',
        fieldErrors: {
          classId: 'Đợt khai giảng đã đủ chỗ hoặc đã đóng đăng ký.',
        },
      }
    }

    validatedClassId = targetClass.id
    validatedClassName = targetClass.name
    validatedStartDateLabel = targetClass.startDate ? formatVnDate(targetClass.startDate) : null
  } else {
    // Waitlist / early_bird: optionally verify referenced full class (for context & default location)
    if (parsed.classId !== undefined) {
      const refClass = await payload
        .findByID({
          collection: 'classes',
          id: parsed.classId,
          depth: 0,
          overrideAccess: true,
        })
        .catch(() => null)
      if (
        !refClass ||
        refClass._status !== 'published' ||
        refClass.publishStatus === 'cancelled' ||
        refClass.publishStatus === 'hidden'
      ) {
        return {
          ok: false,
          error: 'Đợt khai giảng tham chiếu không hợp lệ hoặc đã bị hủy. Vui lòng tải lại trang.',
        }
      }
      if (extractNumericId(refClass.course) !== course.id) {
        return {
          ok: false,
          error: 'Đợt khai giảng không thuộc khóa học đã chọn.',
        }
      }
      referencedWaitlistClassName = refClass.name
      referencedWaitlistLocationId = extractNumericId(refClass.location)
    }
  }

  // 6. Validate preferredLocation for waitlist/early_bird against course.availableLocations (BR-REG-01)
  let validatedLocationId: number | undefined
  let validatedLocationName: string | null = null
  if (parsed.type !== 'class') {
    const allowedLocationIds = extractNumericRelationIds(course.availableLocations)
    const candidateLocationId = parsed.preferredLocationId ?? referencedWaitlistLocationId

    if (allowedLocationIds.length > 0) {
      if (candidateLocationId === undefined) {
        return {
          ok: false,
          error: 'Vui lòng chọn địa điểm học mong muốn.',
          fieldErrors: { preferredLocationId: 'Vui lòng chọn địa điểm học mong muốn.' },
        }
      }
      const isAllowed =
        allowedLocationIds.includes(candidateLocationId) ||
        (referencedWaitlistLocationId !== undefined &&
          candidateLocationId === referencedWaitlistLocationId)

      if (!isAllowed) {
        return {
          ok: false,
          error: 'Địa điểm học không thuộc danh sách hỗ trợ của khóa học này.',
          fieldErrors: { preferredLocationId: 'Địa điểm học không hợp lệ.' },
        }
      }
      const locationDoc = await payload
        .findByID({
          collection: 'locations',
          id: candidateLocationId,
          depth: 0,
          overrideAccess: true,
        })
        .catch(() => null)
      validatedLocationId = candidateLocationId
      validatedLocationName = locationDoc?.name ?? null
    } else if (candidateLocationId !== undefined) {
      const locationDoc = await payload
        .findByID({
          collection: 'locations',
          id: candidateLocationId,
          depth: 0,
          overrideAccess: true,
        })
        .catch(() => null)
      if (!locationDoc || locationDoc.active === false) {
        return {
          ok: false,
          error: 'Địa điểm học không hợp lệ.',
          fieldErrors: { preferredLocationId: 'Địa điểm học không hợp lệ.' },
        }
      }
      validatedLocationId = locationDoc.id
      validatedLocationName = locationDoc.name
    }
  }

  // 7. Transactional phone daily quota + BR-REG-02 deduplication + persistence with pg_advisory_xact_lock
  const vnDayStartUtc = getVnDayStartUtcIso(now)
  const vnNextDayStartUtc = getVnNextDayStartUtcIso(now)
  const consentAt = toUtcIso(now)
  const displayClassName = validatedClassName ?? referencedWaitlistClassName

  const transactionID = await payload.db.beginTransaction()
  if (!transactionID) {
    throw new Error('Failed to start database transaction for registration submission')
  }

  const txReq = { transactionID }
  let committed = false

  try {
    // Serialize concurrent submissions for the same (phone, course) pair
    await acquireDedupeAdvisoryLock(payload, transactionID, parsed.phone, course.id)

    // Daily per-phone quota (max 3 per VN calendar day): counts BOTH new registrations AND resubmit activities
    const todayNewRegs = await payload.count({
      collection: 'registrations',
      where: {
        and: [
          { phone: { equals: parsed.phone } },
          { consentAt: { greater_than_equal: vnDayStartUtc } },
          { consentAt: { less_than: vnNextDayStartUtc } },
        ],
      },
      overrideAccess: true,
      req: txReq,
    })
    const todayResubmits = await payload.count({
      collection: 'registration-activities',
      where: {
        and: [
          { kind: { equals: 'resubmit' } },
          { 'registration.phone': { equals: parsed.phone } },
          { at: { greater_than_equal: vnDayStartUtc } },
          { at: { less_than: vnNextDayStartUtc } },
        ],
      },
      overrideAccess: true,
      req: txReq,
    })

    if (todayNewRegs.totalDocs + todayResubmits.totalDocs >= PHONE_DAILY_LIMIT_MAX) {
      await payload.db.rollbackTransaction(transactionID)
      return { ok: false, error: GENERIC_ANTI_SPAM_MESSAGE }
    }

    // BR-REG-02 / AC-REG-04: Look up an existing open registration for (phone, course)
    const existingOpen = await payload.find({
      collection: 'registrations',
      where: {
        and: [
          { phone: { equals: parsed.phone } },
          { course: { equals: course.id } },
          { status: { in: [...OPEN_REGISTRATION_STATUSES] } },
        ],
      },
      sort: '-lastActivityAt',
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req: txReq,
    })

    const existingReg = existingOpen.docs[0]
    let resolvedCode: string

    if (existingReg) {
      // Merge into existing open ticket: append `resubmit` activity (PII-free) and bump `lastActivityAt`
      const resubmitNote = buildResubmitActivityNote({
        type: parsed.type,
        className: displayClassName,
        preferredLocationName: validatedLocationName,
        preferredMonth: parsed.preferredMonth ?? null,
        preferredSlot: parsed.preferredSlot ?? null,
        note: parsed.note ?? null,
      })

      await payload.create({
        collection: 'registration-activities',
        context: { systemActivity: true },
        data: {
          registration: existingReg.id,
          actor: null,
          kind: 'resubmit',
          note: resubmitNote,
          at: consentAt,
        },
        overrideAccess: true,
        req: txReq,
      })

      await payload.update({
        collection: 'registrations',
        id: existingReg.id,
        data: {
          lastActivityAt: consentAt,
        },
        overrideAccess: true,
        req: txReq,
      })

      resolvedCode = existingReg.code
    } else {
      // Create fresh NEW registration (server generates BAY-YYMM-XXXX via crypto.randomInt; seats untouched)
      const createdReg = await payload.create({
        collection: 'registrations',
        data: {
          type: parsed.type,
          status: 'NEW',
          fullName: parsed.fullName,
          phone: parsed.phone,
          ...(parsed.email ? { email: parsed.email } : {}),
          ...(parsed.zalo ? { zalo: parsed.zalo } : {}),
          course: course.id,
          ...(validatedClassId !== undefined ? { class: validatedClassId } : {}),
          ...(validatedLocationId !== undefined ? { preferredLocation: validatedLocationId } : {}),
          ...(parsed.preferredMonth ? { preferredMonth: parsed.preferredMonth } : {}),
          ...(parsed.preferredSlot ? { preferredSlot: parsed.preferredSlot } : {}),
          source: 'web',
          ...(parsed.utm ? { utm: parsed.utm } : {}),
          consentConfirmed: true,
          consentAt,
          lastActivityAt: consentAt,
          ...(parsed.note ? { note: parsed.note } : {}),
        } as never,
        overrideAccess: true,
        req: txReq,
      })

      const activityNote =
        parsed.type === 'class' && validatedClassName
          ? `Khách gửi phiếu đăng ký lớp ${validatedClassName} qua website.`
          : parsed.type === 'early_bird'
            ? `Khách gửi phiếu đăng ký sớm khóa ${course.title} qua website.`
            : referencedWaitlistClassName
              ? `Khách gửi phiếu đăng ký chờ đợt sau (từ lớp đầy: ${referencedWaitlistClassName}) qua website.`
              : `Khách gửi phiếu đăng ký chờ đợt sau khóa ${course.title} qua website.`

      await payload.create({
        collection: 'registration-activities',
        context: { systemActivity: true },
        data: {
          registration: createdReg.id,
          actor: null,
          kind: 'note',
          toStatus: 'NEW',
          note: activityNote,
          at: consentAt,
        },
        overrideAccess: true,
        req: txReq,
      })

      resolvedCode = createdReg.code
    }

    await payload.db.commitTransaction(transactionID)
    committed = true

    // Return identical non-PII confirmation payload whether newly created or deduped
    return {
      ok: true,
      code: resolvedCode,
      type: parsed.type,
      courseTitle: course.title,
      className: displayClassName,
      startDateLabel: validatedStartDateLabel,
      message: SUCCESS_CONFIRMATION_MESSAGE,
    }
  } catch (error) {
    if (!committed) {
      await payload.db.rollbackTransaction(transactionID)
    }
    throw error
  }
}
