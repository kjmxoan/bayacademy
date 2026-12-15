'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import type { ClassStudentsPanelData, CompleteClassResult } from '@/lib/class-progress'

import { refreshClassStudentsPanelAction } from './class-progress/actions'

export interface ClassStudentsClientProps {
  initialData: ClassStudentsPanelData
}

const PROGRESS_BADGE_LABELS: Record<ClassStudentsPanelData['progressStatus'], string> = {
  upcoming: 'Sắp khai giảng',
  ongoing: 'Đang đào tạo',
  finished: 'Đã kết thúc',
}

export function ClassStudentsClient({ initialData }: ClassStudentsClientProps) {
  const router = useRouter()
  const [data, setData] = useState<ClassStudentsPanelData>(initialData)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [completionResult, setCompletionResult] = useState<CompleteClassResult | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isRefreshing, startRefreshTransition] = useTransition()

  function handleRefresh() {
    setErrorMessage(null)
    startRefreshTransition(async () => {
      const res = await refreshClassStudentsPanelAction({ classId: data.classId })
      if (!res.ok) {
        setErrorMessage(res.error)
        return
      }
      setData(res.data)
    })
  }

  async function handleConfirmComplete() {
    if (isSubmitting) {
      return
    }
    setIsSubmitting(true)
    setErrorMessage(null)

    try {
      const res = await fetch(`/api/admin/classes/${data.classId}/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(reason.trim().length > 0 ? { reason: reason.trim() } : {}),
      })

      const body = (await res.json().catch(() => null)) as
        CompleteClassResult | { ok: false; error?: string } | null

      if (!res.ok || !body || body.ok !== true) {
        setErrorMessage(
          (body && 'error' in body && body.error) ||
            'Không thể chốt hoàn thành lớp học lúc này. Vui lòng thử lại.',
        )
        setDialogOpen(false)
        return
      }

      setCompletionResult(body)
      setDialogOpen(false)
      setReason('')

      const refreshed = await refreshClassStudentsPanelAction({ classId: data.classId })
      if (refreshed.ok) {
        setData(refreshed.data)
      }
      router.refresh()
    } catch {
      setErrorMessage('Mất kết nối máy chủ khi chốt hoàn thành lớp. Vui lòng thử lại.')
      setDialogOpen(false)
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleRowClick(event: React.MouseEvent<HTMLTableRowElement>, href: string) {
    const target = event.target as HTMLElement | null
    if (target?.closest('a, button')) {
      return
    }
    router.push(href)
  }

  const progressBadgeLabel =
    data.publishStatus === 'cancelled' ? 'Đã hủy' : PROGRESS_BADGE_LABELS[data.progressStatus]

  return (
    <section
      className="bay-cls-roster-panel"
      data-testid="class-students-panel"
      aria-label="Học viên của lớp"
    >
      <div className="bay-cls-roster-header">
        <div className="bay-dash-header-left">
          <h3 className="bay-cls-roster-title">Học viên của lớp</h3>
          <span
            className={`bay-cls-phase-tag bay-cls-phase-tag--${data.publishStatus === 'cancelled' ? 'cancelled' : data.progressStatus}`}
            data-testid="class-roster-progress-badge"
          >
            {progressBadgeLabel}
          </span>
          <span className="bay-reg-count-pill" data-testid="class-roster-paid-summary">
            {data.counts.paid}/{data.capacity} đã TT
          </span>
          <span className="bay-reg-muted" data-testid="class-roster-held-summary">
            Giữ chỗ: {data.counts.held} · Hoàn thành: {data.counts.completed}
          </span>
        </div>

        <div className="bay-cls-roster-actions">
          <button
            type="button"
            className="bay-reg-btn bay-reg-btn--sm"
            onClick={handleRefresh}
            disabled={isRefreshing || isSubmitting}
            data-testid="class-roster-refresh-btn"
          >
            {isRefreshing ? 'Đang cập nhật…' : 'Làm mới'}
          </button>

          {data.canCompleteClass ? (
            <button
              type="button"
              className="bay-reg-btn bay-reg-btn--primary bay-reg-btn--sm"
              onClick={() => {
                setErrorMessage(null)
                setDialogOpen(true)
              }}
              disabled={isSubmitting || data.counts.paid === 0}
              title={
                data.counts.paid === 0
                  ? 'Không còn học viên Đã thanh toán nào cần chốt hoàn thành'
                  : 'Chuyển toàn bộ học viên Đã thanh toán sang Hoàn thành khóa học'
              }
              data-testid="complete-class-btn"
            >
              Chốt hoàn thành cả lớp
              {data.counts.paid > 0 ? ` (${data.counts.paid})` : ''}
            </button>
          ) : null}
        </div>
      </div>

      <p className="bay-cls-roster-desc">
        Bấm vào từng dòng để mở phiếu đăng ký chi tiết. Số điện thoại được che bớt để bảo vệ thông
        tin cá nhân học viên.
        {data.canCompleteClass && data.counts.paid === 0
          ? ' Toàn bộ học viên Đã thanh toán của lớp này đã được chốt hoàn thành.'
          : ''}
      </p>

      {errorMessage ? (
        <div
          role="alert"
          className="bay-reg-alert"
          style={{ marginBottom: '12px' }}
          data-testid="complete-class-error"
        >
          {errorMessage}
        </div>
      ) : null}

      {completionResult ? (
        <div
          role="status"
          className={completionResult.failedCount > 0 ? 'bay-reg-alert' : 'bay-reg-success'}
          style={{ marginBottom: '12px' }}
          data-testid="complete-class-result"
        >
          <div>
            <strong>{completionResult.message}</strong>
          </div>
          {completionResult.errors.length > 0 ? (
            <ul className="bay-cls-roster-error-list" data-testid="complete-class-error-list">
              {completionResult.errors.map((item) => (
                <li key={item.registrationId}>
                  <strong>{item.code}</strong>: {item.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {data.items.length === 0 ? (
        <div className="bay-dash-empty" data-testid="class-students-empty">
          Chưa có phiếu đăng ký nào gắn với lớp học này.
        </div>
      ) : (
        <div className="bay-reg-table-wrap">
          <table className="bay-reg-table bay-cls-roster-table" data-testid="class-students-table">
            <thead>
              <tr>
                <th>Mã phiếu</th>
                <th>Họ tên</th>
                <th>Số điện thoại</th>
                <th>Trạng thái</th>
                <th>Ngày thanh toán</th>
                <th>Số chứng chỉ</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr
                  key={item.id}
                  className="bay-cls-roster-row"
                  onClick={(e) => handleRowClick(e, item.href)}
                  data-testid={`class-student-row-${item.code}`}
                  data-student-status={item.status}
                >
                  <td data-label="Mã phiếu" style={{ whiteSpace: 'nowrap' }}>
                    <Link href={item.href} className="bay-reg-code-link">
                      {item.code}
                    </Link>
                  </td>
                  <td data-label="Họ tên">
                    <strong>{item.fullName}</strong>
                  </td>
                  <td
                    data-label="Số điện thoại"
                    style={{ whiteSpace: 'nowrap' }}
                    data-testid={`class-student-phone-${item.code}`}
                  >
                    {item.maskedPhone}
                  </td>
                  <td data-label="Trạng thái" style={{ whiteSpace: 'nowrap' }}>
                    <span
                      className={`bay-status-badge bay-status-badge--${item.status}`}
                      data-testid={`class-student-status-${item.code}`}
                    >
                      {item.statusLabel}
                    </span>
                  </td>
                  <td data-label="Ngày thanh toán" style={{ whiteSpace: 'nowrap' }}>
                    {item.paidAtLabel ?? '—'}
                  </td>
                  <td
                    data-label="Số chứng chỉ"
                    style={{ whiteSpace: 'nowrap' }}
                    data-testid={`class-student-cert-${item.code}`}
                  >
                    {item.certificateNumber ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dialogOpen ? (
        <div
          className="bay-cls-modal-overlay"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) {
              setDialogOpen(false)
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="complete-class-dialog-title"
            className="bay-cls-modal-dialog"
            data-testid="complete-class-dialog"
          >
            <h4 id="complete-class-dialog-title" className="bay-cls-modal-title">
              Xác nhận chốt hoàn thành cả lớp
            </h4>
            <p className="bay-cls-modal-body" data-testid="complete-class-dialog-summary">
              Hệ thống sẽ chuyển <strong>{data.counts.paid} học viên</strong> đang ở trạng thái{' '}
              <strong>Đã thanh toán</strong> sang trạng thái <strong>Hoàn thành khóa học</strong>{' '}
              cho lớp <strong>{data.className}</strong>.
              {data.nonPaidCount > 0 ? (
                <>
                  {' '}
                  Sẽ bỏ qua <strong>{data.nonPaidCount} phiếu</strong> không ở trạng thái Đã thanh
                  toán.
                </>
              ) : null}
            </p>
            <p className="bay-cls-modal-note">
              Thao tác này không thể tự hoàn tác và sẽ ghi lịch sử chuyển trạng thái cho từng học
              viên kèm nhật ký hệ thống.
            </p>

            <div className="bay-cls-modal-field">
              <label htmlFor="complete-class-reason" className="bay-reg-field-label">
                Ghi chú chốt lớp (tùy chọn)
              </label>
              <input
                id="complete-class-reason"
                type="text"
                className="bay-reg-select"
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ví dụ: Đã hoàn thành kỳ thi thực hành ngày 15/12..."
                disabled={isSubmitting}
                data-testid="complete-class-reason-input"
              />
            </div>

            <div className="bay-cls-modal-actions">
              <button
                type="button"
                className="bay-reg-btn bay-reg-btn--sm"
                onClick={() => setDialogOpen(false)}
                disabled={isSubmitting}
                data-testid="complete-class-cancel-btn"
              >
                Hủy
              </button>
              <button
                type="button"
                className="bay-reg-btn bay-reg-btn--primary bay-reg-btn--sm"
                onClick={() => void handleConfirmComplete()}
                disabled={isSubmitting}
                data-testid="complete-class-confirm-btn"
              >
                {isSubmitting
                  ? 'Đang chốt hoàn thành…'
                  : `Xác nhận chốt (${data.counts.paid} học viên)`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
