import Link from 'next/link'
import React from 'react'

import { Container } from '@/components/ui'
import { DEFAULT_FOOTER_MAP_TITLE, normalizeGoogleMapsEmbedUrl } from '@/lib/footer-business'
import type { SiteFooterProps, SocialPlatform } from '@/lib/layout-props'

import { BrandMark } from './BrandMark'
import { FooterLegalDetails } from './FooterLegalDetails'
import { ReturnHomeButton } from './ReturnHomeButton'

function getVietnamYear(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
  }).format(new Date())
}

const SOCIAL_ICON_SRC: Record<SocialPlatform, string> = {
  facebook: '/legacy/facebook.svg',
  youtube: '/legacy/youtube.svg',
  tiktok: '/legacy/tiktok.svg',
  zalo: '/legacy/zalo.svg',
}

/**
 * Pure black site footer (UI-01: BAY Return Home):
 * - Pure black surface with hairline top border, muted gray body text, white column headings & link hover
 * - Brand block: white logo, legal company name, "BAY ACADEMY / Get Ready To Fly", collapsible mobile ĐKKD table
 * - Dynamic CMS link columns (Hỗ trợ / chính sách)
 * - Contact block: address, formatted phone chip (`0919 789 683`), email chip, Zalo chip
 * - Location block: Google Maps iframe (hidden when unconfigured)
 * - Bottom bar: legacy color social icons, optional MOIT badge (`moitNoticeUrl`), copyright
 */
