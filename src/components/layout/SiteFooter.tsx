import Link from 'next/link'
import React from 'react'

import { Container } from '@/components/ui'
import type { SiteFooterProps } from '@/lib/layout-props'

function getVietnamYear(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
  }).format(new Date())
}

/**
 * Dark-themed site footer reading menu columns, contact details, and social links from CMS.
 */
export function SiteFooter({ siteName, address, columns, contact }: SiteFooterProps) {
  const year = getVietnamYear()

  return (
    <footer data-theme="dark" className="border-t border-border bg-bg text-text">
      <Container className="py-12 sm:py-14">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-base font-extrabold tracking-tight text-text"
            >
              <span
                className="grid h-8 w-8 shrink-0 place-items-center rounded-btn bg-accent text-accent-on"
                aria-hidden="true"
              >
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
              <span>{siteName}</span>
            </Link>

            {address ? <p className="text-sm text-muted">{address}</p> : null}
          </div>

          {columns.map((column) => (
            <div key={column.title} className="space-y-3">
              <h2 className="text-sm font-bold text-text">{column.title}</h2>
              <ul className="space-y-2 text-sm text-muted">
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
                          className="transition-colors hover:text-text"
                        >
                          {item.label}
                        </a>
                      ) : (
                        <Link href={item.href} className="transition-colors hover:text-text">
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
            <ul className="space-y-2 text-sm text-muted">
              {contact.hotline && contact.hotlineHref ? (
                <li>
                  <span>Hotline: </span>
                  <a
                    href={contact.hotlineHref}
                    className="font-semibold text-text transition-colors hover:text-accent-text"
                  >
                    {contact.hotline}
                  </a>
                </li>
              ) : null}

              {contact.email ? (
                <li>
                  <a href={`mailto:${contact.email}`} className="transition-colors hover:text-text">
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
