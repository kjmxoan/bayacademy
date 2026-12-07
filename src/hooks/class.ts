import { type CollectionBeforeValidateHook, type PayloadRequest, ValidationError } from 'payload'

import {
  buildSuggestedClassName,
  validateClassCapacity,
  validateClassDateRange,
  validateClassPriceVnd,
} from '@/domain/class'
import { type DateInput, toUtcIso } from '@/lib/time'

type DateFieldName = 'startDate' | 'endDate' | 'registrationDeadline'

const CLASS_DATE_FIELDS: readonly DateFieldName[] = ['startDate', 'endDate', 'registrationDeadline']

export interface ClassHookOptions {
  /**
   * Returns current number of HELD/PAID seats for a class.
   * Defaults to 0 until E5 introduces `registrations`.
   */
  getSeatsTaken?: (args: {
    classId: number | string
    req: PayloadRequest
  }) => Promise<number> | number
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

export function createClassBeforeValidateHook(
  options: ClassHookOptions = {},
): CollectionBeforeValidateHook {
  const getSeatsTaken = options.getSeatsTaken ?? (() => 0)

  return async ({ collection, data, operation, originalDoc, req }) => {
    if (!data) {
      return data
    }

    const originalRecord =
      originalDoc && typeof originalDoc === 'object'
        ? (originalDoc as Record<string, unknown>)
        : undefined
    const errors: Array<{ message: string; path: string }> = []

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
      const classId = extractId(originalRecord?.id)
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
