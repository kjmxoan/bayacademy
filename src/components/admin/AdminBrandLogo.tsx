import React from 'react'

import { computeFixedLogoDimensions } from '@/lib/branding'
import { loadSiteSeoSettings } from '@/lib/site-seo'

/**
 * Custom Payload Admin login logo (`admin.components.graphics.Logo`).
 * Reads CMS brand logo (with automatic light/dark swap when `logoOnDark` is set),
 * or falls back cleanly to the BAY Academy emblem + siteName — completely replacing Payload's logo.
 */
export async function AdminBrandLogo() {
  const siteSeo = await loadSiteSeoSettings()
  const { siteName, logo, logoOnDark } = siteSeo

  if (logo?.url) {
    const lightDims = computeFixedLogoDimensions(logo, 40, 240)
    const darkDims = logoOnDark?.url ? computeFixedLogoDimensions(logoOnDark, 40, 240) : null

    return (
      <div className="bay-admin-brand-logo" data-testid="admin-brand-logo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logo.url}
          alt={siteName}
          width={lightDims.width}
          height={lightDims.height}
          style={{ width: `${lightDims.width}px`, height: `${lightDims.height}px` }}
          className={
            logoOnDark?.url
              ? 'bay-admin-brand-img bay-admin-brand-img--light'
              : 'bay-admin-brand-img'
          }
          data-testid="admin-brand-logo-img"
        />
        {logoOnDark?.url && darkDims ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoOnDark.url}
              alt={siteName}
              width={darkDims.width}
              height={darkDims.height}
              style={{ width: `${darkDims.width}px`, height: `${darkDims.height}px` }}
              className="bay-admin-brand-img bay-admin-brand-img--dark"
            />
          </>
        ) : null}
      </div>
    )
  }

  return (
    <div
      className="bay-admin-brand-logo bay-admin-brand-logo--fallback"
      data-testid="admin-brand-logo"
    >
      <span className="bay-admin-brand-emblem" aria-hidden="true">
        <svg
          width="22"
          height="22"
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
      <span className="bay-admin-brand-title">{siteName}</span>
    </div>
  )
}

export default AdminBrandLogo
