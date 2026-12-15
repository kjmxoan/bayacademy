import Link from 'next/link'
import React from 'react'

import { Container } from '@/components/ui'
import type { SiteFooterProps } from '@/lib/layout-props'

import { BrandMark } from './BrandMark'

function getVietnamYear(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
  }).format(new Date())
}

/**
 * Dark-themed site footer reading menu columns, contact details, and social links from CMS.
 */
export function SiteFooter({ siteName, logo, address, columns, contact }: SiteFooterProps) {
  const year = getVietnamYear()

  return (
    <footer data-theme="dark" className="border-t border-border bg-bg text-text">
      <Container className="py-12 pb-16 sm:py-14 md:pb-24">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-base font-extrabold tracking-tight text-text"
            >
              <BrandMark
                siteName={siteName}
                logo={logo}
                heightPx={32}
                maxWidthPx={180}
                emblemSize="sm"
                imgTestId="site-footer-logo-img"
                fallbackTestId="site-footer-brand-fallback"
              />
            </Link>

            {address ? <p className="text-sm text-muted">{address}</p> : null}
          </div>

          {columns.map((column) => (
            <div key={column.title} className="space-y-3">
              <h2 className="text-sm font-bold text-text">{column.title}</h2>
              <ul className="space-y-0 text-sm text-muted sm:space-y-2">
                {column.items.map((item) => {
                  const isExternal =
                    item.openInNewTab ||
                    item.href.startsWith('http://') ||
                    item.href.startsWith('https://')

                  return (
                    <li key={`${item.label}-${item.href}`}>
                      {isExternal ? (
                        <a
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center transition-colors hover:text-text sm:min-h-0"
                        >
                          {item.label}
                        </a>
                      ) : (
                        <Link
                          href={item.href}
                          className="inline-flex min-h-[44px] items-center transition-colors hover:text-text sm:min-h-0"
                        >
                          {item.label}
                        </Link>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}

          <div className="space-y-3">
            <h2 className="text-sm font-bold text-text">Liên hệ</h2>
            <ul className="space-y-0 text-sm text-muted sm:space-y-2">
              {contact.hotline && contact.hotlineHref ? (
                <li>
                  <span>Hotline: </span>
                  <a
                    href={contact.hotlineHref}
                    className="inline-flex min-h-[44px] items-center font-semibold text-text transition-colors hover:text-accent-text sm:min-h-0"
                  >
                    {contact.hotline}
                  </a>
                </li>
              ) : null}

              {contact.email ? (
                <li>
                  <a
                    href={`mailto:${contact.email}`}
                    className="inline-flex min-h-[44px] items-center transition-colors hover:text-text sm:min-h-0"
                  >
                    {contact.email}
                  </a>
                </li>
              ) : null}
            </ul>

            {contact.socialLinks.length > 0 ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {contact.socialLinks.map((social) => (
                  <a
                    key={social.label}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center rounded-btn border border-border bg-surface px-3.5 text-xs font-bold text-text transition-colors hover:border-accent-text hover:text-accent-text"
                  >
                    {social.label}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-10 border-t border-border pt-6 text-xs text-muted">
          © {year} {siteName}
        </div>
      </Container>
    </footer>
  )
}
