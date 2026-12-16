'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import React, { useEffect, useState, useSyncExternalStore, useTransition } from 'react'

import {
  formatPlacementScheduleWindow,
  type PlacementDrawerCollection,
  type PlacementDrawerItemDto,
  type PlacementDrawerState,
} from '@/domain/placement'

import {
  addPlacementDrawerAction,
  refreshPlacementDrawerAction,
  removePlacementDrawerAction,
  updatePlacementDrawerAction,
} from './placement-drawer/actions'

export interface PlacementDrawerClientProps {
  collectionSlug: PlacementDrawerCollection
  initialDocId: number | string | null
  initialState: PlacementDrawerState | null
  onStateChange?: () => void
}

const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px',
  marginBottom: '10px',
}

const itemCardStyle: React.CSSProperties = {
  border: '1px solid var(--theme-elevation-150)',
  borderRadius: '5px',
  background: 'var(--theme-elevation-0)',
  padding: '10px',
  display: 'flex',
  flexDirection: 'column',
  gap: '8px',
}

const buttonBaseStyle: React.CSSProperties = {
  border: '1px solid var(--theme-elevation-250)',
  borderRadius: '4px',
  background: 'var(--theme-elevation-100)',
  color: 'var(--theme-text)',
  padding: '5px 10px',
  fontSize: '12px',
  fontWeight: 500,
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
  fontWeight: 500,
  color: 'var(--theme-elevation-700)',
  marginBottom: '4px',
}

const emptySubscribe = () => () => {}

function buildOrderDraftMap(items: readonly PlacementDrawerItemDto[]): Record<number, string> {
  const map: Record<number, string> = {}
  for (const item of items) {
    map[item.id] = String(item.order)
  }
  return map
}

