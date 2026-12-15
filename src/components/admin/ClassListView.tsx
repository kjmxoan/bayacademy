import { DefaultListView, Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import type { ListViewClientProps, ListViewServerProps } from 'payload'
import React from 'react'

import { CLASS_PUBLISH_STATUS_LABELS } from '@/domain/class'
import { loadClassListFilterOptions, queryAdminClassList } from '@/lib/class-list'
import {
  buildClassListHref,
  type ClassListPhase,
  parseClassListSearchParams,
} from '@/lib/list-query'
import { formatVnd } from '@/lib/money'

const PHASE_FILTER_OPTIONS: ReadonlyArray<{ key: ClassListPhase; label: string }> = [
  { key: 'all', label: 'Tất cả' },
  { key: 'upcoming', label: 'Sắp khai giảng' },
  { key: 'ongoing', label: 'Đang đào tạo' },
  { key: 'finished', label: 'Đã kết thúc' },
  { key: 'cancelled', label: 'Đã hủy' },
]

const PROGRESS_LABELS: Record<'upcoming' | 'ongoing' | 'finished', string> = {
  upcoming: 'Sắp khai giảng',
  ongoing: 'Đang đào tạo',
  finished: 'Đã kết thúc',
}

const ENROLLMENT_LABELS: Record<'open' | 'almost_full' | 'full' | 'closed', string> = {
  open: 'Đang mở',
  almost_full: 'Sắp đầy',
  full: 'Đã đầy',
  closed: 'Đóng nhận',
}

function pickDefaultListClientProps(props: ListViewServerProps): ListViewClientProps {
  return {
    AfterList: props.AfterList,
    AfterListTable: props.AfterListTable,
    beforeActions: props.beforeActions,
    BeforeList: props.BeforeList,
    BeforeListTable: props.BeforeListTable,
    collectionSlug: props.collectionSlug,
    columnState: props.columnState,
    Description: props.Description,
    disableBulkDelete: props.disableBulkDelete,
    disableBulkEdit: props.disableBulkEdit,
    disableQueryPresets: props.disableQueryPresets,
    enableRowSelections: props.enableRowSelections,
    hasCreatePermission: props.hasCreatePermission,
    hasDeletePermission: props.hasDeletePermission,
    hasTrashPermission: props.hasTrashPermission,
    listMenuItems: props.listMenuItems,
    listPreferences: props.listPreferences,
    newDocumentURL: props.newDocumentURL,
    preferenceKey: props.preferenceKey,
    queryPreset: props.queryPreset,
    queryPresetPermissions: props.queryPresetPermissions,
    renderedFilters: props.renderedFilters,
    resolvedFilterOptions: props.resolvedFilterOptions,
    Table: props.Table,
    viewType: props.viewType,
  }
}

export async function ClassListView(props: ListViewServerProps) {
  const { hasCreatePermission, newDocumentURL, payload, searchParams, user } = props

  if (!user || user.active === false) {
    return null
  }

  const filters = parseClassListSearchParams(
    searchParams as Record<string, string | string[] | undefined> | undefined,
  )

  if (filters.view === 'full') {
    const defaultListProps = pickDefaultListClientProps(props)
    return (
      <>
        <Gutter>
          <div className="bay-cls-full-banner" data-testid="classes-full-table-banner">
            <span>
              Đang xem dạng bảng đầy đủ (hỗ trợ chọn nhiều, xóa hàng loạt và tùy chỉnh cột).
            </span>
            <Link
              href={buildClassListHref({ view: 'progress' })}
              className="bay-reg-btn bay-reg-btn--sm"
              data-testid="classes-progress-view-link"
            >
              ← Quay lại chế độ xem theo tiến độ
            </Link>
          </div>
        </Gutter>
        <DefaultListView {...defaultListProps} />
      </>
    )
  }

  const [data, filterOptions] = await Promise.all([
    queryAdminClassList(payload, {
      user,
      filters: {
        phase: filters.phase,
        uncompleted: filters.uncompleted,
        courseId: filters.courseId,
        locationId: filters.locationId,
        q: filters.q,
        page: filters.page,
      },
    }),
    loadClassListFilterOptions(payload, user),
  ])

  if (!data) {
    return null
  }

  const createHref = newDocumentURL || '/admin/collections/classes/create'
  const hasActiveFilters =
    filters.phase !== 'all' ||
    filters.uncompleted === true ||
    filters.courseId !== undefined ||
    filters.locationId !== undefined ||
    Boolean(filters.q)
  const formResetKey = `${filters.phase}-${filters.uncompleted ? '1' : '0'}-${filters.courseId ?? ''}-${filters.locationId ?? ''}-${filters.q ?? ''}`

  const rangeStart = data.totalDocs === 0 ? 0 : (data.page - 1) * data.limit + 1
  const rangeEnd = Math.min(data.totalDocs, data.page * data.limit)

  const prevPageHref = data.hasPrevPage
    ? buildClassListHref({
        phase: filters.phase,
        uncompleted: filters.uncompleted,
        courseId: filters.courseId,
        locationId: filters.locationId,
        q: filters.q,
        page: data.page - 1,
      })
    : null

  const nextPageHref = data.hasNextPage
    ? buildClassListHref({
        phase: filters.phase,
        uncompleted: filters.uncompleted,
        courseId: filters.courseId,
        locationId: filters.locationId,
        q: filters.q,
        page: data.page + 1,
      })
    : null

  return (
    <Gutter>
      <div className="bay-reg-page" data-testid="admin-classes-list">
        <div className="bay-reg-header">
          <div>
            <h1>Lớp học</h1>
            <p className="bay-dash-disclaimer" style={{ marginBottom: 0 }}>
              Mặc định ưu tiên lớp sắp khai giảng gần nhất lên đầu, lớp đang diễn ra ở giữa và lớp
              đã kết thúc / đã hủy ở cuối danh sách (lọc &amp; phân trang trực tiếp tại cơ sở dữ
              liệu theo giờ Việt Nam UTC+7).
            </p>
          </div>
          <div className="bay-reg-header-actions">
            <Link
              href={buildClassListHref({ view: 'full' })}
              className="bay-cls-full-link"
              data-testid="classes-full-table-link"
            >
              Xem dạng bảng đầy đủ
            </Link>
            <span className="bay-reg-count-pill" data-testid="admin-classes-total">
              {data.totalDocs} lớp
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
          style={{ marginBottom: '12px' }}
        >
          {PHASE_FILTER_OPTIONS.map((opt) => {
            const isActive = data.activePhase === opt.key
            const href = buildClassListHref({
              phase: opt.key,
              courseId: filters.courseId,
              locationId: filters.locationId,
              q: filters.q,
              page: 1,
            })
            return (
              <Link
                key={opt.key}
                href={href}
                className={`bay-reg-pill${isActive ? ' bay-reg-pill--active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                data-testid={`classes-phase-${opt.key}`}
              >
                {opt.label} ({data.phaseCounts[opt.key]})
              </Link>
            )
          })}
        </nav>

        <form
          key={formResetKey}
          method="get"
          action="/admin/collections/classes"
          className="bay-cls-filter-bar"
          aria-label="Tìm kiếm và lọc danh sách lớp học"
          data-testid="classes-filter-form"
        >
          {filters.phase !== 'all' ? (
            <input type="hidden" name="phase" value={filters.phase} />
          ) : null}
          {filters.uncompleted === true && filters.phase === 'finished' ? (
            <input type="hidden" name="uncompleted" value="1" />
          ) : null}

          <div className="bay-cls-filter-field bay-cls-filter-field--search">
            <label htmlFor="bay-cls-search-input" className="bay-reg-field-label">
              Tìm tên lớp
            </label>
            <input
              id="bay-cls-search-input"
              name="q"
              type="search"
              defaultValue={filters.q ?? ''}
              placeholder="Nhập tên lớp cần tìm..."
              maxLength={100}
              className="bay-reg-select"
              data-testid="classes-search-input"
            />
          </div>

          <div className="bay-cls-filter-field">
            <label htmlFor="bay-cls-course-select" className="bay-reg-field-label">
              Khóa học
            </label>
            <select
              id="bay-cls-course-select"
              name="course"
              defaultValue={filters.courseId !== undefined ? String(filters.courseId) : ''}
              className="bay-reg-select"
              data-testid="classes-filter-course"
            >
              <option value="">Tất cả khóa học</option>
              {filterOptions.courses.map((course) => (
                <option key={course.id} value={String(course.id)}>
                  {course.title}
                </option>
              ))}
            </select>
          </div>

          <div className="bay-cls-filter-field">
            <label htmlFor="bay-cls-location-select" className="bay-reg-field-label">
              Địa điểm
            </label>
            <select
              id="bay-cls-location-select"
              name="location"
              defaultValue={filters.locationId !== undefined ? String(filters.locationId) : ''}
              className="bay-reg-select"
              data-testid="classes-filter-location"
            >
              <option value="">Tất cả địa điểm</option>
              {filterOptions.locations.map((loc) => (
                <option key={loc.id} value={String(loc.id)}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>

          <div className="bay-cls-filter-actions">
            <button
              type="submit"
              className="bay-reg-btn bay-reg-btn--primary bay-reg-btn--sm"
              data-testid="classes-filter-submit"
            >
              Lọc
            </button>
            {hasActiveFilters ? (
              <Link
                href={buildClassListHref({})}
                className="bay-reg-btn bay-reg-btn--sm"
                data-testid="classes-filter-clear"
              >
                Xóa bộ lọc
              </Link>
            ) : null}
          </div>
        </form>

        {data.onlyUncompleted ? (
          <div className="bay-cls-full-banner" data-testid="classes-uncompleted-banner">
            <span>
              Đang lọc: <strong>Lớp đã kết thúc chưa chốt hoàn thành</strong> (vẫn còn học viên ở
              trạng thái Đã thanh toán).
            </span>
            <Link
              href={buildClassListHref({
                phase: 'finished',
                courseId: filters.courseId,
                locationId: filters.locationId,
                q: filters.q,
              })}
              className="bay-reg-btn bay-reg-btn--sm"
              data-testid="classes-uncompleted-clear-link"
            >
              Xem tất cả lớp đã kết thúc
            </Link>
          </div>
        ) : null}

        {data.rows.length === 0 ? (
          <div className="bay-empty-state" data-testid="classes-empty">
            <div className="bay-empty-state__icon" aria-hidden="true">
              📅
            </div>
            <h2 className="bay-empty-state__title">
              {hasActiveFilters ? 'Không tìm thấy lớp học phù hợp' : 'Chưa có đợt khai giảng nào'}
            </h2>
            <p className="bay-empty-state__desc">
              {hasActiveFilters
                ? 'Không có lớp học nào khớp bộ lọc hiện tại. Hãy xóa bớt điều kiện lọc để xem toàn bộ danh sách.'
                : 'Tạo đợt khai giảng mới để công bố lịch học, sức chứa và học phí thực tế trên trang khóa học.'}
            </p>
            <div className="bay-empty-state__actions">
              {hasActiveFilters ? (
                <Link href={buildClassListHref({})} className="bay-reg-btn bay-reg-btn--primary">
                  Xóa bộ lọc
                </Link>
              ) : hasCreatePermission && newDocumentURL ? (
                <Link href={newDocumentURL} className="bay-reg-btn bay-reg-btn--primary">
                  + Thêm lớp học đầu tiên
                </Link>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="bay-reg-table-wrap">
            <table className="bay-reg-table">
              <thead>
                <tr>
                  <th>Tên lớp</th>
                  <th>Khóa học</th>
                  <th>Địa điểm</th>
                  <th>Khai giảng</th>
                  <th>Học viên</th>
                  <th>Học phí</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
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
                    <td data-label="Học viên">
                      {row.canViewStudents ? (
                        <div
                          className="bay-cls-occupancy"
                          data-testid="class-occupancy-bar"
                          aria-label={`Đã thanh toán ${row.paidCount} trên ${row.capacity} chỗ, đang giữ chỗ ${row.heldCount}`}
                        >
                          <div className="bay-cls-occupancy-head">
                            <strong data-testid={`class-paid-ratio-${row.id}`}>
                              {row.paidCount}/{row.capacity} đã TT
                            </strong>
                            <span
                              className="bay-reg-muted"
                              data-testid={`class-held-count-${row.id}`}
                            >
                              Giữ chỗ: {row.heldCount}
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
                              style={{ width: `${row.occupancyPct}%` }}
                            />
                          </div>
                          {row.completedCount > 0 ||
                          (row.phase === 'finished' && row.paidCount > 0) ? (
                            <div className="bay-cls-students-meta">
                              {row.completedCount > 0 ? (
                                <span className="bay-reg-muted">
                                  Hoàn thành: {row.completedCount}
                                </span>
                              ) : null}
                              {row.phase === 'finished' && row.paidCount > 0 ? (
                                <span className="bay-cls-pending-tag">Chưa chốt</span>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <span
                          className="bay-reg-muted"
                          data-testid={`class-students-hidden-${row.id}`}
                        >
                          —
                        </span>
                      )}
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

        <nav
          className="bay-cls-pagination"
          aria-label="Phân trang danh sách lớp học"
          data-testid="classes-pagination"
        >
          <span className="bay-cls-pagination-info" data-testid="classes-pagination-summary">
            Hiển thị {rangeStart}–{rangeEnd} / {data.totalDocs} lớp · Trang {data.page} /{' '}
            {data.totalPages}
          </span>

          <div className="bay-cls-pagination-actions">
            {prevPageHref ? (
              <Link
                href={prevPageHref}
                className="bay-reg-btn bay-reg-btn--sm"
                data-testid="classes-page-prev"
              >
                ← Trang trước
              </Link>
            ) : (
              <span
                className="bay-reg-btn bay-reg-btn--sm bay-wl-btn--disabled"
                aria-disabled="true"
                data-testid="classes-page-prev"
              >
                ← Trang trước
              </span>
            )}

            {nextPageHref ? (
              <Link
                href={nextPageHref}
                className="bay-reg-btn bay-reg-btn--sm"
                data-testid="classes-page-next"
              >
                Trang sau →
              </Link>
            ) : (
              <span
                className="bay-reg-btn bay-reg-btn--sm bay-wl-btn--disabled"
                aria-disabled="true"
                data-testid="classes-page-next"
              >
                Trang sau →
              </span>
            )}
          </div>
        </nav>
      </div>
    </Gutter>
  )
}

export default ClassListView
