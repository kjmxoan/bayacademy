'use client'

import Link from 'next/link'
import React, { useMemo, useState, useTransition } from 'react'

import { REGISTRATION_STATUSES, type RegistrationStatus } from '@/domain/registration/constants'
import { REGISTRATION_STATUS_LABELS } from '@/domain/registration/state-machine'
import { ANY_MONTH_LABEL, UNSPECIFIED_LOCATION_LABEL } from '@/domain/waitlist/grouping'
import type { RegistrationListUrlFilters } from '@/lib/list-query'
import type { RegistrationQuickFilterKey } from '@/lib/registration-assignment'
import type {
  RegistrationListFilterOptions,
  RegistrationListWorkspaceResult,
} from '@/lib/registration-workspace'

import { searchRegistrationsAction } from './registration-workspace/actions'

export interface RegistrationListClientProps {
  initialData: RegistrationListWorkspaceResult
  filterOptions: RegistrationListFilterOptions
  initialFilters?: RegistrationListUrlFilters
  monthOptions?: Array<{ value: string; label: string }>
  hasCreatePermission: boolean
  newDocumentURL: string
}

interface FilterState {
  quickFilter: RegistrationQuickFilterKey
  status: RegistrationStatus | ''
  courseId: string
  classId: string
  preferredLocationId: string
  preferredMonth: string
  includeAnyMonth: boolean
  assigneeId: string
  search: string
  page: number
}

const DEFAULT_FILTER_STATE: FilterState = {
  quickFilter: 'all',
  status: '',
  courseId: '',
  classId: '',
  preferredLocationId: '',
  preferredMonth: '',
  includeAnyMonth: false,
  assigneeId: '',
  search: '',
  page: 1,
}

function buildInitialFilterState(initialFilters?: RegistrationListUrlFilters): FilterState {
  if (!initialFilters) {
    return DEFAULT_FILTER_STATE
  }
  return {
    ...DEFAULT_FILTER_STATE,
    status: initialFilters.status ?? '',
    courseId: initialFilters.courseId !== undefined ? String(initialFilters.courseId) : '',
    classId: initialFilters.classId !== undefined ? String(initialFilters.classId) : '',
    preferredLocationId:
      initialFilters.preferredLocationId === 'none'
        ? 'none'
        : initialFilters.preferredLocationId !== undefined
          ? String(initialFilters.preferredLocationId)
          : '',
    preferredMonth: initialFilters.preferredMonth ?? '',
    includeAnyMonth: initialFilters.includeAnyMonth === true,
    page: initialFilters.page ?? 1,
  }
}

