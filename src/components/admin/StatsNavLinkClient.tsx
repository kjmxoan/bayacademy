'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

export function StatsNavLinkClient() {
  const pathname = usePathname()
  const isActive = pathname === '/admin/thong-ke' || pathname.startsWith('/admin/thong-ke/')

  return (
    <div className="bay-stats-nav-group">
      <div className="bay-stats-nav-label">Báo cáo &amp; Thống kê</div>
      <Link
        href="/admin/thong-ke"
        className={`bay-stats-nav-link${isActive ? ' bay-stats-nav-link--active' : ''}`}
        aria-current={isActive ? 'page' : undefined}
        data-testid="nav-stats-link"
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
          <path d="M3 3v18h18" />
          <path d="M18 17V9" />
          <path d="M13 17V5" />
          <path d="M8 17v-3" />
        </svg>
        <span>Thống kê tuyển sinh</span>
      </Link>
    </div>
  )
}
