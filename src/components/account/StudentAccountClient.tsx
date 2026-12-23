'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'

import {
  GOOGLE_ACCOUNT_SECURITY_NOTICE,
  GOOGLE_NO_PASSWORD_MESSAGE,
  STUDENT_AUTH_CHANGE_EVENT,
  STUDENT_MIN_PASSWORD_LENGTH,
  type StudentCourseRegistrationItem,
  type StudentPublicProfile,
} from '@/domain/student/shared'

export interface StudentAccountClientProps {
  initialProfile: StudentPublicProfile
  registrations: StudentCourseRegistrationItem[]
  initialGoogleSecurityNotice?: boolean
}

function getStatusBadgeClasses(status: string): string {
  switch (status) {
    case 'PAID':
    case 'COMPLETED':
      return 'border-success/35 bg-success-bg text-success'
    case 'HELD':
      return 'border-accent bg-accent text-accent-on'
    case 'CANCELLED':
      return 'border-border bg-surface text-muted'
    default:
      return 'border-border-strong/30 bg-card text-text'
  }
}

export function StudentAccountClient({
  initialProfile,
  registrations,
  initialGoogleSecurityNotice = false,
}: StudentAccountClientProps) {
  const router = useRouter()
  const [profile, setProfile] = useState<StudentPublicProfile>(initialProfile)
  const [fullName, setFullName] = useState(initialProfile.fullName)
  const [phone, setPhone] = useState(initialProfile.phone)
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileNotice, setProfileNotice] = useState<{
    tone: 'success' | 'error'
    text: string
  } | null>(null)
  const [profileFieldErrors, setProfileFieldErrors] = useState<Record<string, string>>({})

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordNotice, setPasswordNotice] = useState<{
    tone: 'success' | 'error'
    text: string
  } | null>(null)
  const [passwordFieldErrors, setPasswordFieldErrors] = useState<Record<string, string>>({})

  const [loggingOut, setLoggingOut] = useState(false)

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await fetch('/api/student-auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      })
    } finally {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(STUDENT_AUTH_CHANGE_EVENT))
      }
      router.push('/')
      router.refresh()
    }
  }

  const handleSaveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setProfileNotice(null)
    setProfileFieldErrors({})
    setProfileSaving(true)

    try {
      const res = await fetch('/api/student-auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, phone }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        student?: StudentPublicProfile
        message?: string
        error?: string
        fieldErrors?: Record<string, string>
      }

      if (!res.ok || !data.ok || !data.student) {
        setProfileFieldErrors(data.fieldErrors ?? {})
        setProfileNotice({
          tone: 'error',
          text: data.error ?? 'Không thể cập nhật hồ sơ. Vui lòng kiểm tra lại.',
        })
        setProfileSaving(false)
        return
      }

      setProfile(data.student)
      setFullName(data.student.fullName)
      setPhone(data.student.phone)
      setProfileNotice({ tone: 'success', text: data.message ?? 'Đã cập nhật thông tin hồ sơ.' })
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(STUDENT_AUTH_CHANGE_EVENT))
      }
      router.refresh()
    } catch {
      setProfileNotice({ tone: 'error', text: 'Không thể kết nối máy chủ. Vui lòng thử lại.' })
    } finally {
      setProfileSaving(false)
    }
  }

  const handleChangePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPasswordNotice(null)
    setPasswordFieldErrors({})

    if (newPassword.length < STUDENT_MIN_PASSWORD_LENGTH) {
      const msg = `Mật khẩu mới phải có ít nhất ${STUDENT_MIN_PASSWORD_LENGTH} ký tự.`
      setPasswordFieldErrors({ newPassword: msg })
      setPasswordNotice({ tone: 'error', text: msg })
      return
    }
    if (newPassword !== confirmNewPassword) {
      const msg = 'Mật khẩu mới nhập lại không khớp.'
      setPasswordFieldErrors({ confirmNewPassword: msg })
      setPasswordNotice({ tone: 'error', text: msg })
      return
    }

    setPasswordSaving(true)
    try {
      const res = await fetch('/api/student-auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword, confirmNewPassword }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        message?: string
        error?: string
        fieldErrors?: Record<string, string>
      }

      if (!res.ok || !data.ok) {
        setPasswordFieldErrors(data.fieldErrors ?? {})
        setPasswordNotice({
          tone: 'error',
          text: data.error ?? 'Không thể đổi mật khẩu. Vui lòng kiểm tra lại.',
        })
        setPasswordSaving(false)
        return
      }

      setCurrentPassword('')
      setNewPassword('')
      setConfirmNewPassword('')
      setPasswordNotice({ tone: 'success', text: data.message ?? 'Đổi mật khẩu thành công.' })
    } catch {
      setPasswordNotice({ tone: 'error', text: 'Không thể kết nối máy chủ. Vui lòng thử lại.' })
    } finally {
      setPasswordSaving(false)
    }
  }

  return (
    <div className="space-y-8" data-testid="student-account-page">
      {initialGoogleSecurityNotice ? (
        <div
          role="status"
          data-testid="account-google-security-notice"
          className="rounded-btn border border-warning/35 bg-warning-bg px-4 py-3.5 text-sm font-medium text-warning"
        >
          {GOOGLE_ACCOUNT_SECURITY_NOTICE}
        </div>
      ) : null}

      {/* Top account bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-border bg-card p-5 sm:p-6">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              className="font-heading text-xl font-bold text-text"
              data-testid="account-display-name"
            >
              {profile.fullName}
            </h2>
            <span className="inline-flex items-center rounded-chip border border-border bg-surface px-2.5 py-0.5 font-mono text-xs text-text">
              {profile.emailVerified ? 'Email đã xác thực' : 'Chưa xác thực email'}
            </span>
            {profile.googleLinked ? (
              <span
                data-testid="account-google-linked-badge"
                className="inline-flex items-center rounded-chip border border-success/35 bg-success-bg px-2.5 py-0.5 font-mono text-xs font-medium text-success"
              >
                Đã liên kết Google
              </span>
            ) : null}
          </div>
          <p className="break-all font-mono text-xs text-muted sm:text-[13px]">
            {profile.email}
            {profile.phone ? ` · ${profile.phone}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          data-testid="account-logout-btn"
          className="bay-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-btn px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60"
        >
          {loggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}
        </button>
      </div>

      {/* My Courses / Registrations */}
      <section
        aria-labelledby="account-courses-heading"
        data-testid="account-courses-section"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-text">
              LỊCH SỬ ĐĂNG KÝ
            </p>
            <h2
              id="account-courses-heading"
              className="mt-1 font-heading text-2xl font-bold text-text"
            >
              Khóa học của tôi
            </h2>
          </div>
          <span className="font-mono text-xs text-muted">{registrations.length} phiếu đăng ký</span>
        </div>

        {registrations.length === 0 ? (
          <div
            data-testid="account-courses-empty"
            className="rounded-card border border-border bg-card p-8 text-center"
          >
            <p className="font-heading text-lg font-bold text-text">
              Bạn chưa có khóa học nào được ghi nhận
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              Khi bạn đăng ký khóa học hoặc lớp khai giảng trong trạng thái đã đăng nhập, thông tin
              lớp học và trạng thái phiếu sẽ hiển thị tại đây.
            </p>
            <div className="mt-6">
              <Link
                href="/courses/"
                data-testid="account-explore-courses-btn"
                className="bay-btn-primary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-btn px-6 py-3 text-sm font-semibold"
              >
                <span>Khám phá khóa học</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        ) : (
          <div data-testid="account-courses-list" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {registrations.map((reg) => (
              <article
                key={reg.id}
                data-testid="account-registration-card"
                data-registration-code={reg.code}
                className="flex h-full flex-col rounded-card border border-border bg-card p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="font-mono text-xs text-muted">{reg.code}</span>
                  <span
                    data-testid="account-registration-status"
                    className={`inline-flex items-center rounded-chip border px-2.5 py-0.5 font-mono text-xs font-medium ${getStatusBadgeClasses(reg.status)}`}
                  >
                    {reg.statusLabel}
                  </span>
                </div>

                <h3 className="mt-2 font-heading text-xl font-bold leading-snug text-text">
                  {reg.courseTitle}
                </h3>

                <dl className="mt-4 grid grid-cols-1 gap-2 border-t border-border pt-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-mono text-xs text-muted">Lớp học</dt>
                    <dd className="mt-0.5 font-medium text-text">
                      {reg.className ?? reg.typeLabel}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-xs text-muted">Ngày khai giảng</dt>
                    <dd className="mt-0.5 font-medium text-text">
                      {reg.startDateLabel ?? 'Chờ lịch khai giảng'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="font-mono text-xs text-muted">Địa điểm</dt>
                    <dd className="mt-0.5 font-medium text-text">
                      {reg.locationLabel ?? 'Theo lịch tư vấn viên xác nhận'}
                    </dd>
                  </div>
                </dl>

                {reg.courseHref ? (
                  <div className="mt-auto pt-5">
                    <Link
                      href={reg.courseHref}
                      className="bay-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-btn px-4 py-2 text-sm font-semibold transition-colors"
                    >
                      <span>Xem chi tiết khóa học</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Profile & Change Password */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Profile Form */}
        <section
          aria-labelledby="account-profile-heading"
          className="rounded-card border border-border bg-card p-6"
        >
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-text">HỒ SƠ</p>
          <h2
            id="account-profile-heading"
            className="mt-1 font-heading text-xl font-bold text-text"
          >
            Thông tin cá nhân
          </h2>

          <form
            onSubmit={handleSaveProfile}
            noValidate
            data-testid="account-profile-form"
            className="mt-5 space-y-4"
          >
            {profileNotice ? (
              <div
                role={profileNotice.tone === 'error' ? 'alert' : 'status'}
                data-testid="account-profile-notice"
                className={`rounded-btn border px-3.5 py-2.5 text-sm font-medium ${
                  profileNotice.tone === 'error'
                    ? 'border-danger/35 bg-danger-bg text-danger'
                    : 'border-success/35 bg-success-bg text-success'
                }`}
              >
                {profileNotice.text}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label htmlFor="profile-email" className="block text-sm font-semibold text-text">
                Email đăng nhập
              </label>
              <input
                id="profile-email"
                type="email"
                value={profile.email}
                readOnly
                disabled
                className="bay-input min-h-[44px] w-full cursor-not-allowed bg-surface px-3.5 py-2 text-sm text-muted"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-fullName" className="block text-sm font-semibold text-text">
                Họ và tên <span className="text-danger">*</span>
              </label>
              <input
                id="profile-fullName"
                name="fullName"
                type="text"
                required
                value={fullName}
                disabled={profileSaving}
                aria-invalid={Boolean(profileFieldErrors.fullName)}
                onChange={(e) => setFullName(e.target.value)}
                className="bay-input min-h-[44px] w-full px-3.5 py-2 text-sm"
              />
              {profileFieldErrors.fullName ? (
                <p className="text-xs font-medium text-danger">{profileFieldErrors.fullName}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-phone" className="block text-sm font-semibold text-text">
                Số điện thoại <span className="text-danger">*</span>
              </label>
              <input
                id="profile-phone"
                name="phone"
                type="tel"
                required
                value={phone}
                disabled={profileSaving}
                aria-invalid={Boolean(profileFieldErrors.phone)}
                onChange={(e) => setPhone(e.target.value)}
                className="bay-input min-h-[44px] w-full px-3.5 py-2 text-sm"
              />
              {profileFieldErrors.phone ? (
                <p className="text-xs font-medium text-danger">{profileFieldErrors.phone}</p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={profileSaving}
              data-testid="account-profile-submit"
              className="bay-btn-primary inline-flex min-h-[48px] items-center justify-center rounded-btn px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {profileSaving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </form>
        </section>

        {/* Change Password Form */}
        <section
          aria-labelledby="account-password-heading"
          className="rounded-card border border-border bg-card p-6"
        >
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-text">BẢO MẬT</p>
          <h2
            id="account-password-heading"
            className="mt-1 font-heading text-xl font-bold text-text"
          >
            Đổi mật khẩu
          </h2>

          {profile.authProvider === 'google' ? (
            <p
              data-testid="account-google-no-password"
              className="mt-5 rounded-btn border border-border bg-surface px-4 py-3.5 text-sm leading-relaxed text-muted"
            >
              {GOOGLE_NO_PASSWORD_MESSAGE}
            </p>
          ) : (
            <form
              onSubmit={handleChangePassword}
              noValidate
              data-testid="account-password-form"
              className="mt-5 space-y-4"
            >
              {passwordNotice ? (
                <div
                  role={passwordNotice.tone === 'error' ? 'alert' : 'status'}
                  data-testid="account-password-notice"
                  className={`rounded-btn border px-3.5 py-2.5 text-sm font-medium ${
                    passwordNotice.tone === 'error'
                      ? 'border-danger/35 bg-danger-bg text-danger'
                      : 'border-success/35 bg-success-bg text-success'
                  }`}
                >
                  {passwordNotice.text}
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label htmlFor="pwd-current" className="block text-sm font-semibold text-text">
                  Mật khẩu hiện tại <span className="text-danger">*</span>
                </label>
                <input
                  id="pwd-current"
                  name="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  disabled={passwordSaving}
                  aria-invalid={Boolean(passwordFieldErrors.currentPassword)}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="bay-input min-h-[44px] w-full px-3.5 py-2 text-sm"
                />
                {passwordFieldErrors.currentPassword ? (
                  <p className="text-xs font-medium text-danger">
                    {passwordFieldErrors.currentPassword}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pwd-new" className="block text-sm font-semibold text-text">
                  Mật khẩu mới <span className="text-danger">*</span>
                </label>
                <input
                  id="pwd-new"
                  name="newPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={STUDENT_MIN_PASSWORD_LENGTH}
                  value={newPassword}
                  disabled={passwordSaving}
                  aria-invalid={Boolean(passwordFieldErrors.newPassword)}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Tối thiểu 8 ký tự"
                  className="bay-input min-h-[44px] w-full px-3.5 py-2 text-sm"
                />
                {passwordFieldErrors.newPassword ? (
                  <p className="text-xs font-medium text-danger">
                    {passwordFieldErrors.newPassword}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pwd-confirm" className="block text-sm font-semibold text-text">
                  Nhập lại mật khẩu mới <span className="text-danger">*</span>
                </label>
                <input
                  id="pwd-confirm"
                  name="confirmNewPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmNewPassword}
                  disabled={passwordSaving}
                  aria-invalid={Boolean(passwordFieldErrors.confirmNewPassword)}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="bay-input min-h-[44px] w-full px-3.5 py-2 text-sm"
                />
                {passwordFieldErrors.confirmNewPassword ? (
                  <p className="text-xs font-medium text-danger">
                    {passwordFieldErrors.confirmNewPassword}
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={passwordSaving}
                data-testid="account-password-submit"
                className="bay-btn-secondary inline-flex min-h-[48px] items-center justify-center rounded-btn px-5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {passwordSaving ? 'Đang cập nhật...' : 'Đổi mật khẩu'}
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  )
}
