'use client'

import Link from 'next/link'
import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import type { ResolvedNavigationItem } from '@/domain/navigation/resolve'
import { formatStudentShortName, type StudentPublicProfile } from '@/domain/student/shared'
import { type BayWorldZone, findZoneForNavItem, formatDistance } from '@/lib/bay-world'
import type { BrandAssetInfo } from '@/lib/branding'

import { BrandMark } from './BrandMark'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      element.getClientRects().length > 0 &&
      element.getAttribute('aria-hidden') !== 'true' &&
      !element.hasAttribute('disabled'),
  )
}

export interface MobileNavDrawerProps {
  siteName: string
  logo?: BrandAssetInfo | null
  navItems: ResolvedNavigationItem[]
  activePathname?: string | null
  showSearch?: boolean
  accountsEnabled?: boolean
  student?: StudentPublicProfile | null
  loggingOut?: boolean
  onLogout?: (onComplete?: () => void) => Promise<void>
  bayWorldEnabled?: boolean
  zones?: readonly BayWorldZone[]
}

function isActiveMobileHref(href: string, activePathname: string | null | undefined): boolean {
  if (!activePathname || !href || !href.startsWith('/')) {
    return false
  }
  const cleanActive = (activePathname.split('?')[0] ?? '/').replace(/\/?$/, '/')
  const cleanHref = (href.split('?')[0] ?? '/').replace(/\/?$/, '/')
  if (cleanHref === '/') {
    return cleanActive === '/'
  }
  return cleanActive === cleanHref || cleanActive.startsWith(cleanHref)
}

function isExternalHref(item: ResolvedNavigationItem): boolean {
  return item.openInNewTab || item.href.startsWith('http://') || item.href.startsWith('https://')
}

function MobileItemLink({
  item,
  className,
  onNavigate,
  active = false,
}: {
  item: ResolvedNavigationItem
  className: string
  onNavigate: () => void
  active?: boolean
}) {
  if (isExternalHref(item)) {
    return (
      <a
        href={item.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onNavigate}
        className={className}
      >
        {item.label}
      </a>
    )
  }

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={className}
      data-active={active ? 'true' : undefined}
      aria-current={active ? 'page' : undefined}
    >
      {item.label}
    </Link>
  )
}

