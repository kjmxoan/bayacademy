'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import { CLASS_PUBLISH_STATUS_LABELS } from '@/domain/class'
import type { ClassCancelPanelState } from '@/lib/class-cancellation'

import { cancelClassAction, refreshClassCancelStateAction } from './class-cancel/actions'

export interface ClassCancelClientProps {
  initialDocId: number | string | null
  initialState: ClassCancelPanelState | null
}

const cardStyle: React.CSSProperties = {
  border: '1px solid var(--theme-elevation-150)',
  borderRadius: '6px',
  background: 'var(--theme-elevation-50)',
  padding: '14px',
  marginBottom: '16px',
}

const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px',
  marginBottom: '10px',
  flexWrap: 'wrap',
}

const badgeStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  borderRadius: '999px',
  border: '1px solid var(--theme-elevation-250)',
  background: 'var(--theme-elevation-0)',
  color: 'var(--theme-text)',
  padding: '2px 10px',
  fontSize: '12px',
  fontWeight: 600,
}

const cancelledBadgeStyle: React.CSSProperties = {
  ...badgeStyle,
  borderColor: 'var(--theme-error-300)',
  color: 'var(--theme-error-600)',
  background: 'var(--theme-error-50)',
}

const buttonBaseStyle: React.CSSProperties = {
  border: '1px solid var(--theme-elevation-250)',
  borderRadius: '4px',
  background: 'var(--theme-elevation-100)',
  color: 'var(--theme-text)',
  padding: '7px 12px',
  fontSize: '13px',
  fontWeight: 600,
  cursor: 'pointer',
  lineHeight: 1.4,
}

const dangerButtonStyle: React.CSSProperties = {
  ...buttonBaseStyle,
  borderColor: 'var(--theme-error-400)',
  color: 'var(--theme-error-600)',
  background: 'var(--theme-elevation-0)',
}

const dangerSolidButtonStyle: React.CSSProperties = {
  ...buttonBaseStyle,
  borderColor: 'var(--theme-error-600)',
  background: 'var(--theme-error-600)',
  color: 'var(--theme-elevation-0)',
}

const overlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 9999,
  background: 'rgba(15, 23, 42, 0.55)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '16px',
}

const dialogStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '680px',
  maxHeight: '90vh',
  overflowY: 'auto',
  borderRadius: '8px',
  border: '1px solid var(--theme-elevation-200)',
  background: 'var(--theme-elevation-0)',
  color: 'var(--theme-text)',
  padding: '20px',
  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.3)',
}

const tableStyle: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: '13px',
  marginTop: '8px',
  marginBottom: '12px',
}

const thStyle: React.CSSProperties = {
  textAlign: 'left',
  padding: '8px',
  borderBottom: '1px solid var(--theme-elevation-200)',
  fontWeight: 600,
  fontSize: '12px',
  color: 'var(--theme-elevation-700)',
  background: 'var(--theme-elevation-50)',
}

const tdStyle: React.CSSProperties = {
  padding: '8px',
  borderBottom: '1px solid var(--theme-elevation-150)',
  verticalAlign: 'top',
}

const textareaStyle: React.CSSProperties = {
  width: '100%',
  border: '1px solid var(--theme-elevation-250)',
  borderRadius: '4px',
  background: 'var(--theme-input-bg)',
  color: 'var(--theme-text)',
  padding: '8px 10px',
  fontSize: '13px',
  lineHeight: 1.5,
  resize: 'vertical',
}

