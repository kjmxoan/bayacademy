'use client'

import { Hamburger, Link, Logout, NavGroup, useConfig, useNav } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'
import type { NavPreferences } from 'payload'
import { formatAdminURL } from 'payload/shared'
import React from 'react'

import { type AdminGroup, DEFAULT_COLLAPSED_ADMIN_GROUPS } from '@/collections/admin-groups'

export type SerializedAdminNavItem =
  | {
      kind: 'collection' | 'global'
      slug: string
      label: string
      id: string
    }
  | {
      kind: 'custom'
      href: string
      label: string
      id: string
      testId: string
    }

export interface SerializedAdminNavGroup {
  label: AdminGroup | string
  items: SerializedAdminNavItem[]
}

export interface AdminNavClientProps {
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

export function AdminNavClient({ groups, navPreferences }: AdminNavClientProps) {
  const pathname = usePathname() ?? ''
  const { config } = useConfig()
  const { hydrated, navOpen, navRef, setNavOpen, shouldAnimate } = useNav()

  const adminRoute = config.routes.admin

  const asideClasses = [
    baseClass,
    navOpen && `${baseClass}--nav-open`,
    shouldAnimate && `${baseClass}--nav-animate`,
    hydrated && `${baseClass}--nav-hydrated`,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <aside className={asideClasses} inert={!navOpen ? true : undefined}>
      <div className={`${baseClass}__scroll`} ref={navRef}>
        <nav className={`${baseClass}__wrap`} aria-label="Menu quản trị">
          <div className="bay-nav-home-wrap">
            <Link
              href={adminRoute}
              className={`${baseClass}__link bay-nav-home-link${pathname === adminRoute || pathname === `${adminRoute}/` ? ' bay-nav-home-link--active' : ''}`}
              id="nav-dashboard-home"
              data-testid="nav-dashboard-home"
              prefetch={false}
            >
              {(pathname === adminRoute || pathname === `${adminRoute}/`) && (
                <div className={`${baseClass}__link-indicator`} />
              )}
              <span className={`${baseClass}__link-label`}>Bảng điều khiển</span>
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

                    const content = (
                      <>
                        {isActive && <div className={`${baseClass}__link-indicator`} />}
                        <span className={`${baseClass}__link-label`}>{item.label}</span>
                      </>
                    )

                    if (pathname === href) {
                      return (
                        <div
                          key={item.id}
                          className={`${baseClass}__link`}
                          id={item.id}
                          data-testid={testId}
                        >
                          {content}
                        </div>
                      )
                    }

                    return (
                      <Link
                        key={item.id}
                        className={`${baseClass}__link`}
                        href={href}
                        id={item.id}
                        data-testid={testId}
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

          <div className={`${baseClass}__controls`}>
            <Logout />
          </div>
        </nav>

        <div className={`${baseClass}__header`}>
          <div className={`${baseClass}__header-content`}>
            <button
              className={`${baseClass}__mobile-close`}
              onClick={() => setNavOpen(false)}
              tabIndex={!navOpen ? -1 : undefined}
              type="button"
              aria-label="Đóng menu"
            >
              <Hamburger isActive />
            </button>
          </div>
        </div>
      </div>
    </aside>
  )
}
