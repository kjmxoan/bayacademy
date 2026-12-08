'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import type {
  RegistrationTransitionPanelOption,
  RegistrationTransitionPanelState,
} from '@/lib/registration-transition'

import {
  refreshRegistrationTransitionAction,
  transitionRegistrationAction,
} from './registration-transition/actions'

export interface RegistrationTransitionClientProps {
  initialDocId: number | string | null
  initialState: RegistrationTransitionPanelState | null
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

const buttonBaseStyle: React.CSSProperties = {
  border: '1px solid var(--theme-elevation-250)',
  borderRadius: '4px',
  background: 'var(--theme-elevation-100)',
  color: 'var(--theme-text)',
  padding: '6px 10px',
  fontSize: '12px',
  fontWeight: 600,
  cursor: 'pointer',
  lineHeight: 1.4,
  textAlign: 'left',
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
  borderColor: 'var(--theme-error-250)',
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

function getToneButtonStyle(tone: RegistrationTransitionPanelOption['buttonTone']) {
  switch (tone) {
    case 'primary':
      return primaryButtonStyle
    case 'danger':
      return dangerButtonStyle
    case 'secondary':
      return buttonBaseStyle
  }
}

export function RegistrationTransitionClient({
  initialDocId,
  initialState,
}: RegistrationTransitionClientProps) {
  const router = useRouter()
  const docInfo = useDocumentInfo()
  const effectiveDocId = docInfo?.id ?? initialDocId ?? null

  const [state, setState] = useState<RegistrationTransitionPanelState | null>(initialState)
  const [selectedOption, setSelectedOption] = useState<RegistrationTransitionPanelOption | null>(
    null,
  )
  const [reason, setReason] = useState('')
  const [preferredLocationId, setPreferredLocationId] = useState<string>(() =>
    initialState?.availableLocations[0] ? String(initialState.availableLocations[0].id) : '',
  )
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function handleSelectOption(option: RegistrationTransitionPanelOption) {
    setSelectedOption(option)
    setReason('')
    setErrorMessage(null)
    setSuccessMessage(null)
    if (option.requiresPreferredLocation && state?.availableLocations[0] && !preferredLocationId) {
      setPreferredLocationId(String(state.availableLocations[0].id))
    }
  }

  function handleCancelSelection() {
    setSelectedOption(null)
    setReason('')
    setErrorMessage(null)
  }

  function handleRefresh() {
    if (!effectiveDocId) {
      return
    }
    setErrorMessage(null)
    startTransition(async () => {
      const res = await refreshRegistrationTransitionAction({ registrationId: effectiveDocId })
      if (res.ok) {
        setState(res.state)
      } else {
        setErrorMessage(res.error)
      }
    })
  }

  function handleConfirmTransition() {
    if (!effectiveDocId || !selectedOption || isPending) {
      return
    }

    const trimmedReason = reason.trim()
    if (selectedOption.requiresReason && trimmedReason.length === 0) {
      setErrorMessage('Vui lòng nhập lý do hoặc ghi chú trước khi chuyển trạng thái.')
      return
    }

    if (selectedOption.requiresPreferredLocation && !preferredLocationId) {
      setErrorMessage('Vui lòng chọn địa điểm học mong muốn trước khi chuyển sang Chờ lớp.')
      return
    }

    setErrorMessage(null)
    setSuccessMessage(null)

    startTransition(async () => {
      const res = await transitionRegistrationAction({
        registrationId: effectiveDocId,
        to: selectedOption.to,
        reason: trimmedReason || undefined,
        preferredLocationId: selectedOption.requiresPreferredLocation
          ? preferredLocationId
          : undefined,
      })

      if (res.ok) {
        setState(res.state)
        setSelectedOption(null)
        setReason('')
        setSuccessMessage(res.message)
        router.refresh()
      } else {
        setErrorMessage(res.error)
      }
    })
  }

  if (!effectiveDocId) {
    return (
      <div style={cardStyle} data-testid="registration-transition-panel">
        <div style={headerStyle}>
          <strong style={{ fontSize: '13px', color: 'var(--theme-text)' }}>
            Chuyển trạng thái
          </strong>
        </div>
        <p style={{ margin: 0, fontSize: '12px', color: 'var(--theme-elevation-600)' }}>
          Lưu phiếu đăng ký trước để thực hiện chuyển trạng thái.
        </p>
      </div>
    )
  }

  if (!state) {
    return (
      <div style={cardStyle} data-testid="registration-transition-panel">
        <div style={headerStyle}>
          <strong style={{ fontSize: '13px', color: 'var(--theme-text)' }}>
            Chuyển trạng thái
          </strong>
          <button
            type="button"
            disabled={isPending}
            onClick={handleRefresh}
            style={buttonBaseStyle}
          >
            Tải trạng thái
          </button>
        </div>
        <p style={{ margin: 0, fontSize: '12px', color: 'var(--theme-elevation-600)' }}>
          Không thể tải trạng thái chuyển hoặc bạn không có quyền xử lý phiếu này.
        </p>
        {errorMessage ? (
          <p
            role="alert"
            style={{ margin: '8px 0 0', fontSize: '12px', color: 'var(--theme-error-500)' }}
          >
            {errorMessage}
          </p>
        ) : null}
      </div>
    )
  }

  const isTerminal = state.currentStatus === 'COMPLETED' || state.currentStatus === 'CANCELLED'

  return (
    <div style={cardStyle} data-testid="registration-transition-panel">
      <div style={headerStyle}>
        <strong style={{ fontSize: '13px', color: 'var(--theme-text)' }}>Chuyển trạng thái</strong>
        <span style={badgeStyle} data-testid="registration-current-status">
          {state.currentStatusLabel}
        </span>
      </div>

      {successMessage ? (
        <div
          role="status"
          data-testid="registration-transition-success"
          style={{
            marginBottom: '10px',
            padding: '8px 10px',
            borderRadius: '4px',
            border: '1px solid var(--theme-success-250)',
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
          data-testid="registration-transition-error"
          style={{
            marginBottom: '10px',
            padding: '8px 10px',
            borderRadius: '4px',
            border: '1px solid var(--theme-error-250)',
            background: 'var(--theme-error-50)',
            color: 'var(--theme-error-600)',
            fontSize: '12px',
          }}
        >
          {errorMessage}
        </div>
      ) : null}

      {!state.canAct ? (
        <p style={{ margin: 0, fontSize: '12px', color: 'var(--theme-elevation-600)' }}>
          Bạn chỉ có quyền xem phiếu này.
        </p>
      ) : state.transitions.length === 0 ? (
        <p
          data-testid="registration-transition-empty"
          style={{ margin: 0, fontSize: '12px', color: 'var(--theme-elevation-600)' }}
        >
          {isTerminal
            ? 'Phiếu đã ở trạng thái kết thúc, không thể chuyển tiếp.'
            : 'Hiện không có thao tác chuyển trạng thái khả dụng cho vai trò của bạn ở trạng thái này.'}
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {state.transitions.map((option) => (
              <button
                key={option.to}
                type="button"
                disabled={isPending}
                data-testid={`transition-btn-${option.to}`}
                onClick={() => handleSelectOption(option)}
                style={{
                  ...getToneButtonStyle(option.buttonTone),
                  opacity: isPending ? 0.6 : 1,
                }}
              >
                {option.buttonLabel}
              </button>
            ))}
          </div>

          {selectedOption ? (
            <div
              data-testid="transition-confirm-panel"
              style={{
                marginTop: '6px',
                padding: '10px',
                borderRadius: '5px',
                border: '1px solid var(--theme-elevation-200)',
                background: 'var(--theme-elevation-0)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--theme-text)' }}>
                Xác nhận: {selectedOption.buttonLabel}
              </div>
              <p style={{ margin: 0, fontSize: '11px', color: 'var(--theme-elevation-600)' }}>
                {selectedOption.conditionHint}
              </p>

              {selectedOption.requiresPreferredLocation ? (
                <div>
                  <label htmlFor="transition-preferred-location" style={labelStyle}>
                    Địa điểm học mong muốn *
                  </label>
                  <select
                    id="transition-preferred-location"
                    value={preferredLocationId}
                    onChange={(event) => setPreferredLocationId(event.target.value)}
                    disabled={isPending}
                    style={inputStyle}
                  >
                    <option value="">-- Chọn địa điểm --</option>
                    {state.availableLocations.map((loc) => (
                      <option key={loc.id} value={String(loc.id)}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div>
                <label htmlFor="transition-reason-input" style={labelStyle}>
                  {selectedOption.requiresReason
                    ? 'Lý do / Ghi chú (bắt buộc) *'
                    : 'Ghi chú (tùy chọn)'}
                </label>
                <textarea
                  id="transition-reason-input"
                  rows={3}
                  maxLength={1000}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  disabled={isPending}
                  placeholder={selectedOption.reasonPlaceholder}
                  style={{ ...inputStyle, resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleCancelSelection}
                  style={buttonBaseStyle}
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  data-testid="transition-confirm-submit"
                  onClick={handleConfirmTransition}
                  style={
                    selectedOption.buttonTone === 'danger' ? dangerButtonStyle : primaryButtonStyle
                  }
                >
                  {isPending ? 'Đang xử lý...' : 'Xác nhận chuyển'}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
