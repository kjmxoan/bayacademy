'use client'

import Link from 'next/link'
import React, { useMemo, useState, useTransition } from 'react'

import {
  MANUAL_REGISTRATION_SOURCE_LABELS,
  MANUAL_REGISTRATION_SOURCES,
  type ManualRegistrationSource,
  type PreferredSlot,
  type RegistrationType,
} from '@/domain/registration/constants'
import type {
  ManualRegistrationDuplicateResult,
  ManualRegistrationFieldName,
  ManualRegistrationSuccessResult,
} from '@/domain/registration/manual-form'
import type { ManualRegistrationFormOptions } from '@/lib/registration-manual'

import { createManualRegistrationAction } from './registration-manual/actions'

export interface RegistrationManualCreateClientProps {
  options: ManualRegistrationFormOptions
}

const TYPE_CHOICES: ReadonlyArray<{ value: RegistrationType; label: string; hint: string }> = [
  {
    value: 'class',
    label: 'Đăng ký lớp',
    hint: 'Khách chọn một đợt khai giảng đang còn chỗ',
  },
  {
    value: 'waitlist',
    label: 'Chờ đợt sau',
    hint: 'Lớp hiện tại đã đầy hoặc khách chờ lịch phù hợp hơn',
  },
  {
    value: 'early_bird',
    label: 'Đăng ký sớm',
    hint: 'Khóa học chưa có lịch khai giảng cụ thể',
  },
]

const PREFERRED_SLOT_CHOICES: ReadonlyArray<{ value: PreferredSlot; label: string }> = [
  { value: 'weekend', label: 'Cuối tuần (Thứ 7 – Chủ Nhật)' },
  { value: 'weekday', label: 'Ngày thường (Thứ 2 – Thứ 6)' },
  { value: 'flexible', label: 'Linh hoạt theo lịch lớp' },
]

