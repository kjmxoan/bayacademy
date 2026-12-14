import Link from 'next/link'
import React from 'react'

import { Button, Container } from '@/components/ui'
import type { ResolvedNavigationItem } from '@/domain/navigation'
import type { SiteHeaderProps } from '@/lib/layout-props'

import { BrandMark } from './BrandMark'
import { MobileNavDrawer } from './MobileNavDrawer'

function isExternalHref(item: ResolvedNavigationItem): boolean {
  return item.openInNewTab || item.href.startsWith('http://') || item.href.startsWith('https://')
}

function NavLink({ item, className }: { item: ResolvedNavigationItem; className: string }) {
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

/**
 * Sticky public site header reading brand, navigation (max 2 levels), hotline, and CTA from CMS.
 */
export function SiteHeader({
  siteName,
  logo,
  navItems,
  hotline,
  hotlineHref,
  ctaLabel,
  ctaHref,
  ctaExternal,
}: SiteHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-bg">
      <Container className="flex h-[72px] items-center justify-between gap-4 lg:gap-8">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2.5 text-base font-extrabold tracking-tight text-text"
        >
          <BrandMark
            siteName={siteName}
            logo={logo}
            heightPx={36}
            maxWidthPx={200}
            emblemSize="md"
            imgTestId="site-header-logo-img"
            fallbackTestId="site-header-brand-fallback"
          />
        </Link>

        <nav aria-label="Điều hướng chính" className="hidden items-center gap-6 lg:flex">
          {navItems.map((item) =>
            item.children.length > 0 ? (
              <div key={`${item.label}-${item.href}`} className="group relative">
                <div className="inline-flex items-center gap-1">
                  <NavLink
                    item={item}
                    className="py-2 text-sm font-medium text-muted transition-colors hover:text-text"
                  />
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
                    className="text-muted"
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </div>

                <div className="absolute left-0 top-full hidden min-w-[220px] pt-2 group-focus-within:block group-hover:block">
                  <ul className="space-y-1 rounded-card border border-border bg-bg p-2 shadow-lg">
                    {item.children.map((child) => (
                      <li key={`${child.label}-${child.href}`}>
                        <NavLink
                          item={child}
                          className="block rounded-btn px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-surface hover:text-accent-text"
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <NavLink
                key={`${item.label}-${item.href}`}
                item={item}
                className="py-2 text-sm font-medium text-muted transition-colors hover:text-text"
              />
            ),
          )}
        </nav>

        <div className="hidden items-center gap-4 lg:flex">
          {hotline && hotlineHref ? (
            <div className="text-right leading-tight">
              <span className="block text-xs text-muted">Hotline</span>
              <a
                href={hotlineHref}
                className="whitespace-nowrap text-sm font-bold text-text transition-colors hover:text-accent-text"
              >
                {hotline}
              </a>
            </div>
          ) : null}

          <Button variant="primary" size="sm" href={ctaHref} external={ctaExternal}>
            {ctaLabel}
          </Button>
        </div>

        <MobileNavDrawer
          siteName={siteName}
          logo={logo}
          navItems={navItems}
          hotline={hotline}
          hotlineHref={hotlineHref}
          ctaLabel={ctaLabel}
          ctaHref={ctaHref}
          ctaExternal={ctaExternal}
        />
      </Container>
    </header>
  )
}
