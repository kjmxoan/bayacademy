'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import type { RegistrationAssignmentPanelState } from '@/lib/registration-assignment'

import {
  claimRegistrationAction,
  reassignRegistrationAction,
  unassignOwnRegistrationAction,
} from './registration-assignment/actions'

export interface RegistrationAssignmentClientProps {
  initialDocId: number | string | null
  initialState: RegistrationAssignmentPanelState | null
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

const warningBadgeStyle: React.CSSProperties = {
  ...badgeStyle,
  borderColor: 'var(--theme-error-300)',
  background: 'var(--theme-error-50)',
  color: 'var(--theme-error-700)',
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
}

const primaryButtonStyle: React.CSSProperties = {
  ...buttonBaseStyle,
  background: 'var(--theme-elevation-800)',
  color: 'var(--theme-elevation-0)',
  borderColor: 'var(--theme-elevation-800)',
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

export function RegistrationAssignmentClient({
  initialDocId,
  initialState,
}: RegistrationAssignmentClientProps) {
  const router = useRouter()
  const docInfo = useDocumentInfo()
  const effectiveDocId = docInfo?.id ?? initialDocId ?? null

  const [state, setState] = useState<RegistrationAssignmentPanelState | null>(initialState)
  const [activeMode, setActiveMode] = useState<'none' | 'unassign' | 'reassign'>('none')
  const [reason, setReason] = useState('')
  const [targetUserId, setTargetUserId] = useState<string>(() => {
    if (!initialState) {
      return ''
    }
    const firstAlternative = initialState.assignableUsers.find(
      (u) => u.id !== initialState.currentAssigneeId,
    )
    return firstAlternative ? String(firstAlternative.id) : ''
  })
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  if (!state || effectiveDocId === null) {
    return null
  }

  const reassignOptions = state.assignableUsers.filter((u) => u.id !== state.currentAssigneeId)

  function handleClaim() {
    if (effectiveDocId === null) {
      return
    }
    setErrorMessage(null)
    setSuccessMessage(null)
    startTransition(async () => {
      const res = await claimRegistrationAction({ registrationId: effectiveDocId })
      if (!res.ok) {
        setErrorMessage(res.error)
        return
      }
      setState(res.state)
      setActiveMode('none')
      setSuccessMessage(res.message)
      router.refresh()
    })
  }

  function handleOpenUnassign() {
    setActiveMode('unassign')
    setReason('')
    setErrorMessage(null)
    setSuccessMessage(null)
  }

  function handleConfirmUnassign() {
    if (effectiveDocId === null) {
      return
    }
    const trimmed = reason.trim()
    if (!trimmed) {
      setErrorMessage('Vui lòng nhập lý do trả phiếu trước khi xác nhận.')
      return
    }
    setErrorMessage(null)
    setSuccessMessage(null)
    startTransition(async () => {
      const res = await unassignOwnRegistrationAction({
        registrationId: effectiveDocId,
        reason: trimmed,
      })
      if (!res.ok) {
        setErrorMessage(res.error)
        return
      }
      setState(res.state)
      setActiveMode('none')
      setReason('')
      setSuccessMessage(res.message)
      router.refresh()
    })
  }

  function handleOpenReassign() {
    setActiveMode('reassign')
    setReason('')
    setErrorMessage(null)
    setSuccessMessage(null)
    const firstAlt = reassignOptions[0]
    setTargetUserId(firstAlt ? String(firstAlt.id) : '')
  }

  function handleConfirmReassign() {
    if (effectiveDocId === null) {
      return
    }
    if (!targetUserId) {
      setErrorMessage('Vui lòng chọn nhân sự tiếp nhận phiếu.')
      return
    }
    const trimmed = reason.trim()
    if (!trimmed) {
      setErrorMessage('Vui lòng nhập lý do chuyển phiếu trước khi xác nhận.')
      return
    }
    setErrorMessage(null)
    setSuccessMessage(null)
    startTransition(async () => {
      const res = await reassignRegistrationAction({
        registrationId: effectiveDocId,
        targetUserId,
        reason: trimmed,
      })
      if (!res.ok) {
        setErrorMessage(res.error)
        return
      }
      setState(res.state)
      setActiveMode('none')
      setReason('')
      setSuccessMessage(res.message)
      router.refresh()
    })
  }

  return (
    <div style={cardStyle} data-testid="registration-assignment-panel">
      <div style={headerStyle}>
        <strong style={{ fontSize: '13px' }}>Phân công phụ trách</strong>
        <span style={badgeStyle} data-testid="registration-assignee-name">
          {state.currentAssigneeName ?? 'Chưa phân công'}
        </span>
      </div>

      {state.currentAssigneeActive === false ? (
        <div
          data-testid="registration-assignee-inactive-badge"
          style={{
            ...warningBadgeStyle,
            display: 'block',
            borderRadius: '4px',
            marginBottom: '10px',
            padding: '6px 8px',
          }}
        >
          Người phụ trách đã nghỉ / vô hiệu hóa. Quản trị viên cần chuyển phiếu cho nhân sự khác.
        </div>
      ) : null}

      {state.canClaim ? (
        <p
          style={{
            margin: '0 0 10px 0',
            fontSize: '12px',
            lineHeight: 1.45,
            color: 'var(--theme-elevation-650)',
          }}
        >
          Phiếu chưa ai nhận. Bấm <strong>Nhận phiếu</strong> để tự gán phụ trách và mở quyền chỉnh
          sửa thông tin phiếu.
        </p>
      ) : null}

      {successMessage ? (
        <div
          role="status"
          data-testid="registration-assignment-success"
          style={{
            marginBottom: '10px',
            padding: '7px 9px',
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
          data-testid="registration-assignment-error"
          style={{
            marginBottom: '10px',
            padding: '7px 9px',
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

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {state.canClaim ? (
          <button
            type="button"
            style={{ ...primaryButtonStyle, flex: '1 1 auto' }}
            onClick={handleClaim}
            disabled={isPending}
            data-testid="registration-claim-btn"
          >
            {isPending ? 'Đang nhận phiếu…' : 'Nhận phiếu'}
          </button>
        ) : null}

        {state.canSelfUnassign ? (
          <button
            type="button"
            style={buttonBaseStyle}
            onClick={handleOpenUnassign}
            disabled={isPending}
            data-testid="registration-unassign-open-btn"
          >
            Trả phiếu
          </button>
        ) : null}

        {state.canReassign ? (
          <button
            type="button"
            style={buttonBaseStyle}
            onClick={handleOpenReassign}
            disabled={isPending || reassignOptions.length === 0}
            data-testid="registration-reassign-open-btn"
          >
            Chuyển phiếu
          </button>
        ) : null}
      </div>

      {activeMode === 'unassign' ? (
        <div
          style={{
            marginTop: '12px',
            paddingTop: '12px',
            borderTop: '1px solid var(--theme-elevation-150)',
          }}
          data-testid="registration-unassign-form"
        >
          <label htmlFor="registration-unassign-reason-input" style={labelStyle}>
            Lý do trả phiếu *
          </label>
          <textarea
            id="registration-unassign-reason-input"
            rows={2}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value)
              if (errorMessage) {
                setErrorMessage(null)
              }
            }}
            placeholder="Ví dụ: Nghỉ phép / khách cần tư vấn chuyên sâu từ nhân sự khác..."
            style={inputStyle}
            disabled={isPending}
            data-testid="registration-unassign-reason"
          />
          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={handleConfirmUnassign}
              disabled={isPending}
              data-testid="registration-unassign-confirm-btn"
            >
              {isPending ? 'Đang xử lý…' : 'Xác nhận trả phiếu'}
            </button>
            <button
              type="button"
              style={buttonBaseStyle}
              onClick={() => {
                setActiveMode('none')
                setErrorMessage(null)
              }}
              disabled={isPending}
            >
              Hủy
            </button>
          </div>
        </div>
      ) : null}

      {activeMode === 'reassign' ? (
        <div
          style={{
            marginTop: '12px',
            paddingTop: '12px',
            borderTop: '1px solid var(--theme-elevation-150)',
          }}
          data-testid="registration-reassign-form"
        >
          <div style={{ marginBottom: '8px' }}>
            <label htmlFor="registration-reassign-select-input" style={labelStyle}>
              Chuyển cho nhân sự *
            </label>
            <select
              id="registration-reassign-select-input"
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              style={inputStyle}
              disabled={isPending}
              data-testid="registration-reassign-select"
            >
              {reassignOptions.map((opt) => (
                <option key={opt.id} value={String(opt.id)}>
                  {opt.name} {opt.roleLabel ? `(${opt.roleLabel})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: '8px' }}>
            <label htmlFor="registration-reassign-reason-input" style={labelStyle}>
              Lý do chuyển phiếu *
            </label>
            <textarea
              id="registration-reassign-reason-input"
              rows={2}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
                if (errorMessage) {
                  setErrorMessage(null)
                }
              }}
              placeholder="Ví dụ: Cân bằng tải tư vấn / nhân sự cũ nghỉ việc..."
              style={inputStyle}
              disabled={isPending}
              data-testid="registration-reassign-reason"
            />
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={handleConfirmReassign}
              disabled={isPending || !targetUserId}
              data-testid="registration-reassign-confirm-btn"
            >
              {isPending ? 'Đang chuyển…' : 'Xác nhận chuyển phiếu'}
            </button>
            <button
              type="button"
              style={buttonBaseStyle}
              onClick={() => {
                setActiveMode('none')
                setErrorMessage(null)
              }}
              disabled={isPending}
            >
              Hủy
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
