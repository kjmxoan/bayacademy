'use client'

import { Hamburger, Link, NavGroup, useConfig, useNav } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'
import type { NavPreferences } from 'payload'
import { formatAdminURL } from 'payload/shared'
import React, { useEffect, useRef } from 'react'

import { type AdminGroup, DEFAULT_COLLAPSED_ADMIN_GROUPS } from '@/collections/admin-groups'
import type { SidebarDiskUsageInfo } from '@/lib/admin-ui-helpers'

import { AdminIcon } from './AdminNavIcons'

export type SerializedAdminNavItem =
  | {
      kind: 'collection' | 'global'
      slug: string
      iconKey: string
      label: string
      id: string
      badgeCount?: number
    }
  | {
      kind: 'custom'
      href: string
      iconKey: string
      label: string
      id: string
      testId: string
      badgeCount?: number
    }

export interface SerializedAdminNavGroup {
  label: AdminGroup | string
  items: SerializedAdminNavItem[]
}

export interface SerializedAdminNavBrand {
  siteName: string
  logoUrl: string | null
  logoWidth: number | null
  logoHeight: number | null
}

export interface AdminNavClientProps {
  brand: SerializedAdminNavBrand
  diskUsage: SidebarDiskUsageInfo | null
  groups: SerializedAdminNavGroup[]
  navPreferences: NavPreferences | null
}

const baseClass = 'nav'

function resolveItemHref(item: SerializedAdminNavItem, adminRoute: string): string {
  if (item.kind === 'custom') {
    return item.href
  }
  if (item.kind === 'collection') {
    return formatAdminURL({ adminRoute, path: `/collections/${item.slug}` })
  }
  return formatAdminURL({ adminRoute, path: `/globals/${item.slug}` })
}

function isHrefActive(pathname: string, href: string): boolean {
  return (
    pathname === href ||
    (pathname.startsWith(href) && ['/', undefined].includes(pathname[href.length]))
  )
}

