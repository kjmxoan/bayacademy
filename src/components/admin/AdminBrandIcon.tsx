import React from 'react'

import { computeFixedLogoDimensions } from '@/lib/branding'
import { loadSiteSeoSettings } from '@/lib/site-seo'

/**
 * Custom Payload Admin navbar brand mark (`admin.components.graphics.Icon`).
 * Reads CMS brand logo (with light/dark swap when `logoOnDark` is configured),
 * or renders the compact BAY Academy emblem + siteName — replacing Payload's icon.
 */
export async function AdminBrandIcon() {
  const siteSeo = await loadSiteSeoSettings()
  const { siteName, logo, logoOnDark } = siteSeo

  if (logo?.url) {
    const lightDims = computeFixedLogoDimensions(logo, 24, 132)
    const darkDims = logoOnDark?.url ? computeFixedLogoDimensions(logoOnDark, 24, 132) : null

    return (
      <span className="bay-admin-brand-icon" data-testid="admin-brand-icon">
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
      </span>
    )
  }

  return (
    <span className="bay-admin-brand-icon" data-testid="admin-brand-icon">
      <span className="bay-admin-brand-emblem bay-admin-brand-emblem--sm" aria-hidden="true">
        <svg
          width="15"
          height="15"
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
      <span className="bay-admin-brand-icon-label">{siteName}</span>
    </span>
  )
}

export default AdminBrandIcon
