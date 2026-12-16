import Link from 'next/link'
import React from 'react'

import { Container } from '@/components/ui'
import type { SiteFooterProps, SocialPlatform } from '@/lib/layout-props'

import { BrandMark } from './BrandMark'

function getVietnamYear(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
  }).format(new Date())
}

function CertificateCardIcon() {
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
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6" />
      <path d="m9 15 2 2 4-4" />
    </svg>
  )
}

function AuthorityCardIcon() {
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
      <path d="M3 21h18" />
      <path d="M5 21V7l7-4 7 4v14" />
      <path d="M9 21v-4h6v4" />
      <path d="M9 10h.01M15 10h.01M9 14h.01M15 14h.01" />
    </svg>
  )
}

function MapPinCardIcon() {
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
      <path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10Z" />
      <circle cx="12" cy="11" r="2.2" />
    </svg>
  )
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

function SocialIcon({ platform }: { platform: SocialPlatform }) {
  switch (platform) {
    case 'facebook':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
        </svg>
      )
    case 'youtube':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="2.5" y="5" width="19" height="14" rx="4" />
          <path d="m10 9 5 3-5 3V9Z" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'tiktok':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
        </svg>
      )
    case 'zalo':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L4 20l1.2-4.1A8.5 8.5 0 1 1 21 11.5Z" />
          <path d="M9 9h6l-6 6h6" />
        </svg>
      )
  }
}

interface FooterInfoCardProps {
  icon: React.ReactNode
  label: string
  value: string
  detail?: string | null
  href?: string | null
  breakAllValue?: boolean
  testId?: string
}

/**
 * Shared dark-surface info card used across both "Doanh nghiệp" (ĐKKD) and "Liên hệ" blocks (UX-12).
 */
function FooterInfoCard({
  icon,
  label,
  value,
  detail,
  href,
  breakAllValue = false,
  testId,
}: FooterInfoCardProps) {
  const inner = (
    <>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-btn border border-border bg-bg text-accent-text">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block whitespace-nowrap text-[11px] font-medium leading-tight text-muted">
          {label}
        </span>
        <span
          className={`mt-0.5 block text-sm font-semibold leading-snug text-text ${
            breakAllValue ? '[overflow-wrap:anywhere]' : 'break-words'
          }${href ? ' transition-colors group-hover:text-accent-text' : ''}`}
        >
          {value}
        </span>
        {detail ? (
          <span className="mt-1 block text-xs leading-relaxed text-muted">{detail}</span>
        ) : null}
      </span>
    </>
  )

  if (href) {
    return (
      <a
        href={href}
        data-testid={testId}
        className="group flex min-h-[48px] items-start gap-3 rounded-card border border-border bg-surface px-3.5 py-2.5 transition-colors hover:border-accent-text"
      >
        {inner}
      </a>
    )
  }

  return (
    <div
      data-testid={testId}
      className="flex items-start gap-3 rounded-card border border-border bg-surface px-3.5 py-2.5"
    >
      {inner}
    </div>
  )
}

/**
 * UX-12: Dark-themed 4-block uniform site footer reading company info, menu columns,
 * contact cards, social icon links, and optional Google Maps embed exclusively from CMS.
 * - Desktop: 4 columns (Doanh nghiệp | Menu | Liên hệ | Vị trí), or 3 columns when Vị trí is hidden.
 * - Tablet (768px): 2 columns.
 * - Mobile (375px): 1 column.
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
    company.companyName || company.tagline || company.businessRegCards.length > 0,
  )

  const desktopGridColsClass = map
    ? 'lg:grid-cols-[minmax(0,1.22fr)_minmax(0,0.92fr)_minmax(0,1.18fr)_minmax(0,0.96fr)]'
    : 'lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.1fr)]'

  return (
    <footer id="footer" data-theme="dark" className="border-t border-border bg-bg text-text">
      <Container className="py-12 pb-16 sm:py-14 md:pb-24">
        <div className={`grid grid-cols-1 gap-7 md:grid-cols-2 ${desktopGridColsClass}`}>
          {/* Block 1: Doanh nghiệp */}
          <div className="min-w-0 space-y-4" data-testid="footer-block-company">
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

                {company.businessRegCards.length > 0 ? (
                  <div className="space-y-2.5" data-testid="footer-business-reg">
                    {company.businessRegCards.map((card) => (
                      <FooterInfoCard
                        key={card.key}
                        icon={
                          card.key === 'registration' ? (
                            <CertificateCardIcon />
                          ) : (
                            <AuthorityCardIcon />
                          )
                        }
                        label={card.label}
                        value={card.value}
                        detail={card.detail}
                        testId={`footer-business-reg-${card.key}`}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Block 2: Menu (dynamic CMS columns) */}
          <div className="min-w-0" data-testid="footer-block-menu">
            <div className={`grid grid-cols-1 gap-6 ${columns.length > 1 ? 'sm:grid-cols-2' : ''}`}>
              {columns.map((column) => (
                <div key={column.title} className="min-w-0 space-y-3">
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
            </div>
          </div>

          {/* Block 3: Liên hệ (Địa chỉ -> Điện thoại -> Email -> Circular Social Icons) */}
          <div className="min-w-0 space-y-3" data-testid="footer-block-contact">
            <h2 className="text-sm font-bold text-text">Liên hệ</h2>

            <div className="space-y-2.5">
              {address ? (
                <FooterInfoCard
                  icon={<MapPinCardIcon />}
                  label="Địa chỉ"
                  value={address}
                  testId="footer-contact-address"
                />
              ) : null}

              {contact.hotline && contact.hotlineHref ? (
                <FooterInfoCard
                  icon={<PhoneCardIcon />}
                  label="Điện thoại"
                  value={contact.hotline}
                  href={contact.hotlineHref}
                  testId="footer-contact-phone"
                />
              ) : null}

              {contact.email ? (
                <FooterInfoCard
                  icon={<MailCardIcon />}
                  label="Email"
                  value={contact.email}
                  href={`mailto:${contact.email}`}
                  breakAllValue
                  testId="footer-contact-email"
                />
              ) : null}
            </div>

            {contact.socialLinks.length > 0 ? (
              <div
                className="flex flex-wrap items-center gap-2.5 pt-1"
                data-testid="footer-social-links"
              >
                {contact.socialLinks.map((social) => (
                  <a
                    key={social.platform}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.ariaLabel}
                    title={social.ariaLabel}
                    data-testid={`footer-social-${social.platform}`}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface text-text transition-colors hover:border-accent-text hover:text-accent-text"
                  >
                    <SocialIcon platform={social.platform} />
                  </a>
                ))}
              </div>
            ) : null}
          </div>

          {/* Block 4: Vị trí (Google Maps embed — hidden when unconfigured) */}
          {map ? (
            <div className="min-w-0 space-y-3" data-testid="footer-block-map">
              <div className="space-y-3" data-testid="footer-map">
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
            </div>
          ) : null}
        </div>

        <div className="mt-10 border-t border-border pt-6 text-xs text-muted">
          © {year} {siteName}
        </div>
      </Container>
    </footer>
  )
}
