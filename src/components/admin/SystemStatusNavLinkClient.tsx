'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

export function SystemStatusNavLinkClient() {
  const pathname = usePathname()
  const isActive =
    pathname === '/admin/tinh-trang-he-thong' || pathname.startsWith('/admin/tinh-trang-he-thong/')

  return (
    <div className="bay-stats-nav-group">
      <div className="bay-stats-nav-label">Vận hành &amp; Tích hợp</div>
      <Link
        href="/admin/tinh-trang-he-thong"
        className={`bay-stats-nav-link${isActive ? ' bay-stats-nav-link--active' : ''}`}
        aria-current={isActive ? 'page' : undefined}
        data-testid="nav-system-status-link"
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
          <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
        </svg>
        <span>Tích hợp &amp; Tình trạng</span>
      </Link>
    </div>
  )
}
