import Link from 'next/link'
import type { ServerProps } from 'payload'
import React from 'react'

import { formatVnDateKeyDisplay } from '@/domain/stats'
import { getDashboardKpiData } from '@/lib/admin-stats'
import { buildSparklineSvgPaths } from '@/lib/admin-ui-helpers'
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
  const currentRangeLabel = `${formatVnDateKeyDisplay(data.currentRange.fromDateKey)} – ${formatVnDateKeyDisplay(data.currentRange.toDateKey)}`

  const weeklyCounts = data.weeklyNewSeries.map((point) => point.count)
  const weeklyChart = buildSparklineSvgPaths(weeklyCounts, 220, 74)
  const peakIndex = weeklyCounts.reduce(
    (bestIdx, value, idx, arr) => (value >= (arr[bestIdx] ?? 0) ? idx : bestIdx),
    Math.max(0, weeklyCounts.length - 1),
  )
  const peakPoint = weeklyChart.points[peakIndex]
  const peakCount = weeklyCounts[peakIndex] ?? 0

  return (
    <section
      className="bay-card bay-kpi-section"
      data-testid="dashboard-kpi-cards"
      aria-label="Tổng quan 30 ngày"
    >
      <div className="bay-kpi-section-header">
        <div className="bay-kpi-section-title-group">
          <div className="bay-kpi-title-row">
            <h2 className="bay-card-title">Tổng quan 30 ngày</h2>
            {data.scope === 'consultant' ? (
              <span className="bay-kpi-scope-pill" data-testid="dashboard-kpi-consultant-scope">
                Phiếu của bạn &amp; chưa ai nhận
              </span>
            ) : null}
          </div>
          <span className="bay-kpi-range-static" data-testid="dashboard-kpi-range-label">
            {currentRangeLabel}
          </span>
        </div>

        <div className="bay-kpi-section-actions">
          <span className="bay-kpi-range-chip" aria-label={`Khoảng ngày ${currentRangeLabel}`}>
            {currentRangeLabel}
          </span>
          {data.scope === 'admin' ? (
            <Link
              href="/admin/thong-ke"
              className="bay-btn-navy bay-btn-sm"
              data-testid="dashboard-kpi-stats-link"
            >
              Thống kê chi tiết →
            </Link>
          ) : null}
        </div>
      </div>

      <div className="bay-kpi-grid-5">
        <Link href={data.newTickets.href} className="bay-kpi-tile" data-testid="dashboard-kpi-new">
          <span className="bay-kpi-label">Phiếu mới</span>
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
          className="bay-kpi-tile"
          data-testid="dashboard-kpi-paid"
        >
          <span className="bay-kpi-label">Phiếu đã thanh toán</span>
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
          className="bay-kpi-tile bay-kpi-tile--revenue"
          data-testid="dashboard-kpi-revenue"
        >
          <span className="bay-kpi-label">Doanh thu đã thu</span>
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
          className="bay-kpi-tile"
          data-testid="dashboard-kpi-waitlist"
        >
          <span className="bay-kpi-label">Nhóm chờ đủ ngưỡng</span>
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

        <div
          className="bay-kpi-tile bay-kpi-chart-tile"
          data-testid="dashboard-kpi-weekly-chart"
          aria-label="Biểu đồ phiếu mới theo tuần trong 30 ngày"
        >
          <div className="bay-kpi-chart-head">
            <span className="bay-kpi-label">Phiếu mới theo tuần</span>
            <span className="bay-kpi-chart-total">{data.weeklyNewSeries.length} tuần</span>
          </div>

          <svg
            viewBox="0 0 220 74"
            className="bay-kpi-weekly-svg"
            role="img"
            aria-label={`Phiếu mới theo tuần: ${data.weeklyNewSeries.map((p) => `${p.label}: ${p.count}`).join(', ')}`}
          >
            <title>
              Phiếu mới theo tuần:{' '}
              {data.weeklyNewSeries.map((p) => `${p.label}: ${p.count} phiếu`).join(' · ')}
            </title>
            {weeklyChart.points.map((pt, idx) => {
              const barHeight = Math.max(4, 71 - pt.y)
              return (
                <rect
                  key={data.weeklyNewSeries[idx]?.bucketKey ?? idx}
                  x={Math.max(2, pt.x - 10)}
                  y={pt.y}
                  width={20}
                  height={barHeight}
                  rx={4}
                  className="bay-kpi-weekly-bar"
                />
              )
            })}
            <path d={weeklyChart.areaPath} className="bay-kpi-weekly-area" />
            <path d={weeklyChart.linePath} className="bay-kpi-weekly-line" />
            {peakPoint && peakCount > 0 ? (
              <circle cx={peakPoint.x} cy={peakPoint.y} r={4} className="bay-kpi-weekly-dot" />
            ) : null}
          </svg>

          <div className="bay-kpi-chart-axis">
            {data.weeklyNewSeries.map((pt) => (
              <span
                key={pt.bucketKey}
                className="bay-kpi-chart-tick"
                title={`${pt.label}: ${pt.count} phiếu`}
              >
                {pt.label.replace(/^T\s*/i, '')}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

export default DashboardKpiCards
