'use client'

import Link from 'next/link'
import React, { useState, useTransition } from 'react'

import {
  ANONYMIZED_FULL_NAME,
  type PrivacyAuditLogSummaryRow,
  type PrivacyExecutionMode,
  type PrivacyLookupSummary,
  REDACTED_ACTIVITY_NOTE,
} from '@/domain/privacy/types'

import {
  executePrivacyDataRequestAction,
  lookupPrivacyDataAction,
  refreshPrivacyAuditLogsAction,
} from './privacy-requests/actions'

interface PrivacyRequestsAdminClientProps {
  initialAuditLogs: PrivacyAuditLogSummaryRow[]
}

const REGISTRATION_STATUS_VI: Record<string, string> = {
  NEW: 'Mới tiếp nhận',
  CONTACTED: 'Đã liên hệ',
  WAITING: 'Đang chờ lớp',
  HELD: 'Đã giữ chỗ',
  PAID: 'Đã thanh toán',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
}

function extractDownloadFilename(disposition: string | null, fallback: string): string {
  if (!disposition) {
    return fallback
  }
  const match = /filename="?([^";]+)"?/i.exec(disposition)
  return match?.[1]?.trim() || fallback
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 1500)
}

export function PrivacyRequestsAdminClient({ initialAuditLogs }: PrivacyRequestsAdminClientProps) {
  const [phoneInput, setPhoneInput] = useState('')
  const [lookupReason, setLookupReason] = useState('')
  const [summary, setSummary] = useState<PrivacyLookupSummary | null>(null)
  const [auditLogs, setAuditLogs] = useState<PrivacyAuditLogSummaryRow[]>(initialAuditLogs)

  const [lookupError, setLookupError] = useState<string | null>(null)
  const [exportStatus, setExportStatus] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)
  const [isExporting, setIsExporting] = useState<'json' | 'csv' | null>(null)

  const [selectedMode, setSelectedMode] = useState<PrivacyExecutionMode>('anonymize')
  const [showConfirmStep, setShowConfirmStep] = useState(false)
  const [confirmLast4, setConfirmLast4] = useState('')
  const [confirmReason, setConfirmReason] = useState('')
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [executionSuccess, setExecutionSuccess] = useState<string | null>(null)

  const [isLookingUp, startLookupTransition] = useTransition()
  const [isExecuting, startExecuteTransition] = useTransition()

  function handleLookupSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    setLookupError(null)
    setExportStatus(null)
    setExecutionSuccess(null)
    setShowConfirmStep(false)
    setConfirmLast4('')
    setConfirmReason('')
    setConfirmError(null)

    startLookupTransition(async () => {
      const res = await lookupPrivacyDataAction({
        phone: phoneInput,
        reason: lookupReason || undefined,
      })

      if (!res.ok) {
        setSummary(null)
        setLookupError(res.error)
        return
      }

      setSummary(res.summary)
      setSelectedMode(res.summary.eligibility.defaultMode)
      setAuditLogs(res.auditLogs)
    })
  }

  async function handleExport(format: 'json' | 'csv'): Promise<void> {
    if (!summary) {
      return
    }
    setExportStatus(null)
    setIsExporting(format)

    try {
      const response = await fetch('/api/admin/privacy-requests/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          phone: summary.normalizedPhone,
          format,
          reason: lookupReason.trim() || undefined,
        }),
      })

      if (!response.ok) {
        let message = 'Không thể xuất tệp dữ liệu.'
        try {
          const body = (await response.json()) as { error?: string }
          if (body.error) {
            message = body.error
          }
        } catch {
          // keep fallback error message
        }
        setExportStatus({ type: 'error', text: message })
        return
      }

      const blob = await response.blob()
      const fallbackName = `du-lieu-ca-nhan-${summary.maskedPhone.replace(/\s+/g, '-')}.${format}`
      const filename = extractDownloadFilename(
        response.headers.get('content-disposition'),
        fallbackName,
      )
      triggerBlobDownload(blob, filename)
      setExportStatus({
        type: 'success',
        text: `Đã xuất và tải xuống tệp ${format.toUpperCase()} (${filename}).`,
      })

      const refreshed = await refreshPrivacyAuditLogsAction()
      if (refreshed.ok) {
        setAuditLogs(refreshed.auditLogs)
      }
    } catch {
      setExportStatus({
        type: 'error',
        text: 'Lỗi kết nối khi tải tệp xuất dữ liệu. Vui lòng thử lại.',
      })
    } finally {
      setIsExporting(null)
    }
  }

  function handleExecuteSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (!summary) {
      return
    }
    setConfirmError(null)
    setExecutionSuccess(null)

    startExecuteTransition(async () => {
      const res = await executePrivacyDataRequestAction({
        phone: summary.normalizedPhone,
        mode: selectedMode,
        confirmLast4,
        reason: confirmReason,
      })

      if (!res.ok) {
        setConfirmError(res.error)
        return
      }

      setExecutionSuccess(res.result.message)
      setAuditLogs(res.auditLogs)
      setSummary(null)
      setShowConfirmStep(false)
      setConfirmLast4('')
      setConfirmReason('')
      setPhoneInput('')
    })
  }

  return (
    <div className="bay-privacy-page" data-testid="privacy-requests-page">
      <header className="bay-privacy-header">
        <div>
          <h1 className="bay-privacy-title">Yêu cầu dữ liệu cá nhân</h1>
          <p className="bay-privacy-subtitle">
            Công cụ dành riêng cho Quản trị viên xử lý quyền xem, trích xuất, ẩn danh hóa hoặc xóa
            dữ liệu theo số điện thoại (Nghị định 13/2023/NĐ-CP · BR-PRV-02 · BR-STY-01). Mọi thao
            tác đều được ghi nhật ký kiểm toán bất biến.
          </p>
        </div>
        <div className="bay-privacy-header-actions">
          <Link
            href="/p/chinh-sach-bao-mat/"
            target="_blank"
            rel="noopener noreferrer"
            className="bay-reg-btn bay-reg-btn--sm"
          >
            Xem Chính sách bảo mật
          </Link>
          <Link
            href="/admin/collections/privacy-audit-logs"
            className="bay-reg-btn bay-reg-btn--sm"
          >
            Toàn bộ nhật ký kiểm toán
          </Link>
        </div>
      </header>

      {/* Step 1: Lookup by phone (POST Server Action, never in URL) */}
      <section className="bay-privacy-card" aria-labelledby="privacy-lookup-heading">
        <h2 id="privacy-lookup-heading" className="bay-privacy-card-title">
          1. Tra cứu dữ liệu theo số điện thoại
        </h2>
        <p className="bay-privacy-help">
          Hỗ trợ mọi định dạng SĐT di động Việt Nam (ví dụ: <code>0912345678</code>,{' '}
          <code>0912 345 678</code>, <code>+84 912 345 678</code>). Hệ thống chỉ hiển thị số lượng
          và mã phiếu trước khi xuất hoặc xác nhận xử lý.
        </p>

        <form onSubmit={handleLookupSubmit} className="bay-privacy-lookup-form" noValidate>
          <div className="bay-privacy-field">
            <label htmlFor="privacy-phone-input" className="bay-privacy-label">
              Số điện thoại khách hàng *
            </label>
            <input
              id="privacy-phone-input"
              name="phone"
              type="tel"
              autoComplete="off"
              placeholder="Ví dụ: 0912 345 678 hoặc +84912345678"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              disabled={isLookingUp}
              data-testid="privacy-phone-input"
              className="bay-privacy-input"
            />
          </div>

          <div className="bay-privacy-field">
            <label htmlFor="privacy-lookup-reason" className="bay-privacy-label">
              Ghi chú lý do tra cứu (tùy chọn)
            </label>
            <input
              id="privacy-lookup-reason"
              name="lookupReason"
              type="text"
              placeholder="Ví dụ: Khách gửi email yêu cầu tra cứu dữ liệu"
              value={lookupReason}
              onChange={(e) => setLookupReason(e.target.value)}
              disabled={isLookingUp}
              data-testid="privacy-lookup-reason"
              className="bay-privacy-input"
            />
          </div>

          <div className="bay-privacy-lookup-submit">
            <button
              type="submit"
              disabled={isLookingUp || phoneInput.trim().length === 0}
              data-testid="privacy-lookup-submit"
              className="bay-reg-btn bay-reg-btn--primary"
            >
              {isLookingUp ? 'Đang tra cứu…' : 'Tra cứu dữ liệu'}
            </button>
          </div>
        </form>

        {lookupError ? (
          <div role="alert" className="bay-privacy-alert bay-privacy-alert--danger">
            {lookupError}
          </div>
        ) : null}

        {executionSuccess ? (
          <div
            role="status"
            data-testid="privacy-execution-success"
            className="bay-privacy-alert bay-privacy-alert--success"
          >
            {executionSuccess}
          </div>
        ) : null}
      </section>

      {/* Step 2: Summary, Export, and Anonymize/Delete Actions */}
      {summary ? (
        <section
          className="bay-privacy-card"
          data-testid="privacy-lookup-summary"
          aria-labelledby="privacy-summary-heading"
        >
          <div className="bay-privacy-summary-head">
            <div>
              <h2 id="privacy-summary-heading" className="bay-privacy-card-title">
                2. Tóm tắt dữ liệu cho SĐT{' '}
                <code data-testid="privacy-summary-masked-phone">{summary.maskedPhone}</code>
              </h2>
              <p className="bay-privacy-help">
                Chỉ hiển thị số lượng và mã phiếu để bảo vệ quyền riêng tư trước bước xuất tệp hoặc
                xác nhận xử lý.
              </p>
            </div>

            <div className="bay-privacy-export-group">
              <button
                type="button"
                onClick={() => void handleExport('json')}
                disabled={isExporting !== null}
                data-testid="privacy-export-json"
                className="bay-reg-btn bay-reg-btn--sm"
              >
                {isExporting === 'json' ? 'Đang xuất JSON…' : 'Xuất JSON'}
              </button>
              <button
                type="button"
                onClick={() => void handleExport('csv')}
                disabled={isExporting !== null}
                data-testid="privacy-export-csv"
                className="bay-reg-btn bay-reg-btn--sm"
              >
                {isExporting === 'csv' ? 'Đang xuất CSV…' : 'Xuất CSV (UTF-8 BOM)'}
              </button>
            </div>
          </div>

          {exportStatus ? (
            <div
              role="status"
              data-testid={
                exportStatus.type === 'success' ? 'privacy-export-success' : 'privacy-export-error'
              }
              className={`bay-privacy-alert ${
                exportStatus.type === 'success'
                  ? 'bay-privacy-alert--success'
                  : 'bay-privacy-alert--danger'
              }`}
            >
              {exportStatus.text}
            </div>
          ) : null}

          <div className="bay-privacy-kpi-grid">
            <div className="bay-privacy-kpi-box" data-testid="privacy-count-registrations">
              <span className="bay-privacy-kpi-label">Phiếu đăng ký</span>
              <strong className="bay-privacy-kpi-value">{summary.counts.registrations}</strong>
            </div>
            <div className="bay-privacy-kpi-box" data-testid="privacy-count-activities">
              <span className="bay-privacy-kpi-label">Nhật ký chăm sóc</span>
              <strong className="bay-privacy-kpi-value">{summary.counts.activities}</strong>
            </div>
            <div className="bay-privacy-kpi-box" data-testid="privacy-count-payments">
              <span className="bay-privacy-kpi-label">Khoản thu học phí</span>
              <strong className="bay-privacy-kpi-value">{summary.counts.payments}</strong>
            </div>
            <div className="bay-privacy-kpi-box" data-testid="privacy-count-stories">
              <span className="bay-privacy-kpi-label">Câu chuyện học viên</span>
              <strong className="bay-privacy-kpi-value">{summary.counts.studentStories}</strong>
            </div>
          </div>

          {summary.registrations.length > 0 ? (
            <div className="bay-privacy-subblock">
              <h3 className="bay-privacy-subtitle-heading">Danh sách mã phiếu liên quan</h3>
              <div className="bay-privacy-table-wrap">
                <table className="bay-privacy-table">
                  <thead>
                    <tr>
                      <th>Mã phiếu</th>
                      <th>Trạng thái</th>
                      <th>Khóa học / Lớp</th>
                      <th>Khoản thu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.registrations.map((reg) => (
                      <tr key={reg.id}>
                        <td>
                          <Link
                            href={`/admin/collections/registrations/${reg.id}`}
                            className="bay-reg-code-link"
                          >
                            {reg.code}
                          </Link>
                        </td>
                        <td>{REGISTRATION_STATUS_VI[reg.status] ?? reg.status}</td>
                        <td>
                          {[reg.courseTitle, reg.className].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td>
                          {reg.paymentCount > 0 ? `${reg.paymentCount} khoản thu` : 'Chưa có'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {summary.studentStories.length > 0 ? (
            <div className="bay-privacy-subblock">
              <h3 className="bay-privacy-subtitle-heading">Câu chuyện học viên liên quan</h3>
              <ul className="bay-privacy-story-list">
                {summary.studentStories.map((story) => (
                  <li key={story.id}>
                    <Link
                      href={`/admin/collections/student-stories/${story.id}`}
                      className="bay-reg-code-link"
                    >
                      {story.title}
                    </Link>{' '}
                    <span className="bay-privacy-muted">
                      ({story.status === 'published' ? 'Đang xuất bản' : 'Bản nháp'})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {!summary.eligibility.hasData ? (
            <div className="bay-privacy-alert bay-privacy-alert--info">
              Không tìm thấy phiếu đăng ký hoặc câu chuyện học viên nào gắn với số điện thoại này.
            </div>
          ) : (
            <div className="bay-privacy-action-box">
              <h3 className="bay-privacy-subtitle-heading">3. Chọn hình thức xử lý dữ liệu</h3>

              <div className="bay-privacy-radio-list">
                <label className="bay-privacy-radio-card">
                  <input
                    type="radio"
                    name="privacyMode"
                    value="anonymize"
                    checked={selectedMode === 'anonymize'}
                    onChange={() => {
                      setSelectedMode('anonymize')
                      setConfirmError(null)
                    }}
                    data-testid="privacy-mode-anonymize"
                  />
                  <div>
                    <strong>Ẩn danh hóa dữ liệu cá nhân (Mặc định — Khuyến nghị)</strong>
                    <p className="bay-privacy-radio-desc">
                      Thay họ tên thành <code>{ANONYMIZED_FULL_NAME}</code>, băm một chiều SĐT bằng
                      muối bí mật, xóa email/Zalo/ghi chú và thay ghi chú nhật ký chứa PII thành{' '}
                      <code>{REDACTED_ACTIVITY_NOTE}</code>. Giữ nguyên phiếu, trạng thái, khoản thu
                      và sĩ số để không sai lệch báo cáo doanh thu/thống kê. Câu chuyện học viên
                      liên quan được chuyển về bản nháp.
                    </p>
                  </div>
                </label>

                <label
                  className={`bay-privacy-radio-card${
                    !summary.eligibility.canHardDelete ? ' bay-privacy-radio-card--disabled' : ''
                  }`}
                >
                  <input
                    type="radio"
                    name="privacyMode"
                    value="delete"
                    checked={selectedMode === 'delete'}
                    disabled={!summary.eligibility.canHardDelete}
                    onChange={() => {
                      setSelectedMode('delete')
                      setConfirmError(null)
                    }}
                    data-testid="privacy-mode-delete"
                  />
                  <div>
                    <strong>Xóa vĩnh viễn phiếu &amp; nhật ký</strong>
                    <p className="bay-privacy-radio-desc">
                      Chỉ khả dụng khi chưa có khoản thu nào được ghi nhận. Xóa hẳn phiếu và nhật ký
                      trong giao dịch an toàn, trả lại chỗ nếu phiếu đang giữ chỗ và chuyển câu
                      chuyện học viên liên quan về bản nháp.
                    </p>
                    {!summary.eligibility.canHardDelete && summary.eligibility.deleteBlockReason ? (
                      <p
                        className="bay-privacy-warning-text"
                        data-testid="privacy-delete-blocked-reason"
                      >
                        {summary.eligibility.deleteBlockReason}
                      </p>
                    ) : null}
                  </div>
                </label>
              </div>

              {!showConfirmStep ? (
                <div className="bay-privacy-step-trigger">
                  <button
                    type="button"
                    onClick={() => {
                      setShowConfirmStep(true)
                      setConfirmError(null)
                    }}
                    data-testid="privacy-open-confirm"
                    className="bay-reg-btn bay-reg-btn--danger"
                  >
                    {selectedMode === 'delete'
                      ? 'Tiếp tục xác nhận xóa vĩnh viễn…'
                      : 'Tiếp tục xác nhận ẩn danh dữ liệu…'}
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleExecuteSubmit}
                  className="bay-privacy-confirm-box"
                  data-testid="privacy-confirm-panel"
                  noValidate
                >
                  <h4 className="bay-privacy-confirm-title">
                    Xác nhận 2 bước —{' '}
                    {selectedMode === 'delete' ? 'Xóa vĩnh viễn dữ liệu' : 'Ẩn danh hóa dữ liệu'}
                  </h4>
                  <ul className="bay-privacy-confirm-summary">
                    <li>
                      Số điện thoại xử lý: <strong>{summary.maskedPhone}</strong>
                    </li>
                    <li>
                      Phiếu đăng ký bị tác động: <strong>{summary.counts.registrations}</strong>{' '}
                      {summary.registrations.length > 0
                        ? `(${summary.registrations.map((r) => r.code).join(', ')})`
                        : ''}
                    </li>
                    <li>
                      Nhật ký chăm sóc liên quan: <strong>{summary.counts.activities}</strong> (
                      {selectedMode === 'delete'
                        ? 'xóa cùng phiếu'
                        : `ẩn ghi chú chứa PII thành ${REDACTED_ACTIVITY_NOTE}`}
                      )
                    </li>
                    <li>
                      Khoản thu học phí: <strong>{summary.counts.payments}</strong> (
                      {selectedMode === 'delete'
                        ? '0 khoản thu — đủ điều kiện xóa'
                        : 'giữ nguyên sổ sách & số tiền'}
                      )
                    </li>
                    <li>
                      Câu chuyện học viên liên quan:{' '}
                      <strong>{summary.counts.studentStories}</strong> (chuyển về bản nháp &amp; làm
                      mới trang công khai)
                    </li>
                  </ul>

                  <div className="bay-privacy-confirm-grid">
                    <div className="bay-privacy-field">
                      <label htmlFor="privacy-confirm-last4" className="bay-privacy-label">
                        Gõ lại 4 số cuối của SĐT để xác nhận *
                      </label>
                      <input
                        id="privacy-confirm-last4"
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        autoComplete="off"
                        placeholder="4 số cuối"
                        value={confirmLast4}
                        onChange={(e) => setConfirmLast4(e.target.value)}
                        disabled={isExecuting}
                        data-testid="privacy-confirm-last4"
                        className="bay-privacy-input"
                      />
                    </div>

                    <div className="bay-privacy-field">
                      <label htmlFor="privacy-confirm-reason" className="bay-privacy-label">
                        Lý do thực hiện (bắt buộc, tối thiểu 5 ký tự) *
                      </label>
                      <textarea
                        id="privacy-confirm-reason"
                        rows={2}
                        placeholder="Ví dụ: Khách hàng gửi yêu cầu xóa/ẩn danh dữ liệu qua email ngày 10/12/2026"
                        value={confirmReason}
                        onChange={(e) => setConfirmReason(e.target.value)}
                        disabled={isExecuting}
                        data-testid="privacy-confirm-reason"
                        className="bay-privacy-input"
                      />
                    </div>
                  </div>

                  {confirmError ? (
                    <div role="alert" className="bay-privacy-alert bay-privacy-alert--danger">
                      {confirmError}
                    </div>
                  ) : null}

                  <div className="bay-privacy-confirm-actions">
                    <button
                      type="button"
                      onClick={() => {
                        setShowConfirmStep(false)
                        setConfirmError(null)
                      }}
                      disabled={isExecuting}
                      className="bay-reg-btn bay-reg-btn--sm"
                    >
                      Quay lại
                    </button>
                    <button
                      type="submit"
                      disabled={
                        isExecuting ||
                        confirmLast4.trim().length < 4 ||
                        confirmReason.trim().length < 5
                      }
                      data-testid="privacy-confirm-submit"
                      className="bay-reg-btn bay-reg-btn--danger"
                    >
                      {isExecuting
                        ? 'Đang xử lý…'
                        : selectedMode === 'delete'
                          ? 'Xác nhận xóa vĩnh viễn'
                          : 'Xác nhận ẩn danh dữ liệu'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </section>
      ) : null}

      {/* Recent immutable Audit Log */}
      <section className="bay-privacy-card" aria-labelledby="privacy-audit-heading">
        <div className="bay-privacy-summary-head">
          <h2 id="privacy-audit-heading" className="bay-privacy-card-title">
            Nhật ký thao tác dữ liệu cá nhân gần đây
          </h2>
          <Link href="/admin/collections/privacy-audit-logs" className="bay-reg-code-link">
            Xem tất cả →
          </Link>
        </div>

        {auditLogs.length === 0 ? (
          <p className="bay-privacy-muted">Chưa có thao tác nào được ghi nhận.</p>
        ) : (
          <div className="bay-privacy-table-wrap">
            <table className="bay-privacy-table" data-testid="privacy-audit-table">
              <thead>
                <tr>
                  <th>Thời điểm (VN)</th>
                  <th>Thao tác</th>
                  <th>SĐT (đã che)</th>
                  <th>Người thực hiện</th>
                  <th>Ảnh hưởng</th>
                  <th>Lý do</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{log.atVn}</td>
                    <td>
                      <span className={`bay-privacy-badge bay-privacy-badge--${log.action}`}>
                        {log.actionLabel}
                      </span>
                    </td>
                    <td>
                      <code>{log.maskedPhone}</code>
                    </td>
                    <td>{log.actorName}</td>
                    <td>
                      {log.affectedTotal} ({log.affectedRegistrations} phiếu ·{' '}
                      {log.affectedActivities} nhật ký · {log.affectedPayments} thu ·{' '}
                      {log.affectedStudentStories} câu chuyện)
                    </td>
                    <td>{log.reason}</td>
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
