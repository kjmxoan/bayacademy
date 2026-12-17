import Link from 'next/link'
import React from 'react'

export interface SectionHeaderProps {
  eyebrow?: string
  title: string
  subtitle?: string
  action?: {
    label: string
    href: string
    external?: boolean
  }
  headingAs?: 'h1' | 'h2' | 'h3'
  className?: string
}

/**
 * Standard section heading adapting automatically to Light and [data-theme="dark"] surfaces.
 * Uses Chakra Petch display headings (`text-display`) on the left and a JetBrains Mono action link on the right.
 */
export function SectionHeader({
  eyebrow,
  title,
  subtitle,
  action,
  headingAs: Heading = 'h2',
  className = '',
}: SectionHeaderProps) {
  const headingClass =
    Heading === 'h1'
      ? 'font-heading text-display font-bold tracking-tight text-text'
      : 'font-heading text-display font-bold tracking-tight text-text'

  const actionClass =
    'inline-flex min-h-[44px] min-w-[44px] items-center gap-1 self-start whitespace-nowrap py-2 font-mono text-[13px] font-medium text-accent-text hover:underline sm:min-h-0 sm:min-w-0 sm:self-auto sm:py-0'

  return (
    <div
      className={`flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between ${className}`.trim()}
    >
      <div className="space-y-2">
        {eyebrow ? <p className="bay-mono-tag uppercase tracking-[0.14em]">{eyebrow}</p> : null}
        <Heading className={headingClass}>{title}</Heading>
        {subtitle ? <p className="max-w-2xl text-base text-muted">{subtitle}</p> : null}
      </div>

      {action ? (
        action.external ? (
          <a
            href={action.href}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="section-action-link"
            className={actionClass}
          >
            {action.label}
          </a>
        ) : (
          <Link href={action.href} data-testid="section-action-link" className={actionClass}>
            {action.label}
          </Link>
        )
      ) : null}
    </div>
  )
}
