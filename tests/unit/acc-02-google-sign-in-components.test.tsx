// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { StudentAccountClient } from '@/components/account/StudentAccountClient'
import { StudentLoginForm } from '@/components/account/StudentLoginForm'
import { StudentRegisterForm } from '@/components/account/StudentRegisterForm'
import { SiteSettingsGoogleOAuthWarningField } from '@/components/admin/SiteSettingsGoogleOAuthWarningField'
import { GOOGLE_ACCOUNT_SECURITY_NOTICE, type StudentPublicProfile } from '@/domain/student/shared'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
    [key: string]: unknown
  }) => React.createElement('a', { href, ...rest }, children),
}))

describe('ACC-02 — Google Sign-In UI components (login, register, account & admin env warning)', () => {
  let container: HTMLDivElement
  let root: Root
  const prevGoogleClientId = process.env.GOOGLE_OAUTH_CLIENT_ID
  const prevGoogleClientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    if (prevGoogleClientId === undefined) {
      delete process.env.GOOGLE_OAUTH_CLIENT_ID
    } else {
      process.env.GOOGLE_OAUTH_CLIENT_ID = prevGoogleClientId
    }
    if (prevGoogleClientSecret === undefined) {
      delete process.env.GOOGLE_OAUTH_CLIENT_SECRET
    } else {
      process.env.GOOGLE_OAUTH_CLIENT_SECRET = prevGoogleClientSecret
    }
  })

  it('StudentLoginForm hides Google button when unavailable and renders button, divider, and role="alert" when available', () => {
    act(() => {
      root.render(<StudentLoginForm nextPath="/account/" googleLoginAvailable={false} />)
    })
    expect(container.querySelector('[data-testid="google-auth-btn"]')).toBeNull()
    expect(container.textContent).not.toContain('hoặc dùng email')

    act(() => {
      root.render(
        <StudentLoginForm
          nextPath="/courses/fpv/"
          googleLoginAvailable={true}
          googleAlertMessage="Bạn đã hủy đăng nhập bằng Google."
        />,
      )
    })

    const googleBtn = container.querySelector<HTMLAnchorElement>('[data-testid="google-auth-btn"]')
    expect(googleBtn).not.toBeNull()
    expect(googleBtn!.textContent).toContain('Tiếp tục với Google')
    expect(googleBtn!.getAttribute('href')).toBe(
      '/api/student-auth/google/start?next=%2Fcourses%2Ffpv%2F',
    )
    expect(container.textContent).toContain('hoặc dùng email')

    const alert = container.querySelector('[role="alert"][data-testid="google-auth-alert"]')
    expect(alert).not.toBeNull()
    expect(alert!.textContent).toContain('Bạn đã hủy đăng nhập bằng Google.')
  })

  it('StudentRegisterForm renders Google button + legal consent line with links to terms & privacy when available', () => {
    act(() => {
      root.render(
        <StudentRegisterForm consentText="Đồng ý chính sách." googleLoginAvailable={false} />,
      )
    })
    expect(container.querySelector('[data-testid="google-auth-btn"]')).toBeNull()

    act(() => {
      root.render(
        <StudentRegisterForm consentText="Đồng ý chính sách." googleLoginAvailable={true} />,
      )
    })

    const googleBtn = container.querySelector<HTMLAnchorElement>('[data-testid="google-auth-btn"]')
    expect(googleBtn).not.toBeNull()
    expect(googleBtn!.getAttribute('href')).toBe(
      '/api/student-auth/google/start?next=%2Faccount%2F',
    )
    expect(container.textContent).toContain('hoặc dùng email')

    const legalLine = container.querySelector('[data-testid="google-register-legal"]')
    expect(legalLine).not.toBeNull()
    expect(legalLine!.textContent).toContain(
      'Bằng việc tiếp tục với Google, bạn đồng ý với Điều khoản sử dụng và Chính sách bảo mật',
    )
    expect(legalLine!.querySelector('a[href="/terms-of-use"]')).not.toBeNull()
    expect(legalLine!.querySelector('a[href="/privacy-policy"]')).not.toBeNull()
  })

  it('StudentAccountClient displays linked Google badge, hides password form for authProvider=google, shows one-time security notice, and keeps password form for verified linked password accounts', () => {
    const googleProfile: StudentPublicProfile = {
      id: 1,
      fullName: 'Nguyễn Hoàng An',
      email: 'an@example.com',
      phone: '',
      emailVerified: true,
      authProvider: 'google',
      googleLinked: true,
      consentAt: '2026-12-23T00:00:00.000Z',
    }

    act(() => {
      root.render(
        <StudentAccountClient
          initialProfile={googleProfile}
          registrations={[]}
          initialGoogleSecurityNotice={true}
        />,
      )
    })

    expect(
      container.querySelector('[data-testid="account-google-linked-badge"]')?.textContent,
    ).toContain('Đã liên kết Google')
    expect(container.querySelector('[data-testid="account-password-form"]')).toBeNull()
    expect(
      container.querySelector('[data-testid="account-google-no-password"]')?.textContent,
    ).toContain('Bạn đăng nhập bằng Google nên không cần mật khẩu.')
    const secNotice = container.querySelector('[data-testid="account-google-security-notice"]')
    expect(secNotice?.textContent).toContain(GOOGLE_ACCOUNT_SECURITY_NOTICE)

    // Existing verified password account that also linked Google keeps password form AND shows badge
    const hybridProfile: StudentPublicProfile = {
      ...googleProfile,
      authProvider: 'password',
      googleLinked: true,
    }
    act(() => {
      root.render(
        <StudentAccountClient
          key="hybrid"
          initialProfile={hybridProfile}
          registrations={[]}
          initialGoogleSecurityNotice={false}
        />,
      )
    })

    expect(container.querySelector('[data-testid="account-google-linked-badge"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="account-password-form"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="account-google-no-password"]')).toBeNull()
    expect(container.querySelector('[data-testid="account-google-security-notice"]')).toBeNull()
  })

  it('SiteSettingsGoogleOAuthWarningField shows warning when server env is missing and hides when both env vars exist', () => {
    delete process.env.GOOGLE_OAUTH_CLIENT_ID
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET

    act(() => {
      root.render(<SiteSettingsGoogleOAuthWarningField />)
    })
    const warning = container.querySelector('[data-testid="site-settings-google-oauth-warning"]')
    expect(warning).not.toBeNull()
    expect(warning!.textContent).toContain(
      'Chưa cấu hình GOOGLE_OAUTH_CLIENT_ID/SECRET trên server',
    )

    process.env.GOOGLE_OAUTH_CLIENT_ID = 'client-id'
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'client-secret'

    act(() => {
      root.render(<SiteSettingsGoogleOAuthWarningField />)
    })
    expect(container.querySelector('[data-testid="site-settings-google-oauth-warning"]')).toBeNull()
  })
})
