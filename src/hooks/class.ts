import {
  type CollectionBeforeValidateHook,
  Forbidden,
  type PayloadRequest,
  ValidationError,
} from 'payload'

import { isAdminUser } from '@/access'
import {
  buildSuggestedClassName,
  validateClassCapacity,
  validateClassDateRange,
  validateClassPriceVnd,
} from '@/domain/class'
import { verifyWaitlistOriginToken } from '@/domain/waitlist'
import { type DateInput, toUtcIso } from '@/lib/time'

type DateFieldName = 'startDate' | 'endDate' | 'registrationDeadline'

const CLASS_DATE_FIELDS: readonly DateFieldName[] = ['startDate', 'endDate', 'registrationDeadline']

export interface AffectedClassRegistrationCounts {
  heldCount: number
  paidCount: number
}

export interface ClassHookOptions {
  /**
   * Returns current number of HELD/PAID seats for a class.
   * Defaults to querying `registrations` via `req.payload` when available.
   */
  getSeatsTaken?: (args: {
    classId: number | string
    req: PayloadRequest
  }) => Promise<number> | number
  /**
   * Returns current breakdown of HELD and PAID registrations for BR-CLS-06 cancellation guard.
   * Defaults to querying `registrations` via `req.payload` when available.
   */
  getAffectedRegistrationCounts?: (args: {
    classId: number | string
    req: PayloadRequest
  }) => Promise<AffectedClassRegistrationCounts> | AffectedClassRegistrationCounts
}

function extractId(value: unknown): number | string | undefined {
  if (typeof value === 'number' || typeof value === 'string') {
    return value
  }
  if (typeof value === 'object' && value !== null && 'id' in value) {
    const candidate = (value as { id?: unknown }).id
    if (typeof candidate === 'number' || typeof candidate === 'string') {
      return candidate
    }
  }
  return undefined
}

function isDateInput(value: unknown): value is DateInput {
  return value instanceof Date || typeof value === 'string' || typeof value === 'number'
}

async function defaultGetAffectedRegistrationCounts({
  classId,
  req,
}: {
  classId: number | string
  req: PayloadRequest
}): Promise<AffectedClassRegistrationCounts> {
  if (!req?.payload || typeof req.payload.count !== 'function') {
    return { heldCount: 0, paidCount: 0 }
  }

  const [heldRes, paidRes] = await Promise.all([
    req.payload.count({
      collection: 'registrations',
      where: {
        and: [{ class: { equals: classId } }, { status: { equals: 'HELD' } }],
      },
      overrideAccess: true,
      req,
    }),
    req.payload.count({
      collection: 'registrations',
      where: {
        and: [{ class: { equals: classId } }, { status: { equals: 'PAID' } }],
      },
      overrideAccess: true,
      req,
    }),
  ])

  return {
    heldCount: heldRes.totalDocs ?? 0,
    paidCount: paidRes.totalDocs ?? 0,
  }
}

async function defaultGetSeatsTaken({
  classId,
  req,
}: {
  classId: number | string
  req: PayloadRequest
}): Promise<number> {
  if (!req?.payload || typeof req.payload.count !== 'function') {
    return 0
  }

  const res = await req.payload.count({
    collection: 'registrations',
    where: {
      and: [{ class: { equals: classId } }, { status: { in: ['HELD', 'PAID'] } }],
    },
    overrideAccess: true,
    req,
  })
  return res.totalDocs ?? 0
}

