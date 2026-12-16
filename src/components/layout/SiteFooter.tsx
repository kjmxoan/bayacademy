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

function PhoneCardIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92Z" />
    </svg>
  )
}

function MailCardIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  )
}

/**
 * Dark-themed site footer reading menu columns, company business registration details,
 * contact cards, social links, and optional Google Maps embed exclusively from CMS.
 */
export function SiteFooter({
  siteName,
  logo,
  address,
  company,
  map,
  columns,
  contact,
}: SiteFooterProps) {
  const year = getVietnamYear()
  const hasCompanyBlock = Boolean(
    company.companyName || company.tagline || company.businessRegRows.length > 0,
  )
  const navColumnCount = columns.length
  const brandSpanClass = navColumnCount <= 1 ? 'lg:col-span-5' : 'lg:col-span-4'
  const navSpanClass = navColumnCount === 1 ? 'lg:col-span-3' : 'lg:col-span-2'
  const contactSpanClass = navColumnCount >= 3 ? 'lg:col-span-12' : 'lg:col-span-4'

  return (
    <footer data-theme="dark" className="border-t border-border bg-bg text-text">
      <Container className="py-12 pb-16 sm:py-14 md:pb-24">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-12">
          {/* Brand, Company legal details & Address */}
          <div className={`min-w-0 space-y-4 ${brandSpanClass}`}>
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

            {hasCompanyBlock ? (
              <div className="space-y-3" data-testid="footer-company-block">
                {company.companyName ? (
                  <p
                    className="text-sm font-bold leading-snug text-text"
                    data-testid="footer-company-name"
                  >
                    {company.companyName}
                  </p>
                ) : null}

                {company.tagline ? (
                  <p
                    className="text-sm leading-relaxed text-muted"
                    data-testid="footer-company-tagline"
                  >
                    {company.tagline}
                  </p>
                ) : null}

                {company.businessRegRows.length > 0 ? (
                  <dl
                    className="divide-y divide-border/70 rounded-card border border-border bg-surface/60 px-3.5 py-1 text-xs"
                    data-testid="footer-business-reg"
                  >
                    {company.businessRegRows.map((row) => (
                      <div
                        key={row.key}
                        className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] items-baseline gap-x-3 py-2"
                        data-testid={`footer-business-reg-${row.key}`}
                      >
                        <dt className="text-muted">{row.label}</dt>
                        <dd className="break-words font-semibold text-text">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </div>
            ) : null}

            {address ? (
              <p className="text-sm leading-relaxed text-muted" data-testid="footer-address">
                {address}
              </p>
            ) : null}
          </div>

          {/* Dynamic CMS Navigation Columns */}
          {columns.map((column) => (
            <div key={column.title} className={`min-w-0 space-y-3 ${navSpanClass}`}>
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

          {/* Contact Cards (Phone & Email), Socials & Optional Google Maps Embed */}
          <div className={`min-w-0 space-y-5 ${contactSpanClass}`}>
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-text">Liên hệ</h2>

              <div className="grid grid-cols-1 gap-2.5">
                {contact.hotline && contact.hotlineHref ? (
                  <a
                    href={contact.hotlineHref}
                    data-testid="footer-contact-phone"
                    className="group flex min-h-[48px] items-center gap-3 rounded-card border border-border bg-surface px-3.5 py-2.5 transition-colors hover:border-accent-text"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-btn border border-border bg-bg text-accent-text">
                      <PhoneCardIcon />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-medium text-muted">Điện thoại</span>
                      <span className="block truncate text-sm font-bold text-text transition-colors group-hover:text-accent-text">
                        {contact.hotline}
                      </span>
                    </span>
                  </a>
                ) : null}

                {contact.email ? (
                  <a
                    href={`mailto:${contact.email}`}
                    data-testid="footer-contact-email"
                    className="group flex min-h-[48px] items-center gap-3 rounded-card border border-border bg-surface px-3.5 py-2.5 transition-colors hover:border-accent-text"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-btn border border-border bg-bg text-accent-text">
                      <MailCardIcon />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-medium text-muted">Email</span>
                      <span className="block break-all text-sm font-semibold text-text transition-colors group-hover:text-accent-text">
                        {contact.email}
                      </span>
                    </span>
                  </a>
                ) : null}
              </div>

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

            {map ? (
              <div className="space-y-2.5" data-testid="footer-map">
                <h2 className="text-sm font-bold text-text">{map.title}</h2>
                <div className="overflow-hidden rounded-card border border-border bg-surface">
                  <iframe
                    src={map.embedUrl}
                    title={`Bản đồ ${map.title} ${siteName}`}
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    data-testid="footer-map-iframe"
                    className="block h-[200px] w-full border-0"
                  />
                </div>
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
