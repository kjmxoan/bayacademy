import type { Payload, Where } from 'payload'

import {
  type ClassEnrollmentStatus,
  type ClassProgressStatus,
  type ClassPublishStatus,
  computeClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
} from '@/domain/class'
import {
  buildClassPhaseWhere,
  computeVnDayBoundsUtc,
  type ConcreteClassPhase,
  type VnDayBoundsUtc,
} from '@/lib/class-phase-where'
import {
  loadClassStudentCountsForUser,
  loadUncompletedFinishedClassIdsForUser,
} from '@/lib/class-progress'
import {
  CLASS_LIST_PAGE_SIZE,
  type ClassListPhase,
  MAX_CLASS_SEARCH_LENGTH,
} from '@/lib/list-query'
import type { TransitionActorUser } from '@/lib/registration-transition'
import { formatVnDate } from '@/lib/time'
import type { Class } from '@/payload-types'

export { buildClassPhaseWhere, computeVnDayBoundsUtc, type VnDayBoundsUtc }

const BUCKET_ORDER: readonly ConcreteClassPhase[] = ['upcoming', 'ongoing', 'finished', 'cancelled']

const BUCKET_DB_SORT: Record<ConcreteClassPhase, string[]> = {
  upcoming: ['startDate', 'id'],
  ongoing: ['startDate', 'id'],
  finished: ['-startDate', '-id'],
  cancelled: ['-startDate', '-id'],
}

export interface AdminClassListFilters {
  phase?: ClassListPhase
  uncompleted?: boolean
  courseId?: number
  locationId?: number
  q?: string
  page?: number
}

export interface AdminClassListRow {
  id: number
  name: string
  courseTitle: string
  locationName: string
  startDateLabel: string
  endDateLabel: string | null
  capacity: number
  paidCount: number
  heldCount: number
  completedCount: number
  canViewStudents: boolean
  seatsTaken: number
  seatsLeft: number
  occupancyPct: number
  occupancyTone: 'full' | 'almost' | 'normal'
  priceVnd: number
  publishStatus: ClassPublishStatus
  enrollmentStatus: ClassEnrollmentStatus
  progressStatus: ClassProgressStatus
  postponed: boolean
  phase: ConcreteClassPhase
}

export interface AdminClassListResult {
  rows: AdminClassListRow[]
  phaseCounts: Record<ClassListPhase, number>
  activePhase: ClassListPhase
  onlyUncompleted: boolean
  totalDocs: number
  page: number
  limit: number
  totalPages: number
  hasPrevPage: boolean
  hasNextPage: boolean
}

export interface AdminClassListFilterOptions {
  courses: Array<{ id: number; title: string }>
  locations: Array<{ id: number; name: string }>
}

function combineAnd(clauses: Array<Where | null | undefined>): Where | undefined {
  const valid = clauses.filter((c): c is Where => Boolean(c))
  if (valid.length === 0) {
    return undefined
  }
  if (valid.length === 1) {
    return valid[0]
  }
  return { and: valid }
}

export function buildClassListBaseWhere(filters: {
  courseId?: number
  locationId?: number
  q?: string
}): Where | undefined {
  const clauses: Where[] = []

  if (
    typeof filters.courseId === 'number' &&
    Number.isInteger(filters.courseId) &&
    filters.courseId > 0
  ) {
    clauses.push({ course: { equals: filters.courseId } })
  }

  if (
    typeof filters.locationId === 'number' &&
    Number.isInteger(filters.locationId) &&
    filters.locationId > 0
  ) {
    clauses.push({ location: { equals: filters.locationId } })
  }

  const trimmedQ =
    typeof filters.q === 'string'
      ? filters.q.replace(/\s+/g, ' ').trim().slice(0, MAX_CLASS_SEARCH_LENGTH)
      : ''
  if (trimmedQ.length > 0) {
    clauses.push({ name: { contains: trimmedQ } })
  }

  return combineAnd(clauses)
}

