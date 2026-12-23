'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useRef, useState } from 'react'

import {
  buildStudentAccountAriaLabel,
  formatStudentInitial,
  formatStudentShortName,
  STUDENT_AUTH_CHANGE_EVENT,
  type StudentPublicProfile,
} from '@/domain/student/shared'

export function useStudentSession(enabled: boolean): {
  student: StudentPublicProfile | null
  loggingOut: boolean
  logout: (onComplete?: () => void) => Promise<void>
} {
  const pathname = usePathname() ?? ''
  const router = useRouter()
  const [student, setStudent] = useState<StudentPublicProfile | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)

  const refresh = useCallback(async () => {
    if (!enabled) {
      setStudent(null)
      return
    }
    try {
      const res = await fetch('/api/student-auth/me', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
      })
      if (!res.ok) {
        setStudent(null)
        return
      }
      const data = (await res.json().catch(() => ({}))) as {
        student?: StudentPublicProfile | null
      }
      setStudent(data.student ?? null)
    } catch {
      setStudent(null)
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) {
      return
    }
    let active = true
    const run = async () => {
      if (!active) return
      await refresh()
    }
    void run()

    const handleAuthChange = () => {
      void refresh()
    }
    window.addEventListener(STUDENT_AUTH_CHANGE_EVENT, handleAuthChange)
    return () => {
      active = false
      window.removeEventListener(STUDENT_AUTH_CHANGE_EVENT, handleAuthChange)
    }
  }, [enabled, pathname, refresh])

  const logout = useCallback(
    async (onComplete?: () => void) => {
      setLoggingOut(true)
      try {
        await fetch('/api/student-auth/logout', {
          method: 'POST',
          credentials: 'same-origin',
        })
      } finally {
        setStudent(null)
        setLoggingOut(false)
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event(STUDENT_AUTH_CHANGE_EVENT))
        }
        onComplete?.()
        if (pathname.startsWith('/account')) {
          router.push('/')
        }
        router.refresh()
      }
    },
    [pathname, router],
  )

  return { student: enabled ? student : null, loggingOut, logout }
}

export interface HeaderAccountMenuProps {
  student: StudentPublicProfile | null
  loggingOut: boolean
  onLogout: () => Promise<void>
  surface?: 'dark' | 'light'
}

export function HeaderAccountMenu({
  student,
  loggingOut,
  onLogout,
  surface = 'dark',
}: HeaderAccountMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) {
      return
    }
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  const isLight = surface === 'light'

  if (!student) {
    return (
      <div
        ref={containerRef}
        data-testid="header-account-slot"
        data-surface={surface}
        className="bay-header-account-slot"
      >
        <Link
          href="/login/"
          data-testid="header-login-link"
          aria-label="Đăng nhập"
          className="bay-header-account-trigger bay-header-account-trigger--guest"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            data-testid="header-account-guest-icon"
            className="bay-header-account-guest-icon"
          >
            <circle cx="12" cy="7" r="4" />
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          </svg>
          <span data-testid="header-account-label" className="bay-header-account-label">
            Đăng nhập
          </span>
        </Link>
      </div>
    )
  }

  const shortName = formatStudentShortName(student.fullName)
  const initial = formatStudentInitial(student.fullName, student.email)
  const accountAriaLabel = buildStudentAccountAriaLabel(student.fullName)

  return (
    <div
      ref={containerRef}
      data-testid="header-account-slot"
      data-surface={surface}
      className="bay-header-account-slot"
    >
      <button
        type="button"
        data-testid="header-account-menu-trigger"
        aria-label={accountAriaLabel}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((prev) => !prev)}
        className="bay-header-account-trigger bay-header-account-trigger--member"
      >
        <span
          data-testid="header-account-avatar"
          aria-hidden="true"
          className="bay-header-account-avatar"
        >
          {initial}
        </span>
        <span data-testid="header-account-label" className="bay-header-account-label">
          {shortName}
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          data-testid="header-account-chevron"
          data-open={menuOpen ? 'true' : undefined}
          className="bay-header-account-chevron"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {menuOpen ? (
        <div
          role="menu"
          data-testid="header-account-menu"
          className={
            isLight
              ? 'absolute right-0 top-[calc(100%+8px)] z-50 min-w-[200px] rounded-card border border-border bg-bg py-1.5 shadow-lg'
              : 'absolute right-0 top-[calc(100%+8px)] z-50 min-w-[200px] rounded-card border border-white/15 bg-black py-1.5 shadow-xl'
          }
        >
          <Link
            href="/account/"
            role="menuitem"
            data-testid="header-account-link"
            onClick={() => setMenuOpen(false)}
            className={
              isLight
                ? 'block px-4 py-2.5 text-sm text-text transition-colors hover:bg-surface'
                : 'block px-4 py-2.5 text-sm text-white/90 transition-colors hover:bg-white/10 hover:text-white'
            }
          >
            Tài khoản của tôi
          </Link>
          <button
            type="button"
            role="menuitem"
            data-testid="header-logout-btn"
            disabled={loggingOut}
            onClick={() => {
              setMenuOpen(false)
              void onLogout()
            }}
            className={
              isLight
                ? 'block w-full px-4 py-2.5 text-left text-sm text-muted transition-colors hover:bg-surface hover:text-text disabled:opacity-60'
                : 'block w-full px-4 py-2.5 text-left text-sm text-white/80 transition-colors hover:bg-white/10 hover:text-accent-text disabled:opacity-60'
            }
          >
            {loggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
