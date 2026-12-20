'use client'

import Link from 'next/link'
import React, { useEffect, useId, useRef, useState } from 'react'

import { Button, Container } from '@/components/ui'
import {
  CONTACT_MESSAGE_MAX_LENGTH,
  type ContactRequestFieldName,
  type ContactRequestType,
} from '@/domain/contact/constants'
import { DEFAULT_PRIVACY_POLICY_HREF } from '@/lib/course-props'
import {
  DEFAULT_FOOTER_MAP_TITLE,
  type FooterMapProps,
  normalizeGoogleMapsEmbedUrl,
} from '@/lib/footer-business'
import { tryNormalizePhone } from '@/lib/phone'

export interface ContactCompanyInfoProps {
  siteName: string
  companyName: string | null
  address: string | null
  hotline: string | null
  hotlineHref: string | null
  email: string | null
  zaloUrl: string | null
  map: FooterMapProps | null
}

export interface ContactPageClientProps {
  initialTab: ContactRequestType
  companyInfo: ContactCompanyInfoProps
  privacyPolicyHref?: string
  startedAt?: number
}

interface ContactTabOption {
  id: ContactRequestType
  label: string
  heading: string
  description: string
  submitLabel: string
}

const CONTACT_TABS: readonly ContactTabOption[] = [
  {
    id: 'contact',
    label: 'Liên hệ',
    heading: 'Gửi yêu cầu liên hệ',
    description:
      'Để lại thông tin bên dưới để đội ngũ tư vấn BAY Academy giải đáp về khóa học, lịch khai giảng hoặc hợp tác đào tạo.',
    submitLabel: 'Gửi yêu cầu liên hệ',
  },
  {
    id: 'complaint',
    label: 'Khiếu nại',
    heading: 'Gửi phản ánh / Khiếu nại',
    description:
      'Mọi góp ý về chất lượng đào tạo, lịch học hoặc tư vấn đều được tiếp nhận, cấp mã theo dõi và phản hồi minh bạch.',
    submitLabel: 'Gửi khiếu nại',
  },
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

function syncTabQueryParam(tab: ContactRequestType): void {
  if (typeof window === 'undefined') {
    return
  }
  const url = new URL(window.location.href)
  url.searchParams.delete('type')
  if (tab === 'complaint') {
    url.searchParams.set('tab', 'complaint')
  } else {
    url.searchParams.delete('tab')
  }
  const nextSearch = url.searchParams.toString()
  const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`
  window.history.replaceState(null, '', nextUrl)
}

export function ContactPageClient({
  initialTab,
  companyInfo,
  privacyPolicyHref = DEFAULT_PRIVACY_POLICY_HREF,
  startedAt,
}: ContactPageClientProps) {
  const formId = useId()
  const mountedAtRef = useRef<number>(startedAt && startedAt > 0 ? startedAt : 0)
  const tabRefs = useRef<Record<ContactRequestType, HTMLButtonElement | null>>({
    contact: null,
    complaint: null,
  })

  useEffect(() => {
    if (mountedAtRef.current <= 0) {
      mountedAtRef.current = Date.now()
    }
  }, [])

  const [activeTab, setActiveTab] = useState<ContactRequestType>(initialTab)
  const [prevInitialTab, setPrevInitialTab] = useState<ContactRequestType>(initialTab)
  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab)
    setActiveTab(initialTab)
  }

  const safeMapEmbedUrl = normalizeGoogleMapsEmbedUrl(companyInfo.map?.embedUrl)
  const mapTitle = companyInfo.map?.title?.trim() || DEFAULT_FOOTER_MAP_TITLE
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [relatedRegistrationCode, setRelatedRegistrationCode] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [consentConfirmed, setConsentConfirmed] = useState(false)
  const [honeypot, setHoneypot] = useState('')

  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ContactRequestFieldName, string>>>(
    {},
  )
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmation, setConfirmation] = useState<{
    code: string
    type: ContactRequestType
    message: string
  } | null>(null)

  const currentTabConfig = CONTACT_TABS.find((tab) => tab.id === activeTab) ?? CONTACT_TABS[0]!

  function clearFieldError(name: ContactRequestFieldName) {
    setFieldErrors((prev) => {
      if (!prev[name]) {
        return prev
      }
      const next = { ...prev }
      delete next[name]
      return next
    })
  }

  function selectTab(nextTab: ContactRequestType, moveFocus = false) {
    setActiveTab(nextTab)
    setFormError(null)
    setConfirmation(null)
    syncTabQueryParam(nextTab)
    if (moveFocus) {
      tabRefs.current[nextTab]?.focus()
    }
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % CONTACT_TABS.length
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + CONTACT_TABS.length) % CONTACT_TABS.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = CONTACT_TABS.length - 1
    }

    if (nextIndex !== null) {
      event.preventDefault()
      const targetTab = CONTACT_TABS[nextIndex]
      if (targetTab) {
        selectTab(targetTab.id, true)
      }
    }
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

  function handleResetForNewRequest() {
    setConfirmation(null)
    setFormError(null)
    setFieldErrors({})
    setSubject('')
    setMessage('')
    setRelatedRegistrationCode('')
    setConsentConfirmed(false)
    mountedAtRef.current = Date.now()
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) {
      return
    }

    const nextErrors: Partial<Record<ContactRequestFieldName, string>> = {}
    if (fullName.trim().length < 2) {
      nextErrors.fullName = 'Họ và tên phải có ít nhất 2 ký tự.'
    }
    if (!phone.trim()) {
      nextErrors.phone = 'Vui lòng nhập số điện thoại.'
    } else if (!tryNormalizePhone(phone)) {
      nextErrors.phone = 'Số điện thoại chưa đúng. Ví dụ: 0912 345 678'
    }
    if (subject.trim().length < 2) {
      nextErrors.subject = 'Vui lòng nhập tiêu đề (tối thiểu 2 ký tự).'
    }
    if (message.trim().length < 5) {
      nextErrors.message = 'Vui lòng nhập nội dung (tối thiểu 5 ký tự).'
    } else if (message.trim().length > CONTACT_MESSAGE_MAX_LENGTH) {
      nextErrors.message = `Nội dung không được vượt quá ${CONTACT_MESSAGE_MAX_LENGTH.toLocaleString('vi-VN')} ký tự.`
    }
    if (!consentConfirmed) {
      nextErrors.consentConfirmed = 'Vui lòng đồng ý xử lý thông tin cá nhân để tiếp tục.'
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      setFormError('Vui lòng kiểm tra lại các trường được đánh dấu bên dưới.')
      return
    }

    setFieldErrors({})
    setFormError(null)
    setIsSubmitting(true)

    try {
      const response = await fetch('/api/contact-requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: activeTab,
          fullName: fullName.trim(),
          phone: phone.trim(),
          ...(email.trim() ? { email: email.trim() } : {}),
          subject: subject.trim(),
          message: message.trim(),
          ...(activeTab === 'complaint' && relatedRegistrationCode.trim()
            ? { relatedRegistrationCode: relatedRegistrationCode.trim() }
            : {}),
          consentConfirmed,
          honeypot,
          startedAt: mountedAtRef.current || Date.now(),
          utm: readUtmFromWindow(),
        }),
      })

      const data = (await response.json().catch(() => null)) as {
        ok?: boolean
        code?: string
        type?: ContactRequestType
        message?: string
        error?: string
        fieldErrors?: Partial<Record<ContactRequestFieldName, string>>
      } | null

      if (!response.ok || !data?.ok || !data.code) {
        if (data?.fieldErrors) {
          setFieldErrors(data.fieldErrors)
        }
        setFormError(data?.error ?? 'Không thể gửi yêu cầu lúc này. Vui lòng thử lại sau ít phút.')
        return
      }

      setConfirmation({
        code: data.code,
        type: data.type ?? activeTab,
        message: data.message ?? 'Đã tiếp nhận yêu cầu của bạn.',
      })
    } catch {
      setFormError('Kết nối mạng bị gián đoạn. Vui lòng thử lại sau ít phút.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section data-testid="contact-main-section" className="bg-surface py-12 text-text sm:py-16">
      <Container>
        {/* Accessible Tablist */}
        <div
          role="tablist"
          aria-label="Chọn loại yêu cầu"
          data-testid="contact-tablist"
          className="mb-8 inline-flex flex-wrap gap-2 border-b border-border pb-4"
        >
          {CONTACT_TABS.map((tab, index) => {
            const selected = activeTab === tab.id
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el
                }}
                id={`${formId}-tab-${tab.id}`}
                type="button"
                role="tab"
                data-testid={`contact-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`${formId}-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(tab.id, false)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={
                  selected
                    ? 'inline-flex min-h-[48px] items-center justify-center rounded-[2px] border border-accent bg-accent px-6 text-sm font-semibold text-accent-on transition-colors'
                    : 'inline-flex min-h-[48px] items-center justify-center rounded-[2px] border border-border bg-bg px-6 text-sm font-semibold text-text transition-colors hover:border-border-strong'
                }
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* 2-col desktop (Left: Company Info, Right: Form); Mobile 1-col (Form FIRST) */}
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Form Column — order-first on mobile, right column (order-last) on desktop */}
          <div
            id={`${formId}-panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`${formId}-tab-${activeTab}`}
            data-testid="contact-form-column"
            className="order-first rounded-[2px] border border-border bg-bg p-6 sm:p-8 lg:order-last lg:col-span-7"
          >
            {confirmation ? (
              <div
                data-testid="contact-confirmation-box"
                className="space-y-5 rounded-[2px] border border-success bg-success-bg p-6 text-text"
                role="status"
                aria-live="polite"
              >
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-success">
                  {confirmation.type === 'complaint'
                    ? 'ĐÃ TIẾP NHẬN KHIẾU NẠI'
                    : 'ĐÃ TIẾP NHẬN LIÊN HỆ'}
                </p>
                <h2 className="font-heading text-2xl font-bold text-text">
                  Cảm ơn bạn đã liên hệ {companyInfo.siteName}
                </h2>
                <p className="text-sm leading-relaxed text-text">{confirmation.message}</p>

                <div className="rounded-[2px] border border-border bg-bg p-4">
                  <p className="font-mono text-xs uppercase tracking-wider text-muted">
                    Mã theo dõi yêu cầu
                  </p>
                  <p
                    data-testid="contact-confirmation-code"
                    className="mt-1 font-mono text-2xl font-bold tracking-wider text-text"
                  >
                    {confirmation.code}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleResetForNewRequest}
                  >
                    Gửi yêu cầu khác
                  </Button>
                  <Button variant="primary" size="sm" href="/courses/">
                    Xem chương trình đào tạo
                  </Button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                noValidate
                data-testid="contact-form"
                className="space-y-5"
              >
                <div className="space-y-1.5 border-b border-border pb-4">
                  <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
                    {activeTab === 'complaint' ? 'PHẢN ÁNH / KHIẾU NẠI' : 'HỖ TRỢ TRỰC TIẾP'}
                  </p>
                  <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                    {currentTabConfig.heading}
                  </h2>
                  <p className="text-sm leading-relaxed text-muted">
                    {currentTabConfig.description}
                  </p>
                </div>

                {formError ? (
                  <div
                    role="alert"
                    data-testid="contact-form-error"
                    className="rounded-[2px] border border-danger bg-danger-bg px-4 py-3 text-sm font-medium text-danger"
                  >
                    {formError}
                  </div>
                ) : null}

                {/* Anti-spam hidden honeypot */}
                <div className="sr-only" aria-hidden="true">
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

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={`${formId}-fullName`}
                      className="mb-1.5 block text-sm font-semibold text-text"
                    >
                      Họ và tên <span className="text-danger">*</span>
                    </label>
                    <input
                      id={`${formId}-fullName`}
                      name="fullName"
                      type="text"
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={(event) => {
                        setFullName(event.target.value)
                        clearFieldError('fullName')
                      }}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      aria-describedby={
                        fieldErrors.fullName ? `${formId}-fullName-error` : undefined
                      }
                      placeholder="Nguyễn Văn A"
                      className="bay-input w-full px-3.5 py-2.5 text-sm"
                    />
                    {fieldErrors.fullName ? (
                      <p
                        id={`${formId}-fullName-error`}
                        className="mt-1 text-xs font-medium text-danger"
                      >
                        {fieldErrors.fullName}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor={`${formId}-phone`}
                      className="mb-1.5 block text-sm font-semibold text-text"
                    >
                      Số điện thoại <span className="text-danger">*</span>
                    </label>
                    <input
                      id={`${formId}-phone`}
                      name="phone"
                      type="tel"
                      required
                      autoComplete="tel"
                      value={phone}
                      onBlur={handlePhoneBlur}
                      onChange={(event) => {
                        setPhone(event.target.value)
                        clearFieldError('phone')
                      }}
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={fieldErrors.phone ? `${formId}-phone-error` : undefined}
                      placeholder="0919 789 683"
                      className="bay-input w-full px-3.5 py-2.5 text-sm"
                    />
                    {fieldErrors.phone ? (
                      <p
                        id={`${formId}-phone-error`}
                        className="mt-1 text-xs font-medium text-danger"
                      >
                        {fieldErrors.phone}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-email`}
                    className="mb-1.5 block text-sm font-semibold text-text"
                  >
                    Email <span className="font-normal text-muted">(không bắt buộc)</span>
                  </label>
                  <input
                    id={`${formId}-email`}
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value)
                      clearFieldError('email')
                    }}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? `${formId}-email-error` : undefined}
                    placeholder="email@domain.com"
                    className="bay-input w-full px-3.5 py-2.5 text-sm"
                  />
                  {fieldErrors.email ? (
                    <p
                      id={`${formId}-email-error`}
                      className="mt-1 text-xs font-medium text-danger"
                    >
                      {fieldErrors.email}
                    </p>
                  ) : null}
                </div>

                {activeTab === 'complaint' ? (
                  <div>
                    <label
                      htmlFor={`${formId}-relatedRegistrationCode`}
                      className="mb-1.5 block text-sm font-semibold text-text"
                    >
                      Mã phiếu đăng ký (nếu có)
                    </label>
                    <input
                      id={`${formId}-relatedRegistrationCode`}
                      name="relatedRegistrationCode"
                      type="text"
                      value={relatedRegistrationCode}
                      onChange={(event) => {
                        setRelatedRegistrationCode(event.target.value)
                        clearFieldError('relatedRegistrationCode')
                      }}
                      aria-invalid={Boolean(fieldErrors.relatedRegistrationCode)}
                      aria-describedby={
                        fieldErrors.relatedRegistrationCode
                          ? `${formId}-relatedRegistrationCode-error`
                          : undefined
                      }
                      placeholder="Ví dụ: BAY-2612-ABCD"
                      className="bay-input w-full px-3.5 py-2.5 font-mono text-sm uppercase"
                    />
                    {fieldErrors.relatedRegistrationCode ? (
                      <p
                        id={`${formId}-relatedRegistrationCode-error`}
                        className="mt-1 text-xs font-medium text-danger"
                      >
                        {fieldErrors.relatedRegistrationCode}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor={`${formId}-subject`}
                    className="mb-1.5 block text-sm font-semibold text-text"
                  >
                    Tiêu đề <span className="text-danger">*</span>
                  </label>
                  <input
                    id={`${formId}-subject`}
                    name="subject"
                    type="text"
                    required
                    value={subject}
                    onChange={(event) => {
                      setSubject(event.target.value)
                      clearFieldError('subject')
                    }}
                    aria-invalid={Boolean(fieldErrors.subject)}
                    aria-describedby={fieldErrors.subject ? `${formId}-subject-error` : undefined}
                    placeholder={
                      activeTab === 'complaint'
                        ? 'Tóm tắt vấn đề bạn cần phản ánh'
                        : 'Ví dụ: Tư vấn khóa học FPV cơ bản'
                    }
                    className="bay-input w-full px-3.5 py-2.5 text-sm"
                  />
                  {fieldErrors.subject ? (
                    <p
                      id={`${formId}-subject-error`}
                      className="mt-1 text-xs font-medium text-danger"
                    >
                      {fieldErrors.subject}
                    </p>
                  ) : null}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${formId}-message`}
                      className="block text-sm font-semibold text-text"
                    >
                      Nội dung <span className="text-danger">*</span>
                    </label>
                    <span className="font-mono text-xs text-muted">
                      {message.length}/{CONTACT_MESSAGE_MAX_LENGTH}
                    </span>
                  </div>
                  <textarea
                    id={`${formId}-message`}
                    name="message"
                    rows={5}
                    required
                    maxLength={CONTACT_MESSAGE_MAX_LENGTH}
                    value={message}
                    onChange={(event) => {
                      setMessage(event.target.value)
                      clearFieldError('message')
                    }}
                    aria-invalid={Boolean(fieldErrors.message)}
                    aria-describedby={fieldErrors.message ? `${formId}-message-error` : undefined}
                    placeholder={
                      activeTab === 'complaint'
                        ? 'Mô tả chi tiết sự việc, thời gian xảy ra và mong muốn hỗ trợ của bạn...'
                        : 'Nhập câu hỏi hoặc nhu cầu tư vấn của bạn...'
                    }
                    className="bay-input w-full px-3.5 py-2.5 text-sm leading-relaxed"
                  />
                  {fieldErrors.message ? (
                    <p
                      id={`${formId}-message-error`}
                      className="mt-1 text-xs font-medium text-danger"
                    >
                      {fieldErrors.message}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-text">
                    <input
                      id={`${formId}-consent`}
                      name="consentConfirmed"
                      type="checkbox"
                      checked={consentConfirmed}
                      onChange={(event) => {
                        setConsentConfirmed(event.target.checked)
                        clearFieldError('consentConfirmed')
                      }}
                      aria-invalid={Boolean(fieldErrors.consentConfirmed)}
                      aria-describedby={
                        fieldErrors.consentConfirmed ? `${formId}-consent-error` : undefined
                      }
                      className="mt-1 h-4 w-4 shrink-0 accent-accent"
                    />
                    <span>
                      Tôi đồng ý cho {companyInfo.siteName} tiếp nhận và xử lý thông tin cá nhân để
                      phản hồi yêu cầu này theo{' '}
                      <Link
                        href={privacyPolicyHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-accent-text underline underline-offset-2 hover:opacity-85"
                      >
                        Chính sách bảo mật
                      </Link>
                      .
                    </span>
                  </label>
                  {fieldErrors.consentConfirmed ? (
                    <p
                      id={`${formId}-consent-error`}
                      className="mt-1.5 text-xs font-medium text-danger"
                    >
                      {fieldErrors.consentConfirmed}
                    </p>
                  ) : null}
                </div>

                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={isSubmitting}
                    dataTestId="contact-submit-btn"
                    className="w-full sm:w-auto"
                  >
                    {isSubmitting ? 'Đang gửi yêu cầu...' : currentTabConfig.submitLabel}
                  </Button>
                </div>
              </form>
            )}
          </div>

          {/* Company Info Column — order-last on mobile, left column (order-first) on desktop */}
          <aside
            data-testid="contact-company-column"
            className="order-last space-y-6 lg:order-first lg:col-span-5"
          >
            <div className="space-y-5 rounded-[2px] border border-border bg-bg p-6 sm:p-8">
              <div className="space-y-1.5 border-b border-border pb-4">
                <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
                  THÔNG TIN ĐƠN VỊ
                </p>
                <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                  {companyInfo.companyName || companyInfo.siteName}
                </h2>
              </div>

              <dl className="space-y-4 text-sm">
                {companyInfo.address ? (
                  <div>
                    <dt className="font-mono text-xs uppercase tracking-wider text-muted">
                      Địa chỉ
                    </dt>
                    <dd
                      data-testid="contact-info-address"
                      className="mt-1 leading-relaxed text-text"
                    >
                      {companyInfo.address}
                    </dd>
                  </div>
                ) : null}

                {companyInfo.hotline && companyInfo.hotlineHref ? (
                  <div>
                    <dt className="font-mono text-xs uppercase tracking-wider text-muted">
                      Điện thoại
                    </dt>
                    <dd className="mt-1">
                      <a
                        href={companyInfo.hotlineHref}
                        data-testid="contact-info-phone"
                        className="font-semibold text-accent-text underline-offset-2 hover:underline"
                      >
                        {companyInfo.hotline}
                      </a>
                    </dd>
                  </div>
                ) : null}

                {companyInfo.email ? (
                  <div>
                    <dt className="font-mono text-xs uppercase tracking-wider text-muted">Email</dt>
                    <dd className="mt-1">
                      <a
                        href={`mailto:${companyInfo.email}`}
                        data-testid="contact-info-email"
                        className="break-all font-semibold text-accent-text underline-offset-2 hover:underline"
                      >
                        {companyInfo.email}
                      </a>
                    </dd>
                  </div>
                ) : null}

                {companyInfo.zaloUrl ? (
                  <div>
                    <dt className="font-mono text-xs uppercase tracking-wider text-muted">Zalo</dt>
                    <dd className="mt-1">
                      <a
                        href={companyInfo.zaloUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="contact-info-zalo"
                        className="font-semibold text-accent-text underline underline-offset-2 hover:opacity-85"
                      >
                        Nhắn Zalo tư vấn trực tiếp →
                      </a>
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>

            {safeMapEmbedUrl ? (
              <div
                data-testid="contact-map-card"
                className="overflow-hidden rounded-[2px] border border-border bg-bg"
              >
                <div className="border-b border-border px-5 py-3">
                  <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
                    {mapTitle}
                  </p>
                </div>
                <iframe
                  src={safeMapEmbedUrl}
                  title={`Bản đồ ${mapTitle} ${companyInfo.siteName}`}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  data-testid="contact-map-iframe"
                  className="block h-[260px] w-full border-0"
                />
              </div>
            ) : null}
          </aside>
        </div>
      </Container>
    </section>
  )
}