export function createClassBeforeValidateHook(
  options: ClassHookOptions = {},
): CollectionBeforeValidateHook {
  const getSeatsTaken = options.getSeatsTaken ?? defaultGetSeatsTaken
  const getAffectedRegistrationCounts =
    options.getAffectedRegistrationCounts ?? defaultGetAffectedRegistrationCounts

  return async ({ collection, data, operation, originalDoc, req }) => {
    if (!data) {
      return data
    }

    const originalRecord =
      originalDoc && typeof originalDoc === 'object'
        ? (originalDoc as Record<string, unknown>)
        : undefined
    const errors: Array<{ message: string; path: string }> = []
    const classId = extractId(originalRecord?.id)
    const allowClassCancellation = req?.context?.allowClassCancellation === true
    const allowWaitlistOrigin = req?.context?.allowWaitlistOrigin === true

    // 0a. Guard server-only waitlistOrigin metadata from any direct client forging or mutation (E6-03 / BR-WL-03)
    const rawOriginToken =
      typeof data.waitlistOriginToken === 'string' ? data.waitlistOriginToken.trim() : ''
    if ('waitlistOriginToken' in data) {
      delete data.waitlistOriginToken
    }

    if (operation === 'create') {
      if (!allowWaitlistOrigin) {
        data.waitlistOrigin = undefined
        if (
          rawOriginToken.length > 0 &&
          req?.user &&
          req.user.active !== false &&
          isAdminUser(req.user)
        ) {
          const rawUserId = extractId(req.user.id)
          const rawCourseId = extractId(data.course)
          const rawLocationId = extractId(data.location)
          const userIdNum = typeof rawUserId === 'number' ? rawUserId : Number(rawUserId)
          const courseIdNum = typeof rawCourseId === 'number' ? rawCourseId : Number(rawCourseId)
          const locationIdNum = rawLocationId !== undefined ? Number(rawLocationId) : null

          if (
            Number.isInteger(userIdNum) &&
            userIdNum > 0 &&
            Number.isInteger(courseIdNum) &&
            courseIdNum > 0
          ) {
            const verified = verifyWaitlistOriginToken(rawOriginToken, {
              secret: req.payload.secret,
              expectedUserId: userIdNum,
              expectedCourseId: courseIdNum,
              expectedLocationId:
                locationIdNum !== null && Number.isInteger(locationIdNum) && locationIdNum > 0
                  ? locationIdNum
                  : null,
            })
            if (verified) {
              data.waitlistOrigin = {
                month: verified.month,
                fromUnspecifiedLocation: verified.locationId === null,
                createdFromGroupAt: toUtcIso(new Date()),
              }
            }
          }
        }
      }
    } else if (operation === 'update' && !allowWaitlistOrigin) {
      data.waitlistOrigin = originalRecord?.waitlistOrigin ?? null
    }

    // 0. Guard cancellation audit metadata from direct tampering outside confirmed cancellation flow
    if (operation === 'update' && !allowClassCancellation) {
      if (
        originalRecord?.cancelledAt !== undefined &&
        data.cancelledAt !== originalRecord.cancelledAt
      ) {
        data.cancelledAt = originalRecord.cancelledAt
      } else if (originalRecord?.cancelledAt === undefined && data.cancelledAt !== undefined) {
        data.cancelledAt = null
      }
      if (
        originalRecord?.cancelReason !== undefined &&
        data.cancelReason !== originalRecord.cancelReason
      ) {
        data.cancelReason = originalRecord.cancelReason
      } else if (originalRecord?.cancelReason === undefined && data.cancelReason !== undefined) {
        data.cancelReason = null
      }
    }

    // 0b. BR-CLS-06 / AC-CLS-04: Enforce Admin-only cancellation & block unconfirmed cancellation
    // whenever HELD or PAID registrations exist on the class.
    const isTransitioningToCancelled =
      data.publishStatus === 'cancelled' &&
      (operation === 'create' || originalRecord?.publishStatus !== 'cancelled')

    if (isTransitioningToCancelled && !allowClassCancellation) {
      if (req?.user && !isAdminUser(req.user)) {
        throw new Forbidden(req.t)
      }

      if (operation === 'update' && classId !== undefined) {
        const { heldCount, paidCount } = await getAffectedRegistrationCounts({ classId, req })
        const totalAffected = heldCount + paidCount
        if (totalAffected > 0) {
          const parts: string[] = []
          if (heldCount > 0) {
            parts.push(`${heldCount} phiếu giữ chỗ (HELD)`)
          }
          if (paidCount > 0) {
            parts.push(`${paidCount} phiếu đã thanh toán (PAID)`)
          }
          errors.push({
            path: 'publishStatus',
            message: `Không thể hủy lớp trực tiếp vì lớp còn ${totalAffected} phiếu bị ảnh hưởng (${parts.join(', ')}). Vui lòng dùng nút "Hủy lớp" để xem danh sách học viên và xác nhận (BR-CLS-06).`,
          })
        }
      }
    }

    // 1. Normalize provided date fields to canonical UTC ISO strings via src/lib/time.
    for (const field of CLASS_DATE_FIELDS) {
      const rawValue = data[field]
      if (rawValue === undefined || rawValue === null || rawValue === '') {
        continue
      }
      if (!isDateInput(rawValue)) {
        errors.push({ message: 'Ngày giờ không hợp lệ.', path: field })
        continue
      }
      try {
        data[field] = toUtcIso(rawValue)
      } catch {
        errors.push({ message: 'Ngày giờ không hợp lệ.', path: field })
      }
    }

    if (data.cancelledAt !== undefined && data.cancelledAt !== null && data.cancelledAt !== '') {
      if (!isDateInput(data.cancelledAt)) {
        errors.push({ message: 'Thời điểm hủy lớp không hợp lệ.', path: 'cancelledAt' })
      } else {
        try {
          data.cancelledAt = toUtcIso(data.cancelledAt)
        } catch {
          errors.push({ message: 'Thời điểm hủy lớp không hợp lệ.', path: 'cancelledAt' })
        }
      }
    }

    // 2. Validate endDate >= startDate using Vietnam calendar day boundaries.
    const effectiveStart = data.startDate !== undefined ? data.startDate : originalRecord?.startDate
    const effectiveEnd = data.endDate !== undefined ? data.endDate : originalRecord?.endDate

    if (
      errors.length === 0 &&
      isDateInput(effectiveStart) &&
      effectiveEnd !== null &&
      effectiveEnd !== undefined &&
      isDateInput(effectiveEnd)
    ) {
      const rangeCheck = validateClassDateRange({
        startDate: effectiveStart,
        endDate: effectiveEnd,
      })
      if (!rangeCheck.valid) {
        errors.push({ message: rangeCheck.message, path: 'endDate' })
      }
    }

    // 3. Validate capacity >= 1 and capacity >= seatsTaken (held/paid seats).
    if (data.capacity !== undefined && data.capacity !== null) {
      const seatsTaken =
        operation === 'update' && classId !== undefined ? await getSeatsTaken({ classId, req }) : 0
      const capacityCheck = validateClassCapacity({
        capacity: data.capacity,
        seatsTaken,
      })
      if (!capacityCheck.valid) {
        errors.push({ message: capacityCheck.message, path: 'capacity' })
      }
    }

    // 4. Validate priceVnd as non-negative integer VND.
    if (data.priceVnd !== undefined && data.priceVnd !== null) {
      const priceCheck = validateClassPriceVnd(data.priceVnd)
      if (!priceCheck.valid) {
        errors.push({ message: priceCheck.message, path: 'priceVnd' })
      }
    }

    if (errors.length > 0) {
      throw new ValidationError({
        collection: collection.slug,
        errors,
        req,
      })
    }

    // 5. Auto-suggest class name "{Course} – {Location} – {MM/YYYY}" when omitted/blank.
    const rawName = typeof data.name === 'string' ? data.name.trim() : ''
    if (rawName.length > 0) {
      data.name = rawName
    } else if (isDateInput(effectiveStart)) {
      const courseId = extractId(data.course ?? originalRecord?.course)
      const locationId = extractId(data.location ?? originalRecord?.location)

      if (courseId !== undefined && locationId !== undefined) {
        const [courseDoc, locationDoc] = await Promise.all([
          req.payload
            .findByID({
              collection: 'courses',
              id: courseId,
              depth: 0,
              draft: true,
              overrideAccess: true,
              req,
            })
            .catch(() => null),
          req.payload
            .findByID({
              collection: 'locations',
              id: locationId,
              depth: 0,
              overrideAccess: true,
              req,
            })
            .catch(() => null),
        ])

        if (courseDoc?.title && locationDoc?.name) {
          data.name = buildSuggestedClassName({
            courseTitle: courseDoc.title,
            locationName: locationDoc.name,
            startDate: effectiveStart,
          })
        }
      }
    }

    return data
  }
}
