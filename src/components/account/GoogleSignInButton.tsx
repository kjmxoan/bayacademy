'use client'

import Link from 'next/link'
import React from 'react'

export interface GoogleSignInSectionProps {
  nextPath?: string
  showRegisterLegal?: boolean
}

/**
 * ACC-02: Official Google Identity branded button (4-color G SVG via CSS classes — zero hex in TSX,
 * white background, gray border, 44px height) + divider "hoặc dùng email".
 * Uses a native `<a>` link (not `next/link`) because `/api/student-auth/google/start` responds with 302 to Google.
 */
export function GoogleSignInSection({
  nextPath = '/account/',
  showRegisterLegal = false,
}: GoogleSignInSectionProps) {
  const startHref = `/api/student-auth/google/start?next=${encodeURIComponent(nextPath)}`

  return (
    <div className="space-y-4">
      <a href={startHref} data-testid="google-auth-btn" className="bay-google-auth-btn">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
          <path
            className="bay-google-logo-blue"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          />
          <path
            className="bay-google-logo-green"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          />
          <path
            className="bay-google-logo-yellow"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
          />
          <path
            className="bay-google-logo-red"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          />
        </svg>
        <span>Tiếp tục với Google</span>
      </a>

      {showRegisterLegal ? (
        <p
          data-testid="google-register-legal"
          className="text-center text-xs leading-relaxed text-muted"
        >
          Bằng việc tiếp tục với Google, bạn đồng ý với{' '}
          <Link
            href="/terms-of-use"
            className="font-semibold text-text underline underline-offset-2 hover:text-accent-hover"
          >
            Điều khoản sử dụng
          </Link>{' '}
          và{' '}
          <Link
            href="/privacy-policy"
            className="font-semibold text-text underline underline-offset-2 hover:text-accent-hover"
          >
            Chính sách bảo mật
          </Link>
        </p>
      ) : null}

      <div className="bay-auth-divider" aria-hidden="true">
        <span>hoặc dùng email</span>
      </div>
    </div>
  )
}
