import { type DateInput, isBeforeVnDay, toVnDateKey } from '@/lib/time'

import {
  type ClassEnrollmentStatus,
  type ClassProgressStatus,
  type ClassPublishStatus,
  DEFAULT_ALMOST_FULL_SEATS,
} from './constants'

export interface ClassPublishInput {
  _status?: 'draft' | 'published' | null
  publishStatus?: ClassPublishStatus | null
}

export interface ClassStatusInput extends ClassPublishInput {
  startDate: DateInput
  endDate?: DateInput | null
  registrationDeadline?: DateInput | null
  capacity: number
  manuallyClosed?: boolean | null
  postponed?: boolean | null
}

export interface ClassStatusContext {
  now: DateInput
  seatsTaken: number
  almostFullSeats?: number
}

export interface ComputedClassStatus {
  publishStatus: ClassPublishStatus
  enrollmentStatus: ClassEnrollmentStatus
  progressStatus: ClassProgressStatus
  capacity: number
  seatsTaken: number
  seatsLeft: number
  postponed: boolean
}

/**
 * BR-CLS-01: Resolves the publish axis.
 * Uses Payload's `_status` (`draft` | `published`) by default, while supporting explicit
 * `publishStatus` (`hidden` | `cancelled`) for BR-CLS-01 / E4-04.
 */
export function resolvePublishStatus(input: ClassPublishInput): ClassPublishStatus {
  if (input.publishStatus === 'hidden' || input.publishStatus === 'cancelled') {
    return input.publishStatus
  }
  if (input.publishStatus === 'draft') {
    return 'draft'
  }
  if (input.publishStatus === 'published') {
    if (input._status === 'draft') {
      return 'draft'
    }
    return 'published'
  }
  return input._status === 'published' ? 'published' : 'draft'
}

/**
 * BR-CLS-02: `seatsLeft = capacity - seatsTaken`, never negative.
 */
export function computeSeatsLeft(capacity: number, seatsTaken: number): number {
  const safeCapacity = Number.isFinite(capacity) && capacity > 0 ? Math.trunc(capacity) : 0
  const safeTaken = Number.isFinite(seatsTaken) && seatsTaken > 0 ? Math.trunc(seatsTaken) : 0
  return Math.max(0, safeCapacity - safeTaken)
}

/**
 * BR-CLS-04: Computes progressStatus strictly on Asia/Ho_Chi_Minh calendar day boundaries:
 * - Before startDate day -> upcoming
 * - From startDate day through endDate day (or startDate day if no endDate) -> ongoing
 * - From 00:00 VN the day after endDate -> finished
 */
export function computeProgressStatus(params: {
  startDate: DateInput
  endDate?: DateInput | null
  now: DateInput
}): ClassProgressStatus {
  const nowKey = toVnDateKey(params.now)
  const startKey = toVnDateKey(params.startDate)
  const effectiveEndKey = params.endDate != null ? toVnDateKey(params.endDate) : startKey

  if (nowKey < startKey) {
    return 'upcoming'
  }
  if (nowKey <= effectiveEndKey) {
    return 'ongoing'
  }
  return 'finished'
}

/**
 * BR-CLS-03 & BR-CLS-04: Computes enrollmentStatus in strict priority order:
 * 1. `closed` if publishStatus !== 'published', progressStatus !== 'upcoming',
 *    manuallyClosed, postponed, or registrationDeadline passed (VN day boundary).
 * 2. `full` if seatsLeft === 0.
 * 3. `almost_full` if seatsLeft <= almostFullSeats.
 * 4. `open` otherwise.
 */
export function computeEnrollmentStatus(params: {
  publishStatus: ClassPublishStatus
  progressStatus: ClassProgressStatus
  manuallyClosed?: boolean | null
  postponed?: boolean | null
  registrationDeadline?: DateInput | null
  now: DateInput
  seatsLeft: number
  almostFullSeats?: number
}): ClassEnrollmentStatus {
  const {
    publishStatus,
    progressStatus,
    manuallyClosed,
    postponed,
    registrationDeadline,
    now,
    seatsLeft,
  } = params
  const threshold = params.almostFullSeats ?? DEFAULT_ALMOST_FULL_SEATS

  const deadlinePassed = registrationDeadline != null && isBeforeVnDay(registrationDeadline, now)

  if (
    publishStatus !== 'published' ||
    progressStatus !== 'upcoming' ||
    manuallyClosed === true ||
    postponed === true ||
    deadlinePassed
  ) {
    return 'closed'
  }

  if (seatsLeft <= 0) {
    return 'full'
  }

  if (seatsLeft <= threshold) {
    return 'almost_full'
  }

  return 'open'
}

/**
 * Pure domain resolver computing all three BR-CLS-01 axes and seat availability for a class.
 */
