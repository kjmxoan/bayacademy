'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'

import { submitRegistrationAction } from '@/app/(site)/courses/actions'
import { Button, ClassStatusBadge, keepVndSymbolTogether, Price } from '@/components/ui'
import type { PreferredSlot } from '@/domain/registration/constants'
import {
  buildUpcomingMonthOptions,
  type PublicRegistrationFieldName,
  type PublicRegistrationSuccessResult,
  type RegistrationFormMode,
  resolveRegistrationSubmissionType,
} from '@/domain/registration/public-form-helpers'
import {
  type CourseClassRowProps,
  type CourseContactConfig,
  type CourseLocationOptionProps,
  DEFAULT_CONSENT_TEXT,
  DEFAULT_PRIVACY_POLICY_HREF,
  DEFAULT_WAITLIST_THRESHOLD,
} from '@/lib/course-props'
import { tryNormalizePhone } from '@/lib/phone'

export interface RegistrationFormViewProps {
  mode: RegistrationFormMode
  layout: 'modal' | 'inline'
  courseId: string
  courseTitle: string
  initialClassId?: string
  initialClassNameLabel?: string
  initialPreferredLocationId?: string
  initialPreferredMonth?: string
  classes?: readonly CourseClassRowProps[]
  availableLocations?: readonly CourseLocationOptionProps[]
  waitlistThreshold?: number
  consentText?: string
  privacyPolicyHref?: string
  contact: CourseContactConfig
  startedAt?: number
  nowIso?: string
  utm?: {
    source?: string
    medium?: string
    campaign?: string
  }
  onSubmittingChange?: (submitting: boolean) => void
  onSuccessChange?: (success: boolean) => void
  onClose?: () => void
}

const SLOT_OPTIONS: ReadonlyArray<{ value: PreferredSlot; label: string }> = [
  { value: 'weekend', label: 'Cuối tuần' },
  { value: 'weekday', label: 'Ngày thường' },
  { value: 'flexible', label: 'Linh hoạt' },
]

function readUtmFromWindow(): { source?: string; medium?: string; campaign?: string } | undefined {
  if (typeof window === 'undefined') {
    return undefined
  }
  const params = new URLSearchParams(window.location.search)
  const source = params.get('utm_source')?.trim() || undefined
  const medium = params.get('utm_medium')?.trim() || undefined
  const campaign = params.get('utm_campaign')?.trim() || undefined
  if (!source && !medium && !campaign) {
    return undefined
  }
  return { source, medium, campaign }
}

function renderConsentLabel(consentText: string, privacyPolicyHref: string) {
  const linkPhrase = 'Chính sách bảo mật'
  const idx = consentText.indexOf(linkPhrase)
  if (idx === -1) {
    return (
      <>
        {consentText}{' '}
        <a
          href={privacyPolicyHref}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-accent-text underline underline-offset-2 hover:opacity-85"
        >
          {linkPhrase}
        </a>
        .
      </>
    )
  }

  const before = consentText.slice(0, idx)
  const after = consentText.slice(idx + linkPhrase.length)
  return (
    <>
      {before}
      <a
        href={privacyPolicyHref}
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold text-accent-text underline underline-offset-2 hover:opacity-85"
      >
        {linkPhrase}
      </a>
      {after}
    </>
  )
}

/**
 * Shared public registration form & Screen 2 confirmation view reused across:
 * - `RegistrationModal` (`layout="modal"`: class, waitlist, early_bird)
 * - `CourseClassList` inline early-signup block (`layout="inline"`, `mode="early_bird"`)
 *
 * Always submits through `submitRegistrationAction` -> `submitPublicRegistrationCore`
 * so validation, anti-spam, dedupe, and rate limiting stay 100% unified.
 */
