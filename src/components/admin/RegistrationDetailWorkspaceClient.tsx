'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useMemo, useState, useTransition } from 'react'

import type {
  RegistrationDetailWorkspaceData,
  RegistrationLinkedStudentSummary,
  RegistrationTimelineItem,
} from '@/lib/registration-workspace'

import { RegistrationAssignmentClient } from './RegistrationAssignmentClient'
import { RegistrationPaymentClient } from './RegistrationPaymentClient'
import { RegistrationTransitionClient } from './RegistrationTransitionClient'
import {
  addQuickActivityNoteAction,
  updateRegistrationCertificateAction,
  updateRegistrationFollowUpAction,
  updateRegistrationStudentAction,
} from './registration-workspace/actions'

export interface RegistrationDetailWorkspaceClientProps {
  data: RegistrationDetailWorkspaceData
  defaultPaidAtVn: string
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to legacy textarea copy
  }

  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(textarea)
    return ok
  } catch {
    return false
  }
}

export function RegistrationDetailWorkspaceClient({
  data,
  defaultPaidAtVn,
}: RegistrationDetailWorkspaceClientProps) {
  const router = useRouter()

  const [copiedCode, setCopiedCode] = useState(false)
  const [copiedZalo, setCopiedZalo] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)

  const [noteKind, setNoteKind] = useState<'note' | 'call'>('note')
  const [noteText, setNoteText] = useState('')
  const [localNotes, setLocalNotes] = useState<RegistrationTimelineItem[]>([])
  const [noteError, setNoteError] = useState<string | null>(null)
  const [noteSuccess, setNoteSuccess] = useState<string | null>(null)
  const [isNotePending, startNoteTransition] = useTransition()

  const [followUpInput, setFollowUpInput] = useState<string>(data.nextFollowUpAtInput ?? '')
  const [followUpLabel, setFollowUpLabel] = useState<string | null>(data.nextFollowUpAtLabel)
  const [followUpError, setFollowUpError] = useState<string | null>(null)
  const [followUpSuccess, setFollowUpSuccess] = useState<string | null>(null)
  const [isFollowUpPending, startFollowUpTransition] = useTransition()

  const [certInput, setCertInput] = useState<string>(data.certificateNumber ?? '')
  const [certLabel, setCertLabel] = useState<string | null>(data.certificateNumber)
  const [certError, setCertError] = useState<string | null>(null)
  const [certSuccess, setCertSuccess] = useState<string | null>(null)
  const [isCertPending, startCertTransition] = useTransition()

  const [linkedStudent, setLinkedStudent] = useState<RegistrationLinkedStudentSummary | null>(
    data.linkedStudent,
  )
  const [studentSelectValue, setStudentSelectValue] = useState<string>(
    data.linkedStudent ? String(data.linkedStudent.id) : '',
  )
  const [studentError, setStudentError] = useState<string | null>(null)
  const [studentSuccess, setStudentSuccess] = useState<string | null>(null)
  const [isStudentPending, startStudentTransition] = useTransition()

  // Merge newly appended local notes with server timeline (deduplicated by ID, newest on top)
  const timeline = useMemo(() => {
    const seen = new Set<number>()
    const merged: RegistrationTimelineItem[] = []
    for (const item of [...localNotes, ...data.timeline]) {
      if (seen.has(item.id)) {
        continue
      }
      seen.add(item.id)
      merged.push(item)
    }
    return merged
  }, [localNotes, data.timeline])

  // Targeted keys for sibling panels so router.refresh() syncs cross-panel changes cleanly
  // without wiping out the initiating panel's own success feedback!
  const assignmentKey = data.assignmentState
    ? `${data.id}:${data.status}:${String(data.assignmentState.canClaim)}`
    : `${data.id}:assign`

  const transitionKey = data.transitionState
    ? [
        String(data.id),
        data.transitionState.currentStatus,
        String(data.transitionState.canAct),
        String(data.transitionState.currentClassId ?? ''),
        String(data.transitionState.paymentSummary?.remainingVnd ?? ''),
      ].join(':')
    : `${data.id}:transition`

  const paymentKey = data.paymentState
    ? [
        String(data.id),
        data.paymentState.status,
        String(data.paymentState.summary.amountDueVnd),
        String(data.paymentState.canRecordPayment),
        String(data.paymentState.bankConfigured),
      ].join(':')
    : `${data.id}:payment`

  async function handleCopyCode() {
    setCopyError(null)
    const ok = await copyTextToClipboard(data.code)
    if (!ok) {
      setCopyError('Không thể tự sao chép mã phiếu. Vui lòng bôi đen để sao chép.')
      return
    }
    setCopiedCode(true)
    window.setTimeout(() => setCopiedCode(false), 2500)
  }

  async function handleCopyZaloMessage() {
    setCopyError(null)
    const ok = await copyTextToClipboard(data.zaloMessage)
    if (!ok) {
      setCopyError('Không thể tự sao chép nội dung Zalo. Vui lòng sao chép từ khung xem trước.')
      return
    }
    setCopiedZalo(true)
    window.setTimeout(() => setCopiedZalo(false), 3000)
  }

  function handleSubmitQuickNote() {
    const trimmed = noteText.trim()
    if (!trimmed) {
      setNoteError('Vui lòng nhập nội dung ghi chú.')
      return
    }
    setNoteError(null)
    setNoteSuccess(null)

    startNoteTransition(async () => {
      const res = await addQuickActivityNoteAction({
        registrationId: data.id,
        kind: noteKind,
        note: trimmed,
      })
      if (!res.ok) {
        setNoteError(res.error)
        return
      }
      setLocalNotes((prev) => [res.item, ...prev])
      setNoteText('')
      setNoteSuccess(res.message)
      router.refresh()
    })
  }

  function handleSaveFollowUp(rawValue: string | null) {
    setFollowUpError(null)
    setFollowUpSuccess(null)

    startFollowUpTransition(async () => {
      const res = await updateRegistrationFollowUpAction({
        registrationId: data.id,
        nextFollowUpAtRaw: rawValue,
      })
      if (!res.ok) {
        setFollowUpError(res.error)
        return
      }
      setFollowUpLabel(res.nextFollowUpAtLabel)
      setFollowUpInput(res.nextFollowUpAtInput ?? '')
      setFollowUpSuccess(res.message)
      router.refresh()
    })
  }

  function handleSaveCertificate(rawValue: string | null) {
    setCertError(null)
    setCertSuccess(null)

    startCertTransition(async () => {
      const res = await updateRegistrationCertificateAction({
        registrationId: data.id,
        certificateNumber: rawValue,
      })
      if (!res.ok) {
        setCertError(res.error)
        return
      }
      setCertLabel(res.certificateNumber)
      setCertInput(res.certificateNumber ?? '')
      setCertSuccess(res.message)
      router.refresh()
    })
  }

  function handleSaveLinkedStudent(rawId: string | null) {
    setStudentError(null)
    setStudentSuccess(null)
    const parsedId = rawId && /^\d+$/.test(rawId) ? Number(rawId) : null

    startStudentTransition(async () => {
      const res = await updateRegistrationStudentAction({
        registrationId: data.id,
        studentId: parsedId,
      })
      if (!res.ok) {
        setStudentError(res.error)
        return
      }
      setLinkedStudent(res.linkedStudent)
      setStudentSelectValue(res.linkedStudent ? String(res.linkedStudent.id) : '')
      setStudentSuccess(res.message)
      router.refresh()
    })
  }

  return (
    <div className="bay-reg-page" data-testid="registration-detail-workspace">
      {/* Compact Top Action Bar */}
      <div className="bay-reg-detail-topbar">
        <div className="bay-reg-detail-topbar-left">
          <Link href="/admin/collections/registrations" className="bay-reg-btn bay-reg-btn--sm">
            ← Danh sách phiếu
          </Link>
          <strong style={{ fontSize: '16px' }} data-testid="workspace-registration-code">
            {data.code}
          </strong>
          <button
            type="button"
            className="bay-reg-btn bay-reg-btn--sm"
            onClick={() => void handleCopyCode()}
            data-testid="copy-code-btn"
          >
            {copiedCode ? 'Đã copy mã' : 'Copy mã'}
          </button>
          <span
            className={`bay-status-badge bay-status-badge--${data.status}`}
            data-testid="workspace-status-badge"
          >
            {data.statusLabel}
          </span>
        </div>

        <div className="bay-reg-detail-topbar-actions">
          <button
            type="button"
            className="bay-reg-btn bay-reg-btn--primary"
            onClick={() => void handleCopyZaloMessage()}
            data-testid="copy-zalo-message-btn"
          >
            {copiedZalo ? 'Đã copy' : 'Copy nội dung gửi Zalo'}
          </button>
          <Link
            href={`/admin/collections/registrations/${data.id}/form`}
            className="bay-reg-btn bay-reg-btn--sm"
            data-testid="open-full-form-link"
          >
            Chỉnh sửa đầy đủ
          </Link>
        </div>
      </div>

      {copiedZalo ? (
        <div
          role="status"
          className="bay-reg-success"
          style={{ marginBottom: '14px' }}
          data-testid="copy-zalo-feedback"
        >
          Đã copy nội dung gửi Zalo vào bộ nhớ tạm.
        </div>
      ) : null}

      {copyError ? (
        <div role="alert" className="bay-reg-alert" style={{ marginBottom: '14px' }}>
          {copyError}
        </div>
      ) : null}

      {data.needsRefundOrTransfer ? (
        <div
          role="alert"
          className="bay-reg-alert"
          style={{ marginBottom: '14px' }}
          data-testid="workspace-refund-alert"
        >
          Cảnh báo: Lớp của phiếu đã thanh toán này đã bị hủy — cần xử lý hoàn tiền hoặc chuyển lớp
          cho học viên.
        </div>
      ) : null}

      {/* 2-Column Desktop / 1-Column Mobile Workspace */}
      <div className="bay-reg-workspace-grid">
        {/* LEFT COLUMN: Customer info, course/class, notes, assignment */}
        <div className="bay-reg-workspace-col" data-testid="workspace-left-col">
          {/* Customer card */}
          <section className="bay-reg-card" aria-label="Thông tin khách hàng">
            <h2 className="bay-reg-card-title">
              <span>Thông tin khách hàng</span>
              <span className="bay-reg-muted">{data.typeLabel}</span>
            </h2>

            <div className="bay-reg-kv-list">
              <div className="bay-reg-kv-row">
                <span className="bay-reg-kv-key">Họ và tên</span>
                <span className="bay-reg-kv-val" data-testid="workspace-customer-name">
                  {data.fullName}
                </span>
              </div>
              <div className="bay-reg-kv-row">
                <span className="bay-reg-kv-key">Số điện thoại</span>
                <span className="bay-reg-kv-val" data-testid="workspace-customer-phone">
                  {data.phone}
                </span>
              </div>
              {data.zalo ? (
                <div className="bay-reg-kv-row">
                  <span className="bay-reg-kv-key">Zalo</span>
                  <span className="bay-reg-kv-val">{data.zalo}</span>
                </div>
              ) : null}
              {data.email ? (
                <div className="bay-reg-kv-row">
                  <span className="bay-reg-kv-key">Email</span>
                  <span className="bay-reg-kv-val">{data.email}</span>
                </div>
              ) : null}
              <div className="bay-reg-kv-row">
                <span className="bay-reg-kv-key">Mã phiếu</span>
                <span className="bay-reg-kv-val">{data.code}</span>
              </div>
              <div className="bay-reg-kv-row">
                <span className="bay-reg-kv-key">Nguồn đăng ký</span>
                <span className="bay-reg-kv-val">{data.sourceLabel}</span>
              </div>
              <div className="bay-reg-kv-row">
                <span className="bay-reg-kv-key">Hoạt động gần nhất</span>
                <span className="bay-reg-kv-val">{data.lastActivityAtLabel}</span>
              </div>
              <div className="bay-reg-kv-row">
                <span className="bay-reg-kv-key">Hẹn gọi lại</span>
                <span className="bay-reg-kv-val" data-testid="workspace-followup-label">
                  {followUpLabel ?? 'Chưa đặt lịch hẹn'}
                </span>
              </div>
              {data.consentAtLabel ? (
                <div className="bay-reg-kv-row">
                  <span className="bay-reg-kv-key">Đồng ý dữ liệu lúc</span>
                  <span className="bay-reg-kv-val">{data.consentAtLabel}</span>
                </div>
              ) : null}
              <div className="bay-reg-kv-row">
                <span className="bay-reg-kv-key">Tài khoản học viên</span>
                <span className="bay-reg-kv-val" data-testid="workspace-linked-student">
                  {linkedStudent ? (
                    <Link
                      href={`/admin/collections/students/${linkedStudent.id}`}
                      style={{ textDecoration: 'underline' }}
                    >
                      {linkedStudent.fullName}
                      {linkedStudent.email ? ` (${linkedStudent.email})` : ''}
                    </Link>
                  ) : (
                    'Chưa liên kết'
                  )}
                </span>
              </div>
            </div>

            <div className="bay-reg-contact-actions">
              <a
                href={data.telHref}
                className="bay-reg-btn bay-reg-btn--primary bay-reg-btn--sm"
                data-testid="workspace-call-link"
              >
                Gọi {data.phone}
              </a>
              {data.zaloHref ? (
                <a
                  href={data.zaloHref}
                  target="_blank"
                  rel="noreferrer"
                  className="bay-reg-btn bay-reg-btn--sm"
                  data-testid="workspace-zalo-link"
                >
                  Mở Zalo
                </a>
              ) : null}
            </div>

            {data.canAddQuickNote ? (
              <div className="bay-reg-followup-box" data-testid="workspace-followup-editor">
                <label htmlFor="workspace-followup-input" className="bay-reg-field-label">
                  Đặt lịch hẹn gọi lại (giờ VN)
                </label>
                <div className="bay-reg-followup-controls">
                  <input
                    id="workspace-followup-input"
                    type="datetime-local"
                    className="bay-reg-select"
                    value={followUpInput}
                    onChange={(e) => {
                      setFollowUpInput(e.target.value)
                      if (followUpError) {
                        setFollowUpError(null)
                      }
                    }}
                    disabled={isFollowUpPending}
                    data-testid="followup-input"
                  />
                  <button
                    type="button"
                    className="bay-reg-btn bay-reg-btn--primary bay-reg-btn--sm"
                    disabled={isFollowUpPending || !followUpInput.trim()}
                    onClick={() => handleSaveFollowUp(followUpInput)}
                    data-testid="followup-save-btn"
                  >
                    {isFollowUpPending ? 'Đang lưu…' : 'Lưu lịch hẹn'}
                  </button>
                  {followUpLabel ? (
                    <button
                      type="button"
                      className="bay-reg-btn bay-reg-btn--sm"
                      disabled={isFollowUpPending}
                      onClick={() => handleSaveFollowUp(null)}
                      data-testid="followup-clear-btn"
                    >
                      Xóa hẹn
                    </button>
                  ) : null}
                </div>
                {followUpError ? (
                  <div role="alert" className="bay-reg-alert" style={{ marginTop: '6px' }}>
                    {followUpError}
                  </div>
                ) : null}
                {followUpSuccess ? (
                  <div
                    role="status"
                    className="bay-reg-success"
                    style={{ marginTop: '6px' }}
                    data-testid="followup-success"
                  >
                    {followUpSuccess}
                  </div>
                ) : null}
              </div>
            ) : null}

            {data.canAddQuickNote ? (
              <div className="bay-reg-followup-box" data-testid="workspace-student-editor">
                <label htmlFor="workspace-student-select" className="bay-reg-field-label">
                  Tài khoản học viên (gắn thủ công sau khi xác minh)
                </label>
                <div className="bay-reg-followup-controls">
                  <select
                    id="workspace-student-select"
                    className="bay-reg-select"
                    value={studentSelectValue}
                    onChange={(e) => {
                      setStudentSelectValue(e.target.value)
                      if (studentError) {
                        setStudentError(null)
                      }
                    }}
                    disabled={isStudentPending}
                    data-testid="workspace-student-select"
                  >
                    <option value="">— Chưa liên kết tài khoản học viên —</option>
                    {data.studentOptions.map((opt) => (
                      <option key={opt.id} value={String(opt.id)}>
                        {opt.fullName}
                        {opt.email ? ` (${opt.email})` : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="bay-reg-btn bay-reg-btn--primary bay-reg-btn--sm"
                    disabled={isStudentPending}
                    onClick={() => handleSaveLinkedStudent(studentSelectValue)}
                    data-testid="workspace-student-save-btn"
                  >
                    {isStudentPending ? 'Đang lưu…' : 'Lưu liên kết'}
                  </button>
                  {linkedStudent ? (
                    <button
                      type="button"
                      className="bay-reg-btn bay-reg-btn--sm"
                      disabled={isStudentPending}
                      onClick={() => handleSaveLinkedStudent(null)}
                      data-testid="workspace-student-clear-btn"
                    >
                      Gỡ liên kết
                    </button>
                  ) : null}
                </div>
                {studentError ? (
                  <div role="alert" className="bay-reg-alert" style={{ marginTop: '6px' }}>
                    {studentError}
                  </div>
                ) : null}
                {studentSuccess ? (
                  <div
                    role="status"
                    className="bay-reg-success"
                    style={{ marginTop: '6px' }}
                    data-testid="workspace-student-success"
                  >
                    {studentSuccess}
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Course & Class card */}
          <section className="bay-reg-card" aria-label="Khóa học và lớp đăng ký">
            <h2 className="bay-reg-card-title">Khóa học &amp; Lớp đăng ký</h2>

            <div className="bay-reg-kv-list">
              <div className="bay-reg-kv-row">
                <span className="bay-reg-kv-key">Khóa học</span>
                <span className="bay-reg-kv-val" data-testid="workspace-course-title">
                  {data.courseTitle}
                </span>
              </div>
              <div className="bay-reg-kv-row">
                <span className="bay-reg-kv-key">Lớp học</span>
                <span className="bay-reg-kv-val" data-testid="workspace-class-name">
                  {data.className ?? 'Chưa chọn lớp'}
                </span>
              </div>
              {data.classStartDateLabel ? (
                <div className="bay-reg-kv-row">
                  <span className="bay-reg-kv-key">Ngày khai giảng</span>
                  <span className="bay-reg-kv-val">{data.classStartDateLabel}</span>
                </div>
              ) : null}
              {data.preferredLocationName ? (
                <div className="bay-reg-kv-row">
                  <span className="bay-reg-kv-key">Địa điểm mong muốn</span>
                  <span className="bay-reg-kv-val">{data.preferredLocationName}</span>
                </div>
              ) : null}
              {data.preferredMonth ? (
                <div className="bay-reg-kv-row">
                  <span className="bay-reg-kv-key">Tháng mong muốn</span>
                  <span className="bay-reg-kv-val">{data.preferredMonth}</span>
                </div>
              ) : null}
              {data.preferredSlotLabel ? (
                <div className="bay-reg-kv-row">
                  <span className="bay-reg-kv-key">Khung giờ mong muốn</span>
                  <span className="bay-reg-kv-val">{data.preferredSlotLabel}</span>
                </div>
              ) : null}
              <div className="bay-reg-kv-row">
                <span className="bay-reg-kv-key">Số chứng chỉ</span>
                <span className="bay-reg-kv-val" data-testid="workspace-certificate-number">
                  {certLabel ?? 'Chưa cấp'}
                </span>
              </div>
            </div>

            {data.isAdmin ? (
              <div className="bay-reg-followup-box" data-testid="workspace-certificate-editor">
                <label htmlFor="workspace-certificate-input" className="bay-reg-field-label">
                  Cập nhật số chứng chỉ (chỉ Quản trị viên)
                </label>
                <div className="bay-reg-followup-controls">
                  <input
                    id="workspace-certificate-input"
                    type="text"
                    className="bay-reg-select"
                    maxLength={64}
                    placeholder="Ví dụ: BAY-UAV-2026-001"
                    value={certInput}
                    onChange={(e) => {
                      setCertInput(e.target.value)
                      if (certError) {
                        setCertError(null)
                      }
                    }}
                    disabled={isCertPending}
                    data-testid="certificate-input"
                  />
                  <button
                    type="button"
                    className="bay-reg-btn bay-reg-btn--primary bay-reg-btn--sm"
                    disabled={isCertPending}
                    onClick={() => handleSaveCertificate(certInput)}
                    data-testid="certificate-save-btn"
                  >
                    {isCertPending ? 'Đang lưu…' : 'Lưu số chứng chỉ'}
                  </button>
                  {certLabel ? (
                    <button
                      type="button"
                      className="bay-reg-btn bay-reg-btn--sm"
                      disabled={isCertPending}
                      onClick={() => handleSaveCertificate(null)}
                      data-testid="certificate-clear-btn"
                    >
                      Xóa
                    </button>
                  ) : null}
                </div>
                {certError ? (
                  <div role="alert" className="bay-reg-alert" style={{ marginTop: '6px' }}>
                    {certError}
                  </div>
                ) : null}
                {certSuccess ? (
                  <div
                    role="status"
                    className="bay-reg-success"
                    style={{ marginTop: '6px' }}
                    data-testid="certificate-success"
                  >
                    {certSuccess}
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Notes card */}
          <section className="bay-reg-card" aria-label="Ghi chú phiếu">
            <h2 className="bay-reg-card-title">Ghi chú</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <div className="bay-reg-field-label" style={{ marginBottom: '4px' }}>
                  Ghi chú của khách
                </div>
                <div className="bay-reg-note-box" data-testid="workspace-customer-note">
                  {data.note ?? 'Không có ghi chú từ khách hàng.'}
                </div>
              </div>
              <div>
                <div className="bay-reg-field-label" style={{ marginBottom: '4px' }}>
                  Ghi chú nội bộ
                </div>
                <div className="bay-reg-note-box" data-testid="workspace-internal-note">
                  {data.internalNote ?? 'Chưa có ghi chú nội bộ.'}
                </div>
              </div>
            </div>
          </section>

          {/* Assignment panel (reuses E5-06 component & Server Actions verbatim) */}
          <RegistrationAssignmentClient
            key={assignmentKey}
            initialDocId={data.id}
            initialState={data.assignmentState}
          />
        </div>

        {/* RIGHT COLUMN: Transitions, Zalo message box, Payments & VietQR, Activity Timeline */}
        <div className="bay-reg-workspace-col" data-testid="workspace-right-col">
          {/* Status transitions (reuses E5-04 + E5-05 + E5-07 component & Server Actions verbatim) */}
          <RegistrationTransitionClient
            key={transitionKey}
            initialDocId={data.id}
            initialState={data.transitionState}
          />

          {/* Zalo Transfer Message Copy Box */}
          <section className="bay-reg-card" aria-label="Nội dung gửi Zalo cho học viên">
            <h2 className="bay-reg-card-title">
              <span>Tin nhắn hướng dẫn gửi Zalo</span>
              <button
                type="button"
                className="bay-reg-btn bay-reg-btn--sm"
                onClick={() => void handleCopyZaloMessage()}
                data-testid="copy-zalo-card-btn"
              >
                {copiedZalo ? 'Đã copy' : 'Copy nội dung gửi Zalo'}
              </button>
            </h2>
            <div className="bay-reg-zalo-preview" data-testid="zalo-message-preview">
              {data.zaloMessage}
            </div>
          </section>

          {/* Payments & VietQR (reuses E5-07 component & Server Actions verbatim) */}
          <RegistrationPaymentClient
            key={paymentKey}
            initialDocId={data.id}
            initialState={data.paymentState}
            defaultPaidAtVn={defaultPaidAtVn}
          />

          {/* Activity Timeline + Inline Quick Note */}
          <section className="bay-reg-card" aria-label="Lịch sử hoạt động">
            <h2 className="bay-reg-card-title">
              <span>Lịch sử hoạt động</span>
              <span className="bay-reg-count-pill">{timeline.length}</span>
            </h2>

            {data.canAddQuickNote ? (
              <div
                style={{
                  border: '1px solid var(--theme-elevation-150)',
                  borderRadius: '6px',
                  background: 'var(--theme-elevation-0)',
                  padding: '10px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
                data-testid="quick-note-form"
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
                  <label htmlFor="quick-note-textarea" className="bay-reg-field-label">
                    Thêm ghi chú nhanh vào lịch sử
                  </label>
                  <select
                    aria-label="Loại ghi chú nhanh"
                    className="bay-reg-select"
                    style={{ width: 'auto', padding: '4px 8px', fontSize: '12px' }}
                    value={noteKind}
                    onChange={(e) => setNoteKind(e.target.value as 'note' | 'call')}
                    disabled={isNotePending}
                    data-testid="quick-note-kind"
                  >
                    <option value="note">Ghi chú chăm sóc</option>
                    <option value="call">Cuộc gọi tư vấn</option>
                  </select>
                </div>

                <textarea
                  id="quick-note-textarea"
                  className="bay-reg-textarea"
                  rows={2}
                  value={noteText}
                  onChange={(e) => {
                    setNoteText(e.target.value)
                    if (noteError) {
                      setNoteError(null)
                    }
                  }}
                  placeholder="Nhập nội dung trao đổi, kết quả cuộc gọi hoặc ghi chú chăm sóc khách..."
                  disabled={isNotePending}
                  data-testid="quick-note-input"
                />

                {noteError ? (
                  <div role="alert" className="bay-reg-alert" data-testid="quick-note-error">
                    {noteError}
                  </div>
                ) : null}

                {noteSuccess ? (
                  <div role="status" className="bay-reg-success" data-testid="quick-note-success">
                    {noteSuccess}
                  </div>
                ) : null}

                <div>
                  <button
                    type="button"
                    className="bay-reg-btn bay-reg-btn--primary bay-reg-btn--sm"
                    disabled={isNotePending}
                    onClick={handleSubmitQuickNote}
                    data-testid="quick-note-submit"
                  >
                    {isNotePending ? 'Đang lưu…' : 'Thêm ghi chú'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="bay-reg-muted" data-testid="quick-note-locked">
                {data.needsClaim
                  ? 'Hãy bấm Nhận phiếu ở cột bên trái trước khi thêm ghi chú hoạt động.'
                  : 'Bạn chỉ có quyền xem lịch sử hoạt động của phiếu này.'}
              </div>
            )}

            <div className="bay-reg-timeline-list" data-testid="registration-timeline">
              {timeline.length === 0 ? (
                <div className="bay-reg-muted" data-testid="registration-timeline-empty">
                  Chưa có hoạt động nào được ghi nhận cho phiếu này.
                </div>
              ) : (
                timeline.map((item) => (
                  <article
                    key={item.id}
                    className={`bay-reg-timeline-item bay-reg-timeline-item--${item.kind}`}
                    data-testid={`timeline-item-${item.id}`}
                  >
                    <div className="bay-reg-timeline-meta">
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <strong>{item.kindLabel}</strong>
                        <span className="bay-reg-muted">· {item.actorName}</span>
                      </div>
                      <span className="bay-reg-muted">{item.atLabel}</span>
                    </div>

                    {item.fromStatusLabel && item.toStatusLabel ? (
                      <div
                        className="bay-reg-muted"
                        style={{ marginBottom: '4px', fontWeight: 600 }}
                      >
                        {item.fromStatusLabel} → {item.toStatusLabel}
                      </div>
                    ) : null}

                    <p className="bay-reg-timeline-note">{item.note}</p>
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