function MobileSubnavTree({
  items,
  onNavigate,
  activePathname,
  isBranch = false,
}: {
  items: readonly ResolvedNavigationItem[]
  onNavigate: () => void
  activePathname?: string | null
  isBranch?: boolean
}) {
  return (
    <ul className={isBranch ? 'legacy-mobile-branch' : 'legacy-mobile-subnav'}>
      {items.map((node) => {
        const hasChildren = node.children.length > 0
        const active = isActiveMobileHref(node.href, activePathname)
        return (
          <li
            key={`${node.label}-${node.href}`}
            className={hasChildren ? 'legacy-mobile-category' : undefined}
          >
            <MobileItemLink
              item={node}
              onNavigate={onNavigate}
              active={active}
              className="legacy-mobile-subnav-link"
            />
            {hasChildren ? (
              <MobileSubnavTree
                items={node.children}
                onNavigate={onNavigate}
                activePathname={activePathname}
                isBranch
              />
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Full-screen dark mobile navigation overlay matching legacy BAY UI (image 19-390):
 * - Portaled to `document.body` above header & floating buttons
 * - Locks body scroll while open, traps Tab/Shift+Tab focus, closes on Escape, restores focus
 * - Supports expandable multi-level CMS navigation sections (first section with children expanded)
 */
export function MobileNavDrawer({
  siteName,
  logo,
  navItems,
  activePathname = null,
  showSearch = false,
  accountsEnabled = false,
  student = null,
  loggingOut = false,
  onLogout,
  bayWorldEnabled = false,
  zones = [],
}: MobileNavDrawerProps) {
  const [open, setOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const firstExpandableKey =
    navItems.find((item) => item.children.length > 0)?.label ?? navItems[0]?.label ?? null
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(() =>
    firstExpandableKey ? { [firstExpandableKey]: true } : {},
  )

  const triggerRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        triggerRef.current?.focus()
      }
      return
    }

    wasOpenRef.current = true
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        return
      }

      if (event.key !== 'Tab') {
        return
      }

      const drawer = drawerRef.current
      if (!drawer) {
        return
      }

      const focusables = getFocusableElements(drawer)
      if (focusables.length === 0) {
        event.preventDefault()
        drawer.focus()
        return
      }

      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      const active = document.activeElement as HTMLElement | null

      if (event.shiftKey) {
        if (!active || active === first || !drawer.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (!active || active === last || !drawer.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [open])

  const closeDrawer = () => setOpen(false)

  const toggleSection = (key: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [key]: !prev[key],
    }))
  }

  const drawerOverlay =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={drawerRef}
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu điều hướng di động"
            tabIndex={-1}
            data-theme="dark"
            className="legacy-mobile-overlay lg:hidden"
          >
            <div className="legacy-mobile-content">
              <div className="legacy-mobile-header">
                <span className="inline-flex items-center">
                  <BrandMark siteName={siteName} logo={logo} heightPx={36} maxWidthPx={150} />
                </span>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={closeDrawer}
                  aria-label="Đóng menu điều hướng"
                  className="legacy-mobile-close"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 6 12 12M6 18 18 6" />
                  </svg>
                </button>
              </div>

              <p className="legacy-mobile-caption">KHÁM PHÁ BAY</p>

              <nav aria-label="Điều hướng di động" className="flex-1">
                {navItems.length > 0 ? (
                  <ul className="legacy-mobile-list">
                    {navItems.map((item, idx) => {
                      const sectionKey = item.label
                      const hasChildren = item.children.length > 0
                      const isExpanded = Boolean(expandedSections[sectionKey])
                      const subnavId = `mobile-section-${idx}`
                      const zone = bayWorldEnabled ? findZoneForNavItem(item, zones) : null

                      return (
                        <li key={`${item.label}-${item.href}`} className="legacy-mobile-section">
                          <div className="legacy-mobile-section-row">
                            <MobileItemLink
                              item={item}
                              onNavigate={closeDrawer}
                              active={
                                isActiveMobileHref(item.href, activePathname) ||
                                item.children.some((c) =>
                                  isActiveMobileHref(c.href, activePathname),
                                )
                              }
                              className="legacy-mobile-section-link"
                            />
                            {zone ? (
                              <span
                                className="bay-world-mobile-dist"
                                data-testid="mobile-nav-zone-distance"
                                aria-hidden="true"
                              >
                                D {formatDistance(zone.distanceM)}
                              </span>
                            ) : null}
                            {hasChildren ? (
                              <button
                                type="button"
                                className="legacy-mobile-section-toggle"
                                aria-expanded={isExpanded}
                                aria-controls={subnavId}
                                aria-label={`Mở rộng mục ${item.label}`}
                                onClick={() => toggleSection(sectionKey)}
                              >
                                <svg
                                  width="20"
                                  height="20"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.6"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <path d="M6 9l6 6 6-6" />
                                </svg>
                              </button>
                            ) : null}
                          </div>

                          {hasChildren && isExpanded ? (
                            <div id={subnavId}>
                              <MobileSubnavTree
                                items={item.children}
                                onNavigate={closeDrawer}
                                activePathname={activePathname}
                              />
                            </div>
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                ) : null}
              </nav>

              {accountsEnabled ? (
                <div
                  data-testid="mobile-account-section"
                  className="mt-6 border-t border-white/15 pt-5"
                >
                  {student ? (
                    <div className="space-y-3">
                      <p className="font-mono text-xs uppercase tracking-[0.12em] text-accent-text">
                        {formatStudentShortName(student.fullName)}
                      </p>
                      <div className="flex flex-col gap-2.5">
                        <Link
                          href="/account/"
                          onClick={closeDrawer}
                          data-testid="mobile-account-link"
                          className="bay-btn-primary inline-flex min-h-[46px] w-full items-center justify-center rounded-btn px-4 text-sm font-semibold"
                        >
                          Tài khoản của tôi
                        </Link>
                        <button
                          type="button"
                          disabled={loggingOut}
                          data-testid="mobile-logout-btn"
                          onClick={() => {
                            if (onLogout) {
                              void onLogout(closeDrawer)
                            } else {
                              closeDrawer()
                            }
                          }}
                          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-btn border border-white/35 px-4 text-sm font-medium text-white"
                        >
                          {loggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      <Link
                        href="/login/"
                        onClick={closeDrawer}
                        data-testid="mobile-login-link"
                        className="bay-btn-primary inline-flex min-h-[46px] w-full items-center justify-center rounded-btn px-4 text-sm font-semibold"
                      >
                        Đăng nhập
                      </Link>
                      <Link
                        href="/register/"
                        onClick={closeDrawer}
                        data-testid="mobile-register-link"
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-btn border border-white/35 px-4 text-sm font-medium text-white"
                      >
                        Đăng ký tài khoản
                      </Link>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>,
          document.body,
        )
      : null

  const mobileSearchOverlay =
    showSearch && searchOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Tìm kiếm khóa học"
            data-theme="dark"
            className="legacy-mobile-overlay flex items-center justify-center p-6 lg:hidden"
          >
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              aria-label="Đóng tìm kiếm"
              className="legacy-mobile-close absolute right-5 top-5"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path d="m6 6 12 12M6 18 18 6" />
              </svg>
            </button>
            <form
              action="/courses/"
              method="get"
              role="search"
              data-testid="mobile-search-form"
              className="legacy-search-pill w-full max-w-md"
            >
              <input
                type="search"
                name="q"
                placeholder="Tìm kiếm khóa học..."
                aria-label="Tìm kiếm khóa học"
                autoFocus
              />
              <button
                type="submit"
                aria-label="Tìm kiếm"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-text"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
                </svg>
              </button>
            </form>
          </div>,
          document.body,
        )
      : null

  return (
    <div className="flex items-center gap-2 lg:hidden">
      {showSearch ? (
        <button
          type="button"
          data-testid="mobile-search-btn"
          aria-label="Tìm kiếm"
          onClick={() => setSearchOpen(true)}
          className="inline-flex h-11 w-11 items-center justify-center text-text"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
          </svg>
        </button>
      ) : null}

      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Mở menu điều hướng"
        aria-expanded={open}
        aria-controls="mobile-nav-drawer"
        className="legacy-mobile-menu-trigger"
      >
        <span className="bar" aria-hidden="true" />
        <span className="bar" aria-hidden="true" />
        <span className="bar" aria-hidden="true" />
      </button>

      {drawerOverlay}
      {mobileSearchOverlay}
    </div>
  )
}
