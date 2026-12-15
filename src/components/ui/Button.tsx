import Link from 'next/link'
import React from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps {
  children: React.ReactNode
  variant?: ButtonVariant
  size?: ButtonSize
  href?: string
  external?: boolean
  className?: string
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  onClick?: React.MouseEventHandler<HTMLButtonElement>
  onNavigate?: () => void
  ariaLabel?: string
  dataTestId?: string
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-on hover:opacity-95 active:opacity-90',
  secondary: 'border border-border bg-surface text-text hover:bg-bg',
  ghost: 'bg-transparent text-text hover:bg-surface',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-4 text-sm',
  md: 'h-12 px-5 text-base',
  lg: 'h-[52px] px-6 text-base',
}

/**
 * Base CTA button adhering to docs/07-design-system.md:
 * - Primary uses --accent / --accent-on (the single orange CTA color)
 * - Secondary uses --surface / --border / --text
 * - Ghost uses transparent / --text with --surface hover
 */
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  href,
  external = false,
  className = '',
  type = 'button',
  disabled = false,
  onClick,
  onNavigate,
  ariaLabel,
  dataTestId,
}: ButtonProps) {
  const baseClass =
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-btn font-bold transition disabled:pointer-events-none disabled:opacity-50'
  const mergedClass =
    `${baseClass} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()

  if (href) {
    const isAnchorOnly =
      external ||
      href.startsWith('http://') ||
      href.startsWith('https://') ||
      href.startsWith('tel:') ||
      href.startsWith('mailto:')

    if (isAnchorOnly) {
      const openInNewTab = external || href.startsWith('http://') || href.startsWith('https://')
      return (
        <a
          href={href}
          className={mergedClass}
          aria-label={ariaLabel}
          data-testid={dataTestId}
          onClick={onNavigate}
          {...(openInNewTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        >
          {children}
        </a>
      )
    }

    return (
      <Link
        href={href}
        className={mergedClass}
        aria-label={ariaLabel}
        data-testid={dataTestId}
        onClick={onNavigate}
      >
        {children}
      </Link>
    )
  }

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={mergedClass}
      aria-label={ariaLabel}
      data-testid={dataTestId}
    >
      {children}
    </button>
  )
}