async function loadAlmostFullSeatsThreshold(payload: Payload): Promise<number> {
  try {
    const settings = await payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })
    const raw = settings.thresholds?.almostFullSeats
    return typeof raw === 'number' && Number.isInteger(raw) && raw >= 1
      ? raw
      : DEFAULT_ALMOST_FULL_SEATS
  } catch {
    return DEFAULT_ALMOST_FULL_SEATS
  }
}

/**
 * Fetches an exact contiguous slice `[localOffset, localOffset + localTake)` from a single
 * DB-filtered, DB-sorted phase bucket using bounded `payload.find` pages (never loading full table).
 */
async function fetchBucketSlice(
  payload: Payload,
  params: {
    where: Where
    sort: string[]
    localOffset: number
    localTake: number
    pageSize: number
    user: TransitionActorUser
  },
): Promise<Class[]> {
  const { where, sort, localOffset, localTake, pageSize, user } = params
  if (localTake <= 0) {
    return []
  }

  const firstPage = Math.floor(localOffset / pageSize) + 1
  const lastPage = Math.floor((localOffset + localTake - 1) / pageSize) + 1
  const pageNumbers: number[] = []
  for (let p = firstPage; p <= lastPage; p += 1) {
    pageNumbers.push(p)
  }

  const results = await Promise.all(
    pageNumbers.map((pageNum) =>
      payload.find({
        collection: 'classes',
        where,
        sort,
        limit: pageSize,
        page: pageNum,
        depth: 1,
        pagination: true,
        user: user as never,
        overrideAccess: false,
      }),
    ),
  )

  const combined = results.flatMap((res) => res.docs)
  const sliceStart = localOffset - (firstPage - 1) * pageSize
  return combined.slice(sliceStart, sliceStart + localTake)
}

/**
 * UX-02 + OPS-02 — Server-side DB-filtered, DB-sorted, paginated Admin Classes list service.
 * - Counts every phase tab in PostgreSQL via `payload.count` using the exact same `where` clauses.
 * - Supports `phase=finished&uncompleted=1` to show finished classes still holding `PAID` students.
 * - Counts per-class student breakdown (`paidCount`, `heldCount`, `completedCount`) strictly via
 *   `overrideAccess: false` scoped to the signed-in user.
 */
