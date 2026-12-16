'use client'

import Link from 'next/link'
import React, { useMemo, useState, useTransition } from 'react'

import type { DashboardTodayTicketsData } from '@/lib/admin-dashboard'
import { formatTodayTicketCountLabel } from '@/lib/admin-ui-helpers'
import type { CrmDashboardData, DashboardAlertBlockKey } from '@/lib/crm-dashboard'

import { loadCrmDashboardAlertsAction } from './crm-dashboard/actions'

export interface DashboardUnifiedTicketsClientProps {
  todayTickets: DashboardTodayTicketsData
  initialAlerts: CrmDashboardData
}

type FilterKey = 'all' | DashboardAlertBlockKey

interface UnifiedTicketRow {
  id: number
  code: string
  subtitle: string
  statusLabel: string
  tone: 'orange' | 'danger' | 'warning' | 'info'
  timeLabel: string
  href: string
  callHref: string | null
  alertKey: DashboardAlertBlockKey | null
}

const ALERT_BLOCK_META: ReadonlyArray<{
  key: DashboardAlertBlockKey
  chipLabel: string
  statusLabel: string
  tone: UnifiedTicketRow['tone']
}> = [
  { key: 'uncalled', chipLabel: 'Quá hạn gọi', statusLabel: 'Chưa gọi quá hạn', tone: 'danger' },
  {
    key: 'heldOverdue',
    chipLabel: 'Giữ chỗ lâu',
    statusLabel: 'Giữ chỗ lâu',
    tone: 'warning',
  },
  {
    key: 'followUpDue',
    chipLabel: 'Đến hẹn gọi lại',
    statusLabel: 'Đến hẹn gọi lại',
    tone: 'info',
  },
  {
    key: 'refundOrTransfer',
    chipLabel: 'Hoàn / chuyển lớp',
    statusLabel: 'Cần hoàn / chuyển lớp',
    tone: 'danger',
  },
]

/**
 * UX-14: Single unified Dashboard ticket list merging "Phiếu cần xử lý hôm nay"
 * and "Cảnh báo tuyển sinh & Nhắc việc" into one deduplicated, filterable table.
 * Preserves Admin assignee filter, Consultant RBAC isolation, and zero raw phone exposure.
 */