export function ClassCancelClient({ initialDocId, initialState }: ClassCancelClientProps) {
  const router = useRouter()
  const docInfo = useDocumentInfo()
  const effectiveDocId = docInfo?.id ?? initialDocId ?? null

  const [state, setState] = useState<ClassCancelPanelState | null>(initialState)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isRefreshing, startRefreshTransition] = useTransition()
  const [isSubmitting, startSubmitTransition] = useTransition()

  if (!state || effectiveDocId === null) {
    return null
  }

  const totalAffected = state.heldCount + state.paidCount
  const statusLabel = CLASS_PUBLISH_STATUS_LABELS[state.publishStatus] ?? state.publishStatus

  function handleOpenDialog() {
    setErrorMessage(null)
    setSuccessMessage(null)
    setReason('')
    setIsDialogOpen(true)

    if (effectiveDocId === null) {
      return
    }
    startRefreshTransition(async () => {
      const refreshed = await refreshClassCancelStateAction({ classId: effectiveDocId })
      if (refreshed.ok) {
        setState(refreshed.state)
      } else {
        setErrorMessage(refreshed.error)
      }
    })
  }

  function handleCloseDialog() {
    if (isSubmitting) {
      return
    }
    setIsDialogOpen(false)
    setErrorMessage(null)
  }

  function handleConfirmCancel() {
    if (effectiveDocId === null) {
      return
    }
    const trimmed = reason.trim()
    if (trimmed.length === 0) {
      setErrorMessage('Vui lòng nhập lý do hủy lớp trước khi xác nhận.')
      return
    }

    setErrorMessage(null)
    startSubmitTransition(async () => {
      const res = await cancelClassAction({
        classId: effectiveDocId,
        reason: trimmed,
      })
      if (!res.ok) {
        setErrorMessage(res.error)
        return
      }
      setState(res.state)
      setSuccessMessage(res.message)
      setIsDialogOpen(false)
      setReason('')
      router.refresh()
    })
  }

  return (
    <div style={cardStyle} data-testid="class-cancel-panel">
      <div style={headerStyle}>
        <strong style={{ fontSize: '13px' }}>Hủy lớp học (BR-CLS-06)</strong>
        <span
          style={state.isCancelled ? cancelledBadgeStyle : badgeStyle}
          data-testid="class-cancel-status"
        >
          {statusLabel}
        </span>
      </div>

      {successMessage ? (
        <div
          role="status"
          data-testid="class-cancel-success"
          style={{
            marginBottom: '10px',
            padding: '8px 10px',
            borderRadius: '4px',
            border: '1px solid var(--theme-success-300)',
            background: 'var(--theme-success-50)',
            color: 'var(--theme-success-700)',
            fontSize: '12px',
            lineHeight: 1.45,
          }}
        >
          {successMessage}
        </div>
      ) : null}

      {state.isCancelled ? (
        <div
          data-testid="class-cancel-summary"
          style={{ fontSize: '12px', lineHeight: 1.5, color: 'var(--theme-elevation-700)' }}
        >
          <div>
            <strong>Trạng thái:</strong> Lớp đã bị hủy và không còn nhận đăng ký công khai.
          </div>
          {state.cancelledAtLabel ? (
            <div style={{ marginTop: '4px' }}>
              <strong>Thời điểm hủy (giờ VN):</strong> {state.cancelledAtLabel}
            </div>
          ) : null}
          {state.cancelReason ? (
            <div style={{ marginTop: '4px' }}>
              <strong>Lý do hủy:</strong> {state.cancelReason}
            </div>
          ) : null}
          {state.paidCount > 0 ? (
            <div
              style={{
                marginTop: '6px',
                color: 'var(--theme-error-600)',
                fontWeight: 600,
              }}
            >
              Còn {state.paidCount} phiếu Đã thanh toán cần xử lý hoàn tiền / chuyển lớp.
            </div>
          ) : null}
        </div>
      ) : (
        <div>
          <p
            style={{
              margin: '0 0 10px 0',
              fontSize: '12px',
              lineHeight: 1.45,
              color: 'var(--theme-elevation-650)',
            }}
          >
            {totalAffected > 0
              ? `Hiện có ${state.heldCount} phiếu giữ chỗ và ${state.paidCount} phiếu đã thanh toán thuộc lớp này.`
              : 'Hiện chưa có phiếu giữ chỗ hoặc đã thanh toán nào gắn với lớp này.'}
          </p>
          <button
            type="button"
            style={{ ...dangerButtonStyle, width: '100%' }}
            onClick={handleOpenDialog}
            data-testid="class-cancel-open-btn"
          >
            Hủy lớp
          </button>
        </div>
      )}

      {isDialogOpen ? (
        <div
          style={overlayStyle}
          role="dialog"
          aria-modal="true"
          aria-labelledby="class-cancel-dialog-title"
          data-testid="class-cancel-dialog"
        >
          <div style={dialogStyle}>
            <div style={headerStyle}>
              <h3
                id="class-cancel-dialog-title"
                style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}
              >
                Xác nhận hủy lớp: {state.className}
              </h3>
              <button
                type="button"
                style={buttonBaseStyle}
                onClick={handleCloseDialog}
                disabled={isSubmitting}
                data-testid="class-cancel-close-btn"
              >
                Đóng
              </button>
            </div>

            <p
              style={{
                margin: '0 0 12px 0',
                fontSize: '13px',
                lineHeight: 1.5,
                color: 'var(--theme-elevation-700)',
              }}
            >
              Khi xác nhận hủy lớp, toàn bộ thao tác sẽ chạy trong một giao dịch an toàn:
            </p>
            <ul
              style={{
                margin: '0 0 14px 18px',
                padding: 0,
                fontSize: '13px',
                lineHeight: 1.5,
                color: 'var(--theme-elevation-750)',
              }}
            >
              <li>
                Lớp chuyển sang <strong>Đã hủy</strong>, ẩn khỏi lịch khai giảng và ngừng nhận đăng
                ký mới.
              </li>
              <li>
                Các phiếu <strong>Đã giữ chỗ (HELD)</strong> tự chuyển về{' '}
                <strong>Đã liên hệ</strong>, trả lại chỗ trống và ghi nhật ký{' '}
                <em>&ldquo;Lớp bị hủy: &lt;lý do&gt;&rdquo;</em>.
              </li>
              <li>
                Các phiếu <strong>Đã thanh toán (PAID)</strong> giữ nguyên trạng thái và được đánh
                dấu <strong>Cần xử lý hoàn tiền / chuyển lớp</strong>.
              </li>
            </ul>

            <div style={{ marginBottom: '14px' }}>
              <div
                style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  marginBottom: '6px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>
                  Danh sách phiếu bị ảnh hưởng ({state.affectedRegistrations.length} phiếu)
                </span>
                {isRefreshing ? (
                  <span style={{ fontSize: '12px', color: 'var(--theme-elevation-500)' }}>
                    Đang cập nhật…
                  </span>
                ) : null}
              </div>

              {state.affectedRegistrations.length === 0 ? (
                <div
                  data-testid="class-cancel-affected-list"
                  style={{
                    padding: '10px',
                    borderRadius: '4px',
                    background: 'var(--theme-elevation-50)',
                    border: '1px solid var(--theme-elevation-150)',
                    fontSize: '13px',
                    color: 'var(--theme-elevation-650)',
                  }}
                >
                  Không có phiếu Giữ chỗ (HELD) hoặc Đã thanh toán (PAID) nào bị ảnh hưởng.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={tableStyle} data-testid="class-cancel-affected-list">
                    <thead>
                      <tr>
                        <th style={thStyle}>Mã phiếu</th>
                        <th style={thStyle}>Học viên</th>
                        <th style={thStyle}>Trạng thái</th>
                        <th style={thStyle}>Người phụ trách</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.affectedRegistrations.map((reg) => (
                        <tr key={reg.id} data-testid={`affected-reg-${reg.code}`}>
                          <td style={tdStyle}>
                            <code>{reg.code}</code>
                          </td>
                          <td style={tdStyle}>{reg.fullName}</td>
                          <td style={tdStyle}>
                            <strong>{reg.statusLabel}</strong> ({reg.status})
                          </td>
                          <td style={tdStyle}>{reg.assignedToName ?? 'Chưa phân công'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div style={{ marginBottom: '12px' }}>
              <label
                htmlFor="class-cancel-reason-input"
                style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: 600,
                  marginBottom: '6px',
                }}
              >
                Lý do hủy lớp <span style={{ color: 'var(--theme-error-500)' }}>*</span>
              </label>
              <textarea
                id="class-cancel-reason-input"
                rows={3}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value)
                  if (errorMessage) {
                    setErrorMessage(null)
                  }
                }}
                placeholder="Ví dụ: Thời tiết xấu kéo dài / Không đủ học viên tối thiểu / Sân bay bảo trì..."
                style={textareaStyle}
                disabled={isSubmitting}
                data-testid="class-cancel-reason"
              />
            </div>

            {errorMessage ? (
              <div
                role="alert"
                data-testid="class-cancel-error"
                style={{
                  marginBottom: '12px',
                  padding: '8px 10px',
                  borderRadius: '4px',
                  border: '1px solid var(--theme-error-300)',
                  background: 'var(--theme-error-50)',
                  color: 'var(--theme-error-700)',
                  fontSize: '13px',
                }}
              >
                {errorMessage}
              </div>
            ) : null}

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <button
                type="button"
                style={buttonBaseStyle}
                onClick={handleCloseDialog}
                disabled={isSubmitting}
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                style={{
                  ...dangerSolidButtonStyle,
                  opacity: isSubmitting ? 0.65 : 1,
                }}
                onClick={handleConfirmCancel}
                disabled={isSubmitting}
                data-testid="class-cancel-confirm-btn"
              >
                {isSubmitting ? 'Đang xử lý hủy lớp…' : 'Xác nhận hủy lớp'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
