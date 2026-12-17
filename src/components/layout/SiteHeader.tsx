import Link from 'next/link'
import React from 'react'

import type { ResolvedNavigationItem } from '@/domain/navigation'
import type { SiteHeaderProps } from '@/lib/layout-props'

import { BrandMark } from './BrandMark'
import { MobileNavDrawer } from './MobileNavDrawer'

/**
 * Toggle header search input (submits GET `/courses/?q=...`).
 * Kept `false` in UI-01 because `/courses` does not yet handle `q`; UI-05 will flip this to `true`.
 */
export const ENABLE_HEADER_SEARCH = false

function isExternalHref(item: ResolvedNavigationItem): boolean {
  return item.openInNewTab || item.href.startsWith('http://') || item.href.startsWith('https://')
}

function NavLink({ item, className }: { item: ResolvedNavigationItem; className?: string }) {
  if (isExternalHref(item)) {
    return (
      <a href={item.href} target="_blank" rel="noopener noreferrer" className={className}>
        {item.label}
      </a>
    )
  }

  return (
    <Link href={item.href} className={className}>
      {item.label}
    </Link>
  )
}

function DesktopSubnavList({
  items,
  isRoot = false,
}: {
  items: readonly ResolvedNavigationItem[]
  isRoot?: boolean
}) {
  return (
    <ul className={isRoot ? 'legacy-subnav' : undefined}>
      {items.map((node) => (
        <li key={`${node.label}-${node.href}`}>
          <NavLink item={node} />
          {node.children.length > 0 ? <DesktopSubnavList items={node.children} /> : null}
        </li>
      ))}
    </ul>
  )
}

/**
 * Fixed black legacy site header (UI-01):
 * - White logo 46px tall (CMS `logoOnDark ?? logo` or `/legacy/logo-white.svg` fallback)
 * - Uppercase Oswald menu items with recursive multi-level black dropdown read dynamically from CMS
 * - Pill search slot gated by `ENABLE_HEADER_SEARCH` (UI-05)
 * - Intentionally omits Login, Account icon, and VN/EN switcher (ACC-01 / I18N-01)
 */
export function SiteHeader({ siteName, logo, navItems }: SiteHeaderProps) {
  return (
    <header data-theme="dark" className="legacy-navbar">
      <div className="legacy-navbar-container">
        <Link href="/" className="legacy-navbar-logo-link">
          <BrandMark
            siteName={siteName}
            logo={logo}
            heightPx={46}
            maxWidthPx={220}
            imgTestId="site-header-logo-img"
            fallbackTestId="site-header-brand-fallback"
          />
        </Link>

        <nav aria-label="Điều hướng chính" className="hidden lg:block">
          <ul className="legacy-navbar-links flex">
            {navItems.map((item) => (
              <li key={`${item.label}-${item.href}`} className="legacy-navbar-item group">
                <NavLink item={item} className="legacy-navbar-link" />
                {item.children.length > 0 ? (
                  <DesktopSubnavList items={item.children} isRoot />
                ) : null}
              </li>
            ))}
          </ul>
        </nav>

        {ENABLE_HEADER_SEARCH ? (
          <div className="ml-auto hidden items-center lg:flex">
            <form
              action="/courses/"
              method="get"
              role="search"
              data-testid="header-search-form"
              className="legacy-search-pill"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="shrink-0 opacity-70"
              >
                <path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
              </svg>
              <input
                type="search"
                name="q"
                placeholder="Tìm kiếm khóa học..."
                aria-label="Tìm kiếm khóa học"
              />
            </form>
          </div>
        ) : null}

        <div className="ml-auto flex items-center gap-2 lg:hidden">
          <MobileNavDrawer
            siteName={siteName}
            logo={logo}
            navItems={navItems}
            showSearch={ENABLE_HEADER_SEARCH}
          />
        </div>
      </div>
    </header>
  )
}
