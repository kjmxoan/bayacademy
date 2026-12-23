'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'

import { GENERIC_LOGIN_ERROR_MESSAGE, STUDENT_AUTH_CHANGE_EVENT } from '@/domain/student/shared'

import { GoogleSignInSection } from './GoogleSignInButton'

export interface StudentLoginFormProps {
  nextPath: string
  googleLoginAvailable?: boolean
  googleAlertMessage?: string | null
}

interface LoginApiResponse {
  ok?: boolean
  error?: string
}

export function StudentLoginForm({
  nextPath,
  googleLoginAvailable = false,
  googleAlertMessage = null,
}: StudentLoginFormProps) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)

    if (!email.trim() || !password) {
      setFormError('Vui lòng nhập đầy đủ email và mật khẩu.')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/student-auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })

      const data = (await res.json().catch(() => ({}))) as LoginApiResponse
      if (!res.ok || !data.ok) {
        setFormError(data.error ?? GENERIC_LOGIN_ERROR_MESSAGE)
        setSubmitting(false)
        return
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(STUDENT_AUTH_CHANGE_EVENT))
      }
      router.push(nextPath)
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

      {googleLoginAvailable ? <GoogleSignInSection nextPath={nextPath} /> : null}

      <form
        onSubmit={handleSubmit}
        noValidate
        data-testid="student-login-form"
        className="space-y-5"
      >
        {formError ? (
          <div
            role="alert"
            data-testid="login-form-error"
            className="rounded-btn border border-danger/35 bg-danger-bg px-4 py-3 text-sm font-medium text-danger"
          >
            {formError}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label htmlFor="login-email" className="block text-sm font-semibold text-text">
            Email <span className="text-danger">*</span>
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            disabled={submitting}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="hocvien@example.com"
            className="bay-input min-h-[46px] w-full px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="login-password" className="block text-sm font-semibold text-text">
            Mật khẩu <span className="text-danger">*</span>
          </label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            disabled={submitting}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Nhập mật khẩu"
            className="bay-input min-h-[46px] w-full px-3.5 py-2.5 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          data-testid="login-submit-btn"
          className="bay-btn-primary inline-flex min-h-[48px] w-full items-center justify-center rounded-btn px-6 py-3 text-sm font-semibold disabled:opacity-60"
        >
          {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>

        <p className="text-center text-sm text-muted">
          Chưa có tài khoản học viên?{' '}
          <Link
            href="/register/"
            className="font-semibold text-text underline underline-offset-2 hover:text-accent-hover"
          >
            Đăng ký ngay
          </Link>
        </p>
      </form>
    </div>
  )
}
