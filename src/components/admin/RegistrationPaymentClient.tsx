'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import { formatVnd } from '@/lib/money'
import type { RegistrationPaymentPanelState } from '@/lib/registration-payments'

import { cancelPaymentAction, recordPaymentAction } from './registration-payment/actions'

export interface RegistrationPaymentClientProps {
  initialDocId: number | string | null
  initialState: RegistrationPaymentPanelState | null
  defaultPaidAtVn: string
}

const cardStyle: React.CSSProperties = {
  border: '1px solid var(--theme-elevation-150)',
  borderRadius: '6px',
  background: 'var(--theme-elevation-50)',
  padding: '16px',
  marginBottom: '20px',
}

const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '10px',
  marginBottom: '12px',
  flexWrap: 'wrap',
}

const badgeStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  borderRadius: '999px',
  border: '1px solid var(--theme-elevation-250)',
  background: 'var(--theme-elevation-0)',
  color: 'var(--theme-text)',
  padding: '3px 10px',
  fontSize: '12px',
  fontWeight: 600,
}

const successBadgeStyle: React.CSSProperties = {
  ...badgeStyle,
  borderColor: 'var(--theme-success-300)',
  background: 'var(--theme-success-50)',
  color: 'var(--theme-success-700)',
}

const warningBadgeStyle: React.CSSProperties = {
  ...badgeStyle,
  borderColor: 'var(--theme-error-300)',
  background: 'var(--theme-error-50)',
  color: 'var(--theme-error-700)',
}

const summaryGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
  gap: '10px',
  marginBottom: '14px',
}

const metricBoxStyle: React.CSSProperties = {
  border: '1px solid var(--theme-elevation-150)',
  borderRadius: '6px',
  background: 'var(--theme-elevation-0)',
  padding: '10px 12px',
}

const metricLabelStyle: React.CSSProperties = {
  fontSize: '11px',
  fontWeight: 600,
  color: 'var(--theme-elevation-650)',
  textTransform: 'uppercase',
  letterSpacing: '0.02em',
  marginBottom: '4px',
}

const metricValueStyle: React.CSSProperties = {
  fontSize: '16px',
  fontWeight: 700,
  color: 'var(--theme-text)',
}

const buttonBaseStyle: React.CSSProperties = {
  border: '1px solid var(--theme-elevation-250)',
  borderRadius: '4px',
  background: 'var(--theme-elevation-100)',
  color: 'var(--theme-text)',
  padding: '7px 12px',
  fontSize: '12px',
  fontWeight: 600,
  cursor: 'pointer',
  lineHeight: 1.4,
}

const primaryButtonStyle: React.CSSProperties = {
  ...buttonBaseStyle,
  background: 'var(--theme-elevation-800)',
  color: 'var(--theme-elevation-0)',
  borderColor: 'var(--theme-elevation-800)',
}

const dangerButtonStyle: React.CSSProperties = {
  ...buttonBaseStyle,
  color: 'var(--theme-error-500)',
  borderColor: 'var(--theme-error-300)',
  background: 'var(--theme-elevation-0)',
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  border: '1px solid var(--theme-elevation-250)',
  borderRadius: '4px',
  background: 'var(--theme-input-bg)',
  color: 'var(--theme-text)',
  padding: '6px 8px',
  fontSize: '13px',
  lineHeight: 1.4,
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--theme-elevation-700)',
  marginBottom: '4px',
}