export function RegistrationListClient({
  initialData,
  filterOptions,
  initialFilters,
  monthOptions = [],
  hasCreatePermission,
  newDocumentURL,
}: RegistrationListClientProps) {
  const [data, setData] = useState<RegistrationListWorkspaceResult>(initialData)
  const [filters, setFilters] = useState<FilterState>(() => buildInitialFilterState(initialFilters))
  const [searchInput, setSearchInput] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const visibleClasses = useMemo(() => {
    if (!filters.courseId) {
      return filterOptions.classes
    }
    const targetCourseId = Number(filters.courseId)
    return filterOptions.classes.filter((cls) => cls.courseId === targetCourseId)
  }, [filterOptions.classes, filters.courseId])

  function runQuery(next: FilterState) {
    setFilters(next)
    setErrorMessage(null)

    startTransition(async () => {
      const preferredLocationId =
        next.preferredLocationId === 'none'
          ? ('none' as const)
          : next.preferredLocationId
            ? Number(next.preferredLocationId)
            : null
      const preferredMonth = next.preferredMonth ? next.preferredMonth : null

      const res = await searchRegistrationsAction({
        quickFilter: next.quickFilter,
        status: next.status,
        courseId: next.courseId ? Number(next.courseId) : null,
        classId: next.classId ? Number(next.classId) : null,
        preferredLocationId,
        preferredMonth,
        includeAnyMonth:
          preferredMonth !== null && preferredMonth !== 'any' && preferredMonth !== 'past'
            ? next.includeAnyMonth
            : false,
        assigneeId: next.quickFilter === 'all' && next.assigneeId ? Number(next.assigneeId) : null,
        search: next.search,
        page: next.page,
        limit: data.limit,
      })
      if (!res.ok) {
        setErrorMessage(res.error)
        return
      }
      setData(res.data)
    })
  }

  function handleQuickFilter(key: RegistrationQuickFilterKey) {
    runQuery({
      ...filters,
      quickFilter: key,
      assigneeId: key === 'all' ? filters.assigneeId : '',
      page: 1,
    })
  }

  function handleStatusChange(nextStatus: RegistrationStatus | '') {
    runQuery({
      ...filters,
      status: nextStatus,
      page: 1,
    })
  }

  function handleCourseChange(nextCourseId: string) {
    const classStillMatches =
      !filters.classId ||
      !nextCourseId ||
      filterOptions.classes.some(
        (cls) => String(cls.id) === filters.classId && String(cls.courseId) === nextCourseId,
      )
    runQuery({
      ...filters,
      courseId: nextCourseId,
      classId: classStillMatches ? filters.classId : '',
      page: 1,
    })
  }

  function handleClassChange(nextClassId: string) {
    runQuery({
      ...filters,
      classId: nextClassId,
      page: 1,
    })
  }

  function handleLocationChange(nextLocationId: string) {
    runQuery({
      ...filters,
      preferredLocationId: nextLocationId,
      page: 1,
    })
  }

  function handleMonthChange(nextMonth: string) {
    const keepIncludeAny =
      nextMonth !== '' && nextMonth !== 'any' && nextMonth !== 'past'
        ? filters.includeAnyMonth
        : false
    runQuery({
      ...filters,
      preferredMonth: nextMonth,
      includeAnyMonth: keepIncludeAny,
      page: 1,
    })
  }

  function handleIncludeAnyMonthToggle(checked: boolean) {
    runQuery({
      ...filters,
      includeAnyMonth: checked,
      page: 1,
    })
  }

  function handleAssigneeChange(nextAssigneeId: string) {
    runQuery({
      ...filters,
      quickFilter: 'all',
      assigneeId: nextAssigneeId,
      page: 1,
    })
  }

  function handleSearchSubmit() {
    runQuery({
      ...filters,
      search: searchInput,
      page: 1,
    })
  }

  function handleResetFilters() {
    setSearchInput('')
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState(null, '', window.location.pathname)
    }
    runQuery(DEFAULT_FILTER_STATE)
  }

  function handlePageChange(nextPage: number) {
    if (nextPage < 1 || nextPage > Math.max(1, data.totalPages)) {
      return
    }
    runQuery({
      ...filters,
      page: nextPage,
    })
  }

  const hasActiveFilter =
    filters.quickFilter !== 'all' ||
    filters.status !== '' ||
    filters.courseId !== '' ||
    filters.classId !== '' ||
    filters.preferredLocationId !== '' ||
    filters.preferredMonth !== '' ||
    filters.assigneeId !== '' ||
    filters.search.trim() !== ''

  return (
    <div className="bay-reg-page" data-testid="registration-list-workspace">
      <div className="bay-reg-header">
        <div className="bay-reg-header-title-group">
          <h1>Phiếu đăng ký</h1>
          <span className="bay-reg-count-pill" data-testid="reg-list-total">
            {data.totalDocs} phiếu
          </span>
        </div>

        {hasCreatePermission ? (
          <Link
            href={newDocumentURL}
            className="bay-reg-btn bay-reg-btn--primary"
            data-testid="reg-manual-create-btn"
          >
            + Tạo phiếu thủ công
          </Link>
        ) : null}
      </div>

      {/* Quick assignment pills (preserves E5-06 testids) */}
      <div
        className="bay-reg-quick-bar"
        data-testid="registration-quick-filters"
        role="region"
        aria-label="Bộ lọc nhanh phân công phiếu"
      >
        <span className="bay-reg-quick-label">Lọc nhanh:</span>

        <button
          type="button"
          className={`bay-reg-pill${filters.quickFilter === 'all' ? ' bay-reg-pill--active' : ''}`}
          aria-pressed={filters.quickFilter === 'all'}
          disabled={isPending}
          onClick={() => handleQuickFilter('all')}
          data-testid="reg-filter-all"
        >
          <span>Tất cả</span>
          <span>({data.counts.all})</span>
        </button>

        <button
          type="button"
          className={`bay-reg-pill${filters.quickFilter === 'mine' ? ' bay-reg-pill--active' : ''}`}
          aria-pressed={filters.quickFilter === 'mine'}
          disabled={isPending}
          onClick={() => handleQuickFilter('mine')}
          data-testid="reg-filter-mine"
        >
          <span>Phiếu của tôi</span>
          <span>({data.counts.mine})</span>
        </button>

        <button
          type="button"
          className={`bay-reg-pill${filters.quickFilter === 'unassigned' ? ' bay-reg-pill--active' : ''}`}
          aria-pressed={filters.quickFilter === 'unassigned'}
          disabled={isPending}
          onClick={() => handleQuickFilter('unassigned')}
          data-testid="reg-filter-unassigned"
        >
          <span>Chưa ai nhận</span>
          <span>({data.counts.unassigned})</span>
        </button>

        {data.isAdmin ? (
          <button
            type="button"
            className={`bay-reg-pill${
              filters.quickFilter === 'inactive_assignee'
                ? ' bay-reg-pill--active'
                : data.counts.inactiveAssignee > 0
                  ? ' bay-reg-pill--alert'
                  : ''
            }`}
            aria-pressed={filters.quickFilter === 'inactive_assignee'}
            disabled={isPending}
            onClick={() => handleQuickFilter('inactive_assignee')}
            data-testid="reg-filter-inactive-assignee"
          >
            <span>Người phụ trách đã nghỉ</span>
            <span>({data.counts.inactiveAssignee})</span>
          </button>
        ) : null}
      </div>

      {/* Search (POST Server Action — never puts phone into URL) & dropdown filters */}
      <div className="bay-reg-toolbar" role="search" aria-label="Tìm kiếm và lọc phiếu đăng ký">
        <div className="bay-reg-search-row">
          <input
            type="text"
            className="bay-reg-search-input"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleSearchSubmit()
              }
            }}
            placeholder="Tìm theo SĐT (0912 345 678, +84912345678) hoặc mã phiếu (BAY-...)..."
            aria-label="Tìm theo số điện thoại hoặc mã phiếu"
            disabled={isPending}
            data-testid="reg-search-input"
          />
          <button
            type="button"
            className="bay-reg-btn bay-reg-btn--primary"
            disabled={isPending}
            onClick={handleSearchSubmit}
            data-testid="reg-search-submit"
          >
            {isPending ? 'Đang tìm…' : 'Tìm kiếm'}
          </button>
          {hasActiveFilter || searchInput.trim() !== '' ? (
            <button
              type="button"
              className="bay-reg-btn"
              disabled={isPending}
              onClick={handleResetFilters}
              data-testid="reg-filter-reset"
            >
              Xóa bộ lọc
            </button>
          ) : null}
        </div>

        <div className="bay-reg-filter-grid">
          <div className="bay-reg-field-group">
            <label htmlFor="reg-filter-status" className="bay-reg-field-label">
              Trạng thái
            </label>
            <select
              id="reg-filter-status"
              className="bay-reg-select"
              value={filters.status}
              onChange={(e) => handleStatusChange(e.target.value as RegistrationStatus | '')}
              disabled={isPending}
              data-testid="reg-filter-status"
            >
              <option value="">Tất cả trạng thái</option>
              {REGISTRATION_STATUSES.map((statusKey) => (
                <option key={statusKey} value={statusKey}>
                  {REGISTRATION_STATUS_LABELS[statusKey]}
                </option>
              ))}
            </select>
          </div>

          <div className="bay-reg-field-group">
            <label htmlFor="reg-filter-course" className="bay-reg-field-label">
              Khóa học
            </label>
            <select
              id="reg-filter-course"
              className="bay-reg-select"
              value={filters.courseId}
              onChange={(e) => handleCourseChange(e.target.value)}
              disabled={isPending}
              data-testid="reg-filter-course"
            >
              <option value="">Tất cả khóa học</option>
              {filterOptions.courses.map((course) => (
                <option key={course.id} value={String(course.id)}>
                  {course.title}
                </option>
              ))}
            </select>
          </div>

          <div className="bay-reg-field-group">
            <label htmlFor="reg-filter-class" className="bay-reg-field-label">
              Lớp học
            </label>
            <select
              id="reg-filter-class"
              className="bay-reg-select"
              value={filters.classId}
              onChange={(e) => handleClassChange(e.target.value)}
              disabled={isPending}
              data-testid="reg-filter-class"
            >
              <option value="">Tất cả lớp học</option>
              {visibleClasses.map((cls) => (
                <option key={cls.id} value={String(cls.id)}>
                  {cls.name}
                </option>
              ))}
            </select>
          </div>

          <div className="bay-reg-field-group">
            <label htmlFor="reg-filter-location" className="bay-reg-field-label">
              Địa điểm mong muốn
            </label>
            <select
              id="reg-filter-location"
              className="bay-reg-select"
              value={filters.preferredLocationId}
              onChange={(e) => handleLocationChange(e.target.value)}
              disabled={isPending}
              data-testid="reg-filter-location"
            >
              <option value="">Tất cả địa điểm</option>
              <option value="none">{UNSPECIFIED_LOCATION_LABEL}</option>
              {filterOptions.locations.map((loc) => (
                <option key={loc.id} value={String(loc.id)}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>

          <div className="bay-reg-field-group">
            <label htmlFor="reg-filter-month" className="bay-reg-field-label">
              Tháng mong muốn
            </label>
            <select
              id="reg-filter-month"
              className="bay-reg-select"
              value={filters.preferredMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              disabled={isPending}
              data-testid="reg-filter-month"
            >
              <option value="">Tất cả tháng</option>
              <option value="any">{ANY_MONTH_LABEL}</option>
              <option value="past">Tháng mong muốn đã qua</option>
              {monthOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {data.isAdmin ? (
            <div className="bay-reg-field-group">
              <label htmlFor="reg-filter-assignee" className="bay-reg-field-label">
                Người phụ trách
              </label>
              <select
                id="reg-filter-assignee"
                className="bay-reg-select"
                value={filters.assigneeId}
                onChange={(e) => handleAssigneeChange(e.target.value)}
                disabled={isPending}
                data-testid="reg-filter-assignee"
              >
                <option value="">Tất cả nhân sự</option>
                {filterOptions.assignees.map((assignee) => (
                  <option key={assignee.id} value={String(assignee.id)}>
                    {assignee.name}
                    {assignee.active ? '' : ' (Đã nghỉ)'}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        {filters.preferredMonth !== '' &&
        filters.preferredMonth !== 'any' &&
        filters.preferredMonth !== 'past' ? (
          <div className="bay-wl-filter-hint" data-testid="reg-filter-include-any-month">
            <label className="bay-wl-filter-hint-label">
              <input
                type="checkbox"
                checked={filters.includeAnyMonth}
                disabled={isPending}
                onChange={(e) => handleIncludeAnyMonthToggle(e.target.checked)}
                data-testid="reg-filter-include-any-month-checkbox"
              />
              <span>
                Bao gồm cả phiếu chọn &ldquo;{ANY_MONTH_LABEL}&rdquo; cùng khóa &amp; địa điểm
              </span>
            </label>
          </div>
        ) : null}
      </div>

      {errorMessage ? (
        <div role="alert" className="bay-reg-alert" style={{ marginBottom: '12px' }}>
          {errorMessage}
        </div>
      ) : null}

      {data.docs.length === 0 ? (
        <div className="bay-empty-state" data-testid="reg-list-empty">
          <div className="bay-empty-state__icon" aria-hidden="true">
            📋
          </div>
          <h2 className="bay-empty-state__title">
            {hasActiveFilter ? 'Không tìm thấy phiếu đăng ký phù hợp' : 'Chưa có phiếu đăng ký nào'}
          </h2>
          <p className="bay-empty-state__desc">
            {hasActiveFilter
              ? 'Không có phiếu đăng ký nào khớp với bộ lọc hoặc từ khóa bạn đang chọn.'
              : 'Khi khách gửi form đăng ký trên website, phiếu sẽ tự động hiển thị tại đây. Bạn cũng có thể tạo phiếu thủ công cho khách gọi điện hoặc nhắn Zalo.'}
          </p>
          <div className="bay-empty-state__actions">
            {hasActiveFilter ? (
              <button
                type="button"
                className="bay-reg-btn bay-reg-btn--primary"
                onClick={handleResetFilters}
              >
                Xóa bộ lọc
              </button>
            ) : hasCreatePermission ? (
              <Link href={newDocumentURL} className="bay-reg-btn bay-reg-btn--primary">
                + Tạo phiếu thủ công
              </Link>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {/* Single responsive table (7-column table on desktop, stacked cards on <= 768px) */}
          <div className="bay-reg-table-wrap">
            <table className="bay-reg-table" data-testid="reg-list-table">
              <thead>
                <tr>
                  <th>Mã phiếu</th>
                  <th>Khách hàng</th>
                  <th>Khóa / Lớp</th>
                  <th>Trạng thái</th>
                  <th>Người phụ trách</th>
                  <th>Hoạt động gần nhất</th>
                  <th>Còn thiếu</th>
                </tr>
              </thead>
              <tbody>
                {data.docs.map((row) => (
                  <tr key={row.id} data-testid={`reg-row-${row.id}`}>
                    <td data-label="Mã phiếu">
                      <div>
                        <Link
                          href={`/admin/collections/registrations/${row.id}`}
                          className="bay-reg-code-link"
                          data-testid={`reg-link-${row.code}`}
                        >
                          {row.code}
                        </Link>
                        <div className="bay-reg-muted">{row.typeLabel}</div>
                      </div>
                    </td>
                    <td data-label="Khách hàng">
                      <div>
                        <div style={{ fontWeight: 600 }}>{row.fullName}</div>
                        <div className="bay-reg-muted">{row.phone}</div>
                      </div>
                    </td>
                    <td data-label="Khóa / Lớp">
                      <div>
                        <div style={{ fontWeight: 600 }}>{row.courseTitle}</div>
                        {row.className ? (
                          <div className="bay-reg-muted">{row.className}</div>
                        ) : (
                          <div className="bay-reg-muted">Chưa gán lớp</div>
                        )}
                      </div>
                    </td>
                    <td data-label="Trạng thái">
                      <div>
                        <span className={`bay-status-badge bay-status-badge--${row.status}`}>
                          {row.statusLabel}
                        </span>
                        {row.needsRefundOrTransfer ? (
                          <div
                            className="bay-reg-danger-text"
                            style={{ fontSize: '11px', marginTop: '4px' }}
                          >
                            Cần hoàn tiền / chuyển lớp
                          </div>
                        ) : null}
                      </div>
                    </td>
                    <td data-label="Người phụ trách">
                      <div>
                        <div>{row.assigneeName ?? 'Chưa phân công'}</div>
                        {row.assigneeInactive ? (
                          <div className="bay-reg-danger-text" style={{ fontSize: '11px' }}>
                            Đã vô hiệu hóa
                          </div>
                        ) : null}
                      </div>
                    </td>
                    <td data-label="Hoạt động gần nhất" style={{ whiteSpace: 'nowrap' }}>
                      {row.lastActivityAtLabel}
                    </td>
                    <td data-label="Còn thiếu" style={{ whiteSpace: 'nowrap' }}>
                      <span
                        className={
                          row.isPaidUnderfunded ||
                          (row.remainingVnd !== null && row.remainingVnd > 0)
                            ? 'bay-reg-danger-text'
                            : ''
                        }
                      >
                        {row.remainingLabel}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Server-side pagination */}
      <div className="bay-reg-pagination" data-testid="reg-pagination">
        <span>
          Trang <strong>{data.page}</strong> / {Math.max(1, data.totalPages)} · Tổng{' '}
          <strong>{data.totalDocs}</strong> phiếu (mặc định mới nhất theo Hoạt động gần nhất)
        </span>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="bay-reg-btn bay-reg-btn--sm"
            disabled={isPending || !data.hasPrevPage}
            onClick={() => handlePageChange(data.page - 1)}
            data-testid="reg-page-prev"
          >
            ← Trang trước
          </button>
          <button
            type="button"
            className="bay-reg-btn bay-reg-btn--sm"
            disabled={isPending || !data.hasNextPage}
            onClick={() => handlePageChange(data.page + 1)}
            data-testid="reg-page-next"
          >
            Trang sau →
          </button>
        </div>
      </div>
    </div>
  )
}
