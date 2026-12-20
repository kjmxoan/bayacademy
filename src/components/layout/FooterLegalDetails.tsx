'use client'

import React, { useEffect, useState } from 'react'

import type { FooterBusinessRegRow } from '@/lib/footer-business'

export interface FooterLegalDetailsProps {
  rows: readonly FooterBusinessRegRow[]
}

const NOWRAP_LEGAL_ROW_KEYS: ReadonlySet<FooterBusinessRegRow['key']> = new Set([
  'businessRegNumber',
  'firstIssuedDate',
  'lastAmendedDate',
])

/**
 * Legacy business registration (ĐKKD) block:
 * - Tablet & Desktop (`>= 768px`, matching Tailwind `md:`): expanded vertical label-above-value stack
 *   so ĐKKD numbers, dates, and authority names never get squeezed into narrow columns.
 * - Mobile (`<= 767px`): collapsible `<details>` with "Thông tin pháp lý" toggle.
 */
export function FooterLegalDetails({ rows }: FooterLegalDetailsProps) {
  const [isOpen, setIsOpen] = useState(true)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }

    const mq = window.matchMedia('(min-width: 768px)')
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
        {rows.map((row) => {
          const isNowrapValue = NOWRAP_LEGAL_ROW_KEYS.has(row.key)
          return (
            <div
              key={row.key}
              data-testid={`footer-business-reg-${row.key}`}
              className="legacy-footer-legal-row"
            >
              <span className="legacy-footer-legal-label">{row.label}:</span>
              <span
                className={`legacy-footer-legal-value${isNowrapValue ? ' whitespace-nowrap' : ''}`}
              >
                {row.value}
              </span>
            </div>
          )
        })}
      </div>
    </details>
  )
}
