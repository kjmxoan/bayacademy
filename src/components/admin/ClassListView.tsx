import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import type { ListViewServerProps } from 'payload'
import React from 'react'

import {
  CLASS_PUBLISH_STATUS_LABELS,
  computeClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
  sortAdminClassesForList,
} from '@/domain/class'
import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import { formatVnd } from '@/lib/money'
import { formatVnDate } from '@/lib/time'

type PhaseFilter = 'all' | 'upcoming' | 'ongoing' | 'finished' | 'cancelled'

const PHASE_FILTER_OPTIONS: ReadonlyArray<{ key: PhaseFilter; label: string }> = [
  { key: 'all', label: 'Tất cả' },
  { key: 'upcoming', label: 'Sắp khai giảng' },
  { key: 'ongoing', label: 'Đang diễn ra' },
  { key: 'finished', label: 'Đã kết thúc' },
  { key: 'cancelled', label: 'Đã hủy' },
]

const PROGRESS_LABELS: Record<'upcoming' | 'ongoing' | 'finished', string> = {
  upcoming: 'Sắp khai giảng',
  ongoing: 'Đang diễn ra',
  finished: 'Đã kết thúc',
}

const ENROLLMENT_LABELS: Record<'open' | 'almost_full' | 'full' | 'closed', string> = {
  open: 'Đang mở',
  almost_full: 'Sắp đầy',
  full: 'Đã đầy',
  closed: 'Đóng nhận',
}

function parsePhaseFilter(raw: string | string[] | undefined): PhaseFilter {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (
    value === 'upcoming' ||
    value === 'ongoing' ||
    value === 'finished' ||
    value === 'cancelled'
  ) {
    return value
  }
  return 'all'
}

