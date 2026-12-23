'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React, { useEffect, useState } from 'react'

import type { ResolvedNavigationItem } from '@/domain/navigation/resolve'
import {
  DEFAULT_BAY_WORLD_CONFIG,
  findZoneForNavItem,
  formatDistance,
  zoneForZoneHero,
} from '@/lib/bay-world'
import { isCleanModeRoute } from '@/lib/bay-world-flight'
import type { SiteHeaderProps } from '@/lib/layout-props'

import { useBayWorld } from './BayWorldContext'
import { BayWorldDistanceChip } from './BayWorldDistanceChip'
import { BrandMark } from './BrandMark'
import { HeaderAccountMenu, useStudentSession } from './HeaderAccountMenu'
import { MobileNavDrawer } from './MobileNavDrawer'
import { SearchOverlay } from './SearchOverlay'

/**
 * Toggle header search pill & full-screen black search overlay (enabled in UI-05).
 */
export const ENABLE_HEADER_SEARCH = true

export const HEADER_SCROLL_THRESHOLD_PX = 40

function isExternalHref(item: ResolvedNavigationItem): boolean {
  return item.openInNewTab || item.href.startsWith('http://') || item.href.startsWith('https://')
}

export function normalizePathname(raw: string | null | undefined): string {
  if (!raw) {
    return '/'
  }
  const withoutHash = raw.split('#')[0] ?? ''
  const withoutQuery = withoutHash.split('?')[0] ?? ''
  if (!withoutQuery || withoutQuery === '/') {
    return '/'
  }
  const withLeading = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`
}

function isHrefActive(href: string, currentPath: string): boolean {
  if (
    !href ||
    href.startsWith('http://') ||
    href.startsWith('https://') ||
    href.startsWith('tel:') ||
    href.startsWith('mailto:') ||
    href.startsWith('#')
  ) {
    return false
  }
  const targetPath = normalizePathname(href)
  if (targetPath === '/') {
    return currentPath === '/'
  }
  return currentPath === targetPath || currentPath.startsWith(targetPath)
}

export function isNavItemActive(item: ResolvedNavigationItem, pathname: string | null): boolean {
  if (!pathname) {
    return false
  }
  const currentPath = normalizePathname(pathname)
  if (isHrefActive(item.href, currentPath)) {
    return true
  }
  return item.children.some((child) => isNavItemActive(child, currentPath))
}

function isInitialDarkHeroRoute(pathname: string | null): boolean {
  if (!pathname) {
    return false
  }
  const normalized = normalizePathname(pathname)
  return (
    normalized === '/' ||
    normalized === '/courses/' ||
    normalized.startsWith('/courses/') ||
    normalized === '/community/' ||
    normalized === '/about/' ||
    normalized === '/contact/' ||
    normalized === '/search/' ||
    normalized === '/login/' ||
    normalized === '/register/' ||
    normalized === '/account/' ||
    normalized.startsWith('/projects/') ||
    (normalized.startsWith('/blog/') && normalized !== '/blog/') ||
    normalized.startsWith('/student-stories/') ||
    normalized.startsWith('/p/')
  )
}

function NavLink({
  item,
  className,
  active = false,
}: {
  item: ResolvedNavigationItem
  className?: string
  active?: boolean
}) {
  if (isExternalHref(item)) {
    return (
      <a href={item.href} target="_blank" rel="noopener noreferrer" className={className}>
        {item.label}
      </a>
    )
  }

  return (
    <Link
      href={item.href}
      className={className}
      data-active={active ? 'true' : undefined}
      aria-current={active ? 'page' : undefined}
    >
      {item.label}
    </Link>
  )
}

function DesktopSubnavList({
  items,
  pathname,
  isRoot = false,
}: {
  items: readonly ResolvedNavigationItem[]
  pathname: string | null
  isRoot?: boolean
}) {
  return (
    <ul className={isRoot ? 'legacy-subnav' : undefined}>
      {items.map((node) => {
        const active = isNavItemActive(node, pathname)
        return (
          <li key={`${node.label}-${node.href}`}>
            <NavLink item={node} active={active} />
            {node.children.length > 0 ? (
              <DesktopSubnavList items={node.children} pathname={pathname} />
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Fixed 64px header (UI-01: BAY Return Home):
 * - Transparent at top of pages with a dark hero, transitions to `rgba(0,0,0,0.9)` + hairline border when scrolled > 40px
 * - Always solid on pages without a dark hero
 * - Sentence-case 15px/500 Be Vietnam Pro menu items from CMS `navigation.header` with 2px orange active underline
 * - Multi-level black dropdown with hairline border; pure black full-screen mobile overlay
 * - Search pill gated by `ENABLE_HEADER_SEARCH` (UI-05); Login/Account/VN-EN omitted (ACC-01/I18N-01)
 */
export function SiteHeader({
  siteName,
  logo,
  logoOnLight,
  navItems,
  accountsEnabled = false,
  bayWorld = DEFAULT_BAY_WORLD_CONFIG,
  zones = [],
}: SiteHeaderProps) {
  const pathname = usePathname() ?? ''
  const bayWorldEnabled = bayWorld.enabled === true
  const isCleanMode = isCleanModeRoute(pathname, bayWorldEnabled)
  const { isMapOpen, openBayWorldMap } = useBayWorld()
  const [hasDarkHero, setHasDarkHero] = useState<boolean>(
    () =>
      !isCleanMode &&
      (isInitialDarkHeroRoute(pathname) ||
        zoneForZoneHero(pathname, zones, bayWorldEnabled) !== null),
  )
  const [scrolled, setScrolled] = useState<boolean>(false)
  const [searchOpen, setSearchOpen] = useState<boolean>(false)
  const { student, loggingOut, logout } = useStudentSession(accountsEnabled)
  const desktopSearchTriggerRef = React.useRef<HTMLButtonElement>(null)
  const mobileSearchTriggerRef = React.useRef<HTMLButtonElement>(null)
  const activeSearchTriggerRef = React.useRef<HTMLElement | null>(null)

  const openSearchFrom = (triggerEl: HTMLElement | null) => {
    activeSearchTriggerRef.current = triggerEl
    setSearchOpen(true)
  }

  useEffect(() => {
    const checkDarkHero = () => {
      const mainEl = document.querySelector('main')
      if (!mainEl) {
        setHasDarkHero(
          isInitialDarkHeroRoute(pathname) ||
            zoneForZoneHero(pathname, zones, bayWorldEnabled) !== null,
        )
        return
      }
      const firstSection = mainEl.querySelector(':scope > section')
      const darkHero = Boolean(
        mainEl.querySelector(':scope > #hero[data-theme="dark"]') ||
        firstSection?.getAttribute('data-theme') === 'dark',
      )
      setHasDarkHero(darkHero)
    }

    const onScroll = () => {
      setScrolled(window.scrollY > HEADER_SCROLL_THRESHOLD_PX)
    }

    checkDarkHero()
    onScroll()

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
    }
  }, [bayWorldEnabled, pathname, zones])

  const headerState: 'transparent' | 'solid' =
    !isCleanMode && hasDarkHero && !scrolled ? 'transparent' : 'solid'

  return (
    <header
      data-theme={isCleanMode ? 'light' : 'dark'}
      data-header-surface={isCleanMode ? 'clean' : 'dark'}
      data-header-state={headerState}
      className={isCleanMode ? 'legacy-navbar legacy-navbar--clean' : 'legacy-navbar'}
    >
      <div className="legacy-navbar-container">
        <Link href="/" className="legacy-navbar-logo-link">
          <BrandMark
            siteName={siteName}
            logo={isCleanMode ? (logoOnLight ?? null) : logo}
            surface={isCleanMode ? 'light' : 'dark'}
            heightPx={40}
            maxWidthPx={200}
            imgTestId="site-header-logo-img"
            fallbackTestId="site-header-brand-fallback"
          />
        </Link>

        {bayWorldEnabled && !isCleanMode ? (
          <BayWorldDistanceChip zones={zones} homeLabel={bayWorld.homeLabel} />
        ) : null}

        <nav aria-label="Điều hướng chính" className="hidden lg:block">
          <ul className="legacy-navbar-links flex">
            {navItems.map((item) => {
              const active = isNavItemActive(item, pathname)
              const zone = bayWorldEnabled ? findZoneForNavItem(item, zones) : null
              const hasSubnavZone = Boolean(zone && item.children.length > 0)
              return (
                <li
                  key={`${item.label}-${item.href}`}
                  className={
                    hasSubnavZone
                      ? 'legacy-navbar-item legacy-navbar-item--has-subnav-zone group'
                      : 'legacy-navbar-item group'
                  }
                >
                  <NavLink item={item} className="legacy-navbar-link" active={active} />
                  {zone ? (
                    <span
                      className="bay-world-nav-tooltip"
                      data-testid="nav-item-zone-tooltip"
                      aria-hidden="true"
                    >
                      D {formatDistance(zone.distanceM)}
                    </span>
                  ) : null}
                  {item.children.length > 0 ? (
                    <DesktopSubnavList items={item.children} pathname={pathname} isRoot />
                  ) : null}
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-1 lg:gap-3">
          {ENABLE_HEADER_SEARCH || bayWorldEnabled ? (
            <div className="hidden items-center gap-3 lg:flex">
              {ENABLE_HEADER_SEARCH ? (
                <button
                  ref={desktopSearchTriggerRef}
                  type="button"
                  data-testid="header-search-trigger"
                  aria-label="Mở tìm kiếm"
                  aria-haspopup="dialog"
                  aria-expanded={searchOpen}
                  aria-controls="site-search-overlay"
                  onClick={() => openSearchFrom(desktopSearchTriggerRef.current)}
                  className="legacy-search-pill cursor-pointer text-left"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                    className="shrink-0 opacity-75"
                  >
                    <path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
                  </svg>
                  <span className="truncate text-sm text-muted">Tìm kiếm...</span>
                </button>
              ) : null}

              {bayWorldEnabled ? (
                <button
                  type="button"
                  data-testid="header-map-trigger"
                  aria-label="Mở bản đồ BAY World"
                  aria-haspopup="dialog"
                  aria-expanded={isMapOpen}
                  aria-controls="bay-world-map-dialog"
                  title="Mở bản đồ BAY World (M)"
                  onClick={(event) => openBayWorldMap(event.currentTarget)}
                  className="bay-world-header-map-btn"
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
                  >
                    <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
                    <line x1="9" y1="3" x2="9" y2="18" />
                    <line x1="15" y1="6" x2="15" y2="21" />
                  </svg>
                </button>
              ) : null}
            </div>
          ) : null}

          {ENABLE_HEADER_SEARCH || bayWorldEnabled ? (
            <div className="flex items-center gap-1 lg:hidden">
              {ENABLE_HEADER_SEARCH ? (
                <button
                  ref={mobileSearchTriggerRef}
                  type="button"
                  data-testid="mobile-search-btn"
                  aria-label="Mở tìm kiếm"
                  aria-haspopup="dialog"
                  aria-expanded={searchOpen}
                  aria-controls="site-search-overlay"
                  onClick={() => openSearchFrom(mobileSearchTriggerRef.current)}
                  className="inline-flex h-11 w-11 items-center justify-center text-text"
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
                  </svg>
                </button>
              ) : null}

              {bayWorldEnabled ? (
                <button
                  type="button"
                  data-testid="mobile-map-btn"
                  aria-label="Mở bản đồ BAY World"
                  aria-haspopup="dialog"
                  aria-expanded={isMapOpen}
                  aria-controls="bay-world-map-dialog"
                  onClick={(event) => openBayWorldMap(event.currentTarget)}
                  className="inline-flex h-11 w-11 items-center justify-center text-text"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
                    <line x1="9" y1="3" x2="9" y2="18" />
                    <line x1="15" y1="6" x2="15" y2="21" />
                  </svg>
                </button>
              ) : null}
            </div>
          ) : null}

          {accountsEnabled ? (
            <HeaderAccountMenu
              student={student}
              loggingOut={loggingOut}
              onLogout={logout}
              surface={isCleanMode ? 'light' : 'dark'}
            />
          ) : null}

          <MobileNavDrawer
            siteName={siteName}
            logo={logo}
            navItems={navItems}
            activePathname={pathname}
            showSearch={false}
            accountsEnabled={accountsEnabled}
            student={student}
            loggingOut={loggingOut}
            onLogout={logout}
            bayWorldEnabled={bayWorldEnabled}
            zones={bayWorldEnabled ? zones : undefined}
          />
        </div>
      </div>

      {ENABLE_HEADER_SEARCH ? (
        <SearchOverlay
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          returnFocusRef={activeSearchTriggerRef}
        />
      ) : null}
    </header>
  )
}