export function RegistrationManualCreateClient({ options }: RegistrationManualCreateClientProps) {
  const [type, setType] = useState<RegistrationType>('class')
  const [courseId, setCourseId] = useState<string>('')
  const [classId, setClassId] = useState<string>('')
  const [preferredLocationId, setPreferredLocationId] = useState<string>('')
  const [preferredMonth, setPreferredMonth] = useState<string>('')
  const [preferredSlot, setPreferredSlot] = useState<string>('')
  const [fullName, setFullName] = useState<string>('')
  const [phone, setPhone] = useState<string>('')
  const [email, setEmail] = useState<string>('')
  const [zalo, setZalo] = useState<string>('')
  const [source, setSource] = useState<ManualRegistrationSource | ''>('')
  const [assignedToId, setAssignedToId] = useState<string>('')
  const [note, setNote] = useState<string>('')
  const [consentConfirmed, setConsentConfirmed] = useState<boolean>(false)

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<ManualRegistrationFieldName, string>>
  >({})
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [duplicateResult, setDuplicateResult] = useState<ManualRegistrationDuplicateResult | null>(
    null,
  )
  const [createdResult, setCreatedResult] = useState<ManualRegistrationSuccessResult | null>(null)
  const [isPending, startTransition] = useTransition()

  const selectedCourse = useMemo(
    () => options.courses.find((course) => String(course.id) === courseId) ?? null,
    [options.courses, courseId],
  )

  const acceptingClassesForCourse = useMemo(() => {
    if (!selectedCourse) {
      return []
    }
    return options.classes.filter((cls) => cls.courseId === selectedCourse.id && cls.isAccepting)
  }, [options.classes, selectedCourse])

  const availableLocationsForCourse = useMemo(() => {
    if (!selectedCourse || selectedCourse.availableLocationIds.length === 0) {
      return options.locations
    }
    const allowed = new Set(selectedCourse.availableLocationIds)
    return options.locations.filter((loc) => allowed.has(loc.id))
  }, [options.locations, selectedCourse])

  const requiresPreferredLocation =
    type !== 'class' && Boolean(selectedCourse && selectedCourse.availableLocationIds.length > 0)

  function clearFeedback() {
    setErrorMessage(null)
    setDuplicateResult(null)
    setFieldErrors({})
  }

  function handleCourseChange(nextCourseId: string) {
    setCourseId(nextCourseId)
    setClassId('')
    setPreferredLocationId('')
    clearFeedback()
  }

  function handleTypeChange(nextType: RegistrationType) {
    setType(nextType)
    if (nextType === 'class') {
      setPreferredLocationId('')
      setPreferredMonth('')
      setPreferredSlot('')
    } else {
      setClassId('')
    }
    clearFeedback()
  }

  function handleResetForNew() {
    setType('class')
    setCourseId('')
    setClassId('')
    setPreferredLocationId('')
    setPreferredMonth('')
    setPreferredSlot('')
    setFullName('')
    setPhone('')
    setEmail('')
    setZalo('')
    setSource('')
    setAssignedToId('')
    setNote('')
    setConsentConfirmed(false)
    setCreatedResult(null)
    clearFeedback()
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    clearFeedback()

    startTransition(async () => {
      const res = await createManualRegistrationAction({
        type,
        courseId: courseId ? Number(courseId) : '',
        classId: type === 'class' && classId ? Number(classId) : null,
        fullName,
        phone,
        email: email || null,
        zalo: zalo || null,
        preferredLocationId:
          type !== 'class' && preferredLocationId ? Number(preferredLocationId) : null,
        preferredMonth: type !== 'class' && preferredMonth ? preferredMonth : null,
        preferredSlot: type !== 'class' && preferredSlot ? preferredSlot : null,
        source: source as ManualRegistrationSource,
        assignedToId: options.isAdmin && assignedToId ? Number(assignedToId) : null,
        note: note || null,
        consentConfirmed,
      })

      if (res.ok) {
        setCreatedResult(res)
        return
      }

      if (res.errorCode === 'DUPLICATE_OPEN_REGISTRATION') {
        setDuplicateResult(res)
        return
      }

      setErrorMessage(res.error)
      if (res.fieldErrors) {
        setFieldErrors(res.fieldErrors)
      }
    })
  }

  return (
    <div className="bay-reg-page" data-testid="manual-registration-page">
      <div className="bay-reg-header">
        <div className="bay-reg-header-title-group">
          <h1>Tạo phiếu thủ công</h1>
          <span className="bay-reg-count-pill">Nhập tay</span>
        </div>

        <Link
          href="/admin/collections/registrations"
          className="bay-reg-btn"
          data-testid="manual-reg-back-list"
        >
          ← Danh sách phiếu
        </Link>
      </div>

      {createdResult ? (
        <section
          className="bay-reg-card"
          role="status"
          data-testid="manual-reg-success"
          aria-label="Kết quả tạo phiếu thủ công"
        >
          <h2 className="bay-reg-card-title">
            <span>Đã tạo phiếu thủ công thành công</span>
            <span className="bay-status-badge bay-status-badge--NEW">Mới tiếp nhận</span>
          </h2>

          <div className="bay-reg-success" style={{ marginBottom: '14px' }}>
            Mã phiếu: <strong data-testid="manual-reg-created-code">{createdResult.code}</strong> ·
            Nguồn: <strong>{createdResult.sourceLabel}</strong> · Khóa học:{' '}
            <strong>{createdResult.courseTitle}</strong>
            {createdResult.className ? (
              <>
                {' '}
                · Lớp: <strong>{createdResult.className}</strong>
              </>
            ) : null}
            {' · '}Phụ trách: <strong>{createdResult.assigneeName ?? 'Chưa phân công'}</strong>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <Link
              href={`/admin/collections/registrations/${createdResult.id}`}
              className="bay-reg-btn bay-reg-btn--primary"
              data-testid="manual-reg-open-detail"
            >
              Mở chi tiết phiếu →
            </Link>
            <button
              type="button"
              className="bay-reg-btn"
              onClick={handleResetForNew}
              data-testid="manual-reg-create-another"
            >
              + Tạo phiếu thủ công khác
            </button>
          </div>
        </section>
      ) : (
        <form onSubmit={handleSubmit} noValidate data-testid="manual-registration-form">
          {duplicateResult ? (
            <div
              role="alert"
              className="bay-reg-warning"
              style={{ marginBottom: '14px' }}
              data-testid="manual-reg-duplicate"
            >
              <div style={{ fontWeight: 700, marginBottom: '6px' }}>{duplicateResult.error}</div>
              {duplicateResult.canViewExisting ? (
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}
                >
                  <span>Không tạo phiếu trùng — mở phiếu đang xử lý để tiếp tục cập nhật:</span>
                  <Link
                    href={`/admin/collections/registrations/${duplicateResult.existingRegistrationId}`}
                    className="bay-reg-btn bay-reg-btn--primary bay-reg-btn--sm"
                    data-testid="manual-reg-duplicate-link"
                  >
                    Mở phiếu {duplicateResult.existingCode} →
                  </Link>
                </div>
              ) : (
                <div>
                  Phiếu đang do tư vấn viên khác phụ trách. Liên hệ Quản trị viên nếu cần chuyển
                  phiếu.
                </div>
              )}
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="bay-reg-alert"
              style={{ marginBottom: '14px' }}
              data-testid="manual-reg-error"
            >
              {errorMessage}
            </div>
          ) : null}

          <div className="bay-reg-form-grid">
            {/* LEFT CARD: Customer info + Source & Assignee */}
            <section className="bay-reg-card" aria-label="Thông tin khách hàng và nguồn tiếp nhận">
              <h2 className="bay-reg-card-title">
                <span>1. Thông tin khách hàng & Nguồn</span>
              </h2>

              <div className="bay-reg-form-stack">
                <div className="bay-reg-field-group">
                  <label htmlFor="manual-reg-fullname" className="bay-reg-field-label">
                    Họ và tên khách hàng *
                  </label>
                  <input
                    id="manual-reg-fullname"
                    type="text"
                    className="bay-reg-search-input"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ví dụ: Nguyễn Văn An"
                    required
                    disabled={isPending}
                    data-testid="manual-reg-fullname"
                  />
                  {fieldErrors.fullName ? (
                    <span className="bay-reg-field-error">{fieldErrors.fullName}</span>
                  ) : null}
                </div>

                <div className="bay-reg-field-group">
                  <label htmlFor="manual-reg-phone" className="bay-reg-field-label">
                    Số điện thoại *
                  </label>
                  <input
                    id="manual-reg-phone"
                    type="tel"
                    className="bay-reg-search-input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0912 345 678 hoặc +84912345678"
                    required
                    disabled={isPending}
                    data-testid="manual-reg-phone"
                  />
                  {fieldErrors.phone ? (
                    <span className="bay-reg-field-error">{fieldErrors.phone}</span>
                  ) : null}
                </div>

                <div className="bay-reg-form-row-2">
                  <div className="bay-reg-field-group">
                    <label htmlFor="manual-reg-zalo" className="bay-reg-field-label">
                      Zalo (tùy chọn)
                    </label>
                    <input
                      id="manual-reg-zalo"
                      type="text"
                      className="bay-reg-search-input"
                      value={zalo}
                      onChange={(e) => setZalo(e.target.value)}
                      placeholder="SĐT hoặc tên Zalo"
                      disabled={isPending}
                      data-testid="manual-reg-zalo"
                    />
                    {fieldErrors.zalo ? (
                      <span className="bay-reg-field-error">{fieldErrors.zalo}</span>
                    ) : null}
                  </div>

                  <div className="bay-reg-field-group">
                    <label htmlFor="manual-reg-email" className="bay-reg-field-label">
                      Email (tùy chọn)
                    </label>
                    <input
                      id="manual-reg-email"
                      type="email"
                      className="bay-reg-search-input"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="khach@example.com"
                      disabled={isPending}
                      data-testid="manual-reg-email"
                    />
                    {fieldErrors.email ? (
                      <span className="bay-reg-field-error">{fieldErrors.email}</span>
                    ) : null}
                  </div>
                </div>

                <div className="bay-reg-field-group">
                  <label htmlFor="manual-reg-source" className="bay-reg-field-label">
                    Nguồn tiếp nhận (khác Website) *
                  </label>
                  <select
                    id="manual-reg-source"
                    className="bay-reg-select"
                    value={source}
                    onChange={(e) => setSource(e.target.value as ManualRegistrationSource | '')}
                    required
                    disabled={isPending}
                    data-testid="manual-reg-source"
                  >
                    <option value="">-- Chọn nguồn tiếp nhận --</option>
                    {MANUAL_REGISTRATION_SOURCES.map((src) => (
                      <option key={src} value={src}>
                        {MANUAL_REGISTRATION_SOURCE_LABELS[src]}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.source ? (
                    <span className="bay-reg-field-error">{fieldErrors.source}</span>
                  ) : null}
                </div>

                <div className="bay-reg-field-group">
                  <label htmlFor="manual-reg-assignee" className="bay-reg-field-label">
                    Người phụ trách
                  </label>
                  {options.isAdmin ? (
                    <>
                      <select
                        id="manual-reg-assignee"
                        className="bay-reg-select"
                        value={assignedToId}
                        onChange={(e) => setAssignedToId(e.target.value)}
                        disabled={isPending}
                        data-testid="manual-reg-assignee"
                      >
                        <option value="">Chưa phân công</option>
                        {options.assignees.map((staff) => (
                          <option key={staff.id} value={String(staff.id)}>
                            {staff.name}
                          </option>
                        ))}
                      </select>
                      {fieldErrors.assignedToId ? (
                        <span className="bay-reg-field-error">{fieldErrors.assignedToId}</span>
                      ) : null}
                    </>
                  ) : (
                    <div
                      className="bay-reg-readonly-box"
                      data-testid="manual-reg-assignee-readonly"
                    >
                      Tự động gán cho bạn: <strong>{options.currentUserName}</strong>
                    </div>
                  )}
                </div>

                <div className="bay-reg-field-group">
                  <label htmlFor="manual-reg-note" className="bay-reg-field-label">
                    Ghi chú của khách hàng (tùy chọn)
                  </label>
                  <textarea
                    id="manual-reg-note"
                    rows={3}
                    className="bay-reg-textarea"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Nhu cầu học, thiết bị đang dùng, khung giờ thuận tiện nghe máy..."
                    disabled={isPending}
                    data-testid="manual-reg-note"
                  />
                  {fieldErrors.note ? (
                    <span className="bay-reg-field-error">{fieldErrors.note}</span>
                  ) : null}
                </div>
              </div>
            </section>

            {/* RIGHT CARD: Registration type, course, class/waitlist prefs, consent & submit */}
            <section className="bay-reg-card" aria-label="Khóa học, loại phiếu và xác nhận đồng ý">
              <h2 className="bay-reg-card-title">
                <span>2. Khóa học, loại phiếu & Xác nhận</span>
              </h2>

              <div className="bay-reg-form-stack">
                <div className="bay-reg-field-group">
                  <span className="bay-reg-field-label">Loại phiếu *</span>
                  <div
                    className="bay-reg-type-group"
                    role="radiogroup"
                    aria-label="Chọn loại phiếu đăng ký"
                  >
                    {TYPE_CHOICES.map((choice) => {
                      const active = type === choice.value
                      return (
                        <button
                          key={choice.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={isPending}
                          onClick={() => handleTypeChange(choice.value)}
                          className={`bay-reg-type-btn${active ? ' bay-reg-type-btn--active' : ''}`}
                          data-testid={`manual-reg-type-${choice.value}`}
                        >
                          <span style={{ fontWeight: 700 }}>{choice.label}</span>
                          <span className="bay-reg-type-hint">{choice.hint}</span>
                        </button>
                      )
                    })}
                  </div>
                  {fieldErrors.type ? (
                    <span className="bay-reg-field-error">{fieldErrors.type}</span>
                  ) : null}
                </div>

                <div className="bay-reg-field-group">
                  <label htmlFor="manual-reg-course" className="bay-reg-field-label">
                    Khóa học quan tâm *
                  </label>
                  <select
                    id="manual-reg-course"
                    className="bay-reg-select"
                    value={courseId}
                    onChange={(e) => handleCourseChange(e.target.value)}
                    required
                    disabled={isPending}
                    data-testid="manual-reg-course"
                  >
                    <option value="">-- Chọn khóa học --</option>
                    {options.courses.map((course) => (
                      <option key={course.id} value={String(course.id)}>
                        {course.title}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.courseId ? (
                    <span className="bay-reg-field-error">{fieldErrors.courseId}</span>
                  ) : null}
                </div>

                {type === 'class' ? (
                  <div className="bay-reg-field-group">
                    <label htmlFor="manual-reg-class" className="bay-reg-field-label">
                      Lớp học / Đợt khai giảng *
                    </label>
                    <select
                      id="manual-reg-class"
                      className="bay-reg-select"
                      value={classId}
                      onChange={(e) => setClassId(e.target.value)}
                      required
                      disabled={isPending || !selectedCourse}
                      data-testid="manual-reg-class"
                    >
                      <option value="">
                        {selectedCourse ? '-- Chọn lớp đang còn chỗ --' : 'Chọn khóa học trước'}
                      </option>
                      {acceptingClassesForCourse.map((cls) => (
                        <option key={cls.id} value={String(cls.id)}>
                          {cls.name}
                          {cls.startDateLabel ? ` · KG ${cls.startDateLabel}` : ''}
                          {cls.locationName ? ` · ${cls.locationName}` : ''} ({cls.statusSummary} ·{' '}
                          {cls.priceLabel})
                        </option>
                      ))}
                    </select>
                    {selectedCourse && acceptingClassesForCourse.length === 0 ? (
                      <span className="bay-reg-muted">
                        Khóa học này hiện không có lớp đang mở chỗ. Hãy chuyển sang loại{' '}
                        <strong>Chờ đợt sau</strong> hoặc <strong>Đăng ký sớm</strong>.
                      </span>
                    ) : null}
                    {fieldErrors.classId ? (
                      <span className="bay-reg-field-error">{fieldErrors.classId}</span>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <div className="bay-reg-field-group">
                      <label htmlFor="manual-reg-location" className="bay-reg-field-label">
                        Địa điểm mong muốn {requiresPreferredLocation ? '*' : '(tùy chọn)'}
                      </label>
                      <select
                        id="manual-reg-location"
                        className="bay-reg-select"
                        value={preferredLocationId}
                        onChange={(e) => setPreferredLocationId(e.target.value)}
                        required={requiresPreferredLocation}
                        disabled={isPending || !selectedCourse}
                        data-testid="manual-reg-location"
                      >
                        <option value="">
                          {selectedCourse ? '-- Chọn địa điểm --' : 'Chọn khóa học trước'}
                        </option>
                        {availableLocationsForCourse.map((loc) => (
                          <option key={loc.id} value={String(loc.id)}>
                            {loc.name}
                          </option>
                        ))}
                      </select>
                      {fieldErrors.preferredLocationId ? (
                        <span className="bay-reg-field-error">
                          {fieldErrors.preferredLocationId}
                        </span>
                      ) : null}
                    </div>

                    <div className="bay-reg-form-row-2">
                      <div className="bay-reg-field-group">
                        <label htmlFor="manual-reg-month" className="bay-reg-field-label">
                          Tháng mong muốn (tùy chọn)
                        </label>
                        <select
                          id="manual-reg-month"
                          className="bay-reg-select"
                          value={preferredMonth}
                          onChange={(e) => setPreferredMonth(e.target.value)}
                          disabled={isPending}
                          data-testid="manual-reg-month"
                        >
                          <option value="">Linh hoạt (bất kỳ tháng)</option>
                          {options.months.map((month) => (
                            <option key={month.value} value={month.value}>
                              {month.label}
                            </option>
                          ))}
                        </select>
                        {fieldErrors.preferredMonth ? (
                          <span className="bay-reg-field-error">{fieldErrors.preferredMonth}</span>
                        ) : null}
                      </div>

                      <div className="bay-reg-field-group">
                        <label htmlFor="manual-reg-slot" className="bay-reg-field-label">
                          Khung giờ mong muốn (tùy chọn)
                        </label>
                        <select
                          id="manual-reg-slot"
                          className="bay-reg-select"
                          value={preferredSlot}
                          onChange={(e) => setPreferredSlot(e.target.value)}
                          disabled={isPending}
                          data-testid="manual-reg-slot"
                        >
                          <option value="">Không cố định</option>
                          {PREFERRED_SLOT_CHOICES.map((slot) => (
                            <option key={slot.value} value={slot.value}>
                              {slot.label}
                            </option>
                          ))}
                        </select>
                        {fieldErrors.preferredSlot ? (
                          <span className="bay-reg-field-error">{fieldErrors.preferredSlot}</span>
                        ) : null}
                      </div>
                    </div>

                    {selectedCourse && !selectedCourse.acceptsWaitlist ? (
                      <div className="bay-reg-warning">
                        Khóa học này đang tắt danh sách chờ / đăng ký sớm.
                      </div>
                    ) : null}
                  </>
                )}

                <div className="bay-reg-checkbox-box">
                  <label className="bay-reg-checkbox-label">
                    <input
                      type="checkbox"
                      checked={consentConfirmed}
                      onChange={(e) => setConsentConfirmed(e.target.checked)}
                      disabled={isPending}
                      data-testid="manual-reg-consent"
                    />
                    <span>
                      <strong>Khách đã đồng ý cho lưu thông tin qua điện thoại/tin nhắn *</strong>
                      <span
                        className="bay-reg-muted"
                        style={{ display: 'block', marginTop: '3px' }}
                      >
                        Hệ thống tự ghi nhận thời điểm đồng ý ngay khi bấm lưu và khởi tạo phiếu ở
                        trạng thái <strong>Mới tiếp nhận</strong> (chưa giữ chỗ).{' '}
                        <a
                          href="/p/chinh-sach-bao-mat/"
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ textDecoration: 'underline' }}
                        >
                          Xem Chính sách bảo mật
                        </a>
                      </span>
                    </span>
                  </label>
                  {fieldErrors.consentConfirmed ? (
                    <span className="bay-reg-field-error" style={{ marginTop: '6px' }}>
                      {fieldErrors.consentConfirmed}
                    </span>
                  ) : null}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', paddingTop: '4px' }}>
                  <button
                    type="submit"
                    className="bay-reg-btn bay-reg-btn--primary"
                    disabled={isPending}
                    data-testid="manual-reg-submit"
                  >
                    {isPending ? 'Đang lưu phiếu…' : 'Lưu phiếu thủ công'}
                  </button>
                  <Link href="/admin/collections/registrations" className="bay-reg-btn">
                    Hủy
                  </Link>
                </div>
              </div>
            </section>
          </div>
        </form>
      )}
    </div>
  )
}