export function computeClassStatus(
  classInput: ClassStatusInput,
  context: ClassStatusContext,
): ComputedClassStatus {
  const publishStatus = resolvePublishStatus(classInput)
  const progressStatus = computeProgressStatus({
    startDate: classInput.startDate,
    endDate: classInput.endDate,
    now: context.now,
  })
  const seatsTaken = Math.max(0, Math.trunc(context.seatsTaken))
  const seatsLeft = computeSeatsLeft(classInput.capacity, seatsTaken)
  const postponed = classInput.postponed === true

  const enrollmentStatus = computeEnrollmentStatus({
    publishStatus,
    progressStatus,
    manuallyClosed: classInput.manuallyClosed,
    postponed,
    registrationDeadline: classInput.registrationDeadline,
    now: context.now,
    seatsLeft,
    almostFullSeats: context.almostFullSeats,
  })

  return {
    publishStatus,
    enrollmentStatus,
    progressStatus,
    capacity: classInput.capacity,
    seatsTaken,
    seatsLeft,
    postponed,
  }
}

/**
 * BR-CLS-05: Course pages only list published + upcoming classes (full classes stay visible).
 */
export function isClassPubliclyListed(
  status: Pick<ComputedClassStatus, 'publishStatus' | 'progressStatus'>,
): boolean {
  return status.publishStatus === 'published' && status.progressStatus === 'upcoming'
}

/**
 * BR-CRS-02 / BR-REG-01: Class accepts new registrations only when `open` or `almost_full`.
 */
export function isClassAcceptingRegistration(enrollmentStatus: ClassEnrollmentStatus): boolean {
  return enrollmentStatus === 'open' || enrollmentStatus === 'almost_full'
}

export interface CourseClassVisibilityInput extends ClassStatusInput {
  seatsTaken?: number
}

/**
 * BR-CLS-05 / BR-CRS-02 / AC-CRS-02:
 * Determines whether a course has at least one publicly displayed class
 * (published AND upcoming on Asia/Ho_Chi_Minh calendar day boundaries).
 * Draft, hidden, cancelled, ongoing, and finished classes are excluded;
 * upcoming full or postponed classes stay displayed in the schedule.
 */
export function hasCourseDisplayedClasses(
  classes: readonly CourseClassVisibilityInput[],
  context: { now: DateInput; almostFullSeats?: number },
): boolean {
  for (const cls of classes) {
    let computed: ComputedClassStatus
    try {
      computed = computeClassStatus(cls, {
        now: context.now,
        seatsTaken: cls.seatsTaken ?? 0,
        almostFullSeats: context.almostFullSeats,
      })
    } catch {
      continue
    }
    if (isClassPubliclyListed(computed)) {
      return true
    }
  }
  return false
}

export interface AdminClassSortInput extends ClassPublishInput {
  startDate?: DateInput | null
  endDate?: DateInput | null
}

function toTimestampMs(value: DateInput | null | undefined): number | null {
  if (value == null) {
    return null
  }
  const d = value instanceof Date ? value : new Date(value)
  const ms = d.getTime()
  return Number.isFinite(ms) ? ms : null
}

/**
 * UX-02: Default ordering for the Admin Classes list:
 * 0. Upcoming (non-cancelled) -> nearest `startDate` ASC (undated drafts after dated upcoming)
 * 1. Ongoing (non-cancelled)  -> `startDate` ASC
 * 2. Finished (non-cancelled) -> `startDate` DESC (most recent finished first, oldest last)
 * 3. Cancelled                -> `startDate` DESC (always below non-cancelled classes)
 */
export function sortAdminClassesForList<T extends AdminClassSortInput>(
  items: readonly T[],
  now: DateInput = new Date(),
): T[] {
  const keyed = items.map((item, originalIndex) => {
    const publishStatus = resolvePublishStatus(item)
    const startMs = toTimestampMs(item.startDate)

    let bucket: number
    if (publishStatus === 'cancelled') {
      bucket = 3
    } else if (startMs === null) {
      bucket = 0
    } else {
      const progress = computeProgressStatus({
        startDate: startMs,
        endDate: item.endDate,
        now,
      })
      bucket = progress === 'upcoming' ? 0 : progress === 'ongoing' ? 1 : 2
    }

    return { item, originalIndex, bucket, startMs }
  })

  keyed.sort((a, b) => {
    if (a.bucket !== b.bucket) {
      return a.bucket - b.bucket
    }

    if (a.bucket === 0 || a.bucket === 1) {
      const aTime = a.startMs ?? Number.POSITIVE_INFINITY
      const bTime = b.startMs ?? Number.POSITIVE_INFINITY
      if (aTime !== bTime) {
        return aTime - bTime
      }
    } else {
      const aTime = a.startMs ?? Number.NEGATIVE_INFINITY
      const bTime = b.startMs ?? Number.NEGATIVE_INFINITY
      if (aTime !== bTime) {
        return bTime - aTime
      }
    }

    return a.originalIndex - b.originalIndex
  })

  return keyed.map((entry) => entry.item)
}
