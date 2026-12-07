import React from 'react'

import type { FloatingContactsProps } from '@/lib/layout-props'

/**
 * Floating Zalo + Hotline call actions reading contact config from `site-settings`.
 * Automatically hides when neither Zalo URL nor hotline is configured.
 */
export function FloatingContacts({
  zaloUrl,
  hotline,
  hotlineHref,
  visible,
}: FloatingContactsProps) {
  if (!visible) {
    return null
  }

  return (
    <aside
      data-testid="floating-contacts"
      aria-label="Liên hệ nhanh"
      className="fixed bottom-4 right-4 z-40 flex flex-col gap-3 sm:bottom-6 sm:right-6"
    >
      {zaloUrl ? (
        <a
          href={zaloUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Nhắn Zalo tư vấn"
          className="grid h-14 w-14 place-items-center rounded-chip bg-zalo text-xs font-extrabold text-zalo-on shadow-lg transition-opacity hover:opacity-95"
        >
          Zalo
        </a>
      ) : null}

      {hotlineHref ? (
        <a
          href={hotlineHref}
          aria-label={hotline ? `Gọi hotline ${hotline}` : 'Gọi hotline tư vấn'}
          className="grid h-14 w-14 place-items-center rounded-chip bg-accent text-xs font-extrabold text-accent-on shadow-lg transition-opacity hover:opacity-95"
        >
          Gọi
        </a>
      ) : null}
    </aside>
  )
}