export function SiteFooter({
  siteName,
  logo,
  address,
  company,
  map,
  moitNoticeUrl,
  columns,
  contact,
}: SiteFooterProps) {
  const year = getVietnamYear()
  const safeMapEmbedUrl = normalizeGoogleMapsEmbedUrl(map?.embedUrl)
  const mapTitle = map?.title?.trim() || DEFAULT_FOOTER_MAP_TITLE

  const desktopGridColsClass = safeMapEmbedUrl
    ? 'xl:grid-cols-[minmax(0,1.22fr)_minmax(0,0.9fr)_minmax(0,1.15fr)_minmax(0,1.13fr)]'
    : 'xl:grid-cols-[minmax(0,1.35fr)_minmax(0,0.9fr)_minmax(0,1.15fr)]'

  return (
    <footer id="footer" data-theme="dark" className="legacy-footer bay-cv-auto-md text-muted">
      <Container className="pb-8 pt-14 sm:pt-16">
        <div
          data-testid="footer-main-grid"
          className={`grid grid-cols-1 gap-8 border-b border-border pb-10 md:grid-cols-2 ${desktopGridColsClass}`}
        >
          {/* Block 1: Brand + Company legal info */}
          <div className="min-w-0 text-center md:text-left" data-testid="footer-block-company">
            <Link href="/" className="mb-4 inline-flex items-center">
              <BrandMark
                siteName={siteName}
                logo={logo}
                heightPx={48}
                maxWidthPx={170}
                imgTestId="site-footer-logo-img"
                fallbackTestId="site-footer-brand-fallback"
              />
            </Link>

            <div className="space-y-2" data-testid="footer-company-block">
              {company.companyName ? (
                <p
                  className="text-lg font-bold leading-snug text-text"
                  data-testid="footer-company-name"
                >
                  {company.companyName}
                </p>
              ) : null}

              <p className="text-sm leading-relaxed text-muted" data-testid="footer-brand-motto">
                <span className="uppercase">{siteName}</span> / Get Ready To Fly
              </p>

              {company.tagline ? (
                <p
                  className="text-sm leading-relaxed text-muted"
                  data-testid="footer-company-tagline"
                >
                  {company.tagline}
                </p>
              ) : null}

              <ReturnHomeButton variant="footer" />

              <FooterLegalDetails rows={company.businessRegRows} />
            </div>
          </div>

          {/* Block 2: Support / Menu columns (dynamic from CMS navigation.footer) */}
          <div className="min-w-0" data-testid="footer-block-menu">
            <div
              className={`legacy-footer-panel-mobile grid grid-cols-1 gap-6 ${
                columns.length > 1 ? 'sm:grid-cols-2 xl:grid-cols-1' : ''
              }`}
            >
              {columns.map((column) => (
                <div key={column.title} className="min-w-0 space-y-4">
                  <h2 className="text-base font-bold text-text">{column.title}</h2>
                  <ul className="space-y-1 text-sm text-muted sm:space-y-2.5">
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

          {/* Block 3: Contact (Address -> Phone, Email, Zalo chips) */}
          <div
            className="legacy-footer-panel-mobile min-w-0 space-y-4"
            data-testid="footer-block-contact"
          >
            <h2 className="text-base font-bold text-text">Liên hệ</h2>

            {address ? (
              <p
                data-testid="footer-contact-address"
                className="break-words text-sm leading-relaxed text-muted"
              >
                {address}
              </p>
            ) : null}

            <div className="grid grid-cols-1 gap-2.5">
              {contact.hotline && contact.hotlineHref ? (
                <a
                  href={contact.hotlineHref}
                  data-testid="footer-contact-phone"
                  className="legacy-footer-chip"
                >
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
                    Điện thoại
                  </span>
                  <span className="whitespace-nowrap text-sm font-semibold text-text">
                    {contact.hotline}
                  </span>
                </a>
              ) : null}

              {contact.email ? (
                <a
                  href={`mailto:${contact.email}`}
                  data-testid="footer-contact-email"
                  className="legacy-footer-chip"
                >
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
                    Email
                  </span>
                  <span className="text-sm font-semibold text-text [overflow-wrap:anywhere]">
                    {contact.email}
                  </span>
                </a>
              ) : null}

              {contact.zaloUrl ? (
                <a
                  href={contact.zaloUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="footer-contact-zalo"
                  className="legacy-footer-chip"
                >
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
                    Zalo
                  </span>
                  <span className="text-sm font-semibold text-text">Nhắn Zalo tư vấn</span>
                </a>
              ) : null}
            </div>

            <div
              className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border pt-3 text-sm text-muted"
              data-testid="footer-contact-links"
            >
              <Link
                href="/contact/"
                data-testid="footer-link-contact"
                className="inline-flex min-h-[44px] items-center font-medium text-text underline-offset-4 transition-colors hover:underline sm:min-h-0"
              >
                Liên hệ
              </Link>
              <Link
                href="/contact/?type=complaint"
                data-testid="footer-link-complaint"
                className="inline-flex min-h-[44px] items-center font-medium text-muted underline-offset-4 transition-colors hover:text-text hover:underline sm:min-h-0"
              >
                Khiếu nại
              </Link>
            </div>
          </div>

          {/* Block 4: Location (Google Maps embed — hidden when unconfigured) */}
          {safeMapEmbedUrl ? (
            <div className="min-w-0 space-y-4" data-testid="footer-block-map">
              <div className="space-y-3" data-testid="footer-map">
                <h2 className="text-base font-bold text-text">{mapTitle}</h2>
                <div className="overflow-hidden rounded-lg border border-border bg-surface">
                  <iframe
                    src={safeMapEmbedUrl}
                    title={`Bản đồ ${mapTitle} ${siteName}`}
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

        {/* Footer Bottom: Social icons + optional MOIT badge + copyright */}
        <div className="mt-7 flex flex-col items-center gap-4">
          {contact.socialLinks.length > 0 ? (
            <div
              className="flex w-full flex-wrap items-center justify-center gap-3.5 md:justify-start"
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
                  className="legacy-footer-social-btn"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={SOCIAL_ICON_SRC[social.platform]}
                    alt=""
                    width={20}
                    height={20}
                    loading="lazy"
                    decoding="async"
                    className="h-5 w-5 object-contain"
                  />
                </a>
              ))}
            </div>
          ) : null}

          {moitNoticeUrl ? (
            <div className="flex justify-center" data-testid="footer-moit-badge">
              <a
                href={moitNoticeUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Đã thông báo Bộ Công Thương"
                className="inline-block opacity-95 transition-opacity hover:opacity-100"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/legacy/dathongbao_bocongthuong.png"
                  alt="Đã thông báo Bộ Công Thương"
                  width={160}
                  height={60}
                  loading="lazy"
                  decoding="async"
                  className="block h-auto w-[160px]"
                />
              </a>
            </div>
          ) : null}

          <p className="w-full text-center text-xs leading-relaxed text-muted">
            © {year} {siteName}
            {company.companyName ? ` — ${company.companyName}` : ''}. Tất cả quyền được bảo lưu.
          </p>
        </div>
      </Container>
    </footer>
  )
}
