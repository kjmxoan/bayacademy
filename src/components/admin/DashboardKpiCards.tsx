import Link from 'next/link'
import type { ServerProps } from 'payload'
import React from 'react'

import { formatVnDateKeyDisplay } from '@/domain/stats'
import { getDashboardKpiData } from '@/lib/admin-stats'
import { formatVnd } from '@/lib/money'

import { PeriodDeltaBadge } from './PeriodDeltaBadge'

export async function DashboardKpiCards({ payload, user }: ServerProps) {
  if (!user || user.active === false) {
    return null
  }

  const data = await getDashboardKpiData(payload, { user })
  if (!data) {
    return null
  }

  const prevRangeTitle = `So với kỳ trước (${formatVnDateKeyDisplay(data.previousRange.fromDateKey)} – ${formatVnDateKeyDisplay(data.previousRange.toDateKey)})`

  return (
    <section
      className="bay-dash-section"
      data-testid="dashboard-kpi-cards"
      aria-label="Chỉ số tuyển sinh 30 ngày gần nhất"
    >
      <div className="bay-dash-header">
        <div className="bay-dash-header-left">
          <h2>Tổng quan 30 ngày gần nhất</h2>
          <span className="bay-dash-total-badge">
            {formatVnDateKeyDisplay(data.currentRange.fromDateKey)} –{' '}
            {formatVnDateKeyDisplay(data.currentRange.toDateKey)}
          </span>
          {data.scope === 'consultant' ? (
            <span className="bay-kpi-scope-pill" data-testid="dashboard-kpi-consultant-scope">
              Phiếu của bạn &amp; chưa ai nhận
            </span>
          ) : null}
        </div>

        {data.scope === 'admin' ? (
          <div className="bay-dash-header-right">
            <Link
              href="/admin/tinh-trang-he-thong"
              className="bay-reg-btn bay-reg-btn--sm"
              data-testid="dashboard-system-status-link"
            >
              Tình trạng hệ thống →
            </Link>
            <Link
              href="/admin/thong-ke"
              className="bay-reg-btn bay-reg-btn--sm"
              data-testid="dashboard-kpi-stats-link"
            >
              Thống kê chi tiết →
            </Link>
          </div>
        ) : null}
      </div>

      <div className="bay-kpi-grid">
        <Link href={data.newTickets.href} className="bay-kpi-card" data-testid="dashboard-kpi-new">
          <div className="bay-kpi-card-head">
            <span className="bay-kpi-label">Phiếu mới 30 ngày</span>
            <span className="bay-kpi-arrow" aria-hidden="true">
              →
            </span>
          </div>
          <div className="bay-kpi-value">{data.newTickets.value.toLocaleString('vi-VN')}</div>
          <PeriodDeltaBadge
            delta={data.newTickets.delta}
            comparisonLabel="so với 30 ngày trước"
            testId="dashboard-kpi-delta-new"
            title={`${prevRangeTitle}: ${data.newTickets.previousValue.toLocaleString('vi-VN')} phiếu`}
          />
        </Link>

        <Link
          href={data.paidTickets.href}
          className="bay-kpi-card"
          data-testid="dashboard-kpi-paid"
        >
          <div className="bay-kpi-card-head">
            <span className="bay-kpi-label">Phiếu đã thanh toán</span>
            <span className="bay-kpi-arrow" aria-hidden="true">
              →
            </span>
          </div>
          <div className="bay-kpi-value">{data.paidTickets.value.toLocaleString('vi-VN')}</div>
          <PeriodDeltaBadge
            delta={data.paidTickets.delta}
            comparisonLabel="so với 30 ngày trước"
            testId="dashboard-kpi-delta-paid"
            title={`${prevRangeTitle}: ${data.paidTickets.previousValue.toLocaleString('vi-VN')} phiếu`}
          />
        </Link>

        <Link
          href={data.revenueVnd.href}
          className="bay-kpi-card bay-kpi-card--accent"
          data-testid="dashboard-kpi-revenue"
        >
          <div className="bay-kpi-card-head">
            <span className="bay-kpi-label">Doanh thu đã thu</span>
            <span className="bay-kpi-arrow" aria-hidden="true">
              →
            </span>
          </div>
          <div className="bay-kpi-value">{formatVnd(data.revenueVnd.value)}</div>
          <PeriodDeltaBadge
            delta={data.revenueVnd.delta}
            comparisonLabel="so với 30 ngày trước"
            testId="dashboard-kpi-delta-revenue"
            title={`${prevRangeTitle}: ${formatVnd(data.revenueVnd.previousValue)}`}
          />
        </Link>

        <a
          href={data.readyWaitlistGroups.href}
          className="bay-kpi-card"
          data-testid="dashboard-kpi-waitlist"
        >
          <div className="bay-kpi-card-head">
            <span className="bay-kpi-label">Nhóm chờ đủ ngưỡng</span>
            <span className="bay-kpi-arrow" aria-hidden="true">
              ↓
            </span>
          </div>
          <div className="bay-kpi-value">
            {data.readyWaitlistGroups.value.toLocaleString('vi-VN')}
          </div>
          <PeriodDeltaBadge
            delta={data.readyWaitlistGroups.delta}
            comparisonLabel="so với 30 ngày trước"
            testId="dashboard-kpi-delta-waitlist"
            title={`${prevRangeTitle}: ${data.readyWaitlistGroups.previousValue.toLocaleString('vi-VN')} nhóm`}
          />
        </a>
      </div>
    </section>
  )
}

export default DashboardKpiCards
