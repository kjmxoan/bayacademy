'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

export function PrivacyRequestsNavLinkClient() {
  const pathname = usePathname()
  const isActive =
    pathname === '/admin/du-lieu-ca-nhan' || pathname.startsWith('/admin/du-lieu-ca-nhan/')

  return (
    <div className="bay-stats-nav-group">
      <div className="bay-stats-nav-label">Bảo mật &amp; Pháp lý</div>
      <Link
        href="/admin/du-lieu-ca-nhan"
        className={`bay-stats-nav-link${isActive ? ' bay-stats-nav-link--active' : ''}`}
        aria-current={isActive ? 'page' : undefined}
        data-testid="nav-privacy-requests-link"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
        <span>Yêu cầu dữ liệu cá nhân</span>
      </Link>
    </div>
  )
}