export function AdminNavClient({ brand, diskUsage, groups, navPreferences }: AdminNavClientProps) {
  const pathname = usePathname() ?? ''
  const { config } = useConfig()
  const { hydrated, navOpen, navRef, setNavOpen, shouldAnimate } = useNav()
  const didAutoOpenDesktop = useRef(false)

  const adminRoute = config.routes.admin
  const logoutRoute = config.admin.routes.logout
  const logoutHref = formatAdminURL({ adminRoute, path: logoutRoute })

  // Keep the navy sidebar open by default on desktop (>= 1024px) including 1440px viewports
  // unless the user explicitly collapsed it in their nav preferences.
  // Wait for `shouldAnimate` so Payload's own NavProvider initial large-break close has settled.
  useEffect(() => {
    if (!hydrated || !shouldAnimate || didAutoOpenDesktop.current) {
      return
    }
    didAutoOpenDesktop.current = true
    if (
      typeof window !== 'undefined' &&
      window.innerWidth >= 1024 &&
      navPreferences?.open !== false
    ) {
      setNavOpen(true)
    }
  }, [hydrated, shouldAnimate, navPreferences?.open, setNavOpen])

  const asideClasses = [
    baseClass,
    'bay-admin-nav',
    navOpen && `${baseClass}--nav-open`,
    shouldAnimate && `${baseClass}--nav-animate`,
    hydrated && `${baseClass}--nav-hydrated`,
  ]
    .filter(Boolean)
    .join(' ')

  const isDashboardActive = pathname === adminRoute || pathname === `${adminRoute}/`

  return (
    <aside className={asideClasses} inert={!navOpen ? true : undefined}>
      <div className={`${baseClass}__scroll bay-nav-scroll`} ref={navRef}>
        <div className="bay-nav-brand-bar">
          <Link
            href={adminRoute}
            className="bay-nav-brand-link"
            prefetch={false}
            data-testid="nav-brand-logo"
          >
            {brand.logoUrl && brand.logoWidth && brand.logoHeight ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={brand.logoUrl}
                  alt={brand.siteName}
                  width={brand.logoWidth}
                  height={brand.logoHeight}
                  className="bay-nav-brand-img"
                />
              </>
            ) : (
              <>
                <span className="bay-nav-brand-emblem" aria-hidden="true">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 3l9 15h-6l-3-5-3 5H3l9-15z" />
                  </svg>
                </span>
                <span className="bay-nav-brand-name">{brand.siteName}</span>
              </>
            )}
          </Link>

          <button
            className={`${baseClass}__mobile-close bay-nav-mobile-close`}
            onClick={() => setNavOpen(false)}
            tabIndex={!navOpen ? -1 : undefined}
            type="button"
            aria-label="Đóng menu"
          >
            <Hamburger isActive />
          </button>
        </div>

        <nav className={`${baseClass}__wrap bay-nav-body`} aria-label="Menu quản trị">
          <div className="bay-nav-home-wrap">
            <Link
              href={adminRoute}
              className={`${baseClass}__link bay-nav-item bay-nav-home-link${isDashboardActive ? ' bay-nav-item--active bay-nav-home-link--active' : ''}`}
              id="nav-dashboard-home"
              data-testid="nav-dashboard-home"
              aria-current={isDashboardActive ? 'page' : undefined}
              prefetch={false}
            >
              <AdminIcon name="dashboard" size={17} className="bay-nav-item-icon" />
              <span className={`${baseClass}__link-label bay-nav-item-label`}>Bảng điều khiển</span>
            </Link>
          </div>

          {groups.map((group) => {
            const groupLabel = group.label
            const isDefaultCollapsed = DEFAULT_COLLAPSED_ADMIN_GROUPS.has(groupLabel as AdminGroup)
            const hasActiveChild = group.items.some((item) =>
              isHrefActive(pathname, resolveItemHref(item, adminRoute)),
            )
            const savedOpen = navPreferences?.groups?.[groupLabel]?.open
            const isOpen =
              typeof savedOpen === 'boolean'
                ? savedOpen
                : isDefaultCollapsed
                  ? hasActiveChild
                  : true

            return (
              <div
                key={groupLabel}
                className="bay-nav-group-slot"
                data-nav-group={groupLabel}
                data-testid={`nav-group-${groupLabel}`}
              >
                <NavGroup isOpen={isOpen} label={groupLabel}>
                  {group.items.map((item) => {
                    const href = resolveItemHref(item, adminRoute)
                    const isActive = isHrefActive(pathname, href)
                    const testId = item.kind === 'custom' ? item.testId : undefined

                    const linkClass = `${baseClass}__link bay-nav-item${isActive ? ' bay-nav-item--active' : ''}`

                    const content = (
                      <>
                        <AdminIcon name={item.iconKey} size={17} className="bay-nav-item-icon" />
                        <span className={`${baseClass}__link-label bay-nav-item-label`}>
                          {item.label}
                        </span>
                        {item.badgeCount && item.badgeCount > 0 ? (
                          <span
                            className="bay-nav-badge"
                            data-testid="nav-registrations-new-badge"
                            aria-label={`${item.badgeCount} phiếu mới`}
                          >
                            {item.badgeCount}
                          </span>
                        ) : null}
                      </>
                    )

                    if (pathname === href) {
                      return (
                        <div
                          key={item.id}
                          className={linkClass}
                          id={item.id}
                          data-testid={testId}
                          aria-current="page"
                        >
                          {content}
                        </div>
                      )
                    }

                    return (
                      <Link
                        key={item.id}
                        className={linkClass}
                        href={href}
                        id={item.id}
                        data-testid={testId}
                        aria-current={isActive ? 'page' : undefined}
                        prefetch={false}
                      >
                        {content}
                      </Link>
                    )
                  })}
                </NavGroup>
              </div>
            )
          })}
        </nav>

        <div className="bay-nav-footer">
          {diskUsage ? (
            <Link
              href="/admin/tinh-trang-he-thong"
              className={`bay-nav-disk bay-nav-disk--${diskUsage.tone}`}
              data-testid="nav-disk-usage"
              prefetch={false}
            >
              <div className="bay-nav-disk-row">
                <AdminIcon name="disk" size={14} className="bay-nav-disk-icon" />
                <span className="bay-nav-disk-label">{diskUsage.label}</span>
              </div>
              <div className="bay-nav-disk-track" aria-hidden="true">
                <div
                  className="bay-nav-disk-fill"
                  style={{ width: `${diskUsage.usedPercent ?? 0}%` }}
                />
              </div>
            </Link>
          ) : null}

          <Link
            href={logoutHref}
            className="bay-nav-logout"
            data-testid="nav-logout-link"
            prefetch={false}
          >
            <AdminIcon name="logout" size={16} className="bay-nav-logout-icon" />
            <span>Đăng xuất</span>
          </Link>
        </div>
      </div>
    </aside>
  )
}
