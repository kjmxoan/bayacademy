'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

export function StarterContentNavLinkClient() {
  const pathname = usePathname()
  const isActive =
    pathname === '/admin/noi-dung-khoi-tao' || pathname.startsWith('/admin/noi-dung-khoi-tao/')

  return (
    <div className="bay-stats-nav-group">
      <div className="bay-stats-nav-label">Hệ thống</div>
      <Link
        href="/admin/noi-dung-khoi-tao"
        className={`bay-stats-nav-link${isActive ? ' bay-stats-nav-link--active' : ''}`}
        aria-current={isActive ? 'page' : undefined}
        data-testid="nav-starter-content-link"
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
          <ellipse cx="12" cy="5" rx="9" ry="3" />
          <path d="M3 5v14a9 3 0 0 0 18 0V5" />
          <path d="M3 12a9 3 0 0 0 18 0" />
        </svg>
        <span>Nạp nội dung khởi tạo</span>
      </Link>
    </div>
  )
}
