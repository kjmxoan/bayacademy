'use client'

import React, { useEffect, useState } from 'react'

import type { FooterBusinessRegRow } from '@/lib/footer-business'

export interface FooterLegalDetailsProps {
  rows: readonly FooterBusinessRegRow[]
}

/**
 * Legacy business registration (ĐKKD) table:
 * - Desktop (`>= 769px`): expanded 2-column grid without summary toggle (matches 10-1440.png)
 * - Mobile (`<= 768px`): collapsible `<details>` with "Thông tin pháp lý" toggle (matches 10-390.png)
 */
export function FooterLegalDetails({ rows }: FooterLegalDetailsProps) {
  const [isOpen, setIsOpen] = useState(true)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }

    const mq = window.matchMedia('(min-width: 769px)')
    const sync = () => setIsOpen(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  if (rows.length === 0) {
    return null
  }

  return (
    <details
      open={isOpen}
      onToggle={(event) => {
        setIsOpen(event.currentTarget.open)
      }}
      data-testid="footer-business-reg"
      className="legacy-footer-legal-details"
    >
      <summary>Thông tin pháp lý</summary>
      <div className="legacy-footer-legal-block">
        {rows.map((row) => (
          <div
            key={row.key}
            data-testid={`footer-business-reg-${row.key}`}
            className="contents max-md:flex max-md:flex-col max-md:gap-0.5"
          >
            <span className="legacy-footer-legal-label">{row.label}:</span>
            <span className="legacy-footer-legal-value">{row.value}</span>
          </div>
        ))}
      </div>
    </details>
  )
}
