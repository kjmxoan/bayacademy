'use client'

import Link from 'next/link'
import React, { useEffect, useState } from 'react'

import { Button } from '@/components/ui'
import type { ResolvedNavigationItem } from '@/domain/navigation'
import type { BrandAssetInfo } from '@/lib/branding'

import { BrandMark } from './BrandMark'

export interface MobileNavDrawerProps {
  siteName: string
  logo?: BrandAssetInfo | null
  navItems: ResolvedNavigationItem[]
  hotline: string | null
  hotlineHref: string | null
  ctaLabel: string
  ctaHref: string
  ctaExternal: boolean
}

function isExternalHref(item: ResolvedNavigationItem): boolean {
  return item.openInNewTab || item.href.startsWith('http://') || item.href.startsWith('https://')
}

export function MobileNavDrawer({
  siteName,
  logo,
  navItems,
  hotline,
  hotlineHref,
  ctaLabel,
  ctaHref,
  ctaExternal,
}: MobileNavDrawerProps) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const closeDrawer = () => setOpen(false)

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Mở menu điều hướng"
        aria-expanded={open}
        aria-controls="mobile-nav-drawer"
        className="inline-flex h-11 w-11 items-center justify-center rounded-btn border border-border bg-surface text-text transition hover:bg-bg"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex justify-end lg:hidden">
          <div
            className="fixed inset-0 bg-text opacity-50"
            aria-hidden="true"
            onClick={closeDrawer}
          />

          <div
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu điều hướng di động"
            className="relative z-10 flex h-full w-full max-w-xs flex-col border-l border-border bg-bg text-text shadow-xl"
          >
            <div className="flex h-[72px] items-center justify-between border-b border-border px-4">
              <span className="inline-flex items-center text-base font-extrabold tracking-tight text-text">
                <BrandMark
                  siteName={siteName}
                  logo={logo}
                  heightPx={32}
                  maxWidthPx={170}
                  emblemSize="sm"
                />
              </span>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Đóng menu điều hướng"
                className="inline-flex h-11 w-11 items-center justify-center rounded-btn border border-border bg-surface text-text transition hover:bg-bg"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <nav aria-label="Điều hướng di động" className="flex-1 overflow-y-auto px-4 py-5">
              {navItems.length > 0 ? (
                <ul className="space-y-4">
                  {navItems.map((item) => (
                    <li key={`${item.label}-${item.href}`} className="space-y-2">
                      {isExternalHref(item) ? (
                        <a
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={closeDrawer}
                          className="block py-1 text-base font-bold text-text hover:text-accent-text"
                        >
                          {item.label}
                        </a>
                      ) : (
                        <Link
                          href={item.href}
                          onClick={closeDrawer}
                          className="block py-1 text-base font-bold text-text hover:text-accent-text"
                        >
                          {item.label}
                        </Link>
                      )}

                      {item.children.length > 0 ? (
                        <ul className="space-y-1.5 border-l border-border pl-4">
                          {item.children.map((child) => (
                            <li key={`${child.label}-${child.href}`}>
                              {isExternalHref(child) ? (
                                <a
                                  href={child.href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={closeDrawer}
                                  className="block py-1 text-sm text-muted hover:text-accent-text"
                                >
                                  {child.label}
                                </a>
                              ) : (
                                <Link
                                  href={child.href}
                                  onClick={closeDrawer}
                                  className="block py-1 text-sm text-muted hover:text-accent-text"
                                >
                                  {child.label}
                                </Link>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </nav>

            <div className="space-y-3 border-t border-border bg-surface p-4">
              {hotline && hotlineHref ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted">Hotline</span>
                  <a href={hotlineHref} className="font-bold text-text hover:text-accent-text">
                    {hotline}
                  </a>
                </div>
              ) : null}

              <Button
                variant="primary"
                size="md"
                href={ctaHref}
                external={ctaExternal}
                className="w-full"
              >
                {ctaLabel}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