export function DashboardUnifiedTicketsClient({
  todayTickets,
  initialAlerts,
}: DashboardUnifiedTicketsClientProps) {
  const [alerts, setAlerts] = useState<CrmDashboardData>(initialAlerts)
  const [assigneeFilter, setAssigneeFilter] = useState<string>(initialAlerts.selectedAssigneeFilter)
  const [categoryFilter, setCategoryFilter] = useState<FilterKey>('all')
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
      setAlerts(res.data)
    })
  }

  const unifiedRows = useMemo<UnifiedTicketRow[]>(() => {
    const todayById = new Map(todayTickets.items.map((item) => [item.id, item]))
    const rows: UnifiedTicketRow[] = []
    const seenIds = new Set<number>()

    // 1. Prioritize overdue / alert items (respecting current assigneeFilter)
    for (const meta of ALERT_BLOCK_META) {
      if (categoryFilter !== 'all' && categoryFilter !== meta.key) {
        continue
      }
      const block = alerts.blocks[meta.key]
      for (const item of block.items) {
        if (seenIds.has(item.id)) continue
        seenIds.add(item.id)
        const todayMatch = todayById.get(item.id)
        const courseSummary = item.className
          ? `${item.courseTitle} · ${item.className}`
          : item.courseTitle
        rows.push({
          id: item.id,
          code: item.code,
          subtitle: todayMatch?.fullName ?? courseSummary,
          statusLabel: meta.statusLabel,
          tone: meta.tone,
          timeLabel: item.ageLabel,
          href: `/admin/collections/registrations/${item.id}`,
          callHref: todayMatch?.callHref ?? null,
          alertKey: meta.key,
        })
      }
    }

    // 2. Append remaining actionable today tickets (e.g., fresh NEW tickets) when unfiltered
    if (categoryFilter === 'all' && assigneeFilter === 'all') {
      for (const ticket of todayTickets.items) {
        if (seenIds.has(ticket.id)) continue
        seenIds.add(ticket.id)
        rows.push({
          id: ticket.id,
          code: ticket.code,
          subtitle: ticket.fullName,
          statusLabel: ticket.statusLabel,
          tone: ticket.tone,
          timeLabel: ticket.createdAtLabel,
          href: ticket.href,
          callHref: ticket.callHref,
          alertKey: null,
        })
      }
    }

    return rows.slice(0, 15)
  }, [alerts, assigneeFilter, categoryFilter, todayTickets.items])

  const displayTotalCount =
    assigneeFilter === 'all' && categoryFilter === 'all'
      ? Math.max(todayTickets.totalCount, alerts.totalAlerts)
      : categoryFilter === 'all'
        ? alerts.totalAlerts
        : alerts.blocks[categoryFilter].totalCount

  return (
    <section
      className="bay-card bay-today-tickets-card"
      data-testid="dashboard-today-tickets"
      aria-label="Phiếu cần xử lý hôm nay"
    >
      <div className="bay-card-header bay-unified-tickets-header">
        <div className="bay-unified-tickets-title-group">
          <h2 className="bay-card-title">Phiếu cần xử lý hôm nay</h2>
          <span className="bay-card-sub" data-testid="today-tickets-count">
            {formatTodayTicketCountLabel(displayTotalCount)}
          </span>
        </div>

        <div className="bay-unified-tickets-controls">
          {alerts.isAdmin ? (
            <select
              id="dashboard-assignee-filter"
              aria-label="Lọc theo người phụ trách"
              className="bay-reg-select bay-dash-filter-select"
              value={assigneeFilter}
              onChange={(e) => handleAssigneeChange(e.target.value)}
              disabled={isPending}
              data-testid="dashboard-assignee-filter"
            >
              <option value="all">Tất cả nhân sự</option>
              <option value="unassigned">Chưa ai nhận</option>
              {alerts.assignees.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.name}
                  {u.active ? '' : ' (Đã nghỉ)'}
                </option>
              ))}
            </select>
          ) : null}

          <Link
            href="/admin/collections/registrations"
            className="bay-text-link"
            data-testid="today-tickets-view-all"
          >
            Xem tất cả →
          </Link>
        </div>
      </div>

      {/* Category summary / filter chips */}
      <div className="bay-unified-filter-bar" role="tablist" aria-label="Nhóm phiếu cần xử lý">
        <button
          type="button"
          role="tab"
          aria-selected={categoryFilter === 'all'}
          className={`bay-unified-chip${categoryFilter === 'all' ? ' bay-unified-chip--active' : ''}`}
          onClick={() => setCategoryFilter('all')}
        >
          Tất cả ({Math.max(todayTickets.totalCount, alerts.totalAlerts)})
        </button>

        {ALERT_BLOCK_META.map((meta) => {
          const count = alerts.blocks[meta.key].totalCount
          return (
            <button
              key={meta.key}
              type="button"
              role="tab"
              aria-selected={categoryFilter === meta.key}
              className={`bay-unified-chip${categoryFilter === meta.key ? ' bay-unified-chip--active' : ''}${
                count > 0 ? ` bay-unified-chip--${meta.tone}` : ''
              }`}
              data-testid={`dashboard-count-${meta.key}`}
              onClick={() => setCategoryFilter(meta.key)}
            >
              {meta.chipLabel} ({count})
            </button>
          )
        })}
      </div>

      {errorMessage ? (
        <div role="alert" className="bay-reg-alert" style={{ marginBottom: '12px' }}>
          {errorMessage}
        </div>
      ) : null}

      <div data-testid="crm-dashboard-alerts">
        {unifiedRows.length === 0 ? (
          <div className="bay-today-tickets-empty" data-testid="today-tickets-empty">
            Không có phiếu mới hoặc quá hạn cần xử lý hôm nay.
          </div>
        ) : (
          <div className="bay-today-tickets-table-wrap">
            <table className="bay-today-tickets-table">
              <thead>
                <tr>
                  <th>Mã phiếu</th>
                  <th>Học viên / Khóa học</th>
                  <th>Trạng thái</th>
                  <th>Thời gian</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {unifiedRows.map((ticket) => (
                  <tr key={ticket.id} data-testid={`today-ticket-row-${ticket.code}`}>
                    <td>
                      <Link
                        href={ticket.href}
                        className="bay-ticket-code-link"
                        data-testid={
                          ticket.alertKey
                            ? `dashboard-item-${ticket.alertKey}-${ticket.code}`
                            : `today-ticket-link-${ticket.code}`
                        }
                      >
                        {ticket.code}
                      </Link>
                    </td>
                    <td className="bay-ticket-name-cell">{ticket.subtitle}</td>
                    <td>
                      <span className={`bay-status-pill bay-status-pill--${ticket.tone}`}>
                        <span className="bay-status-pill-dot" aria-hidden="true" />
                        <span>{ticket.statusLabel}</span>
                      </span>
                    </td>
                    <td className="bay-ticket-date-cell">{ticket.timeLabel}</td>
                    <td className="bay-ticket-action-cell">
                      {ticket.callHref ? (
                        <a
                          href={ticket.callHref}
                          className="bay-ticket-call-link"
                          data-testid={`today-ticket-call-${ticket.code}`}
                        >
                          Gọi ngay
                        </a>
                      ) : (
                        <Link href={ticket.href} className="bay-ticket-call-link">
                          Mở phiếu
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="bay-unified-tickets-note">
        Hệ thống chỉ nhắc việc theo ngưỡng ({alerts.thresholds.alertNewHours} giờ chưa gọi ·{' '}
        {alerts.thresholds.alertHeldDays} ngày giữ chỗ) — không tự đổi trạng thái hay trả chỗ.
      </p>
    </section>
  )
}
