import Link from 'next/link'
import type { ServerProps } from 'payload'
import React from 'react'

import { getDashboardWaitlistGroups } from '@/lib/waitlist-dashboard'

export async function DashboardWaitlistGroups({ payload, user }: ServerProps) {
  if (!user || user.active === false) {
    return null
  }

  const data = await getDashboardWaitlistGroups(payload, { user })
  if (!data) {
    return null
  }

  const readyCount = data.readyGroups.length
  const almostCount = data.almostReadyGroups.length
  const isCompletelyEmpty =
    readyCount === 0 &&
    almostCount === 0 &&
    data.pastMonthCount === 0 &&
    data.openedClasses.length === 0

  return (
    <section
      id="dashboard-waitlist-groups"
      className={`bay-dash-section${isCompletelyEmpty ? ' bay-dash-section--compact' : ''}`}
      data-testid="dashboard-waitlist-groups"
      aria-label="Nhóm chờ đủ ngưỡng mở lớp"
    >
      {isCompletelyEmpty ? (
        <div className="bay-dash-compact-bar" data-testid="waitlist-ready-card">
          <div className="bay-dash-header-left">
            <h2 className="bay-dash-compact-title">Đủ ngưỡng mở lớp</h2>
            <span className="bay-dash-total-badge" data-testid="waitlist-ready-count">
              0 nhóm đủ ngưỡng
            </span>
            <span className="bay-dash-compact-note" data-testid="waitlist-empty">
              Chưa có nhóm nào đủ ngưỡng
            </span>
          </div>

          <div className="bay-dash-header-right">
            <Link
              href="/admin/collections/registrations?status=WAITING"
              className="bay-reg-btn bay-reg-btn--sm"
              data-testid="waitlist-all-waiting-link"
            >
              Tất cả phiếu chờ →
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="bay-dash-header">
            <div className="bay-dash-header-left">
              <h2>Đủ ngưỡng mở lớp</h2>
              <span
                className={`bay-dash-total-badge${readyCount > 0 ? ' bay-wl-badge--ready' : ''}`}
                data-testid="waitlist-ready-count"
              >
                {readyCount} nhóm đủ ngưỡng
              </span>
            </div>

            <div className="bay-dash-header-right">
              <Link
                href="/admin/collections/registrations?status=WAITING"
                className="bay-reg-btn bay-reg-btn--sm"
                data-testid="waitlist-all-waiting-link"
              >
                Tất cả phiếu chờ →
              </Link>
            </div>
          </div>

          <p className="bay-dash-disclaimer">
            Tổng hợp số học viên duy nhất (theo SĐT) đang ở trạng thái Đang chờ lớp từ tháng hiện
            tại trở đi (ngưỡng mặc định {data.defaultThreshold} học viên). Nút &ldquo;Tạo lớp&rdquo;
            chỉ bật khi nhóm đã đạt ngưỡng; hệ thống không tự tạo lớp hay giữ chỗ.
          </p>

          <div
            className={`bay-dash-card${readyCount > 0 ? ' bay-wl-card--ready' : ''}`}
            data-testid="waitlist-ready-card"
          >
            {readyCount === 0 ? (
              <div className="bay-dash-empty" data-testid="waitlist-empty">
                Chưa có nhóm nào đủ ngưỡng
              </div>
            ) : (
              <div className="bay-wl-card-grid" data-testid="waitlist-ready-list">
                {data.readyGroups.map((group) => {
                  const progressPct = Math.min(
                    100,
                    Math.round((group.memberCount / Math.max(1, group.threshold)) * 100),
                  )
                  return (
                    <article
                      key={group.groupKey}
                      className="bay-wl-group-card bay-wl-group-card--ready"
                      data-testid={`waitlist-ready-group-${group.groupKey}`}
                    >
                      <div className="bay-wl-group-card-head">
                        <div className="bay-wl-row-main">
                          <strong className="bay-wl-course">{group.courseTitle}</strong>
                          <div className="bay-wl-meta">
                            <span>{group.locationName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{group.monthLabel}</span>
                          </div>
                        </div>
                        <span
                          className="bay-wl-ratio bay-wl-ratio--ready"
                          data-testid={`waitlist-ready-ratio-${group.groupKey}`}
                          aria-label={`${group.memberCount} trên ${group.threshold} học viên`}
                        >
                          {group.memberCount} / {group.threshold}
                        </span>
                      </div>

                      <div
                        className="bay-wl-progress-track"
                        role="progressbar"
                        aria-valuenow={group.memberCount}
                        aria-valuemin={0}
                        aria-valuemax={group.threshold}
                        aria-label={`Tiến độ gom lớp ${group.courseTitle}: ${group.memberCount}/${group.threshold}`}
                      >
                        <div
                          className="bay-wl-progress-fill bay-wl-progress-fill--ready"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>

                      <div className="bay-wl-group-card-actions">
                        <Link
                          href={group.listHref}
                          className="bay-reg-btn bay-reg-btn--sm"
                          data-testid={`waitlist-view-list-${group.groupKey}`}
                        >
                          Xem danh sách
                        </Link>

                        {data.isAdmin && group.createClassHref ? (
                          <Link
                            href={group.createClassHref}
                            className="bay-reg-btn bay-reg-btn--primary bay-reg-btn--sm"
                            data-testid={`waitlist-create-class-${group.groupKey}`}
                          >
                            Tạo lớp
                          </Link>
                        ) : null}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}

            {almostCount > 0 ? (
              <div className="bay-wl-almost-section" data-testid="waitlist-almost-ready">
                <div className="bay-wl-almost-head">
                  <span className="bay-wl-almost-label">
                    Sắp đủ ngưỡng ({almostCount} nhóm ≥ 60%)
                  </span>
                </div>
                <div className="bay-wl-card-grid">
                  {data.almostReadyGroups.map((group) => {
                    const progressPct = Math.min(
                      100,
                      Math.round((group.memberCount / Math.max(1, group.threshold)) * 100),
                    )
                    return (
                      <article
                        key={group.groupKey}
                        className="bay-wl-group-card bay-wl-group-card--almost"
                        data-testid={`waitlist-almost-group-${group.groupKey}`}
                      >
                        <div className="bay-wl-group-card-head">
                          <div className="bay-wl-row-main">
                            <strong className="bay-wl-course">{group.courseTitle}</strong>
                            <div className="bay-wl-meta">
                              <span>{group.locationName}</span>
                              <span aria-hidden="true">·</span>
                              <span>{group.monthLabel}</span>
                            </div>
                          </div>
                          <span
                            className="bay-wl-ratio bay-wl-ratio--almost"
                            aria-label={`${group.memberCount} trên ${group.threshold} học viên`}
                          >
                            {group.memberCount} / {group.threshold}
                          </span>
                        </div>

                        <div
                          className="bay-wl-progress-track"
                          role="progressbar"
                          aria-valuenow={group.memberCount}
                          aria-valuemin={0}
                          aria-valuemax={group.threshold}
                          aria-label={`Tiến độ sắp đủ ngưỡng ${group.courseTitle}: ${group.memberCount}/${group.threshold}`}
                        >
                          <div
                            className="bay-wl-progress-fill bay-wl-progress-fill--almost"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>

                        <div className="bay-wl-group-card-actions">
                          <Link
                            href={group.listHref}
                            className="bay-reg-btn bay-reg-btn--sm"
                            data-testid={`waitlist-view-list-${group.groupKey}`}
                          >
                            Xem danh sách
                          </Link>

                          {data.isAdmin ? (
                            <button
                              type="button"
                              disabled
                              className="bay-reg-btn bay-reg-btn--sm bay-wl-btn--disabled"
                              title={`Chưa đủ ngưỡng mở lớp (${group.memberCount}/${group.threshold})`}
                              data-testid={`waitlist-create-class-disabled-${group.groupKey}`}
                            >
                              Tạo lớp
                            </button>
                          ) : null}
                        </div>
                      </article>
                    )
                  })}
                </div>
              </div>
            ) : null}

            {data.pastMonthCount > 0 ? (
              <div className="bay-wl-past-bar" data-testid="waitlist-past-month-notice">
                <span>
                  Có <strong>{data.pastMonthCount}</strong> phiếu chờ có tháng mong muốn đã qua —
                  nên gọi lại để cập nhật.
                </span>
                <Link
                  href={data.pastMonthListHref}
                  className="bay-reg-btn bay-reg-btn--sm"
                  data-testid="waitlist-past-month-link"
                >
                  Xem danh sách
                </Link>
              </div>
            ) : null}
          </div>

          {data.openedClasses.length > 0 ? (
            <div className="bay-wl-opened-wrap" data-testid="dashboard-waitlist-opened-classes">
              <div className="bay-wl-opened-header">
                <h3>Lớp mới mở từ nhóm chờ</h3>
                <span className="bay-reg-muted">
                  Chỉ hiển thị mã phiếu trên Dashboard · Mở lớp học hoặc từng phiếu để xem SĐT gọi
                  khách
                </span>
              </div>

              <div className="bay-wl-opened-list">
                {data.openedClasses.map((opened) => (
                  <div
                    key={opened.classId}
                    className="bay-dash-card bay-wl-opened-card"
                    data-testid={`dashboard-opened-class-${opened.classId}`}
                  >
                    <div className="bay-wl-opened-card-head">
                      <div className="bay-wl-row-main">
                        <div className="bay-wl-opened-title-row">
                          <Link href={opened.classHref} className="bay-reg-code-link">
                            {opened.className}
                          </Link>
                          <span className="bay-reg-count-pill">
                            {opened.isDraft ? 'Bản nháp' : 'Đã xuất bản'}
                          </span>
                        </div>
                        <div className="bay-wl-meta">
                          <span>{opened.courseTitle}</span>
                          <span aria-hidden="true">·</span>
                          <span>{opened.locationName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{opened.originMonthLabel}</span>
                        </div>
                      </div>

                      <div className="bay-wl-row-actions">
                        <span className="bay-wl-ratio bay-wl-ratio--ready">
                          {opened.totalCount} phiếu chờ gọi
                        </span>
                        <Link href={opened.classHref} className="bay-reg-btn bay-reg-btn--sm">
                          Danh sách gọi →
                        </Link>
                      </div>
                    </div>

                    <div className="bay-reg-table-wrap">
                      <table className="bay-reg-table">
                        <thead>
                          <tr>
                            <th>Mã phiếu</th>
                            <th>Người phụ trách</th>
                            <th>Ngày tạo phiếu</th>
                            <th>Thao tác</th>
                          </tr>
                        </thead>
                        <tbody>
                          {opened.items.map((item) => (
                            <tr key={item.id}>
                              <td data-label="Mã phiếu">
                                <Link href={item.href} className="bay-reg-code-link">
                                  {item.code}
                                </Link>
                              </td>
                              <td data-label="Người phụ trách">
                                {item.assigneeName ?? 'Chưa phân công'}
                              </td>
                              <td data-label="Ngày tạo phiếu" style={{ whiteSpace: 'nowrap' }}>
                                {item.createdAtLabel}
                              </td>
                              <td data-label="Thao tác" style={{ whiteSpace: 'nowrap' }}>
                                <Link href={item.href} className="bay-reg-btn bay-reg-btn--sm">
                                  Mở phiếu →
                                </Link>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}

export default DashboardWaitlistGroups
