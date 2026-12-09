'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import { formatVnd } from '@/lib/money'
import type {
  RegistrationHoldableClassOption,
  RegistrationTransitionPanelOption,
  RegistrationTransitionPanelState,
} from '@/lib/registration-transition'

import {
  refreshRegistrationTransitionAction,
  switchRegistrationClassAction,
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

function formatHoldableClassOptionLabel(cls: RegistrationHoldableClassOption): string {
  return `${cls.name} — KG ${cls.startDateLabel} · Còn ${cls.seatsLeft}/${cls.capacity} chỗ · ${cls.priceLabel}`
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
  const [isSwitchClassOpen, setIsSwitchClassOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [preferredLocationId, setPreferredLocationId] = useState<string>(() =>
    initialState?.availableLocations[0] ? String(initialState.availableLocations[0].id) : '',
  )
  const [selectedClassId, setSelectedClassId] = useState<string>(() => {
    if (!initialState) {
      return ''
    }
    if (
      initialState.currentClassId &&
      initialState.holdableClasses.some((c) => c.id === initialState.currentClassId)
    ) {
      return String(initialState.currentClassId)
    }
    return initialState.holdableClasses[0] ? String(initialState.holdableClasses[0].id) : ''
  })
  const [switchTargetClassId, setSwitchTargetClassId] = useState<string>('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function handleSelectOption(option: RegistrationTransitionPanelOption) {
    setSelectedOption(option)
    setIsSwitchClassOpen(false)
    setReason('')
    setErrorMessage(null)
    setSuccessMessage(null)
    if (option.requiresPreferredLocation && state?.availableLocations[0] && !preferredLocationId) {
      setPreferredLocationId(String(state.availableLocations[0].id))
    }
    if (option.requiresClass && state) {
      const preferred =
        state.currentClassId && state.holdableClasses.some((c) => c.id === state.currentClassId)
          ? String(state.currentClassId)
          : state.holdableClasses[0]
            ? String(state.holdableClasses[0].id)
            : ''
      setSelectedClassId(preferred)
    }
  }

  function handleOpenSwitchClass() {
    if (!state) {
      return
    }
    setSelectedOption(null)
    setIsSwitchClassOpen(true)
    setReason('')
    setErrorMessage(null)
    setSuccessMessage(null)
    const alternatives = state.holdableClasses.filter((c) => c.id !== state.currentClassId)
    setSwitchTargetClassId(alternatives[0] ? String(alternatives[0].id) : '')
  }

  function handleCancelSelection() {
    setSelectedOption(null)
    setIsSwitchClassOpen(false)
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

    if (selectedOption.requiresClass && !selectedClassId) {
      setErrorMessage('Vui lòng chọn lớp học còn chỗ để giữ chỗ.')
      return
    }

    setErrorMessage(null)
    setSuccessMessage(null)

    startTransition(async () => {
      const res = await transitionRegistrationAction({
        registrationId: effectiveDocId,
        to: selectedOption.to,
        classId: selectedOption.requiresClass ? selectedClassId : undefined,
        reason: trimmedReason || undefined,
        preferredLocationId: selectedOption.requiresPreferredLocation
          ? preferredLocationId
          : undefined,
      })

      if (res.ok) {
        setState(res.state)
        setSelectedOption(null)
        setIsSwitchClassOpen(false)
        setReason('')
        setSuccessMessage(res.message)
        router.refresh()
      } else {
        setErrorMessage(res.error)
      }
    })
  }

  function handleConfirmSwitchClass() {
    if (!effectiveDocId || !isSwitchClassOpen || isPending) {
      return
    }

    if (!switchTargetClassId) {
      setErrorMessage('Vui lòng chọn lớp học đích còn chỗ để đổi lớp.')
      return
    }

    setErrorMessage(null)
    setSuccessMessage(null)

    startTransition(async () => {
      const res = await switchRegistrationClassAction({
        registrationId: effectiveDocId,
        targetClassId: switchTargetClassId,
        reason: reason.trim() || undefined,
      })

      if (res.ok) {
        setState(res.state)
        setIsSwitchClassOpen(false)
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
  const switchableClasses = state.holdableClasses.filter((cls) => cls.id !== state.currentClassId)
  const hasAnyAction = state.transitions.length > 0 || state.canSwitchClass

  return (
    <div style={cardStyle} data-testid="registration-transition-panel">
      <div style={headerStyle}>
        <strong style={{ fontSize: '13px', color: 'var(--theme-text)' }}>Chuyển trạng thái</strong>
        <span style={badgeStyle} data-testid="registration-current-status">
          {state.currentStatusLabel}
        </span>
      </div>

      {state.currentStatus === 'HELD' && state.currentClassName ? (
        <p
          data-testid="registration-held-class-info"
          style={{ margin: '0 0 10px', fontSize: '12px', color: 'var(--theme-elevation-700)' }}
        >
          Đang giữ chỗ: <strong>{state.currentClassName}</strong>
        </p>
      ) : null}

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
        <p
          data-testid={
            state.needsClaim
              ? 'registration-transition-must-claim'
              : 'registration-transition-readonly'
          }
          style={{ margin: 0, fontSize: '12px', color: 'var(--theme-elevation-600)' }}
        >
          {state.needsClaim
            ? 'Hãy bấm Nhận phiếu trước khi xử lý.'
            : 'Bạn chỉ có quyền xem phiếu này.'}
        </p>
      ) : !hasAnyAction ? (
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
            {state.canSwitchClass ? (
              <button
                type="button"
                disabled={isPending}
                data-testid="transition-btn-switch-class"
                onClick={handleOpenSwitchClass}
                style={{
                  ...primaryButtonStyle,
                  opacity: isPending ? 0.6 : 1,
                }}
              >
                Đổi lớp
              </button>
            ) : null}

            {state.transitions.map((option) => {
              const shortfallVnd =
                option.to === 'PAID' &&
                state.paymentSummary &&
                state.paymentSummary.remainingVnd > 0
                  ? state.paymentSummary.remainingVnd
                  : 0
              const isPaidDisabledByShortfall = shortfallVnd > 0
              const buttonDisabled = isPending || isPaidDisabledByShortfall

              return (
                <div
                  key={option.to}
                  style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}
                >
                  <button
                    type="button"
                    disabled={buttonDisabled}
                    data-testid={`transition-btn-${option.to}`}
                    onClick={() => handleSelectOption(option)}
                    style={{
                      ...getToneButtonStyle(option.buttonTone),
                      opacity: buttonDisabled ? 0.5 : 1,
                      cursor: buttonDisabled ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {option.buttonLabel}
                  </button>
                  {isPaidDisabledByShortfall ? (
                    <span
                      data-testid="transition-paid-shortfall-hint"
                      style={{
                        fontSize: '12px',
                        color: 'var(--theme-elevation-650)',
                        lineHeight: 1.4,
                      }}
                    >
                      Còn thiếu {formatVnd(shortfallVnd)} — hãy ghi đủ khoản thu trước khi xác nhận
                      Đã thanh toán.
                    </span>
                  ) : null}
                </div>
              )
            })}
          </div>

          {isSwitchClassOpen ? (
            <div
              data-testid="switch-class-panel"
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
                Đổi lớp giữ chỗ (BR-REG-06)
              </div>
              <p style={{ margin: 0, fontSize: '11px', color: 'var(--theme-elevation-600)' }}>
                Trả chỗ lớp cũ và giữ chỗ lớp mới trong cùng giao dịch, tự cập nhật học phí phải thu
                theo lớp mới.
              </p>

              {switchableClasses.length === 0 ? (
                <p
                  data-testid="switch-class-empty"
                  style={{ margin: 0, fontSize: '12px', color: 'var(--theme-error-500)' }}
                >
                  Hiện không còn lớp khác thuộc khóa này còn chỗ trống để đổi.
                </p>
              ) : (
                <div>
                  <label htmlFor="switch-class-select" style={labelStyle}>
                    Chọn lớp đích còn chỗ *
                  </label>
                  <select
                    id="switch-class-select"
                    data-testid="switch-class-select"
                    value={switchTargetClassId}
                    onChange={(event) => setSwitchTargetClassId(event.target.value)}
                    disabled={isPending}
                    style={inputStyle}
                  >
                    <option value="">-- Chọn lớp đích --</option>
                    {switchableClasses.map((cls) => (
                      <option key={cls.id} value={String(cls.id)}>
                        {formatHoldableClassOptionLabel(cls)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="switch-class-reason" style={labelStyle}>
                  Ghi chú đổi lớp (tùy chọn)
                </label>
                <textarea
                  id="switch-class-reason"
                  rows={2}
                  maxLength={1000}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  disabled={isPending}
                  placeholder="Ví dụ: Học viên bận công tác, xin chuyển sang đợt kế tiếp..."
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
                  disabled={isPending || switchableClasses.length === 0 || !switchTargetClassId}
                  data-testid="switch-class-submit"
                  onClick={handleConfirmSwitchClass}
                  style={{
                    ...primaryButtonStyle,
                    opacity:
                      isPending || switchableClasses.length === 0 || !switchTargetClassId ? 0.6 : 1,
                  }}
                >
                  {isPending ? 'Đang xử lý...' : 'Xác nhận đổi lớp'}
                </button>
              </div>
            </div>
          ) : null}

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

              {selectedOption.requiresClass ? (
                state.holdableClasses.length === 0 ? (
                  <p
                    data-testid="transition-hold-classes-empty"
                    style={{ margin: 0, fontSize: '12px', color: 'var(--theme-error-500)' }}
                  >
                    Khóa học hiện chưa có lớp nào mở đăng ký còn chỗ trống. Bạn có thể chuyển phiếu
                    sang Đang chờ lớp.
                  </p>
                ) : (
                  <div>
                    <label htmlFor="transition-class-select" style={labelStyle}>
                      Chọn lớp còn chỗ của khóa *
                    </label>
                    <select
                      id="transition-class-select"
                      data-testid="transition-class-select"
                      value={selectedClassId}
                      onChange={(event) => setSelectedClassId(event.target.value)}
                      disabled={isPending}
                      style={inputStyle}
                    >
                      <option value="">-- Chọn lớp học --</option>
                      {state.holdableClasses.map((cls) => (
                        <option key={cls.id} value={String(cls.id)}>
                          {formatHoldableClassOptionLabel(cls)}
                        </option>
                      ))}
                    </select>
                  </div>
                )
              ) : null}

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
                  disabled={
                    isPending ||
                    (selectedOption.requiresClass &&
                      (state.holdableClasses.length === 0 || !selectedClassId))
                  }
                  data-testid="transition-confirm-submit"
                  onClick={handleConfirmTransition}
                  style={{
                    ...(selectedOption.buttonTone === 'danger'
                      ? dangerButtonStyle
                      : primaryButtonStyle),
                    opacity:
                      isPending ||
                      (selectedOption.requiresClass &&
                        (state.holdableClasses.length === 0 || !selectedClassId))
                        ? 0.6
                        : 1,
                  }}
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