export function RegistrationPaymentClient({
  initialDocId,
  initialState,
  defaultPaidAtVn,
}: RegistrationPaymentClientProps) {
  const router = useRouter()
  const docInfo = useDocumentInfo()
  const effectiveDocId = docInfo?.id ?? initialDocId ?? null

  const [state, setState] = useState<RegistrationPaymentPanelState | null>(initialState)
  const [isRecordFormOpen, setIsRecordFormOpen] = useState(false)
  const [amountInput, setAmountInput] = useState<string>(() =>
    initialState && initialState.summary.remainingVnd > 0
      ? String(initialState.summary.remainingVnd)
      : '',
  )
  const [method, setMethod] = useState<'bank_transfer' | 'cash'>('bank_transfer')
  const [paidAtInput, setPaidAtInput] = useState<string>(defaultPaidAtVn)
  const [bankRef, setBankRef] = useState('')
  const [note, setNote] = useState('')
  const [receiptFile, setReceiptFile] = useState<File | null>(null)

  const [cancellingPaymentId, setCancellingPaymentId] = useState<number | null>(null)
  const [cancelReason, setCancelReason] = useState('')

  const [copiedQrText, setCopiedQrText] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  if (!state || effectiveDocId === null) {
    return null
  }

  const isPaymentPhase =
    state.status === 'HELD' || state.status === 'PAID' || state.payments.length > 0

  if (!isPaymentPhase) {
    return (
      <div style={cardStyle} data-testid="registration-payment-panel">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <strong style={{ fontSize: '14px' }}>Thanh toán &amp; VietQR</strong>
          <span style={badgeStyle}>Chưa giữ chỗ</span>
        </div>
        <p
          style={{
            margin: '8px 0 0 0',
            fontSize: '12px',
            color: 'var(--theme-elevation-650)',
            lineHeight: 1.45,
          }}
        >
          Mã VietQR chuyển khoản và nút ghi nhận khoản thu sẽ hiển thị sau khi phiếu được chuyển
          sang trạng thái <strong>Đã giữ chỗ (HELD)</strong>.
        </p>
      </div>
    )
  }

  function handleOpenRecordForm() {
    if (!state) {
      return
    }
    setIsRecordFormOpen(true)
    setAmountInput(state.summary.remainingVnd > 0 ? String(state.summary.remainingVnd) : '')
    setMethod('bank_transfer')
    setPaidAtInput(defaultPaidAtVn)
    setBankRef('')
    setNote('')
    setReceiptFile(null)
    setErrorMessage(null)
    setSuccessMessage(null)
  }

  function handleSubmitPayment() {
    if (effectiveDocId === null) {
      return
    }
    if (!amountInput.trim()) {
      setErrorMessage('Vui lòng nhập số tiền thực thu (VNĐ).')
      return
    }
    setErrorMessage(null)
    setSuccessMessage(null)

    const fd = new FormData()
    fd.set('registrationId', String(effectiveDocId))
    fd.set('amountVnd', amountInput.trim())
    fd.set('method', method)
    fd.set('paidAt', paidAtInput.trim())
    fd.set('bankRef', bankRef.trim())
    fd.set('note', note.trim())
    if (receiptFile) {
      fd.set('receiptImage', receiptFile)
    }

    startTransition(async () => {
      const res = await recordPaymentAction(fd)
      if (!res.ok) {
        setErrorMessage(res.error)
        return
      }
      setState(res.state)
      setIsRecordFormOpen(false)
      setBankRef('')
      setNote('')
      setReceiptFile(null)
      setAmountInput(
        res.state.summary.remainingVnd > 0 ? String(res.state.summary.remainingVnd) : '',
      )
      setSuccessMessage(res.message)
      router.refresh()
    })
  }

  function handleConfirmCancelPayment(paymentId: number) {
    if (effectiveDocId === null) {
      return
    }
    const trimmed = cancelReason.trim()
    if (!trimmed) {
      setErrorMessage('Vui lòng nhập lý do hủy khoản thu trước khi xác nhận.')
      return
    }
    setErrorMessage(null)
    setSuccessMessage(null)

    startTransition(async () => {
      const res = await cancelPaymentAction({
        paymentId,
        registrationId: effectiveDocId,
        cancelReason: trimmed,
      })
      if (!res.ok) {
        setErrorMessage(res.error)
        return
      }
      setState(res.state)
      setCancellingPaymentId(null)
      setCancelReason('')
      setSuccessMessage(res.message)
      router.refresh()
    })
  }

  async function handleCopyZaloMessage() {
    if (!state?.vietQr) {
      return
    }
    try {
      await navigator.clipboard.writeText(state.vietQr.zaloMessage)
      setCopiedQrText(true)
      window.setTimeout(() => setCopiedQrText(false), 2500)
    } catch {
      setErrorMessage('Không thể sao chép tự động. Vui lòng bôi đen thông tin để sao chép.')
    }
  }

  const headerBadge =
    state.status === 'PAID'
      ? state.summary.isPaidUnderfunded
        ? { label: 'Đã thanh toán (Thiếu hụt)', style: warningBadgeStyle }
        : { label: 'Đã thanh toán đủ', style: successBadgeStyle }
      : state.summary.isSufficientForPaid
        ? { label: 'Đã thu đủ — Chờ xác nhận', style: successBadgeStyle }
        : { label: `Còn thiếu ${formatVnd(state.summary.remainingVnd)}`, style: badgeStyle }

  return (
    <div style={cardStyle} data-testid="registration-payment-panel">
      <div style={headerStyle}>
        <strong style={{ fontSize: '14px' }}>Thanh toán học phí &amp; VietQR</strong>
        <span style={headerBadge.style} data-testid="payment-status-badge">
          {headerBadge.label}
        </span>
      </div>

      {/* Summary metrics */}
      <div style={summaryGridStyle}>
        <div style={metricBoxStyle}>
          <div style={metricLabelStyle}>Học phí phải thu</div>
          <div style={metricValueStyle} data-testid="payment-amount-due">
            {formatVnd(state.summary.amountDueVnd)}
          </div>
        </div>
        <div style={metricBoxStyle}>
          <div style={metricLabelStyle}>Tổng đã thu hợp lệ</div>
          <div style={metricValueStyle} data-testid="payment-total-paid">
            {formatVnd(state.summary.totalPaidVnd)}
          </div>
        </div>
        <div style={metricBoxStyle}>
          <div style={metricLabelStyle}>Còn thiếu</div>
          <div style={metricValueStyle} data-testid="payment-remaining">
            {formatVnd(state.summary.remainingVnd)}
          </div>
        </div>
      </div>

      {/* Prominent underfunded PAID warning */}
      {state.underfundedWarningMessage ? (
        <div
          role="alert"
          data-testid="payment-underfunded-warning"
          style={{
            marginBottom: '14px',
            padding: '10px 12px',
            borderRadius: '6px',
            border: '1px solid var(--theme-error-300)',
            background: 'var(--theme-error-50)',
            color: 'var(--theme-error-700)',
            fontSize: '12px',
            lineHeight: 1.5,
            fontWeight: 600,
          }}
        >
          {state.underfundedWarningMessage}
        </div>
      ) : null}

      {/* Ready for manual confirmation notice (never auto-transitions) */}
      {state.status === 'HELD' && state.summary.isSufficientForPaid ? (
        <div
          role="status"
          data-testid="payment-ready-for-paid"
          style={{
            marginBottom: '14px',
            padding: '10px 12px',
            borderRadius: '6px',
            border: '1px solid var(--theme-success-300)',
            background: 'var(--theme-success-50)',
            color: 'var(--theme-success-700)',
            fontSize: '12px',
            lineHeight: 1.5,
          }}
        >
          Đã thu đủ học phí ({formatVnd(state.summary.totalPaidVnd)} /{' '}
          {formatVnd(state.summary.amountDueVnd)}). Hệ thống không tự chuyển trạng thái — sau khi
          đối soát sao kê ngân hàng, vui lòng bấm <strong>Xác nhận Đã thanh toán</strong> ở hộp{' '}
          <strong>Chuyển trạng thái phiếu</strong> bên phải.
        </div>
      ) : null}

      {/* Feedback banners */}
      {successMessage ? (
        <div
          role="status"
          data-testid="payment-action-success"
          style={{
            marginBottom: '12px',
            padding: '8px 10px',
            borderRadius: '4px',
            border: '1px solid var(--theme-success-300)',
            background: 'var(--theme-success-50)',
            color: 'var(--theme-success-700)',
            fontSize: '12px',
          }}
        >
          {successMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          data-testid="payment-action-error"
          style={{
            marginBottom: '12px',
            padding: '8px 10px',
            borderRadius: '4px',
            border: '1px solid var(--theme-error-300)',
            background: 'var(--theme-error-50)',
            color: 'var(--theme-error-700)',
            fontSize: '12px',
          }}
        >
          {errorMessage}
        </div>
      ) : null}

      {/* VietQR block for HELD registrations with remaining balance > 0 (AC-REG-13) */}
      {state.status === 'HELD' && state.summary.remainingVnd > 0 ? (
        <div
          style={{
            border: '1px solid var(--theme-elevation-150)',
            borderRadius: '6px',
            background: 'var(--theme-elevation-0)',
            padding: '14px',
            marginBottom: '14px',
          }}
          data-testid="vietqr-section"
        >
          {state.vietQr ? (
            <div
              style={{
                display: 'flex',
                gap: '16px',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
              }}
            >
              <div
                style={{
                  border: '1px solid var(--theme-elevation-150)',
                  borderRadius: '6px',
                  padding: '8px',
                  background: 'var(--theme-elevation-0)',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={state.vietQr.dataUrl}
                  alt={`Mã VietQR chuyển khoản cho phiếu ${state.vietQr.transferContent}`}
                  width={180}
                  height={180}
                  style={{ display: 'block' }}
                  data-testid="vietqr-image"
                />
              </div>

              <div style={{ flex: '1 1 240px', fontSize: '13px', lineHeight: 1.6 }}>
                <div style={{ fontWeight: 700, marginBottom: '6px', fontSize: '13px' }}>
                  Mã VietQR chuyển khoản (chuẩn NAPAS — tự sinh nội bộ)
                </div>
                <div>
                  Ngân hàng: <strong>{state.vietQr.bankName}</strong> (BIN {state.vietQr.bankBin})
                </div>
                <div>
                  Số tài khoản:{' '}
                  <strong data-testid="vietqr-account">{state.vietQr.accountNumber}</strong>
                </div>
                <div>
                  Chủ tài khoản: <strong>{state.vietQr.accountName}</strong>
                </div>
                <div>
                  Số tiền còn thiếu:{' '}
                  <strong data-testid="vietqr-amount">{state.vietQr.amountLabel}</strong>
                </div>
                <div>
                  Nội dung chuyển khoản:{' '}
                  <strong data-testid="vietqr-content">{state.vietQr.transferContent}</strong>
                </div>
                <div style={{ marginTop: '10px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    style={buttonBaseStyle}
                    onClick={handleCopyZaloMessage}
                    data-testid="vietqr-copy-btn"
                  >
                    {copiedQrText ? 'Đã sao chép thông tin' : 'Sao chép thông tin chuyển khoản'}
                  </button>
                </div>
              </div>
            </div>
          ) : state.showAdminBankWarning && state.bankWarningMessage ? (
            <div
              role="alert"
              data-testid="vietqr-unconfigured-warning"
              style={{
                padding: '10px 12px',
                borderRadius: '4px',
                border: '1px solid var(--theme-error-300)',
                background: 'var(--theme-error-50)',
                color: 'var(--theme-error-700)',
                fontSize: '12px',
                lineHeight: 1.5,
              }}
            >
              <div>{state.bankWarningMessage}</div>
              <div style={{ marginTop: '6px' }}>
                <Link
                  href="/admin/globals/site-settings"
                  style={{ color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}
                >
                  Đi tới Cài đặt hệ thống → Tài khoản nhận chuyển khoản
                </Link>
              </div>
            </div>
          ) : (
            <div
              data-testid="vietqr-hidden-note"
              style={{ fontSize: '12px', color: 'var(--theme-elevation-650)', lineHeight: 1.5 }}
            >
              Mã VietQR đang tạm ẩn vì Quản trị viên chưa cấu hình tài khoản nhận chuyển khoản trong
              Cài đặt hệ thống.
            </div>
          )}
        </div>
      ) : null}

      {/* Record payment trigger & inline form */}
      {state.canRecordPayment ? (
        <div style={{ marginBottom: '14px' }}>
          {!isRecordFormOpen ? (
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={handleOpenRecordForm}
              disabled={isPending}
              data-testid="payment-record-open-btn"
            >
              + Ghi khoản thu
            </button>
          ) : (
            <div
              data-testid="payment-record-form"
              style={{
                border: '1px solid var(--theme-elevation-200)',
                borderRadius: '6px',
                background: 'var(--theme-elevation-0)',
                padding: '14px',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '13px', marginBottom: '10px' }}>
                Ghi nhận khoản thu mới
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                  gap: '10px',
                  marginBottom: '10px',
                }}
              >
                <div>
                  <label htmlFor="payment-input-amount" style={labelStyle}>
                    Số tiền thực thu (VNĐ) *
                  </label>
                  <input
                    id="payment-input-amount"
                    type="text"
                    inputMode="numeric"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="Ví dụ: 5000000"
                    style={inputStyle}
                    disabled={isPending}
                    data-testid="payment-input-amount"
                  />
                </div>

                <div>
                  <label htmlFor="payment-input-method" style={labelStyle}>
                    Phương thức *
                  </label>
                  <select
                    id="payment-input-method"
                    value={method}
                    onChange={(e) => setMethod(e.target.value as 'bank_transfer' | 'cash')}
                    style={inputStyle}
                    disabled={isPending}
                    data-testid="payment-input-method"
                  >
                    <option value="bank_transfer">Chuyển khoản ngân hàng</option>
                    <option value="cash">Tiền mặt tại cơ sở</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="payment-input-paid-at" style={labelStyle}>
                    Ngày giờ nhận tiền (giờ VN) *
                  </label>
                  <input
                    id="payment-input-paid-at"
                    type="datetime-local"
                    value={paidAtInput}
                    onChange={(e) => setPaidAtInput(e.target.value)}
                    style={inputStyle}
                    disabled={isPending}
                    data-testid="payment-input-paid-at"
                  />
                </div>

                <div>
                  <label htmlFor="payment-input-bank-ref" style={labelStyle}>
                    Mã giao dịch ngân hàng (tùy chọn)
                  </label>
                  <input
                    id="payment-input-bank-ref"
                    type="text"
                    value={bankRef}
                    onChange={(e) => setBankRef(e.target.value)}
                    placeholder="Ví dụ: FT261209001"
                    style={inputStyle}
                    disabled={isPending}
                    data-testid="payment-input-bank-ref"
                  />
                </div>
              </div>

              <div style={{ marginBottom: '10px' }}>
                <label htmlFor="payment-input-receipt" style={labelStyle}>
                  Ảnh chứng từ / Biên lai (JPG, PNG, WebP — tùy chọn)
                </label>
                <input
                  id="payment-input-receipt"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                  style={inputStyle}
                  disabled={isPending}
                  data-testid="payment-input-receipt"
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label htmlFor="payment-input-note" style={labelStyle}>
                  Ghi chú khoản thu (tùy chọn)
                </label>
                <textarea
                  id="payment-input-note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ví dụ: Đặt cọc đợt 1, đóng phần còn lại..."
                  style={inputStyle}
                  disabled={isPending}
                  data-testid="payment-input-note"
                />
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  style={primaryButtonStyle}
                  onClick={handleSubmitPayment}
                  disabled={isPending}
                  data-testid="payment-record-submit-btn"
                >
                  {isPending ? 'Đang lưu khoản thu…' : 'Lưu khoản thu'}
                </button>
                <button
                  type="button"
                  style={buttonBaseStyle}
                  onClick={() => {
                    setIsRecordFormOpen(false)
                    setErrorMessage(null)
                  }}
                  disabled={isPending}
                >
                  Hủy
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Payment history list */}
      <div>
        <div
          style={{
            fontSize: '12px',
            fontWeight: 700,
            color: 'var(--theme-elevation-700)',
            marginBottom: '8px',
          }}
        >
          Lịch sử khoản thu ({state.payments.length})
        </div>

        {state.payments.length === 0 ? (
          <p
            style={{
              margin: 0,
              fontSize: '12px',
              color: 'var(--theme-elevation-650)',
            }}
            data-testid="payment-list-empty"
          >
            Chưa có khoản thu nào được ghi nhận cho phiếu này.
          </p>
        ) : (
          <div
            style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
            data-testid="payment-list"
          >
            {state.payments.map((item) => {
              const isCancelled = item.status === 'cancelled'
              return (
                <div
                  key={item.id}
                  data-testid={`payment-item-${item.id}`}
                  style={{
                    border: '1px solid var(--theme-elevation-150)',
                    borderRadius: '6px',
                    background: 'var(--theme-elevation-0)',
                    padding: '10px 12px',
                    opacity: isCancelled ? 0.72 : 1,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <strong
                        style={{
                          fontSize: '14px',
                          textDecoration: isCancelled ? 'line-through' : 'none',
                        }}
                      >
                        {item.amountLabel}
                      </strong>
                      <span style={isCancelled ? warningBadgeStyle : successBadgeStyle}>
                        {isCancelled ? 'Đã hủy' : 'Hợp lệ'}
                      </span>
                    </div>
                    <span style={{ fontSize: '12px', color: 'var(--theme-elevation-650)' }}>
                      {item.methodLabel} · {item.paidAtLabel}
                    </span>
                  </div>

                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: 'var(--theme-elevation-700)',
                      lineHeight: 1.5,
                    }}
                  >
                    {item.bankRef ? <div>Mã GD: {item.bankRef}</div> : null}
                    {item.recordedByName ? <div>Người ghi nhận: {item.recordedByName}</div> : null}
                    {item.note ? <div>Ghi chú: {item.note}</div> : null}
                    {item.receiptUrl ? (
                      <div>
                        Chứng từ:{' '}
                        <a
                          href={item.receiptUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{ textDecoration: 'underline', color: 'inherit' }}
                        >
                          {item.receiptFilename ?? 'Xem ảnh chứng từ'}
                        </a>
                      </div>
                    ) : null}
                    {isCancelled ? (
                      <div style={{ color: 'var(--theme-error-700)', marginTop: '4px' }}>
                        Lý do hủy: {item.cancelReason ?? 'Không có'}
                        {item.cancelledAtLabel ? ` (${item.cancelledAtLabel})` : ''}
                      </div>
                    ) : null}
                  </div>

                  {state.canCancelPayment && !isCancelled ? (
                    <div style={{ marginTop: '8px' }}>
                      {cancellingPaymentId === item.id ? (
                        <div
                          style={{
                            borderTop: '1px solid var(--theme-elevation-150)',
                            paddingTop: '8px',
                          }}
                          data-testid={`payment-cancel-form-${item.id}`}
                        >
                          <label htmlFor={`payment-cancel-reason-${item.id}`} style={labelStyle}>
                            Lý do hủy khoản thu *
                          </label>
                          <textarea
                            id={`payment-cancel-reason-${item.id}`}
                            rows={2}
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder="Nhập rõ lý do hủy khoản thu (ví dụ: nhập nhầm, ngân hàng hoàn giao dịch)..."
                            style={inputStyle}
                            disabled={isPending}
                            data-testid={`payment-cancel-reason-${item.id}`}
                          />
                          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                            <button
                              type="button"
                              style={dangerButtonStyle}
                              onClick={() => handleConfirmCancelPayment(item.id)}
                              disabled={isPending}
                              data-testid={`payment-cancel-confirm-${item.id}`}
                            >
                              {isPending ? 'Đang hủy…' : 'Xác nhận hủy khoản thu'}
                            </button>
                            <button
                              type="button"
                              style={buttonBaseStyle}
                              onClick={() => {
                                setCancellingPaymentId(null)
                                setCancelReason('')
                                setErrorMessage(null)
                              }}
                              disabled={isPending}
                            >
                              Đóng
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          style={dangerButtonStyle}
                          onClick={() => {
                            setCancellingPaymentId(item.id)
                            setCancelReason('')
                            setErrorMessage(null)
                            setSuccessMessage(null)
                          }}
                          disabled={isPending}
                          data-testid={`payment-cancel-open-${item.id}`}
                        >
                          Hủy khoản thu
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
