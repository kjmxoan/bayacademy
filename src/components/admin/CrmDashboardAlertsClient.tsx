'use client'

import Link from 'next/link'
import React, { useState, useTransition } from 'react'

import type { CrmDashboardData, DashboardAlertBlockKey } from '@/lib/crm-dashboard'

import { loadCrmDashboardAlertsAction } from './crm-dashboard/actions'

export interface CrmDashboardAlertsClientProps {
  initialData: CrmDashboardData
}

const BLOCK_ORDER: readonly DashboardAlertBlockKey[] = [
  'uncalled',
  'heldOverdue',
  'followUpDue',
  'refundOrTransfer',
]

export function CrmDashboardAlertsClient({ initialData }: CrmDashboardAlertsClientProps) {
  const [data, setData] = useState<CrmDashboardData>(initialData)
  const [assigneeFilter, setAssigneeFilter] = useState<string>(initialData.selectedAssigneeFilter)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function handleAssigneeChange(nextFilter: string) {
    setAssigneeFilter(nextFilter)
    setErrorMessage(null)

    startTransition(async () => {
      const res = await loadCrmDashboardAlertsAction({ assigneeFilter: nextFilter })
      if (!res.ok) {
        setErrorMessage(res.error)
        return
      }
      setData(res.data)
    })
  }

  const isAllClear = data.totalAlerts === 0 && !errorMessage

  return (
    <section
      className={`bay-dash-section${isAllClear ? ' bay-dash-section--compact' : ''}`}
      data-testid="crm-dashboard-alerts"
      aria-label="Cảnh báo tuyển sinh và nhắc việc hằng ngày"
    >
      {isAllClear ? (
        <div className="bay-dash-compact-bar" data-testid="dashboard-alerts-compact">
          <div className="bay-dash-header-left">
            <h2 className="bay-dash-compact-title">Cảnh báo tuyển sinh &amp; Nhắc việc</h2>
            <span className="bay-dash-total-badge" data-testid="dashboard-total-alerts">
              0 mục cần xử lý
            </span>
            <span className="bay-dash-compact-note">
              Hiện không có phiếu quá hạn ({data.thresholds.alertNewHours}g chưa gọi ·{' '}
              {data.thresholds.alertHeldDays} ngày giữ chỗ).
            </span>
          </div>

          <div className="bay-dash-header-right">
            {data.isAdmin ? (
              <div className="bay-dash-filter-wrap">
                <label htmlFor="dashboard-assignee-filter" className="bay-reg-field-label">
                  Người phụ trách:
                </label>
                <select
                  id="dashboard-assignee-filter"
                  className="bay-reg-select bay-dash-filter-select"
                  value={assigneeFilter}
                  onChange={(e) => handleAssigneeChange(e.target.value)}
                  disabled={isPending}
                  data-testid="dashboard-assignee-filter"
                >
                  <option value="all">Tất cả nhân sự</option>
                  <option value="unassigned">Chưa ai nhận</option>
                  {data.assignees.map((u) => (
                    <option key={u.id} value={String(u.id)}>
                      {u.name}
                      {u.active ? '' : ' (Đã nghỉ)'}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <Link
              href="/admin/collections/registrations"
              className="bay-reg-btn bay-reg-btn--sm"
              data-testid="dashboard-open-list-link"
            >
              Danh sách phiếu →
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="bay-dash-header">
            <div className="bay-dash-header-left">
              <h2>Cảnh báo tuyển sinh &amp; Nhắc việc</h2>
              <span
                className={`bay-dash-total-badge${data.totalAlerts > 0 ? ' bay-dash-total-badge--active' : ''}`}
                data-testid="dashboard-total-alerts"
              >
                {data.totalAlerts} mục cần xử lý
              </span>
            </div>

            <div className="bay-dash-header-right">
              {data.isAdmin ? (
                <div className="bay-dash-filter-wrap">
                  <label htmlFor="dashboard-assignee-filter" className="bay-reg-field-label">
                    Người phụ trách:
                  </label>
                  <select
                    id="dashboard-assignee-filter"
                    className="bay-reg-select bay-dash-filter-select"
                    value={assigneeFilter}
                    onChange={(e) => handleAssigneeChange(e.target.value)}
                    disabled={isPending}
                    data-testid="dashboard-assignee-filter"
                  >
                    <option value="all">Tất cả nhân sự</option>
                    <option value="unassigned">Chưa ai nhận</option>
                    {data.assignees.map((u) => (
                      <option key={u.id} value={String(u.id)}>
                        {u.name}
                        {u.active ? '' : ' (Đã nghỉ)'}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <Link
                href="/admin/collections/registrations"
                className="bay-reg-btn bay-reg-btn--sm"
                data-testid="dashboard-open-list-link"
              >
                Danh sách phiếu →
              </Link>
            </div>
          </div>

          <p className="bay-dash-disclaimer">
            Hệ thống chỉ nhắc việc theo ngưỡng cấu hình ({data.thresholds.alertNewHours} giờ chưa
            gọi · {data.thresholds.alertHeldDays} ngày giữ chỗ) — không tự đổi trạng thái hay tự trả
            chỗ, và chỉ hiển thị mã phiếu (không lộ thông tin cá nhân khách).
          </p>

          {errorMessage ? (
            <div role="alert" className="bay-reg-alert" style={{ marginBottom: '12px' }}>
              {errorMessage}
            </div>
          ) : null}

          <div className="bay-dash-grid">
            {BLOCK_ORDER.filter((key) => data.blocks[key].totalCount > 0).map((blockKey) => {
              const block = data.blocks[blockKey]

              return (
                <div
                  key={block.key}
                  className={`bay-dash-card bay-dash-card--${block.tone}`}
                  data-testid={`dashboard-block-${block.key}`}
                >
                  <div className="bay-dash-card-header">
                    <div>
                      <h3 className="bay-dash-card-title">{block.title}</h3>
                      <p className="bay-dash-card-desc">{block.description}</p>
                    </div>
                    <span
                      className={`bay-dash-count bay-dash-count--${block.tone}`}
                      data-testid={`dashboard-count-${block.key}`}
                    >
                      {block.totalCount}
                    </span>
                  </div>

                  <div className="bay-dash-item-list">
                    {block.items.map((item) => (
                      <Link
                        key={item.id}
                        href={`/admin/collections/registrations/${item.id}`}
                        className="bay-dash-item"
                        data-testid={`dashboard-item-${block.key}-${item.code}`}
                      >
                        <div className="bay-dash-item-top">
                          <div className="bay-dash-item-identity">
                            <strong className="bay-dash-item-code">{item.code}</strong>
                          </div>
                          <span className={`bay-dash-age bay-dash-age--${block.tone}`}>
                            {item.ageLabel}
                          </span>
                        </div>

                        <div className="bay-dash-item-meta">
                          <span>
                            {item.courseTitle}
                            {item.className ? ` · ${item.className}` : ''}
                          </span>
                          <span>Phụ trách: {item.assigneeName ?? 'Chưa phân công'}</span>
                        </div>
                      </Link>
                    ))}
                  </div>

                  {block.totalCount > block.items.length ? (
                    <div className="bay-dash-card-footer">
                      Hiển thị {block.items.length}/{block.totalCount} phiếu ưu tiên nhất ·{' '}
                      <Link href="/admin/collections/registrations">Xem tất cả</Link>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>

          {BLOCK_ORDER.some((key) => data.blocks[key].totalCount === 0) ? (
            <div className="bay-dash-empty-blocks-bar" aria-label="Nhóm cảnh báo không có mục tồn">
              {BLOCK_ORDER.filter((key) => data.blocks[key].totalCount === 0).map((blockKey) => {
                const block = data.blocks[blockKey]
                return (
                  <div
                    key={block.key}
                    className="bay-dash-empty-block-chip"
                    data-testid={`dashboard-block-${block.key}`}
                  >
                    <span>{block.title}</span>
                    <span
                      className="bay-dash-empty-block-count"
                      data-testid={`dashboard-count-${block.key}`}
                    >
                      0
                    </span>
                  </div>
                )
              })}
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}