export function PlacementDrawerClient({
  collectionSlug,
  initialDocId,
  initialState,
  onStateChange,
}: PlacementDrawerClientProps) {
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  )
  const docInfo = useDocumentInfo()
  const effectiveDocId = docInfo?.id ?? initialDocId ?? null

  const [state, setState] = useState<PlacementDrawerState | null>(initialState)
  const [orderDrafts, setOrderDrafts] = useState<Record<number, string>>(() =>
    buildOrderDraftMap(initialState?.items ?? []),
  )
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [selectedSlotId, setSelectedSlotId] = useState<string>(() =>
    initialState?.availableSlots[0] ? String(initialState.availableSlots[0].id) : '',
  )
  const [newOrder, setNewOrder] = useState<string>('0')
  const [newEnabled, setNewEnabled] = useState<boolean>(true)
  const [newStartAt, setNewStartAt] = useState<string>('')
  const [newEndAt, setNewEndAt] = useState<string>('')
  const [newNote, setNewNote] = useState<string>('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const applyNewState = (nextState: PlacementDrawerState) => {
    setState(nextState)
    setOrderDrafts(buildOrderDraftMap(nextState.items))
    setSelectedSlotId((current) => {
      if (current && nextState.availableSlots.some((s) => String(s.id) === current)) {
        return current
      }
      return nextState.availableSlots[0] ? String(nextState.availableSlots[0].id) : ''
    })
  }

  // Unlock automatically if a newly created document gets saved and receives an ID
  useEffect(() => {
    if (effectiveDocId === null || effectiveDocId === undefined || effectiveDocId === '') {
      return
    }
    if (
      initialDocId !== null &&
      String(effectiveDocId) === String(initialDocId) &&
      state !== null
    ) {
      return
    }
    let cancelled = false
    startTransition(async () => {
      const result = await refreshPlacementDrawerAction({
        collectionSlug,
        docId: effectiveDocId,
      })
      if (cancelled) {
        return
      }
      if (result.ok) {
        applyNewState(result.state)
        setErrorMessage(null)
      } else {
        setErrorMessage(result.error)
      }
    })
    return () => {
      cancelled = true
    }
  }, [collectionSlug, effectiveDocId, initialDocId, state])

  if (effectiveDocId === null || effectiveDocId === undefined || effectiveDocId === '') {
    return (
      <section
        aria-label="Hiển thị ở đâu"
        className="bay-sidebar-card bay-placement-card"
        data-testid="placement-drawer"
      >
        <div style={headerStyle}>
          <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Hiển thị ở đâu</h4>
        </div>
        <p
          data-testid="placement-drawer-unsaved"
          style={{
            margin: 0,
            fontSize: '13px',
            color: 'var(--theme-elevation-650)',
            lineHeight: 1.5,
          }}
        >
          Lưu nội dung trước để chọn vị trí hiển thị
        </p>
      </section>
    )
  }

  const canManage = state?.canManage === true
  const items = state?.items ?? []
  const availableSlots = state?.availableSlots ?? []

  const handleAddPlacement = () => {
    if (!selectedSlotId) {
      setErrorMessage('Vui lòng chọn một vị trí hiển thị.')
      return
    }
    setErrorMessage(null)
    setStatusMessage(null)

    startTransition(async () => {
      const result = await addPlacementDrawerAction({
        collectionSlug,
        docId: effectiveDocId,
        slotId: selectedSlotId,
        order: newOrder,
        enabled: newEnabled,
        startAt: newStartAt || null,
        endAt: newEndAt || null,
        note: newNote || null,
      })
      if (result.ok) {
        applyNewState(result.state)
        setIsAddOpen(false)
        setNewOrder('0')
        setNewEnabled(true)
        setNewStartAt('')
        setNewEndAt('')
        setNewNote('')
        setStatusMessage('Đã thêm nội dung vào vị trí hiển thị.')
        onStateChange?.()
      } else {
        setErrorMessage(result.error)
      }
    })
  }

  const handleToggleEnabled = (item: PlacementDrawerItemDto) => {
    setErrorMessage(null)
    setStatusMessage(null)
    const nextEnabled = !item.enabled

    startTransition(async () => {
      const result = await updatePlacementDrawerAction({
        collectionSlug,
        docId: effectiveDocId,
        placementItemId: item.id,
        enabled: nextEnabled,
      })
      if (result.ok) {
        applyNewState(result.state)
        setStatusMessage(nextEnabled ? 'Đã bật hiển thị mục.' : 'Đã tạm tắt hiển thị mục.')
        onStateChange?.()
      } else {
        setErrorMessage(result.error)
      }
    })
  }

  const handleSaveOrder = (item: PlacementDrawerItemDto) => {
    const rawDraft = orderDrafts[item.id] ?? String(item.order)
    setErrorMessage(null)
    setStatusMessage(null)

    startTransition(async () => {
      const result = await updatePlacementDrawerAction({
        collectionSlug,
        docId: effectiveDocId,
        placementItemId: item.id,
        order: rawDraft,
      })
      if (result.ok) {
        applyNewState(result.state)
        setStatusMessage('Đã cập nhật thứ tự hiển thị.')
        onStateChange?.()
      } else {
        setErrorMessage(result.error)
      }
    })
  }

  const handleRemove = (item: PlacementDrawerItemDto) => {
    setErrorMessage(null)
    setStatusMessage(null)

    startTransition(async () => {
      const result = await removePlacementDrawerAction({
        collectionSlug,
        docId: effectiveDocId,
        placementItemId: item.id,
      })
      if (result.ok) {
        applyNewState(result.state)
        setStatusMessage('Đã gỡ nội dung khỏi vị trí hiển thị.')
        onStateChange?.()
      } else {
        setErrorMessage(result.error)
      }
    })
  }

  return (
    <section
      aria-label="Hiển thị ở đâu"
      className="bay-sidebar-card bay-placement-card"
      data-testid="placement-drawer"
    >
      <div style={headerStyle}>
        <div>
          <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Hiển thị ở đâu</h4>
          <p
            style={{
              margin: '2px 0 0',
              fontSize: '12px',
              color: 'var(--theme-elevation-600)',
            }}
          >
            Gắn trực tiếp vào danh sách Nội dung trong khối
          </p>
        </div>

        {!canManage && (
          <span
            data-testid="placement-drawer-readonly-badge"
            style={{
              fontSize: '11px',
              fontWeight: 600,
              padding: '2px 8px',
              borderRadius: '999px',
              border: '1px solid var(--theme-elevation-200)',
              background: 'var(--theme-elevation-100)',
              color: 'var(--theme-elevation-700)',
              whiteSpace: 'nowrap',
            }}
          >
            Chỉ xem
          </span>
        )}
      </div>

      {!canManage && (
        <p
          data-testid="placement-drawer-readonly-notice"
          style={{
            margin: '0 0 10px',
            fontSize: '12px',
            color: 'var(--theme-elevation-650)',
            lineHeight: 1.5,
          }}
        >
          Tài khoản của bạn chỉ có quyền xem vị trí hiển thị, không thể thêm hoặc chỉnh sửa.
        </p>
      )}

      {errorMessage && (
        <div
          data-testid="placement-drawer-error"
          role="alert"
          style={{
            marginBottom: '10px',
            padding: '8px 10px',
            borderRadius: '4px',
            border: '1px solid var(--theme-error-300)',
            background: 'var(--theme-error-100)',
            color: 'var(--theme-error-700)',
            fontSize: '12px',
          }}
        >
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div
          data-testid="placement-drawer-status"
          role="status"
          style={{
            marginBottom: '10px',
            padding: '8px 10px',
            borderRadius: '4px',
            border: '1px solid var(--theme-success-300)',
            background: 'var(--theme-success-100)',
            color: 'var(--theme-success-700)',
            fontSize: '12px',
          }}
        >
          {statusMessage}
        </div>
      )}

      {items.length === 0 ? (
        <p
          data-testid="placement-drawer-empty"
          style={{
            margin: '0 0 10px',
            fontSize: '13px',
            color: 'var(--theme-elevation-600)',
          }}
        >
          Nội dung này chưa được ghim thủ công vào vị trí hiển thị nào.
        </p>
      ) : (
        <div
          data-testid="placement-drawer-list"
          style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}
        >
          {items.map((item) => {
            const scheduleText = formatPlacementScheduleWindow(item.startAt, item.endAt)
            const draftOrder = orderDrafts[item.id] ?? String(item.order)
            const orderChanged = draftOrder.trim() !== String(item.order)

            return (
              <div
                key={item.id}
                data-item-enabled={String(item.enabled)}
                data-slot-key={item.slotKey}
                data-testid="placement-drawer-item"
                style={itemCardStyle}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, wordBreak: 'break-word' }}>
                      {item.slotLabel}
                    </div>
                    <div
                      style={{
                        fontSize: '11px',
                        color: 'var(--theme-elevation-550)',
                        fontFamily: 'monospace',
                      }}
                    >
                      {item.slotKey}
                    </div>
                  </div>

                  <span
                    data-testid="placement-item-status-badge"
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      padding: '2px 7px',
                      borderRadius: '999px',
                      whiteSpace: 'nowrap',
                      background: item.enabled
                        ? 'var(--theme-success-100)'
                        : 'var(--theme-elevation-150)',
                      color: item.enabled
                        ? 'var(--theme-success-700)'
                        : 'var(--theme-elevation-700)',
                    }}
                  >
                    {item.enabled ? 'Đang bật' : 'Đang tắt'}
                  </span>
                </div>

                {!item.slotEnabled && (
                  <div
                    style={{
                      fontSize: '11px',
                      color: 'var(--theme-warning-700)',
                      background: 'var(--theme-warning-100)',
                      padding: '4px 6px',
                      borderRadius: '4px',
                    }}
                  >
                    Lưu ý: Vị trí hiển thị này hiện đang bị tắt toàn khối.
                  </div>
                )}

                {scheduleText && (
                  <div
                    data-testid="placement-item-schedule"
                    style={{ fontSize: '12px', color: 'var(--theme-elevation-700)' }}
                  >
                    Thời gian: <strong>{scheduleText}</strong>
                  </div>
                )}

                {canManage ? (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '6px',
                      paddingTop: '4px',
                      borderTop: '1px solid var(--theme-elevation-100)',
                    }}
                  >
                    <label
                      htmlFor={`placement-order-${item.id}`}
                      style={{ fontSize: '12px', color: 'var(--theme-elevation-650)' }}
                    >
                      Thứ tự:
                    </label>
                    <input
                      data-testid="placement-item-order-input"
                      disabled={isPending || !isHydrated}
                      id={`placement-order-${item.id}`}
                      onChange={(event) => {
                        const value = event.target.value
                        setOrderDrafts((prev) => ({ ...prev, [item.id]: value }))
                      }}
                      step={1}
                      style={{ ...inputStyle, width: '68px', padding: '4px 6px' }}
                      type="number"
                      value={draftOrder}
                    />
                    {orderChanged && (
                      <button
                        data-testid="placement-item-save-order"
                        disabled={isPending || !isHydrated}
                        onClick={() => handleSaveOrder(item)}
                        style={primaryButtonStyle}
                        type="button"
                      >
                        Lưu thứ tự
                      </button>
                    )}
                    <button
                      data-testid="placement-item-toggle"
                      disabled={isPending || !isHydrated}
                      onClick={() => handleToggleEnabled(item)}
                      style={buttonBaseStyle}
                      type="button"
                    >
                      {item.enabled ? 'Tắt' : 'Bật'}
                    </button>
                    <button
                      data-testid="placement-item-remove"
                      disabled={isPending || !isHydrated}
                      onClick={() => handleRemove(item)}
                      style={dangerButtonStyle}
                      type="button"
                    >
                      Gỡ
                    </button>
                  </div>
                ) : (
                  <div style={{ fontSize: '12px', color: 'var(--theme-elevation-700)' }}>
                    Thứ tự ưu tiên: <strong>{item.order}</strong>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {canManage && !isAddOpen && (
        <button
          className="bay-btn-navy bay-btn-sm bay-placement-add-btn"
          data-testid="placement-drawer-add-open"
          disabled={isPending || !isHydrated || availableSlots.length === 0}
          onClick={() => {
            setErrorMessage(null)
            setStatusMessage(null)
            setIsAddOpen(true)
          }}
          type="button"
        >
          {availableSlots.length === 0 ? 'Không có vị trí phù hợp' : '+ Thêm vào vị trí hiển thị'}
        </button>
      )}

      {canManage && isAddOpen && (
        <div
          data-testid="placement-drawer-add-panel"
          style={{
            border: '1px solid var(--theme-elevation-200)',
            borderRadius: '5px',
            background: 'var(--theme-elevation-0)',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ fontSize: '13px', fontWeight: 600 }}>Thêm vào vị trí hiển thị mới</div>

          <div>
            <label htmlFor="placement-drawer-slot" style={labelStyle}>
              Vị trí hiển thị (Slot)
            </label>
            <select
              data-testid="placement-drawer-slot-select"
              disabled={isPending}
              id="placement-drawer-slot"
              onChange={(event) => setSelectedSlotId(event.target.value)}
              style={inputStyle}
              value={selectedSlotId}
            >
              {availableSlots.map((slot) => (
                <option key={slot.id} value={String(slot.id)}>
                  {slot.label} ({slot.key})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="placement-drawer-order" style={labelStyle}>
              Thứ tự ưu tiên (số nhỏ đứng trước)
            </label>
            <input
              data-testid="placement-drawer-order-input"
              disabled={isPending}
              id="placement-drawer-order"
              onChange={(event) => setNewOrder(event.target.value)}
              step={1}
              style={inputStyle}
              type="number"
              value={newOrder}
            />
          </div>

          <label
            htmlFor="placement-drawer-enabled"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            <input
              checked={newEnabled}
              data-testid="placement-drawer-enabled-checkbox"
              disabled={isPending}
              id="placement-drawer-enabled"
              onChange={(event) => setNewEnabled(event.target.checked)}
              type="checkbox"
            />
            Bật hiển thị ngay
          </label>

          <div>
            <label htmlFor="placement-drawer-start" style={labelStyle}>
              Bắt đầu hiển thị (giờ VN, tùy chọn)
            </label>
            <input
              data-testid="placement-drawer-start-input"
              disabled={isPending}
              id="placement-drawer-start"
              onChange={(event) => setNewStartAt(event.target.value)}
              style={inputStyle}
              type="datetime-local"
              value={newStartAt}
            />
          </div>

          <div>
            <label htmlFor="placement-drawer-end" style={labelStyle}>
              Kết thúc hiển thị (giờ VN, tùy chọn)
            </label>
            <input
              data-testid="placement-drawer-end-input"
              disabled={isPending}
              id="placement-drawer-end"
              onChange={(event) => setNewEndAt(event.target.value)}
              style={inputStyle}
              type="datetime-local"
              value={newEndAt}
            />
          </div>

          <div>
            <label htmlFor="placement-drawer-note" style={labelStyle}>
              Ghi chú nội bộ (tùy chọn)
            </label>
            <input
              data-testid="placement-drawer-note-input"
              disabled={isPending}
              id="placement-drawer-note"
              onChange={(event) => setNewNote(event.target.value)}
              placeholder="Ví dụ: Chiến dịch tháng 12"
              style={inputStyle}
              type="text"
              value={newNote}
            />
          </div>

          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
            <button
              data-testid="placement-drawer-add-cancel"
              disabled={isPending}
              onClick={() => {
                setIsAddOpen(false)
                setErrorMessage(null)
              }}
              style={buttonBaseStyle}
              type="button"
            >
              Hủy
            </button>
            <button
              data-testid="placement-drawer-add-submit"
              disabled={isPending}
              onClick={handleAddPlacement}
              style={primaryButtonStyle}
              type="button"
            >
              {isPending ? 'Đang lưu...' : 'Thêm vào vị trí'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
