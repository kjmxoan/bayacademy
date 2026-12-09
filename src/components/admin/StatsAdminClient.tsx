'use client'

import { useRouter } from 'next/navigation'
import React, { useMemo, useState, useTransition } from 'react'

import {
  type AdminStatsData,
  buildConsultantsCsv,
  buildCoursesCsv,
  buildSourcesCsv,
  buildStatsQueryString,
  formatPercentVi,
  formatVnDateKeyDisplay,
  MAX_CUSTOM_RANGE_DAYS,
  STATS_GRANULARITY_LABELS,
  STATS_GROUP_LABELS,
  STATS_GROUP_OPTIONS,
  STATS_PERIOD_PRESETS,
  STATS_PRESET_LABELS,
  type StatsGroupParam,
  type StatsMonthlyRevenuePoint,
  type StatsPeriodPreset,
  type StatsTimeSeriesPoint,
} from '@/domain/stats'
import { formatVnd } from '@/lib/money'

import { PeriodDeltaBadge } from './PeriodDeltaBadge'

interface StatsAdminClientProps {
  data: AdminStatsData
}

function formatCompactVndAxis(amount: number): string {
  if (amount <= 0) return '0'
  if (amount >= 1_000_000_000) {
    const val = amount / 1_000_000_000
    return `${Number.isInteger(val) ? val : val.toFixed(1).replace('.', ',')} tỷ`
  }
  if (amount >= 1_000_000) {
    const val = amount / 1_000_000
    return `${Number.isInteger(val) ? val : val.toFixed(1).replace('.', ',')} tr`
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}k`
  }
  return String(amount)
}

function triggerCsvDownload(filename: string, csvWithBom: string): void {
  const blob = new Blob([csvWithBom], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 1000)
}

function TimeSeriesBarChart({ points }: { points: readonly StatsTimeSeriesPoint[] }) {
  const maxVal = useMemo(() => Math.max(1, ...points.map((p) => p.totalCount)), [points])
  const totalCount = useMemo(() => points.reduce((sum, p) => sum + p.totalCount, 0), [points])

  if (totalCount === 0 || points.length === 0) {
    return <div className="bay-stats-empty">Chưa có dữ liệu trong kỳ này</div>
  }

  const chartW = 720
  const chartH = 230
  const padLeft = 36
  const padRight = 14
  const padTop = 18
  const padBottom = 38
  const innerW = chartW - padLeft - padRight
  const innerH = chartH - padTop - padBottom
  const slotW = innerW / points.length
  const barW = Math.max(4, Math.min(34, slotW * 0.68))
  const maxLabels = 9
  const labelStep = Math.max(1, Math.ceil(points.length / maxLabels))
  const gridTicks = [0, 0.25, 0.5, 0.75, 1]

  return (
    <div className="bay-stats-chart-box">
      <svg
        viewBox={`0 0 ${chartW} ${chartH}`}
        className="bay-stats-svg"
        role="img"
        aria-label="Biểu đồ cột số phiếu đăng ký theo thời gian"
      >
        {gridTicks.map((ratio) => {
          const y = padTop + innerH * (1 - ratio)
          const tickVal = Math.round(maxVal * ratio)
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                y1={y}
                x2={chartW - padRight}
                y2={y}
                className="bay-stats-gridline"
              />
              <text x={padLeft - 6} y={y + 4} textAnchor="end" className="bay-stats-axis-text">
                {tickVal}
              </text>
            </g>
          )
        })}

        {points.map((pt, idx) => {
          const cx = padLeft + idx * slotW + slotW / 2
          const x = cx - barW / 2
          const totalH = (pt.totalCount / maxVal) * innerH
          const paidH = (pt.paidCount / maxVal) * innerH
          const totalY = padTop + innerH - totalH
          const paidY = padTop + innerH - paidH
          const showLabel = idx === 0 || idx === points.length - 1 || idx % labelStep === 0

          return (
            <g key={pt.bucketKey}>
              <title>
                {`${pt.label}: ${pt.totalCount} phiếu mới (${pt.paidCount} đã thanh toán)`}
              </title>
              {pt.totalCount > 0 ? (
                <rect
                  x={x}
                  y={totalY}
                  width={barW}
                  height={Math.max(2, totalH)}
                  rx={3}
                  className="bay-stats-bar-total"
                />
              ) : (
                <rect
                  x={x}
                  y={padTop + innerH - 1}
                  width={barW}
                  height={1}
                  className="bay-stats-bar-zero"
                />
              )}
              {pt.paidCount > 0 ? (
                <rect
                  x={x}
                  y={paidY}
                  width={barW}
                  height={Math.max(2, paidH)}
                  rx={3}
                  className="bay-stats-bar-paid"
                />
              ) : null}
              {points.length <= 16 && pt.totalCount > 0 ? (
                <text x={cx} y={totalY - 5} textAnchor="middle" className="bay-stats-bar-value">
                  {pt.totalCount}
                </text>
              ) : null}
              {showLabel ? (
                <text x={cx} y={chartH - 12} textAnchor="middle" className="bay-stats-axis-text">
                  {pt.label}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>

      <div className="bay-stats-legend">
        <span className="bay-stats-legend-item">
          <span className="bay-stats-legend-swatch bay-stats-legend-swatch--total" />
          Tổng phiếu mới
        </span>
        <span className="bay-stats-legend-item">
          <span className="bay-stats-legend-swatch bay-stats-legend-swatch--paid" />
          Đã thanh toán
        </span>
      </div>
    </div>
  )
}

function MonthlyRevenueBarChart({
  points,
  totalRevenueVnd,
}: {
  points: readonly StatsMonthlyRevenuePoint[]
  totalRevenueVnd: number
}) {
  const maxRev = useMemo(() => Math.max(1, ...points.map((p) => p.revenueVnd)), [points])

  if (totalRevenueVnd <= 0 || points.length === 0) {
    return <div className="bay-stats-empty">Chưa có dữ liệu trong kỳ này</div>
  }

  const chartW = 720
  const chartH = 215
  const padLeft = 56
  const padRight = 14
  const padTop = 20
  const padBottom = 36
  const innerW = chartW - padLeft - padRight
  const innerH = chartH - padTop - padBottom
  const slotW = innerW / points.length
  const barW = Math.max(14, Math.min(48, slotW * 0.56))
  const gridTicks = [0, 0.5, 1]

  return (
    <div className="bay-stats-chart-box">
      <svg
        viewBox={`0 0 ${chartW} ${chartH}`}
        className="bay-stats-svg"
        role="img"
        aria-label="Biểu đồ doanh thu đã thu theo tháng"
      >
        {gridTicks.map((ratio) => {
          const y = padTop + innerH * (1 - ratio)
          const tickVal = Math.round(maxRev * ratio)
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                y1={y}
                x2={chartW - padRight}
                y2={y}
                className="bay-stats-gridline"
              />
              <text x={padLeft - 6} y={y + 4} textAnchor="end" className="bay-stats-axis-text">
                {formatCompactVndAxis(tickVal)}
              </text>
            </g>
          )
        })}

        {points.map((pt, idx) => {
          const cx = padLeft + idx * slotW + slotW / 2
          const x = cx - barW / 2
          const barH = (pt.revenueVnd / maxRev) * innerH
          const y = padTop + innerH - barH

          return (
            <g key={pt.monthKey}>
              <title>
                {`Tháng ${pt.label}: ${formatVnd(pt.revenueVnd)} (${pt.paymentCount} khoản thu)`}
              </title>
              {pt.revenueVnd > 0 ? (
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={Math.max(3, barH)}
                  rx={4}
                  className="bay-stats-bar-revenue"
                />
              ) : (
                <rect
                  x={x}
                  y={padTop + innerH - 1}
                  width={barW}
                  height={1}
                  className="bay-stats-bar-zero"
                />
              )}
              {pt.revenueVnd > 0 && points.length <= 12 ? (
                <text x={cx} y={y - 6} textAnchor="middle" className="bay-stats-bar-value">
                  {formatCompactVndAxis(pt.revenueVnd)}
                </text>
              ) : null}
              <text x={cx} y={chartH - 12} textAnchor="middle" className="bay-stats-axis-text">
                {pt.label}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export function StatsAdminClient({ data }: StatsAdminClientProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [showCustomInputs, setShowCustomInputs] = useState(data.range.preset === 'custom')
  const [customFrom, setCustomFrom] = useState(data.range.fromDateKey)
  const [customTo, setCustomTo] = useState(data.range.toDateKey)
  const [customError, setCustomError] = useState<string | null>(null)

  const navigateWithParams = (next: {
    preset: StatsPeriodPreset
    from?: string
    to?: string
    group?: StatsGroupParam
  }) => {
    const qs = buildStatsQueryString(next)
    startTransition(() => {
      router.push(`/admin/thong-ke${qs}`)
    })
  }

  const handlePresetClick = (preset: StatsPeriodPreset) => {
    setCustomError(null)
    if (preset === 'custom') {
      setShowCustomInputs(true)
      setCustomFrom(data.range.fromDateKey)
      setCustomTo(data.range.toDateKey)
      return
    }
    setShowCustomInputs(false)
    navigateWithParams({ preset, group: data.requestedGroup })
  }

  const handleApplyCustomRange = (e: React.FormEvent) => {
    e.preventDefault()
    setCustomError(null)
    if (!customFrom || !customTo) {
      setCustomError('Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.')
      return
    }
    if (customFrom > customTo) {
      setCustomError('Ngày bắt đầu không được lớn hơn ngày kết thúc.')
      return
    }
    const startMs = Date.parse(`${customFrom}T00:00:00Z`)
    const endMs = Date.parse(`${customTo}T00:00:00Z`)
    const inclusiveDays = Math.round((endMs - startMs) / (24 * 60 * 60 * 1000)) + 1
    if (!Number.isFinite(inclusiveDays) || inclusiveDays > MAX_CUSTOM_RANGE_DAYS) {
      setCustomError(`Khoảng thời gian tùy chọn tối đa ${MAX_CUSTOM_RANGE_DAYS} ngày.`)
      return
    }
    navigateWithParams({
      preset: 'custom',
      from: customFrom,
      to: customTo,
      group: data.requestedGroup,
    })
  }

  const handleGroupChange = (nextGroup: StatsGroupParam) => {
    navigateWithParams({
      preset: data.range.preset,
      from: data.range.preset === 'custom' ? data.range.fromDateKey : undefined,
      to: data.range.preset === 'custom' ? data.range.toDateKey : undefined,
      group: nextGroup,
    })
  }

  const fileSuffix = `${data.range.fromDateKey}_${data.range.toDateKey}`
  const maxCourseCount = Math.max(1, ...data.byCourse.map((c) => c.totalCount))
  const maxSourceCount = Math.max(1, ...data.bySource.map((s) => s.totalCount))
  const maxFunnelCount = Math.max(1, data.funnel[0]?.count ?? 0)

  return (
    <div className="bay-stats-page" data-testid="stats-page" aria-busy={isPending}>
      <div className="bay-stats-header">
        <div>
          <h1>Thống kê tuyển sinh &amp; doanh thu</h1>
          <p className="bay-stats-subtitle" data-testid="stats-period-summary">
            Kỳ báo cáo:{' '}
            <strong>
              {formatVnDateKeyDisplay(data.range.fromDateKey)} –{' '}
              {formatVnDateKeyDisplay(data.range.toDateKey)}
            </strong>{' '}
            ({data.range.dayCount} ngày · Giờ Việt Nam UTC+7) · Dữ liệu tổng hợp, không hiển thị
            thông tin cá nhân khách hàng.
          </p>
        </div>
        {isPending ? <span className="bay-reg-count-pill">Đang tải số liệu…</span> : null}
      </div>

      {/* Period & granularity filter bar */}
      <section className="bay-stats-toolbar" aria-label="Bộ lọc thời gian thống kê">
        <div className="bay-stats-preset-row">
          <div className="bay-stats-pills" role="group" aria-label="Khoảng thời gian">
            {STATS_PERIOD_PRESETS.map((presetKey) => {
              const isActive =
                (presetKey === 'custom' && showCustomInputs) ||
                (!showCustomInputs && data.range.preset === presetKey)
              return (
                <button
                  key={presetKey}
                  type="button"
                  className={`bay-reg-pill${isActive ? ' bay-reg-pill--active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => handlePresetClick(presetKey)}
                  data-testid={`stats-preset-${presetKey}`}
                >
                  {STATS_PRESET_LABELS[presetKey]}
                </button>
              )
            })}
          </div>

          <div className="bay-stats-group-wrap">
            <label htmlFor="bay-stats-group-select" className="bay-reg-field-label">
              Nhóm biểu đồ:
            </label>
            <select
              id="bay-stats-group-select"
              className="bay-reg-select bay-stats-group-select"
              value={data.requestedGroup}
              onChange={(e) => handleGroupChange(e.target.value as StatsGroupParam)}
              data-testid="stats-group-select"
            >
              {STATS_GROUP_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {STATS_GROUP_LABELS[opt]}
                  {opt === 'auto'
                    ? ` (${STATS_GRANULARITY_LABELS[data.effectiveGranularity]})`
                    : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {showCustomInputs ? (
          <form className="bay-stats-custom-form" onSubmit={handleApplyCustomRange}>
            <div className="bay-reg-field-group">
              <label htmlFor="bay-stats-from" className="bay-reg-field-label">
                Từ ngày (giờ VN)
              </label>
              <input
                id="bay-stats-from"
                type="date"
                className="bay-reg-select"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                data-testid="stats-custom-from"
              />
            </div>
            <div className="bay-reg-field-group">
              <label htmlFor="bay-stats-to" className="bay-reg-field-label">
                Đến ngày (giờ VN)
              </label>
              <input
                id="bay-stats-to"
                type="date"
                className="bay-reg-select"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                data-testid="stats-custom-to"
              />
            </div>
            <button
              type="submit"
              className="bay-reg-btn bay-reg-btn--primary"
              data-testid="stats-custom-apply"
            >
              Áp dụng
            </button>
            <span className="bay-reg-muted">Tối đa {MAX_CUSTOM_RANGE_DAYS} ngày</span>
          </form>
        ) : null}

        {customError ? (
          <div className="bay-reg-alert" role="alert">
            {customError}
          </div>
        ) : null}

        {data.range.fallbackApplied ? (
          <div className="bay-stats-notice" role="status">
            Tham số thời gian không hợp lệ hoặc vượt quá {MAX_CUSTOM_RANGE_DAYS} ngày nên hệ thống
            đã tự động hiển thị mặc định 30 ngày gần nhất.
          </div>
        ) : null}
      </section>

      {/* Block A: Summary KPI Cards */}
      <section
        className="bay-stats-kpi-grid"
        aria-label="Chỉ số tổng quan"
        data-testid="stats-kpi-grid"
      >
        <div className="bay-stats-kpi-card" data-testid="stats-kpi-new">
          <div className="bay-stats-kpi-label">Phiếu mới trong kỳ</div>
          <div className="bay-stats-kpi-value">{data.summary.totalNew}</div>
          <PeriodDeltaBadge
            delta={data.deltas.totalNew}
            comparisonLabel="so với kỳ trước"
            testId="stats-kpi-delta-new"
            title={`Kỳ trước (${formatVnDateKeyDisplay(data.previousRange.fromDateKey)} – ${formatVnDateKeyDisplay(data.previousRange.toDateKey)}): ${data.previousSummary.totalNew} phiếu`}
          />
          <div className="bay-stats-kpi-meta">Tổng số phiếu đăng ký tạo trong kỳ</div>
        </div>

        <div className="bay-stats-kpi-card" data-testid="stats-kpi-paid">
          <div className="bay-stats-kpi-label">Phiếu Đã thanh toán</div>
          <div className="bay-stats-kpi-value">{data.summary.paidCount}</div>
          <PeriodDeltaBadge
            delta={data.deltas.paidCount}
            comparisonLabel="so với kỳ trước"
            testId="stats-kpi-delta-paid"
            title={`Kỳ trước (${formatVnDateKeyDisplay(data.previousRange.fromDateKey)} – ${formatVnDateKeyDisplay(data.previousRange.toDateKey)}): ${data.previousSummary.paidCount} phiếu`}
          />
          <div className="bay-stats-kpi-meta">Gồm phiếu PAID và Hoàn thành tạo trong kỳ</div>
        </div>

        <div className="bay-stats-kpi-card" data-testid="stats-kpi-rate">
          <div className="bay-stats-kpi-label">Tỷ lệ chuyển đổi</div>
          <div className="bay-stats-kpi-value">{formatPercentVi(data.summary.conversionRate)}</div>
          <PeriodDeltaBadge
            delta={data.deltas.conversionRate}
            comparisonLabel="so với kỳ trước"
            testId="stats-kpi-delta-rate"
            title={`Kỳ trước (${formatVnDateKeyDisplay(data.previousRange.fromDateKey)} – ${formatVnDateKeyDisplay(data.previousRange.toDateKey)}): ${formatPercentVi(data.previousSummary.conversionRate)}`}
          />
          <div className="bay-stats-kpi-meta">Đã thanh toán / Tổng phiếu tạo trong kỳ</div>
        </div>

        <div
          className="bay-stats-kpi-card bay-stats-kpi-card--accent"
          data-testid="stats-kpi-revenue"
        >
          <div className="bay-stats-kpi-label">Doanh thu đã thu</div>
          <div className="bay-stats-kpi-value">{formatVnd(data.summary.revenueVnd)}</div>
          <PeriodDeltaBadge
            delta={data.deltas.revenueVnd}
            comparisonLabel="so với kỳ trước"
            testId="stats-kpi-delta-revenue"
            title={`Kỳ trước (${formatVnDateKeyDisplay(data.previousRange.fromDateKey)} – ${formatVnDateKeyDisplay(data.previousRange.toDateKey)}): ${formatVnd(data.previousSummary.revenueVnd)}`}
          />
          <div className="bay-stats-kpi-meta">
            {data.summary.paymentCount} khoản thu hợp lệ (không tính khoản đã hủy)
          </div>
        </div>
      </section>

      {/* Block B & D: Time-series + Conversion Funnel */}
      <div className="bay-stats-two-col">
        <section className="bay-reg-card" data-testid="stats-timeseries-card">
          <div className="bay-reg-card-title">
            <span>Phiếu đăng ký theo thời gian</span>
            <span className="bay-reg-count-pill">
              {STATS_GRANULARITY_LABELS[data.effectiveGranularity]}
            </span>
          </div>
          <TimeSeriesBarChart points={data.timeSeries} />
        </section>

        <section className="bay-reg-card" data-testid="stats-funnel-card">
          <div className="bay-reg-card-title">
            <span>Phễu chuyển đổi (NEW → PAID)</span>
            <span className="bay-reg-muted">Theo lịch sử đạt bước</span>
          </div>
          <p className="bay-stats-card-note">
            Đếm số phiếu tạo trong kỳ đã từng đạt từng bước (kể cả phiếu sau đó chuyển sang trạng
            thái khác).
          </p>

          {data.summary.totalNew === 0 ? (
            <div className="bay-stats-empty">Chưa có dữ liệu trong kỳ này</div>
          ) : (
            <div className="bay-stats-funnel-list">
              {data.funnel.map((step, index) => {
                const widthPct = Math.max(
                  step.count > 0 ? 6 : 0,
                  Math.round((step.count / maxFunnelCount) * 100),
                )
                return (
                  <div
                    key={step.stage}
                    className="bay-stats-funnel-row"
                    data-testid={`stats-funnel-${step.stage}`}
                  >
                    <div className="bay-stats-funnel-head">
                      <span className="bay-stats-funnel-label">{step.label}</span>
                      <span className="bay-stats-funnel-nums">
                        <strong>{step.count}</strong>
                        {index > 0 ? (
                          <span className="bay-reg-muted">
                            {' '}
                            · {formatPercentVi(step.rateFromPrevious)} so với bước trước
                          </span>
                        ) : (
                          <span className="bay-reg-muted"> · 100% đầu vào</span>
                        )}
                      </span>
                    </div>
                    <div className="bay-stats-hbar-track">
                      <div
                        className={`bay-stats-hbar-fill bay-stats-hbar-fill--funnel-${step.stage}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {/* Block E: Monthly Revenue */}
      <section className="bay-reg-card bay-stats-section-gap" data-testid="stats-revenue-card">
        <div className="bay-reg-card-title">
          <span>Doanh thu đã thu theo tháng (giờ Việt Nam)</span>
          <span className="bay-reg-count-pill">{formatVnd(data.summary.revenueVnd)}</span>
        </div>
        <MonthlyRevenueBarChart
          points={data.monthlyRevenue}
          totalRevenueVnd={data.summary.revenueVnd}
        />
        {data.summary.revenueVnd > 0 ? (
          <div className="bay-reg-table-wrap bay-stats-table-top-gap">
            <table className="bay-reg-table">
              <thead>
                <tr>
                  <th>Tháng (VN)</th>
                  <th>Số khoản thu hợp lệ</th>
                  <th>Doanh thu đã thu</th>
                </tr>
              </thead>
              <tbody>
                {data.monthlyRevenue.map((row) => (
                  <tr key={row.monthKey}>
                    <td data-label="Tháng (VN)">
                      <strong>{row.label}</strong>
                    </td>
                    <td data-label="Số khoản thu hợp lệ">{row.paymentCount}</td>
                    <td data-label="Doanh thu đã thu">
                      <strong>{formatVnd(row.revenueVnd)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {/* Block C: Breakdown by Course & By Source */}
      <div className="bay-stats-two-col bay-stats-section-gap">
        <section className="bay-reg-card" data-testid="stats-courses-card">
          <div className="bay-reg-card-title">
            <span>Theo khóa học</span>
            <button
              type="button"
              className="bay-reg-btn bay-reg-btn--sm"
              disabled={data.byCourse.length === 0}
              onClick={() =>
                triggerCsvDownload(
                  `thong-ke-khoa-hoc-${fileSuffix}.csv`,
                  buildCoursesCsv(data.byCourse),
                )
              }
              data-testid="export-csv-courses"
            >
              Xuất CSV
            </button>
          </div>

          {data.byCourse.length === 0 ? (
            <div className="bay-stats-empty">Chưa có dữ liệu trong kỳ này</div>
          ) : (
            <>
              <div className="bay-stats-hbar-list">
                {data.byCourse.map((row) => (
                  <div key={`${row.courseId}-${row.courseTitle}`} className="bay-stats-hbar-item">
                    <div className="bay-stats-hbar-head">
                      <span className="bay-stats-hbar-title">{row.courseTitle}</span>
                      <span className="bay-stats-hbar-meta">
                        <strong>{row.totalCount}</strong> ({formatPercentVi(row.sharePercent)})
                      </span>
                    </div>
                    <div className="bay-stats-hbar-track">
                      <div
                        className="bay-stats-hbar-fill"
                        style={{
                          width: `${Math.max(4, Math.round((row.totalCount / maxCourseCount) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="bay-reg-table-wrap bay-stats-table-top-gap">
                <table className="bay-reg-table">
                  <thead>
                    <tr>
                      <th>Khóa học</th>
                      <th>Số phiếu</th>
                      <th>PAID</th>
                      <th>Chuyển đổi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byCourse.map((row) => (
                      <tr key={`${row.courseId}-${row.courseTitle}`}>
                        <td data-label="Khóa học">{row.courseTitle}</td>
                        <td data-label="Số phiếu">
                          <strong>{row.totalCount}</strong>
                        </td>
                        <td data-label="PAID">{row.paidCount}</td>
                        <td data-label="Chuyển đổi">{formatPercentVi(row.conversionRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        <section className="bay-reg-card" data-testid="stats-sources-card">
          <div className="bay-reg-card-title">
            <span>Theo nguồn tiếp nhận</span>
            <button
              type="button"
              className="bay-reg-btn bay-reg-btn--sm"
              disabled={data.bySource.length === 0}
              onClick={() =>
                triggerCsvDownload(
                  `thong-ke-nguon-${fileSuffix}.csv`,
                  buildSourcesCsv(data.bySource),
                )
              }
              data-testid="export-csv-sources"
            >
              Xuất CSV
            </button>
          </div>

          {data.bySource.length === 0 ? (
            <div className="bay-stats-empty">Chưa có dữ liệu trong kỳ này</div>
          ) : (
            <>
              <div className="bay-stats-hbar-list">
                {data.bySource.map((row) => (
                  <div key={row.source} className="bay-stats-hbar-item">
                    <div className="bay-stats-hbar-head">
                      <span className="bay-stats-hbar-title">{row.label}</span>
                      <span className="bay-stats-hbar-meta">
                        <strong>{row.totalCount}</strong> ({formatPercentVi(row.sharePercent)})
                      </span>
                    </div>
                    <div className="bay-stats-hbar-track">
                      <div
                        className="bay-stats-hbar-fill bay-stats-hbar-fill--source"
                        style={{
                          width: `${Math.max(4, Math.round((row.totalCount / maxSourceCount) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="bay-reg-table-wrap bay-stats-table-top-gap">
                <table className="bay-reg-table">
                  <thead>
                    <tr>
                      <th>Nguồn</th>
                      <th>Số phiếu</th>
                      <th>PAID</th>
                      <th>Chuyển đổi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.bySource.map((row) => (
                      <tr key={row.source}>
                        <td data-label="Nguồn">{row.label}</td>
                        <td data-label="Số phiếu">
                          <strong>{row.totalCount}</strong>
                        </td>
                        <td data-label="PAID">{row.paidCount}</td>
                        <td data-label="Chuyển đổi">{formatPercentVi(row.conversionRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Block F: Consultant Performance */}
      <section className="bay-reg-card bay-stats-section-gap" data-testid="stats-consultants-card">
        <div className="bay-reg-card-title">
          <span>Hiệu suất tư vấn viên</span>
          <button
            type="button"
            className="bay-reg-btn bay-reg-btn--sm"
            disabled={data.consultants.length === 0}
            onClick={() =>
              triggerCsvDownload(
                `thong-ke-tu-van-vien-${fileSuffix}.csv`,
                buildConsultantsCsv(data.consultants),
              )
            }
            data-testid="export-csv-consultants"
          >
            Xuất CSV
          </button>
        </div>
        <p className="bay-stats-card-note">
          Số phiếu được giao &amp; PAID tính theo phiếu tạo trong kỳ; Doanh thu tính theo khoản thu
          hợp lệ trong kỳ; Quá hạn gọi lại tính theo trạng thái phiếu mở hiện tại.
        </p>

        {data.consultants.length === 0 ? (
          <div className="bay-stats-empty">Chưa có dữ liệu trong kỳ này</div>
        ) : (
          <div className="bay-reg-table-wrap">
            <table className="bay-reg-table">
              <thead>
                <tr>
                  <th>Người phụ trách</th>
                  <th>Phiếu được giao</th>
                  <th>PAID</th>
                  <th>Tỷ lệ chuyển đổi</th>
                  <th>Doanh thu đã thu</th>
                  <th>Quá hạn gọi lại hiện tại</th>
                </tr>
              </thead>
              <tbody>
                {data.consultants.map((row) => (
                  <tr
                    key={row.isUnassigned ? 'unassigned' : String(row.consultantId)}
                    data-testid={
                      row.isUnassigned
                        ? 'stats-consultant-unassigned'
                        : `stats-consultant-${row.consultantId}`
                    }
                  >
                    <td data-label="Người phụ trách">
                      <strong>{row.consultantName}</strong>
                      {!row.active && !row.isUnassigned ? (
                        <span className="bay-reg-muted"> (Đã nghỉ)</span>
                      ) : null}
                    </td>
                    <td data-label="Phiếu được giao">{row.assignedCount}</td>
                    <td data-label="PAID">{row.paidCount}</td>
                    <td data-label="Tỷ lệ chuyển đổi">{formatPercentVi(row.conversionRate)}</td>
                    <td data-label="Doanh thu đã thu">
                      <strong>{formatVnd(row.revenueVnd)}</strong>
                    </td>
                    <td data-label="Quá hạn gọi lại hiện tại">
                      {row.overdueFollowUpCount > 0 ? (
                        <span className="bay-stats-overdue-badge">{row.overdueFollowUpCount}</span>
                      ) : (
                        <span className="bay-reg-muted">0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
