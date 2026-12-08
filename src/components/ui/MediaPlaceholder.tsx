import React from 'react'

export interface MediaPlaceholderProps {
  alt: string
  aspectClassName?: string
  compact?: boolean
  className?: string
}

/**
 * Reusable slate-gradient aviation placeholder with line-art drone graphic.
 * Used across course, post, project, and story cards whenever media is absent.
 * Uses only theme tokens (zero hardcoded hex literals) and exposes accessible alt semantics.
 */
export function MediaPlaceholder({
  alt,
  aspectClassName = 'h-full w-full',
  compact = false,
  className = '',
}: MediaPlaceholderProps) {
  const iconWidth = compact ? 64 : 96
  const iconHeight = compact ? 42 : 64

  return (
    <div
      role="img"
      aria-label={alt}
      data-testid="media-placeholder"
      data-theme="dark"
      className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-surface via-bg to-surface text-muted ${aspectClassName} ${className}`.trim()}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 320 180"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-45"
      >
        <defs>
          <radialGradient id="bay-placeholder-glow" cx="72%" cy="32%" r="55%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--bg)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="320" height="180" fill="url(#bay-placeholder-glow)" />
        <path
          d="M0 148 L72 118 L142 136 L220 104 L320 132 V180 H0 Z"
          fill="var(--bg)"
          opacity="0.7"
        />
        <path
          d="M28 156 C 110 120, 210 112, 304 134"
          fill="none"
          stroke="var(--accent-text)"
          strokeWidth="1.4"
          strokeDasharray="5 7"
          opacity="0.55"
        />
      </svg>

      <svg
        aria-hidden="true"
        width={iconWidth}
        height={iconHeight}
        viewBox="0 0 120 76"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none relative z-10 text-muted"
      >
        {/* Rotor guards & propellers */}
        <ellipse cx="22" cy="18" rx="16" ry="4" />
        <ellipse cx="98" cy="18" rx="16" ry="4" />
        <ellipse cx="22" cy="58" rx="14" ry="3.5" opacity="0.75" />
        <ellipse cx="98" cy="58" rx="14" ry="3.5" opacity="0.75" />
        {/* Arms */}
        <path d="M22 18 L44 33" />
        <path d="M98 18 L76 33" />
        <path d="M22 58 L44 45" />
        <path d="M98 58 L76 45" />
        {/* Drone fuselage */}
        <rect x="42" y="29" width="36" height="20" rx="8" fill="var(--surface)" />
        {/* Camera gimbal & accent LED */}
        <circle cx="60" cy="39" r="4.5" stroke="var(--accent-text)" />
        <line x1="50" y1="34" x2="70" y2="34" stroke="var(--accent)" strokeWidth="2.4" />
      </svg>
    </div>
  )
}
