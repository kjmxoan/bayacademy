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
  arrow?: boolean
  className?: string
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  onClick?: React.MouseEventHandler<HTMLButtonElement>
  onNavigate?: () => void
  ariaLabel?: string
  dataTestId?: string
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-on hover:opacity-90 active:opacity-85',
  secondary: 'border border-border-strong bg-card text-text hover:bg-surface',
  ghost: 'bg-transparent text-text hover:bg-surface',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-4 text-sm',
  md: 'min-h-[48px] px-6 text-[0.9375rem]',
  lg: 'min-h-[52px] px-6 text-[0.9375rem]',
}

/**
 * Legacy diagonal arrow (↗) icon used on primary/action buttons.
 */
export function ArrowUpRightIcon({ className = 'h-5 w-5 shrink-0' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M7 17 17 7M7 7h10v10" />
    </svg>
  )
}

/**
 * Base CTA button adhering to legacy monochrome design tokens (UI-01):
 * - Primary uses --accent / --accent-on (black on light, white on dark), 3px radius
 * - Secondary uses --card / --border-strong / --text
 * - Ghost uses transparent / --text with --surface hover
 */
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  href,
  external = false,
  arrow = false,
  className = '',
  type = 'button',
  disabled = false,
  onClick,
  onNavigate,
  ariaLabel,
  dataTestId,
}: ButtonProps) {
  const baseClass =
    'inline-flex items-center justify-center gap-3 whitespace-nowrap rounded-btn font-semibold transition disabled:pointer-events-none disabled:opacity-50'
  const mergedClass =
    `${baseClass} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()

  const content = (
    <>
      {children}
      {arrow ? <ArrowUpRightIcon /> : null}
    </>
  )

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
          {content}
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
        {content}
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
      {content}
    </button>
  )
}