async function loadAlmostFullSeatsThreshold(
  payload: ListViewServerProps['payload'],
): Promise<number> {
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

export async function ClassListView({
  hasCreatePermission,
  newDocumentURL,
  payload,
  searchParams,
  user,
}: ListViewServerProps) {
  if (!user || user.active === false) {
    return null
  }

  const activePhase = parsePhaseFilter(
    (searchParams as Record<string, string | string[] | undefined> | undefined)?.phase,
  )
  const now = new Date()

  const [classesRes, almostFullSeats] = await Promise.all([
    payload.find({
      collection: 'classes',
      limit: 250,
      depth: 1,
      user: user as never,
      overrideAccess: false,
    }),
    loadAlmostFullSeatsThreshold(payload),
  ])

  const classIds = classesRes.docs.map((doc) => doc.id)
  const seatsTakenMap = await loadSeatsTakenByClassIds(payload, classIds)

  const sortedDocs = sortAdminClassesForList(classesRes.docs, now)

  const rows = sortedDocs.map((doc) => {
    const seatsTaken = seatsTakenMap.get(String(doc.id)) ?? 0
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

    const publishStatus = computed?.publishStatus ?? doc.publishStatus ?? doc._status ?? 'draft'
    const phase: Exclude<PhaseFilter, 'all'> =
      publishStatus === 'cancelled' ? 'cancelled' : (computed?.progressStatus ?? 'upcoming')

    const capacity = Math.max(0, Math.trunc(doc.capacity ?? 0))
    const pct = capacity > 0 ? Math.min(100, Math.round((seatsTaken / capacity) * 100)) : 0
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
      seatsTaken,
      seatsLeft: computed?.seatsLeft ?? Math.max(0, capacity - seatsTaken),
      pct,
      occupancyTone,
      priceVnd: typeof doc.priceVnd === 'number' ? doc.priceVnd : 0,
      publishStatus,
      enrollmentStatus: computed?.enrollmentStatus ?? 'closed',
      progressStatus: computed?.progressStatus ?? 'upcoming',
      postponed: doc.postponed === true,
      phase,
    }
  })

  const phaseCounts: Record<PhaseFilter, number> = {
    all: rows.length,
    upcoming: 0,
    ongoing: 0,
    finished: 0,
    cancelled: 0,
  }
  for (const row of rows) {
    phaseCounts[row.phase] += 1
  }

  const visibleRows = activePhase === 'all' ? rows : rows.filter((row) => row.phase === activePhase)

  const createHref = newDocumentURL || '/admin/collections/classes/create'

  return (
    <Gutter>
      <div className="bay-reg-workspace" data-testid="admin-classes-list">
        <div className="bay-reg-header">
          <div>
            <h1>Lớp học</h1>
            <p className="bay-dash-disclaimer" style={{ marginBottom: 0 }}>
              Mặc định ưu tiên lớp sắp khai giảng gần nhất lên đầu, lớp đang diễn ra ở giữa và lớp
              đã kết thúc / đã hủy ở cuối danh sách (tính theo ngày Việt Nam UTC+7).
            </p>
          </div>
          <div className="bay-reg-header-actions">
            <span className="bay-reg-count-pill" data-testid="admin-classes-total">
              {visibleRows.length} lớp
            </span>
            {hasCreatePermission ? (
              <Link
                href={createHref}
                className="bay-reg-btn bay-reg-btn--primary"
                data-testid="admin-classes-create-btn"
              >
                + Tạo lớp mới
              </Link>
            ) : null}
          </div>
        </div>

        <nav
          className="bay-reg-pills"
          aria-label="Lọc lớp học theo tiến độ"
          style={{ marginBottom: '14px' }}
        >
          {PHASE_FILTER_OPTIONS.map((opt) => {
            const isActive = activePhase === opt.key
            const href =
              opt.key === 'all'
                ? '/admin/collections/classes'
                : `/admin/collections/classes?phase=${opt.key}`
            return (
              <Link
                key={opt.key}
                href={href}
                className={`bay-reg-pill${isActive ? ' bay-reg-pill--active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                data-testid={`classes-phase-${opt.key}`}
              >
                {opt.label} ({phaseCounts[opt.key]})
              </Link>
            )
          })}
        </nav>

        {visibleRows.length === 0 ? (
          <div className="bay-reg-empty">Không có lớp học nào trong nhóm lọc này.</div>
        ) : (
          <div className="bay-reg-table-wrap">
            <table className="bay-reg-table">
              <thead>
                <tr>
                  <th>Tên lớp</th>
                  <th>Khóa học</th>
                  <th>Địa điểm</th>
                  <th>Khai giảng</th>
                  <th>Sĩ số</th>
                  <th>Học phí</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr
                    key={row.id}
                    className={
                      row.phase === 'finished' || row.phase === 'cancelled'
                        ? 'bay-cls-row--muted'
                        : undefined
                    }
                    data-testid={`admin-class-row-${row.id}`}
                    data-class-phase={row.phase}
                  >
                    <td data-label="Tên lớp">
                      <Link
                        href={`/admin/collections/classes/${row.id}`}
                        className="bay-reg-code-link"
                      >
                        {row.name}
                      </Link>
                    </td>
                    <td data-label="Khóa học">{row.courseTitle}</td>
                    <td data-label="Địa điểm">{row.locationName}</td>
                    <td data-label="Khai giảng" style={{ whiteSpace: 'nowrap' }}>
                      <div className="bay-cls-date-cell">
                        <strong>{row.startDateLabel}</strong>
                        {row.endDateLabel && row.endDateLabel !== row.startDateLabel ? (
                          <span className="bay-reg-muted">→ {row.endDateLabel}</span>
                        ) : null}
                        <span className={`bay-cls-phase-tag bay-cls-phase-tag--${row.phase}`}>
                          {row.phase === 'cancelled'
                            ? 'Đã hủy'
                            : PROGRESS_LABELS[row.progressStatus]}
                        </span>
                      </div>
                    </td>
                    <td data-label="Sĩ số">
                      <div
                        className="bay-cls-occupancy"
                        data-testid="class-occupancy-bar"
                        aria-label={`Đã giữ ${row.seatsTaken} trên ${row.capacity} chỗ`}
                      >
                        <div className="bay-cls-occupancy-head">
                          <strong>
                            {row.seatsTaken}/{row.capacity}
                          </strong>
                          <span className="bay-reg-muted">
                            {row.seatsLeft > 0 ? `Còn ${row.seatsLeft}` : 'Đủ chỗ'}
                          </span>
                        </div>
                        <div
                          className="bay-cls-occupancy-track"
                          role="progressbar"
                          aria-valuenow={row.seatsTaken}
                          aria-valuemin={0}
                          aria-valuemax={row.capacity}
                        >
                          <div
                            className={`bay-cls-occupancy-fill bay-cls-occupancy-fill--${row.occupancyTone}`}
                            style={{ width: `${row.pct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td data-label="Học phí" style={{ whiteSpace: 'nowrap' }}>
                      {formatVnd(row.priceVnd)}
                    </td>
                    <td data-label="Trạng thái">
                      <div className="bay-cls-status-stack">
                        <span className={`bay-cls-badge bay-cls-badge--pub-${row.publishStatus}`}>
                          {CLASS_PUBLISH_STATUS_LABELS[row.publishStatus]}
                        </span>
                        {row.publishStatus === 'published' ? (
                          <span
                            className={`bay-cls-badge bay-cls-badge--enr-${row.enrollmentStatus}`}
                          >
                            {row.postponed ? 'Tạm hoãn' : ENROLLMENT_LABELS[row.enrollmentStatus]}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td data-label="Thao tác" style={{ whiteSpace: 'nowrap' }}>
                      <Link
                        href={`/admin/collections/classes/${row.id}`}
                        className="bay-reg-btn bay-reg-btn--sm"
                      >
                        Mở →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Gutter>
  )
}

export default ClassListView