export function RegistrationFormView({
  mode,
  layout,
  courseId,
  courseTitle,
  initialClassId,
  initialClassNameLabel,
  initialPreferredLocationId,
  initialPreferredMonth,
  classes = [],
  availableLocations = [],
  waitlistThreshold = DEFAULT_WAITLIST_THRESHOLD,
  consentText = DEFAULT_CONSENT_TEXT,
  privacyPolicyHref = DEFAULT_PRIVACY_POLICY_HREF,
  contact,
  startedAt,
  nowIso,
  utm,
  onSubmittingChange,
  onSuccessChange,
  onClose,
}: RegistrationFormViewProps) {
  const formId = useId()
  const isModal = layout === 'modal'

  // Capture mount timestamp on the client for inline forms (SSR-safe & React 19 lint-clean)
  const mountedAtRef = useRef<number>(startedAt && startedAt > 0 ? startedAt : 0)
  useEffect(() => {
    if (mountedAtRef.current <= 0) {
      mountedAtRef.current = Date.now()
    }
  }, [])

  const acceptingClasses = useMemo(() => classes.filter((cls) => cls.canRegister), [classes])
  const monthOptions = useMemo(
    () => buildUpcomingMonthOptions(nowIso ? new Date(nowIso) : new Date(), 12),
    [nowIso],
  )

  const submissionType = resolveRegistrationSubmissionType({
    mode,
    hasAcceptingClasses: acceptingClasses.length > 0,
    hasDisplayedClasses: classes.length > 0,
    initialClassId,
  })
  const isPreferenceMode = submissionType === 'waitlist' || submissionType === 'early_bird'
  const isEarlyBird = submissionType === 'early_bird'

  const referencedClass = useMemo(() => {
    if (initialClassId) {
      return classes.find((cls) => cls.id === initialClassId) ?? null
    }
    return null
  }, [classes, initialClassId])

  const defaultSelectedClassId = useMemo(() => {
    if (isPreferenceMode) {
      return initialClassId ?? ''
    }
    if (initialClassId) {
      return initialClassId
    }
    return acceptingClasses[0]?.id ?? ''
  }, [acceptingClasses, initialClassId, isPreferenceMode])

  const defaultLocationId = useMemo(() => {
    if (!isPreferenceMode) {
      return ''
    }
    if (
      initialPreferredLocationId &&
      availableLocations.some((loc) => loc.id === initialPreferredLocationId)
    ) {
      return initialPreferredLocationId
    }
    if (
      referencedClass?.locationId &&
      availableLocations.some((loc) => loc.id === referencedClass.locationId)
    ) {
      return referencedClass.locationId
    }
    if (availableLocations.length === 1) {
      return availableLocations[0]!.id
    }
    return ''
  }, [availableLocations, initialPreferredLocationId, isPreferenceMode, referencedClass])

  const defaultPreferredMonth = useMemo(() => {
    if (!isPreferenceMode || !initialPreferredMonth) {
      return ''
    }
    return monthOptions.some((opt) => opt.value === initialPreferredMonth)
      ? initialPreferredMonth
      : ''
  }, [initialPreferredMonth, isPreferenceMode, monthOptions])

  const [selectedClassId, setSelectedClassId] = useState(defaultSelectedClassId)
  const [preferredLocationId, setPreferredLocationId] = useState(defaultLocationId)
  const [preferredMonth, setPreferredMonth] = useState(defaultPreferredMonth)
  const [preferredSlot, setPreferredSlot] = useState<PreferredSlot | ''>('weekend')

  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [zalo, setZalo] = useState('')
  const [note, setNote] = useState('')
  const [consentConfirmed, setConsentConfirmed] = useState(false)
  const [honeypot, setHoneypot] = useState('')

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<PublicRegistrationFieldName, string>>
  >({})
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [successResult, setSuccessResult] = useState<PublicRegistrationSuccessResult | null>(null)

  const activeClass =
    classes.find((cls) => cls.id === selectedClassId) ?? referencedClass ?? acceptingClasses[0]
  const displayClassName = activeClass?.name ?? initialClassNameLabel ?? null

  function clearFieldError(name: PublicRegistrationFieldName) {
    setFieldErrors((prev) => {
      if (!prev[name]) {
        return prev
      }
      const next = { ...prev }
      delete next[name]
      return next
    })
  }

  function handlePhoneBlur() {
    if (!phone.trim()) {
      return
    }
    if (!tryNormalizePhone(phone)) {
      setFieldErrors((prev) => ({
        ...prev,
        phone: 'Số điện thoại chưa đúng. Ví dụ: 0912 345 678',
      }))
    } else {
      clearFieldError('phone')
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) {
      return
    }

    const nextErrors: Partial<Record<PublicRegistrationFieldName, string>> = {}

    if (!isPreferenceMode && !selectedClassId) {
      nextErrors.classId = 'Vui lòng chọn đợt khai giảng bạn muốn đăng ký.'
    }
    if (isPreferenceMode && availableLocations.length > 0 && !preferredLocationId) {
      nextErrors.preferredLocationId = 'Vui lòng chọn địa điểm học mong muốn.'
    }

    const trimmedName = fullName.trim()
    if (trimmedName.length < 2) {
      nextErrors.fullName = 'Họ và tên phải có ít nhất 2 ký tự.'
    } else if (trimmedName.length > 80) {
      nextErrors.fullName = 'Họ và tên không được vượt quá 80 ký tự.'
    }

    if (!phone.trim()) {
      nextErrors.phone = 'Vui lòng nhập số điện thoại.'
    } else if (!tryNormalizePhone(phone)) {
      nextErrors.phone = 'Số điện thoại chưa đúng. Ví dụ: 0912 345 678'
    }

    const trimmedEmail = email.trim()
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'Địa chỉ email chưa đúng định dạng.'
    }

    if (note.trim().length > 1000) {
      nextErrors.note = 'Ghi chú không được vượt quá 1.000 ký tự.'
    }

    if (!consentConfirmed) {
      nextErrors.consentConfirmed = 'Vui lòng đồng ý xử lý thông tin cá nhân để tiếp tục.'
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      setFormError(null)
      return
    }

    setFieldErrors({})
    setFormError(null)
    setIsSubmitting(true)
    onSubmittingChange?.(true)

    const effectiveStartedAt = startedAt && startedAt > 0 ? startedAt : mountedAtRef.current
    const resolvedUtm = utm ?? readUtmFromWindow()

    try {
      const result = await submitRegistrationAction({
        type: submissionType,
        courseId,
        classId: isPreferenceMode
          ? submissionType === 'waitlist'
            ? initialClassId || undefined
            : undefined
          : selectedClassId,
        fullName: trimmedName,
        phone: phone.trim(),
        email: trimmedEmail || undefined,
        zalo: zalo.trim() || undefined,
        preferredLocationId: isPreferenceMode ? preferredLocationId || undefined : undefined,
        preferredMonth: isPreferenceMode ? preferredMonth || undefined : undefined,
        preferredSlot: isPreferenceMode ? preferredSlot || undefined : undefined,
        note: note.trim() || undefined,
        consentConfirmed,
        honeypot,
        startedAt: effectiveStartedAt,
        utm: resolvedUtm,
      })

      if (result.ok) {
        setSuccessResult(result)
        onSuccessChange?.(true)
      } else {
        setFieldErrors(result.fieldErrors ?? {})
        setFormError(result.error)
      }
    } catch {
      setFormError(
        'Không thể kết nối máy chủ lúc này. Vui lòng thử lại hoặc liên hệ trực tiếp qua Zalo/Hotline.',
      )
    } finally {
      setIsSubmitting(false)
      onSubmittingChange?.(false)
    }
  }

  const inputBaseClass =
    'w-full scroll-mb-28 rounded-btn border bg-bg px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:outline-none focus:ring-2 focus:ring-accent/40 sm:text-sm'

  const submitButtonLabel = isSubmitting
    ? 'Đang gửi...'
    : isEarlyBird
      ? 'Đăng ký sớm'
      : isPreferenceMode
        ? 'Đăng ký chờ'
        : 'Gửi đăng ký'

  if (successResult) {
    return (
      <>
        <div
          data-testid="registration-success"
          className={
            isModal
              ? 'min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-6'
              : 'space-y-5 px-5 py-6 sm:px-6'
          }
        >
          <div className="flex flex-col items-center text-center">
            <span
              aria-hidden="true"
              className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-success-bg text-success"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="h-7 w-7"
              >
                <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>

            <h3 className="text-xl font-extrabold tracking-tight text-text">
              BAY đã nhận đăng ký của bạn
            </h3>

            {successResult.code ? (
              <p
                data-testid="registration-success-code"
                className="mt-2 inline-flex items-center gap-1.5 rounded-chip border border-border bg-surface px-3.5 py-1 text-xs font-bold text-text"
              >
                <span className="text-muted">Mã phiếu:</span>
                <span className="font-mono tracking-wide">{successResult.code}</span>
              </p>
            ) : null}

            <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">
              <strong className="font-semibold text-text">Chưa giữ chỗ</strong> — tư vấn viên sẽ gọi
              xác nhận trong giờ làm việc để xác nhận lớp và hướng dẫn chuyển khoản.
            </p>
          </div>

          <ol className="space-y-3 rounded-card border border-border bg-surface p-4 text-left">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-extrabold text-accent-on">
                1
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-text">Đã gửi đăng ký</p>
                <p className="text-xs text-muted">
                  {successResult.className ?? successResult.courseTitle}
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-border bg-bg text-xs font-bold text-muted">
                2
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-text">Tư vấn viên gọi xác nhận</p>
                <p className="text-xs text-muted">Thường trong vòng 24 giờ làm việc</p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-border bg-bg text-xs font-bold text-muted">
                3
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-text">Giữ chỗ và chuyển khoản</p>
                <p className="text-xs text-muted">
                  Nhận mã QR qua Zalo, nội dung chuyển khoản có sẵn
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-border bg-bg text-xs font-bold text-muted">
                4
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-text">Vào học</p>
                <p className="text-xs text-muted">
                  {successResult.startDateLabel
                    ? `Khai giảng ${successResult.startDateLabel}`
                    : 'Thông báo ưu tiên ngay khi mở lớp mới'}
                </p>
              </div>
            </li>
          </ol>

          <div className="rounded-btn border border-border bg-surface px-3.5 py-2.5 text-xs leading-relaxed text-text">
            Chỗ ngồi chỉ được giữ sau khi tư vấn viên xác nhận trực tiếp với bạn. Hãy để ý điện
            thoại trong giờ làm việc nhé.
          </div>
        </div>

        <footer
          className={
            isModal
              ? 'shrink-0 space-y-2.5 border-t border-border bg-bg px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]'
              : 'space-y-2.5 rounded-b-card border-t border-border bg-bg px-5 py-4 sm:px-6'
          }
        >
          {contact.zaloUrl ? (
            <a
              href={contact.zaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="registration-success-zalo"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-btn bg-zalo px-5 text-base font-bold text-zalo-on transition-opacity hover:opacity-95"
            >
              Nhắn Zalo cho BAY ngay
            </a>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row">
            {contact.hotlineHref ? (
              <Button variant="secondary" size="md" href={contact.hotlineHref} className="w-full">
                {contact.hotline ? `Gọi ${contact.hotline}` : 'Gọi điện tư vấn'}
              </Button>
            ) : null}
            {isModal && onClose ? (
              <Button variant="secondary" size="md" onClick={onClose} className="w-full">
                Đóng
              </Button>
            ) : null}
          </div>
        </footer>
      </>
    )
  }

  return (
    <form
      id={formId}
      onSubmit={handleSubmit}
      noValidate
      data-testid={isModal ? 'registration-modal-form' : 'registration-inline-form'}
      data-registration-mode={submissionType}
      className={isModal ? 'flex min-h-0 flex-1 flex-col' : 'flex flex-col'}
    >
      <div
        className={
          isModal
            ? 'min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4'
            : 'space-y-4 px-5 py-5 sm:px-6'
        }
      >
        {isPreferenceMode ? (
          <div className="space-y-3">
            {!isEarlyBird && displayClassName ? (
              <div
                data-testid="registration-full-class-banner"
                className="rounded-btn border border-danger/20 bg-danger-bg px-3.5 py-2.5 text-sm font-semibold text-danger"
              >
                {activeClass?.postponed
                  ? `${displayClassName} hiện tạm hoãn`
                  : `${displayClassName} đã đủ chỗ`}
              </div>
            ) : null}

            <div
              data-testid={isEarlyBird ? 'registration-early-bird-course' : undefined}
              className="space-y-1 rounded-card border border-border bg-surface p-3.5"
            >
              {isEarlyBird ? (
                <p className="text-xs font-bold uppercase tracking-wider text-muted">
                  Khóa học đã chọn
                </p>
              ) : null}
              <p className="text-sm font-extrabold text-text">
                {isEarlyBird ? courseTitle : `Đăng ký chờ khóa ${courseTitle}`}
              </p>
              <p className="text-xs leading-relaxed text-muted">
                Đủ {waitlistThreshold} người cùng nơi, cùng tháng là BAY mở lớp và gọi bạn đầu tiên.
              </p>
            </div>

            {/* Preferred location (strictly course.availableLocations) */}
            {availableLocations.length > 0 ? (
              <fieldset className="space-y-2">
                <legend className="text-sm font-bold text-text">
                  Bạn muốn học ở đâu? <span className="text-danger">*</span>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {availableLocations.map((loc) => {
                    const selected = preferredLocationId === loc.id
                    return (
                      <button
                        key={loc.id}
                        type="button"
                        aria-pressed={selected}
                        data-testid={`waitlist-location-${loc.id}`}
                        onClick={() => {
                          setPreferredLocationId(loc.id)
                          clearFieldError('preferredLocationId')
                        }}
                        className={`inline-flex h-10 items-center rounded-chip border px-4 text-sm font-bold transition-colors ${
                          selected
                            ? 'border-text bg-text text-bg'
                            : 'border-border bg-bg text-text hover:border-text/40'
                        }`}
                      >
                        {loc.label}
                      </button>
                    )
                  })}
                </div>
                {fieldErrors.preferredLocationId ? (
                  <p
                    role="alert"
                    data-testid="registration-error-preferredLocationId"
                    className="text-xs font-medium text-danger"
                  >
                    {fieldErrors.preferredLocationId}
                  </p>
                ) : null}
              </fieldset>
            ) : null}

            {/* Preferred month */}
            <div className="space-y-1.5">
              <label
                htmlFor={`${formId}-preferredMonth`}
                className="block text-sm font-bold text-text"
              >
                Tháng mong muốn <span className="font-normal text-muted">(không bắt buộc)</span>
              </label>
              <select
                id={`${formId}-preferredMonth`}
                name="preferredMonth"
                value={preferredMonth}
                onChange={(event) => {
                  setPreferredMonth(event.target.value)
                  clearFieldError('preferredMonth')
                }}
                className={`${inputBaseClass} border-border`}
              >
                <option value="">Bất kỳ tháng nào</option>
                {monthOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {fieldErrors.preferredMonth ? (
                <p role="alert" className="text-xs font-medium text-danger">
                  {fieldErrors.preferredMonth}
                </p>
              ) : null}
            </div>

            {/* Preferred slot pills */}
            <fieldset className="space-y-2">
              <legend className="text-sm font-bold text-text">Khung giờ</legend>
              <div className="flex flex-wrap gap-2">
                {SLOT_OPTIONS.map((slot) => {
                  const selected = preferredSlot === slot.value
                  return (
                    <button
                      key={slot.value}
                      type="button"
                      aria-pressed={selected}
                      data-testid={`waitlist-slot-${slot.value}`}
                      onClick={() => setPreferredSlot(selected ? '' : slot.value)}
                      className={`inline-flex h-10 items-center rounded-chip border px-4 text-sm font-bold transition-colors ${
                        selected
                          ? 'border-text bg-text text-bg'
                          : 'border-border bg-bg text-text hover:border-text/40'
                      }`}
                    >
                      {slot.label}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          </div>
        ) : (
          /* Screen 1 top summary card */
          <div
            data-testid="registration-class-summary"
            className="space-y-3 rounded-card border border-border bg-surface p-4"
          >
            {mode === 'course' && acceptingClasses.length > 1 ? (
              <div className="space-y-1.5">
                <label
                  htmlFor={`${formId}-classId`}
                  className="block text-xs font-bold uppercase tracking-wider text-muted"
                >
                  Chọn đợt khai giảng
                </label>
                <select
                  id={`${formId}-classId`}
                  name="classId"
                  value={selectedClassId}
                  onChange={(event) => {
                    setSelectedClassId(event.target.value)
                    clearFieldError('classId')
                  }}
                  className={`${inputBaseClass} border-border`}
                >
                  {acceptingClasses.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.startDateLabel} · {cls.locationLabel} ·{' '}
                      {keepVndSymbolTogether(cls.priceLabel)}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="space-y-1">
              <p className="text-base font-extrabold text-text">
                {activeClass?.name ?? displayClassName ?? courseTitle}
              </p>
              {activeClass ? (
                <p className="text-xs leading-relaxed text-muted">
                  {activeClass.locationLabel} · Khai giảng {activeClass.startDateLabel}
                  {activeClass.scheduleNote ? ` · ${activeClass.scheduleNote}` : ''}
                </p>
              ) : (
                <p className="text-xs text-muted">{courseTitle}</p>
              )}
            </div>

            {activeClass ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Price
                  value={activeClass.priceLabel}
                  className="text-base font-extrabold text-text"
                />
                <ClassStatusBadge
                  status={activeClass.enrollmentStatus}
                  seatsLeft={
                    activeClass.enrollmentStatus === 'almost_full' ? activeClass.seatsLeft : null
                  }
                  postponed={activeClass.postponed}
                />
              </div>
            ) : null}

            {fieldErrors.classId ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {fieldErrors.classId}
              </p>
            ) : null}
          </div>
        )}

        <div className={isModal ? 'space-y-4' : 'grid grid-cols-1 gap-4 md:grid-cols-2'}>
          {/* Full Name */}
          <div className="space-y-1.5">
            <label htmlFor={`${formId}-fullName`} className="block text-sm font-bold text-text">
              Họ và tên <span className="text-danger">*</span>
            </label>
            <input
              id={`${formId}-fullName`}
              name="fullName"
              type="text"
              autoComplete="name"
              maxLength={80}
              required
              value={fullName}
              onChange={(event) => {
                setFullName(event.target.value)
                clearFieldError('fullName')
              }}
              placeholder="Nguyễn Văn An"
              aria-invalid={Boolean(fieldErrors.fullName)}
              className={`${inputBaseClass} ${
                fieldErrors.fullName ? 'border-danger' : 'border-border'
              }`}
            />
            {fieldErrors.fullName ? (
              <p
                role="alert"
                data-testid="registration-error-fullName"
                className="text-xs font-medium text-danger"
              >
                {fieldErrors.fullName}
              </p>
            ) : null}
          </div>

          {/* Phone */}
          <div className="space-y-1.5">
            <label htmlFor={`${formId}-phone`} className="block text-sm font-bold text-text">
              Số điện thoại <span className="text-danger">*</span>
            </label>
            <input
              id={`${formId}-phone`}
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              value={phone}
              onBlur={handlePhoneBlur}
              onChange={(event) => {
                setPhone(event.target.value)
                clearFieldError('phone')
              }}
              placeholder="0912 345 678"
              aria-invalid={Boolean(fieldErrors.phone)}
              className={`${inputBaseClass} ${
                fieldErrors.phone ? 'border-danger' : 'border-border'
              }`}
            />
            {fieldErrors.phone ? (
              <p
                role="alert"
                data-testid="registration-error-phone"
                className="text-xs font-medium text-danger"
              >
                {fieldErrors.phone}
              </p>
            ) : null}
          </div>

          {/* Email (optional) */}
          <div className="space-y-1.5">
            <label htmlFor={`${formId}-email`} className="block text-sm font-bold text-text">
              Email <span className="font-normal text-muted">(không bắt buộc)</span>
            </label>
            <input
              id={`${formId}-email`}
              name="email"
              type="email"
              autoComplete="email"
              maxLength={120}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                clearFieldError('email')
              }}
              placeholder="email@vidu.com"
              aria-invalid={Boolean(fieldErrors.email)}
              className={`${inputBaseClass} ${
                fieldErrors.email ? 'border-danger' : 'border-border'
              }`}
            />
            {fieldErrors.email ? (
              <p
                role="alert"
                data-testid="registration-error-email"
                className="text-xs font-medium text-danger"
              >
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          {/* Zalo (optional) */}
          <div className="space-y-1.5">
            <label htmlFor={`${formId}-zalo`} className="block text-sm font-bold text-text">
              Zalo <span className="font-normal text-muted">(không bắt buộc)</span>
            </label>
            <input
              id={`${formId}-zalo`}
              name="zalo"
              type="text"
              maxLength={80}
              value={zalo}
              onChange={(event) => {
                setZalo(event.target.value)
                clearFieldError('zalo')
              }}
              placeholder="Để trống nếu dùng cùng số điện thoại ở trên"
              aria-invalid={Boolean(fieldErrors.zalo)}
              className={`${inputBaseClass} ${
                fieldErrors.zalo ? 'border-danger' : 'border-border'
              }`}
            />
            {fieldErrors.zalo ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {fieldErrors.zalo}
              </p>
            ) : null}
          </div>
        </div>

        {/* Note (optional) */}
        <div className="space-y-1.5">
          <label htmlFor={`${formId}-note`} className="block text-sm font-bold text-text">
            Ghi chú <span className="font-normal text-muted">(không bắt buộc)</span>
          </label>
          <textarea
            id={`${formId}-note`}
            name="note"
            rows={2}
            maxLength={1000}
            value={note}
            onChange={(event) => {
              setNote(event.target.value)
              clearFieldError('note')
            }}
            placeholder="Trình độ hiện tại, thiết bị đang có..."
            aria-invalid={Boolean(fieldErrors.note)}
            className={`${inputBaseClass} resize-y ${
              fieldErrors.note ? 'border-danger' : 'border-border'
            }`}
          />
          {fieldErrors.note ? (
            <p role="alert" className="text-xs font-medium text-danger">
              {fieldErrors.note}
            </p>
          ) : null}
        </div>

        {/* Hidden anti-spam honeypot field */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed -left-[9999px] top-0 h-px w-px overflow-hidden opacity-0"
        >
          <label htmlFor={`${formId}-website`}>Website</label>
          <input
            id={`${formId}-website`}
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(event) => setHoneypot(event.target.value)}
          />
        </div>

        {/* Required personal data consent checkbox (AC-REG-03, BR-PRV-01) */}
        <div className="space-y-1.5">
          <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-text">
            <input
              id={`${formId}-consentConfirmed`}
              name="consentConfirmed"
              type="checkbox"
              checked={consentConfirmed}
              onChange={(event) => {
                setConsentConfirmed(event.target.checked)
                clearFieldError('consentConfirmed')
              }}
              aria-invalid={Boolean(fieldErrors.consentConfirmed)}
              className="mt-1 h-4 w-4 shrink-0 rounded border-border accent-[var(--accent)]"
            />
            <span>{renderConsentLabel(consentText, privacyPolicyHref)}</span>
          </label>
          {fieldErrors.consentConfirmed ? (
            <p
              role="alert"
              data-testid="registration-error-consentConfirmed"
              className="text-xs font-medium text-danger"
            >
              {fieldErrors.consentConfirmed}
            </p>
          ) : null}
        </div>

        {formError ? (
          <div
            role="alert"
            data-testid="registration-form-error"
            className="rounded-btn border border-danger/30 bg-danger-bg px-3.5 py-2.5 text-sm font-medium text-danger"
          >
            {formError}
          </div>
        ) : null}
      </div>

      {/* Mobile-safe Sticky Submit Footer (stays pinned above virtual keyboard on 375px mobile) */}
      <footer
        data-testid="registration-sticky-footer"
        className={
          isModal
            ? 'shrink-0 space-y-2 border-t border-border bg-bg px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]'
            : 'sticky bottom-0 z-[45] space-y-2 rounded-b-card border-t border-border bg-bg/95 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] backdrop-blur-sm md:static md:z-auto md:bg-bg md:px-6 md:py-4'
        }
      >
        <Button
          type="submit"
          variant="primary"
          size="lg"
          disabled={isSubmitting}
          className={isModal ? 'w-full' : 'w-full md:w-auto md:min-w-[220px]'}
        >
          {submitButtonLabel}
        </Button>
        <p className={isModal ? 'text-center text-xs text-muted' : 'text-xs text-muted'}>
          {isPreferenceMode
            ? 'Miễn phí, không cần đặt cọc.'
            : 'Gửi đăng ký chưa trừ chỗ. Tư vấn viên sẽ gọi xác nhận.'}
        </p>
      </footer>
    </form>
  )
}
