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

  return (
    <section
      className="bay-dash-section"
      data-testid="dashboard-waitlist-groups"
      aria-label="Nhóm chờ đủ ngưỡng mở lớp"
    >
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
        Hệ thống tổng hợp số học viên duy nhất (theo SĐT) đang ở trạng thái Đang chờ lớp theo khóa,
        địa điểm và tháng (ngưỡng mặc định {data.defaultThreshold} học viên) — chỉ nhắc mở lớp,
        không tự động tạo lớp hay đổi trạng thái phiếu.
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
          <div className="bay-wl-list" data-testid="waitlist-ready-list">
            {data.readyGroups.map((group) => (
              <div
                key={group.groupKey}
                className="bay-wl-row"
                data-testid={`waitlist-ready-group-${group.groupKey}`}
              >
                <div className="bay-wl-row-main">
                  <strong className="bay-wl-course">{group.courseTitle}</strong>
                  <div className="bay-wl-meta">
                    <span>{group.locationName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{group.monthLabel}</span>
                  </div>
                </div>

                <div className="bay-wl-row-actions">
                  <span
                    className="bay-wl-ratio bay-wl-ratio--ready"
                    data-testid={`waitlist-ready-ratio-${group.groupKey}`}
                    aria-label={`${group.memberCount} trên ${group.threshold} học viên`}
                  >
                    {group.memberCount} / {group.threshold}
                  </span>

                  <Link
                    href={group.listHref}
                    className="bay-reg-btn bay-reg-btn--sm"
                    data-testid={`waitlist-view-list-${group.groupKey}`}
                  >
                    Xem danh sách
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {data.almostReadyGroups.length > 0 ? (
          <div className="bay-wl-almost-bar" data-testid="waitlist-almost-ready">
            <span className="bay-wl-almost-label">Sắp đủ ngưỡng:</span>
            <div className="bay-wl-almost-chips">
              {data.almostReadyGroups.map((group) => (
                <Link
                  key={group.groupKey}
                  href={group.listHref}
                  className="bay-wl-almost-chip"
                  data-testid={`waitlist-almost-group-${group.groupKey}`}
                >
                  <span>
                    {group.courseTitle} · {group.locationName} · {group.monthLabel}
                  </span>
                  <strong>
                    ({group.memberCount}/{group.threshold})
                  </strong>
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}

export default DashboardWaitlistGroups
