import React from 'react'

import type { FloatingContactsProps } from '@/lib/layout-props'

export const OPEN_COURSE_REGISTRATION_EVENT = 'bay:open-course-registration'

export interface OpenCourseRegistrationEventDetail {
  handled: boolean
}

export interface FloatingContactsComponentProps extends FloatingContactsProps {
  /** Optional tabIndex forwarded to links (used by mobile floating cluster when hidden on scroll) */
  linkTabIndex?: number
}

/**
 * Legacy floating quick-contact buttons (UI-01 / FIX-06):
 * - Two white circular buttons stacked at bottom-right: Messenger and Zalo
 * - Messenger hides when `messengerUrl` is empty; Zalo hides when `zaloUrl` is empty
 * - Entire aside is omitted when both URLs are empty
 */
export function FloatingContacts({
  messengerUrl,
  zaloUrl,
  linkTabIndex,
}: FloatingContactsComponentProps) {
  if (!messengerUrl && !zaloUrl) {
    return null
  }

  return (
    <aside
      data-testid="floating-contacts"
      aria-label="Liên hệ nhanh"
      className="legacy-floating-buttons"
    >
      {messengerUrl ? (
        <a
          href={messengerUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="floating-messenger"
          aria-label="Nhắn Messenger tư vấn"
          tabIndex={linkTabIndex}
          className="legacy-floating-btn"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/legacy/messenger.svg"
            alt=""
            width={28}
            height={28}
            loading="lazy"
            decoding="async"
            className="h-7 w-7 object-contain"
          />
        </a>
      ) : null}

      {zaloUrl ? (
        <a
          href={zaloUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="floating-zalo"
          aria-label="Nhắn Zalo tư vấn"
          tabIndex={linkTabIndex}
          className="legacy-floating-btn"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/legacy/zalo.svg"
            alt=""
            width={28}
            height={28}
            loading="lazy"
            decoding="async"
            className="h-7 w-7 object-contain"
          />
        </a>
      ) : null}
    </aside>
  )
}