export async function queryAdminClassList(
  payload: Payload,
  params: {
    user: TransitionActorUser | null | undefined
    filters?: AdminClassListFilters
    now?: Date
    pageSize?: number
  },
): Promise<AdminClassListResult | null> {
  const { user } = params
  if (!user || user.active === false) {
    return null
  }

  const now = params.now ?? new Date()
  const pageSize = Math.max(1, Math.min(100, Math.trunc(params.pageSize ?? CLASS_LIST_PAGE_SIZE)))
  const filters = params.filters ?? {}
  const activePhase: ClassListPhase = filters.phase ?? 'all'
  const onlyUncompleted = filters.uncompleted === true && activePhase === 'finished'
  const requestedPage =
    typeof filters.page === 'number' && Number.isInteger(filters.page) && filters.page >= 1
      ? filters.page
      : 1

  const bounds = computeVnDayBoundsUtc(now)
  const baseWhere = buildClassListBaseWhere(filters)

  const phaseWheres: Record<ConcreteClassPhase, Where> = {
    upcoming: buildClassPhaseWhere('upcoming', bounds, baseWhere),
    ongoing: buildClassPhaseWhere('ongoing', bounds, baseWhere),
    finished: buildClassPhaseWhere('finished', bounds, baseWhere),
    cancelled: buildClassPhaseWhere('cancelled', bounds, baseWhere),
  }

  // Count all 4 disjoint phase buckets in DB + load almostFullSeats threshold in parallel
  const [upcomingRes, ongoingRes, finishedRes, cancelledRes, almostFullSeats] = await Promise.all([
    payload.count({
      collection: 'classes',
      where: phaseWheres.upcoming,
      user: user as never,
      overrideAccess: false,
    }),
    payload.count({
      collection: 'classes',
      where: phaseWheres.ongoing,
      user: user as never,
      overrideAccess: false,
    }),
    payload.count({
      collection: 'classes',
      where: phaseWheres.finished,
      user: user as never,
      overrideAccess: false,
    }),
    payload.count({
      collection: 'classes',
      where: phaseWheres.cancelled,
      user: user as never,
      overrideAccess: false,
    }),
    loadAlmostFullSeatsThreshold(payload),
  ])

  const phaseCounts: Record<ClassListPhase, number> = {
    all:
      upcomingRes.totalDocs + ongoingRes.totalDocs + finishedRes.totalDocs + cancelledRes.totalDocs,
    upcoming: upcomingRes.totalDocs,
    ongoing: ongoingRes.totalDocs,
    finished: finishedRes.totalDocs,
    cancelled: cancelledRes.totalDocs,
  }

  let totalDocs = phaseCounts[activePhase]
  let pageDocs: Class[] = []
  let totalPages = Math.max(1, Math.ceil(totalDocs / pageSize))
  let safePage = Math.min(requestedPage, totalPages)

  if (onlyUncompleted) {
    const uncompletedIds = await loadUncompletedFinishedClassIdsForUser(payload, {
      user,
      now,
    })

    if (uncompletedIds.length === 0) {
      totalDocs = 0
      totalPages = 1
      safePage = 1
      pageDocs = []
    } else {
      const uncompletedWhere =
        combineAnd([phaseWheres.finished, { id: { in: uncompletedIds } }]) ?? phaseWheres.finished
      const countRes = await payload.count({
        collection: 'classes',
        where: uncompletedWhere,
        user: user as never,
        overrideAccess: false,
      })
      totalDocs = countRes.totalDocs
      totalPages = Math.max(1, Math.ceil(totalDocs / pageSize))
      safePage = Math.min(requestedPage, totalPages)

      if (totalDocs > 0) {
        const res = await payload.find({
          collection: 'classes',
          where: uncompletedWhere,
          sort: BUCKET_DB_SORT.finished,
          limit: pageSize,
          page: safePage,
          depth: 1,
          pagination: true,
          user: user as never,
          overrideAccess: false,
        })
        pageDocs = res.docs
      }
    }
  } else if (totalDocs > 0) {
    if (activePhase !== 'all') {
      const res = await payload.find({
        collection: 'classes',
        where: phaseWheres[activePhase],
        sort: BUCKET_DB_SORT[activePhase],
        limit: pageSize,
        page: safePage,
        depth: 1,
        pagination: true,
        user: user as never,
        overrideAccess: false,
      })
      pageDocs = res.docs
    } else {
      const pageStart = (safePage - 1) * pageSize
      const pageEnd = pageStart + pageSize
      let cursor = 0

      const tasks: Array<Promise<Class[]>> = []
      for (const bucket of BUCKET_ORDER) {
        const count = phaseCounts[bucket]
        const bucketStart = cursor
        const bucketEnd = cursor + count
        cursor = bucketEnd

        if (count === 0 || bucketEnd <= pageStart || bucketStart >= pageEnd) {
          continue
        }

        const localOffset = Math.max(0, pageStart - bucketStart)
        const localTake = Math.min(bucketEnd, pageEnd) - (bucketStart + localOffset)
        tasks.push(
          fetchBucketSlice(payload, {
            where: phaseWheres[bucket],
            sort: BUCKET_DB_SORT[bucket],
            localOffset,
            localTake,
            pageSize,
            user,
          }),
        )
      }

      const slices = await Promise.all(tasks)
      pageDocs = slices.flat()
    }
  }

  const studentCountsMap = await loadClassStudentCountsForUser(payload, {
    classIds: pageDocs.map((doc) => doc.id),
    user,
  })
  const canViewStudents = studentCountsMap !== null

  const rows: AdminClassListRow[] = pageDocs.map((doc) => {
    const counts = studentCountsMap?.get(String(doc.id))
    const paidCount = counts?.paid ?? 0
    const heldCount = counts?.held ?? 0
    const completedCount = counts?.completed ?? 0
    const seatsTaken = counts?.seatsTaken ?? 0

    const computed = doc.startDate
      ? computeClassStatus(
          {
            _status: doc._status,
            publishStatus: doc.publishStatus,
            startDate: doc.startDate,
            endDate: doc.endDate,
            registrationDeadline: doc.registrationDeadline,
            capacity: doc.capacity ?? 0,
            manuallyClosed: doc.manuallyClosed,
            postponed: doc.postponed,
          },
          {
            now,
            seatsTaken,
            almostFullSeats,
          },
        )
      : null

    const publishStatus: ClassPublishStatus =
      computed?.publishStatus ?? doc.publishStatus ?? doc._status ?? 'draft'
    const phase: ConcreteClassPhase =
      publishStatus === 'cancelled' ? 'cancelled' : (computed?.progressStatus ?? 'upcoming')

    const capacity = Math.max(0, Math.trunc(doc.capacity ?? 0))
    const occupancyPct = capacity > 0 ? Math.min(100, Math.round((seatsTaken / capacity) * 100)) : 0
    const occupancyTone: 'full' | 'almost' | 'normal' =
      capacity > 0 && seatsTaken >= capacity
        ? 'full'
        : capacity > 0 && capacity - seatsTaken <= almostFullSeats
          ? 'almost'
          : 'normal'

    const courseTitle =
      doc.course && typeof doc.course === 'object' && 'title' in doc.course && doc.course.title
        ? doc.course.title
        : '—'
    const locationName =
      doc.location &&
      typeof doc.location === 'object' &&
      'name' in doc.location &&
      doc.location.name
        ? doc.location.name
        : '—'

    return {
      id: doc.id,
      name: doc.name || `Lớp #${doc.id}`,
      courseTitle,
      locationName,
      startDateLabel: doc.startDate ? formatVnDate(doc.startDate) : 'Chưa đặt ngày',
      endDateLabel: doc.endDate ? formatVnDate(doc.endDate) : null,
      capacity,
      paidCount,
      heldCount,
      completedCount,
      canViewStudents,
      seatsTaken,
      seatsLeft: computed?.seatsLeft ?? Math.max(0, capacity - seatsTaken),
      occupancyPct,
      occupancyTone,
      priceVnd: typeof doc.priceVnd === 'number' ? doc.priceVnd : 0,
      publishStatus,
      enrollmentStatus: computed?.enrollmentStatus ?? 'closed',
      progressStatus: computed?.progressStatus ?? 'upcoming',
      postponed: doc.postponed === true,
      phase,
    }
  })

  return {
    rows,
    phaseCounts,
    activePhase,
    onlyUncompleted,
    totalDocs,
    page: safePage,
    limit: pageSize,
    totalPages,
    hasPrevPage: safePage > 1,
    hasNextPage: safePage < totalPages,
  }
}

export async function loadClassListFilterOptions(
  payload: Payload,
  user: TransitionActorUser,
): Promise<AdminClassListFilterOptions> {
  const [coursesRes, locationsRes] = await Promise.all([
    payload.find({
      collection: 'courses',
      limit: 200,
      sort: 'title',
      depth: 0,
      select: { title: true },
      user: user as never,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'locations',
      limit: 200,
      sort: 'name',
      depth: 0,
      select: { name: true },
      user: user as never,
      overrideAccess: false,
    }),
  ])

  return {
    courses: coursesRes.docs.map((c) => ({
      id: c.id,
      title: typeof c.title === 'string' && c.title.trim() ? c.title.trim() : `Khóa #${c.id}`,
    })),
    locations: locationsRes.docs.map((l) => ({
      id: l.id,
      name: typeof l.name === 'string' && l.name.trim() ? l.name.trim() : `Địa điểm #${l.id}`,
    })),
  }
}
