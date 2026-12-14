'use client'

import Image from 'next/image'
import React, { useEffect, useRef, useState } from 'react'

import {
  HERO_MOBILE_VIDEO_BREAKPOINT_PX,
  selectHeroBackgroundClipUrl,
  shouldAutoplayShowreel,
} from '@/lib/home-props'
import type { MediaAssetProps } from '@/lib/media-asset'

export { HeroShowreelTrigger, type HeroShowreelTriggerProps } from './HeroShowreelTrigger'

interface NetworkInformationLike {
  saveData?: boolean
  effectiveType?: string
  addEventListener?: (type: string, listener: () => void) => void
  removeEventListener?: (type: string, listener: () => void) => void
}

interface NavigatorWithConnection extends Navigator {
  connection?: NetworkInformationLike
}

interface IdleCallbackWindowLike {
  requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number
  cancelIdleCallback?: (id: number) => void
}

export interface HeroShowreelBackgroundProps {
  poster: MediaAssetProps | null
  clipUrl: string | null
  clipMobileUrl?: string | null
  clipAlt?: string | null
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
 * BR-VID-02 / UX-04: Background poster + optional muted looping hero MP4 video.
 * - Poster <Image> renders eagerly as the LCP element.
 * - Video `src` is assigned and `play()` is called ONLY after `window` load + idle so video bytes
 *   never compete with LCP.
 * - Selects mobile variant on viewports < 768px when available, falling back to desktop variant.
 * - Pauses via IntersectionObserver when scrolled out of view and resumes when back in view.
 * - Never autoplays on `prefers-reduced-motion`, Save-Data, or 2G/slow-2G networks.
 * - Silently falls back to poster on any load/playback error.
 */
export function HeroShowreelBackground({
  poster,
  clipUrl,
  clipMobileUrl = null,
  clipAlt = null,
  showreelLabel,
  fallbackAlt,
}: HeroShowreelBackgroundProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const isInViewRef = useRef(true)
  const clipKey = `${clipUrl ?? ''}|${clipMobileUrl ?? ''}`

  const [canAutoplay, setCanAutoplay] = useState(false)
  const [playbackState, setPlaybackState] = useState<{
    key: string
    src: string | null
    ready: boolean
    error: boolean
  }>({
    key: clipKey,
    src: null,
    ready: false,
    error: false,
  })

  const isCurrentKey = playbackState.key === clipKey
  const hasError = isCurrentKey && playbackState.error
  const videoReady = isCurrentKey && playbackState.ready
  const activeSrc = clipUrl && canAutoplay && !hasError && isCurrentKey ? playbackState.src : null

  // 1. Evaluate motion/network preferences continuously (BR-VID-02)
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

  // 2. Defer assigning video `src` until after page `load` + idle callback (protects LCP)
  useEffect(() => {
    if (!clipUrl || !canAutoplay || hasError) {
      return
    }

    let cancelled = false
    let idleId: number | null = null
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    const win = window as unknown as IdleCallbackWindowLike
    const mobileQuery = window.matchMedia(`(max-width: ${HERO_MOBILE_VIDEO_BREAKPOINT_PX - 1}px)`)

    const assignSelectedSrc = (): void => {
      if (cancelled) {
        return
      }
      const selected = selectHeroBackgroundClipUrl({
        desktopUrl: clipUrl,
        mobileUrl: clipMobileUrl,
        viewportWidth: window.innerWidth,
      })
      setPlaybackState((prev) => {
        if (prev.key === clipKey && prev.src === selected) {
          return prev
        }
        return {
          key: clipKey,
          src: selected,
          ready: false,
          error: false,
        }
      })
    }

    const scheduleAfterLoad = (): void => {
      if (cancelled) {
        return
      }
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(assignSelectedSrc, { timeout: 1500 })
      } else {
        timeoutId = setTimeout(assignSelectedSrc, 150)
      }
    }

    const handleLoad = (): void => {
      scheduleAfterLoad()
    }

    if (document.readyState === 'complete') {
      scheduleAfterLoad()
    } else {
      window.addEventListener('load', handleLoad, { once: true })
    }

    const handleViewportChange = (): void => {
      if (document.readyState === 'complete') {
        assignSelectedSrc()
      }
    }
    mobileQuery.addEventListener('change', handleViewportChange)

    return () => {
      cancelled = true
      window.removeEventListener('load', handleLoad)
      mobileQuery.removeEventListener('change', handleViewportChange)
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId)
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId)
      }
    }
  }, [clipKey, clipUrl, clipMobileUrl, canAutoplay, hasError])

  // 3. Play once src is active and pause/resume via IntersectionObserver
  useEffect(() => {
    const videoEl = videoRef.current
    const containerEl = containerRef.current
    if (!videoEl || !activeSrc || !canAutoplay || hasError) {
      return
    }

    videoEl.muted = true
    videoEl.defaultMuted = true

    const safePlay = (): void => {
      if (!isInViewRef.current) {
        return
      }
      const playResult = videoEl.play()
      if (playResult && typeof playResult.catch === 'function') {
        playResult.catch(() => {
          // Autoplay blocked by browser policy — keep poster cleanly without throwing
        })
      }
    }

    safePlay()

    if (typeof IntersectionObserver !== 'function' || !containerEl) {
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) {
          return
        }
        isInViewRef.current = entry.isIntersecting
        if (entry.isIntersecting) {
          safePlay()
        } else {
          videoEl.pause()
        }
      },
      { threshold: 0.05 },
    )

    observer.observe(containerEl)

    return () => {
      observer.disconnect()
      videoEl.pause()
    }
  }, [activeSrc, canAutoplay, hasError])

  const showVideoElement = Boolean(clipUrl && canAutoplay && !hasError)

  return (
    <div
      ref={containerRef}
      data-testid="hero-showreel-media"
      data-showreel-autoplay={showVideoElement ? 'active' : 'paused'}
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {poster ? (
        <Image
          src={poster.url}
          alt={poster.alt || fallbackAlt}
          fill
          loading="eager"
          decoding="sync"
          fetchPriority="high"
          sizes="100vw"
          className="object-cover"
        />
      ) : (
        <HeroAviationFallback alt={fallbackAlt} />
      )}

      {showVideoElement ? (
        <video
          ref={videoRef}
          data-testid="hero-background-video"
          data-video-src-ready={activeSrc ? 'true' : 'false'}
          src={activeSrc ?? undefined}
          autoPlay
          muted
          playsInline
          loop
          preload="none"
          poster={poster?.url}
          tabIndex={-1}
          aria-label={clipAlt ?? undefined}
          aria-hidden={clipAlt ? undefined : true}
          onLoadedData={() =>
            setPlaybackState((prev) => (prev.key === clipKey ? { ...prev, ready: true } : prev))
          }
          onPlaying={() =>
            setPlaybackState((prev) => (prev.key === clipKey ? { ...prev, ready: true } : prev))
          }
          onError={() =>
            setPlaybackState({
              key: clipKey,
              src: null,
              ready: false,
              error: true,
            })
          }
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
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
            className={`h-2 w-2 rounded-full ${showVideoElement ? 'bg-accent' : 'bg-muted'}`}
          />
          <span>{showreelLabel}</span>
        </div>
      ) : null}
    </div>
  )
}
