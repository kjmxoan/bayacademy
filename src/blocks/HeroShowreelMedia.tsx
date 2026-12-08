'use client'

import Image from 'next/image'
import React, { useEffect, useRef, useState } from 'react'

import { Button, VideoFacade } from '@/components/ui'
import { shouldAutoplayShowreel } from '@/lib/home-props'
import type { MediaAssetProps, VideoFacadeData } from '@/lib/media-asset'

interface NetworkInformationLike {
  saveData?: boolean
  effectiveType?: string
  addEventListener?: (type: string, listener: () => void) => void
  removeEventListener?: (type: string, listener: () => void) => void
}

interface NavigatorWithConnection extends Navigator {
  connection?: NetworkInformationLike
}

export interface HeroShowreelBackgroundProps {
  poster: MediaAssetProps | null
  clipUrl: string | null
  showreelLabel: string | null
  fallbackAlt: string
}

/**
 * Aviation horizon + mountain silhouette + flight arc + drone visual fallback
 * matching docs/design/landing-page-demo-v2.png using CSS tokens only (zero hex literals).
 */
function HeroAviationFallback({ alt }: { alt: string }) {
  return (
    <div
      role="img"
      aria-label={alt}
      data-testid="hero-visual-fallback"
      className="absolute inset-0 overflow-hidden bg-gradient-to-b from-surface via-bg to-bg"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 620"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
      >
        <defs>
          <radialGradient id="hero-sunset-glow" cx="72%" cy="38%" r="48%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.34" />
            <stop offset="55%" stopColor="var(--accent-text)" stopOpacity="0.12" />
            <stop offset="100%" stopColor="var(--bg)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="1440" height="620" fill="url(#hero-sunset-glow)" />
        <circle cx="1040" cy="225" r="74" fill="var(--accent-text)" opacity="0.32" />
        <path
          d="M0 470 L200 400 L360 440 L560 360 L760 430 L940 380 L1120 440 L1300 370 L1440 420 V620 H0 Z"
          fill="var(--surface)"
        />
        <path
          d="M0 530 L260 480 L480 520 L700 470 L940 525 L1160 485 L1440 515 V620 H0 Z"
          fill="var(--bg)"
          opacity="0.9"
        />
        <path
          d="M560 610 C 760 535, 910 515, 1440 555"
          stroke="var(--accent-text)"
          strokeWidth="2"
          strokeDasharray="6 10"
          fill="none"
          opacity="0.6"
        />
        <g transform="translate(990 292) rotate(-8)">
          <g stroke="var(--bg)" strokeWidth="7" strokeLinecap="round">
            <path d="M-60 0 L-100 -30" />
            <path d="M60 0 L100 -30" />
            <path d="M-60 14 L-100 44" />
            <path d="M60 14 L100 44" />
          </g>
          <g stroke="var(--border)" strokeWidth="2" fill="var(--bg)" opacity="0.9">
            <ellipse cx="-100" cy="-32" rx="38" ry="6" />
            <ellipse cx="100" cy="-32" rx="38" ry="6" />
            <ellipse cx="-100" cy="46" rx="38" ry="6" />
            <ellipse cx="100" cy="46" rx="38" ry="6" />
          </g>
          <rect
            x="-62"
            y="-18"
            width="124"
            height="46"
            rx="16"
            fill="var(--bg)"
            stroke="var(--border)"
            strokeWidth="2"
          />
          <rect x="-46" y="-8" width="52" height="6" rx="3" fill="var(--accent)" />
        </g>
      </svg>
    </div>
  )
}

/**
 * BR-VID-02: Background poster + optional <=15s muted loop clip.
 * Automatically stops/pauses at poster (or aviation visual fallback) when
 * prefers-reduced-motion, Save-Data, or 2G is active.
 */
export function HeroShowreelBackground({
  poster,
  clipUrl,
  showreelLabel,
  fallbackAlt,
}: HeroShowreelBackgroundProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [canAutoplay, setCanAutoplay] = useState(false)

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const nav = navigator as NavigatorWithConnection
    const connection = nav.connection

    const evaluate = (): void => {
      const allowed = shouldAutoplayShowreel({
        prefersReducedMotion: mediaQuery.matches,
        saveData: connection?.saveData === true,
        effectiveType: connection?.effectiveType ?? null,
      })
      setCanAutoplay(allowed)
      if (!allowed && videoRef.current) {
        videoRef.current.pause()
      }
    }

    evaluate()
    mediaQuery.addEventListener('change', evaluate)
    connection?.addEventListener?.('change', evaluate)

    return () => {
      mediaQuery.removeEventListener('change', evaluate)
      connection?.removeEventListener?.('change', evaluate)
    }
  }, [])

  const showVideo = Boolean(clipUrl && canAutoplay)

  return (
    <div
      data-testid="hero-showreel-media"
      data-showreel-autoplay={showVideo ? 'active' : 'paused'}
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {poster ? (
        <Image
          src={poster.url}
          alt={poster.alt || fallbackAlt}
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
      ) : (
        <HeroAviationFallback alt={fallbackAlt} />
      )}

      {showVideo && clipUrl ? (
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          loop
          preload="metadata"
          poster={poster?.url}
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
        >
          <source src={clipUrl} />
        </video>
      ) : null}

      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-bg/95 via-bg/70 to-bg/15"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-bg/85 via-transparent to-bg/30"
      />

      {showreelLabel ? (
        <div className="absolute bottom-4 right-4 hidden items-center gap-2 rounded-chip border border-border bg-bg/85 px-3.5 py-1.5 text-xs font-medium text-muted backdrop-blur-sm sm:inline-flex">
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${showVideo ? 'bg-accent' : 'bg-muted'}`}
          />
          <span>{showreelLabel}</span>
        </div>
      ) : null}
    </div>
  )
}

export interface HeroShowreelTriggerProps {
  video: VideoFacadeData
  label?: string
}

/**
 * Secondary Hero CTA opening an accessible modal containing `VideoFacade`.
 * Keeps ZERO <iframe> in the initial DOM (BR-VID-02 / AC-VID-03).
 */
export function HeroShowreelTrigger({ video, label = 'Xem showreel' }: HeroShowreelTriggerProps) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  return (
    <>
      <Button
        variant="secondary"
        size="md"
        onClick={() => setOpen(true)}
        ariaLabel={`${label}: ${video.title}`}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
        <span>{label}</span>
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={video.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-bg/90 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-4xl overflow-hidden rounded-card border border-border bg-surface p-4 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-4">
              <p className="text-base font-bold text-text">{video.title}</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng showreel"
                className="inline-flex h-9 w-9 items-center justify-center rounded-btn border border-border bg-bg text-text transition-colors hover:border-accent-text hover:text-accent-text"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <VideoFacade video={video} />
          </div>
        </div>
      ) : null}
    </>
  )
}
