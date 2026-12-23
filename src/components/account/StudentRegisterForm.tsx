'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'

import { STUDENT_AUTH_CHANGE_EVENT, STUDENT_MIN_PASSWORD_LENGTH } from '@/domain/student/shared'

import { GoogleSignInSection } from './GoogleSignInButton'

export interface StudentRegisterFormProps {
  consentText: string
  googleLoginAvailable?: boolean
  nextPath?: string
  googleAlertMessage?: string | null
}

interface RegisterApiResponse {
  ok?: boolean
  error?: string
  fieldErrors?: Record<string, string>
}

export function StudentRegisterForm({
  consentText,
  googleLoginAvailable = false,
  nextPath = '/account/',
  googleAlertMessage = null,
}: StudentRegisterFormProps) {
  const router = useRouter()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [consentConfirmed, setConsentConfirmed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    setFieldErrors({})

    const nextClientErrors: Record<string, string> = {}
    if (fullName.trim().length < 2) {
      nextClientErrors.fullName = 'Vui lòng nhập họ và tên từ 2 đến 80 ký tự.'
    }
    if (!email.trim()) {
      nextClientErrors.email = 'Vui lòng nhập địa chỉ email.'
    }
    if (!phone.trim()) {
      nextClientErrors.phone = 'Vui lòng nhập số điện thoại.'
    }
    if (password.length < STUDENT_MIN_PASSWORD_LENGTH) {
      nextClientErrors.password = `Mật khẩu phải có ít nhất ${STUDENT_MIN_PASSWORD_LENGTH} ký tự.`
    }
    if (password !== confirmPassword) {
      nextClientErrors.confirmPassword = 'Mật khẩu nhập lại không khớp.'
    }
    if (!consentConfirmed) {
      nextClientErrors.consentConfirmed =
        'Bạn cần đồng ý với Chính sách bảo mật để đăng ký tài khoản.'
    }

    if (Object.keys(nextClientErrors).length > 0) {
      setFieldErrors(nextClientErrors)
      setFormError(Object.values(nextClientErrors)[0] ?? 'Vui lòng kiểm tra lại thông tin.')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/student-auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          email,
          phone,
          password,
          confirmPassword,
          consentConfirmed,
        }),
      })

      const data = (await res.json().catch(() => ({}))) as RegisterApiResponse
      if (!res.ok || !data.ok) {
        setFieldErrors(data.fieldErrors ?? {})
        setFormError(data.error ?? 'Không thể đăng ký tài khoản. Vui lòng kiểm tra lại thông tin.')
        setSubmitting(false)
        return
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(STUDENT_AUTH_CHANGE_EVENT))
      }
      router.push('/account/')
      router.refresh()
    } catch {
      setFormError('Không thể kết nối máy chủ. Vui lòng thử lại sau ít phút.')
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-5 rounded-card border border-border bg-card p-6 text-text shadow-sm sm:p-8">
      {googleAlertMessage ? (
        <div
          role="alert"
          data-testid="google-auth-alert"
          className="rounded-btn border border-danger/35 bg-danger-bg px-4 py-3 text-sm font-medium text-danger"
        >
          {googleAlertMessage}
        </div>
      ) : null}

      {googleLoginAvailable ? <GoogleSignInSection nextPath={nextPath} showRegisterLegal /> : null}

      <form
        onSubmit={handleSubmit}
        noValidate
        data-testid="student-register-form"
        className="space-y-5"
      >
        {formError ? (
          <div
            role="alert"
            data-testid="register-form-error"
            className="rounded-btn border border-danger/35 bg-danger-bg px-4 py-3 text-sm font-medium text-danger"
          >
            {formError}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label htmlFor="register-fullName" className="block text-sm font-semibold text-text">
            Họ và tên <span className="text-danger">*</span>
          </label>
          <input
            id="register-fullName"
            name="fullName"
            type="text"
            autoComplete="name"
            required
            value={fullName}
            disabled={submitting}
            aria-invalid={Boolean(fieldErrors.fullName)}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nguyễn Văn An"
            className="bay-input min-h-[46px] w-full px-3.5 py-2.5 text-sm"
          />
          {fieldErrors.fullName ? (
            <p className="text-xs font-medium text-danger">{fieldErrors.fullName}</p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="register-email" className="block text-sm font-semibold text-text">
              Email <span className="text-danger">*</span>
            </label>
            <input
              id="register-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.email)}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hocvien@example.com"
              className="bay-input min-h-[46px] w-full px-3.5 py-2.5 text-sm"
            />
            {fieldErrors.email ? (
              <p className="text-xs font-medium text-danger">{fieldErrors.email}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="register-phone" className="block text-sm font-semibold text-text">
              Số điện thoại <span className="text-danger">*</span>
            </label>
            <input
              id="register-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              required
              value={phone}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.phone)}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0912345678"
              className="bay-input min-h-[46px] w-full px-3.5 py-2.5 text-sm"
            />
            {fieldErrors.phone ? (
              <p className="text-xs font-medium text-danger">{fieldErrors.phone}</p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="register-password" className="block text-sm font-semibold text-text">
              Mật khẩu <span className="text-danger">*</span>
            </label>
            <input
              id="register-password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={STUDENT_MIN_PASSWORD_LENGTH}
              value={password}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.password)}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 8 ký tự"
              className="bay-input min-h-[46px] w-full px-3.5 py-2.5 text-sm"
            />
            {fieldErrors.password ? (
              <p className="text-xs font-medium text-danger">{fieldErrors.password}</p>
            ) : (
              <p className="text-xs text-muted">Tối thiểu {STUDENT_MIN_PASSWORD_LENGTH} ký tự.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="register-confirmPassword"
              className="block text-sm font-semibold text-text"
            >
              Nhập lại mật khẩu <span className="text-danger">*</span>
            </label>
            <input
              id="register-confirmPassword"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              disabled={submitting}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Nhập lại mật khẩu"
              className="bay-input min-h-[46px] w-full px-3.5 py-2.5 text-sm"
            />
            {fieldErrors.confirmPassword ? (
              <p className="text-xs font-medium text-danger">{fieldErrors.confirmPassword}</p>
            ) : null}
          </div>
        </div>

        <div className="space-y-1.5 rounded-btn border border-border bg-surface p-4">
          <label
            htmlFor="register-consent"
            className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-text"
          >
            <input
              id="register-consent"
              name="consentConfirmed"
              type="checkbox"
              checked={consentConfirmed}
              disabled={submitting}
              onChange={(e) => setConsentConfirmed(e.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 accent-accent"
            />
            <span>
              {consentText}{' '}
              <Link
                href="/privacy-policy"
                target="_blank"
                className="font-semibold text-text underline underline-offset-2 hover:text-accent-hover"
              >
                Xem Chính sách bảo mật
              </Link>
              .
            </span>
          </label>
          {fieldErrors.consentConfirmed ? (
            <p className="text-xs font-medium text-danger">{fieldErrors.consentConfirmed}</p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={submitting}
          data-testid="register-submit-btn"
          className="bay-btn-primary inline-flex min-h-[48px] w-full items-center justify-center rounded-btn px-6 py-3 text-sm font-semibold disabled:opacity-60"
        >
          {submitting ? 'Đang tạo tài khoản...' : 'Đăng ký tài khoản'}
        </button>

        <p className="text-center text-sm text-muted">
          Đã có tài khoản?{' '}
          <Link
            href="/login/"
            className="font-semibold text-text underline underline-offset-2 hover:text-accent-hover"
          >
            Đăng nhập
          </Link>
        </p>
      </form>
    </div>
  )
}
