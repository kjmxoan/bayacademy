'use client'

import { usePathname } from 'next/navigation'
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import type { BayWorldZone } from '@/lib/bay-world'
import { isCleanModeRoute } from '@/lib/bay-world-flight'
import {
  applyFloatingIdleReveal,
  computeFloatingAvoidRootMargin,
  createInitialFloatingScrollState,
  estimateMobileClusterHeight,
  FLOATING_IDLE_SHOW_DELAY_MS,
  type FloatingScrollState,
  isFloatingInteractionPaused,
  MOBILE_FLOATING_BREAKPOINT_PX,
  MOBILE_FLOATING_BUTTON_SIZE_PX,
  reduceFloatingScroll,
  resolveFloatingClusterVisibility,
} from '@/lib/floating-cluster'
import type { FloatingContactsProps } from '@/lib/layout-props'

import { useBayWorld } from './BayWorldContext'
import { BayWorldMinimap } from './BayWorldMinimap'
import { FloatingContacts } from './FloatingContacts'

export interface FloatingClusterProps {
  floating: FloatingContactsProps
  zones?: readonly BayWorldZone[]
  bayWorldEnabled?: boolean
}

const MOBILE_MEDIA_QUERY = `(max-width: ${MOBILE_FLOATING_BREAKPOINT_PX - 1}px)`

function subscribeMobileViewport(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }
  const mql = window.matchMedia(MOBILE_MEDIA_QUERY)
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onStoreChange)
    return () => mql.removeEventListener('change', onStoreChange)
  }
  mql.addListener(onStoreChange)
  return () => mql.removeListener(onStoreChange)
}

function getMobileViewportSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches
}

function getMobileViewportServerSnapshot(): boolean {
  return false
}

function checkOverlayOrFormActive(isMapOpen: boolean): boolean {
  if (typeof document === 'undefined') {
    return isMapOpen
  }
  const hasOpenDialog = document.querySelector('[role="dialog"][aria-modal="true"]') !== null
  const active = document.activeElement
  const isFormFocused = Boolean(
    active instanceof HTMLElement &&
    (active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.tagName === 'SELECT' ||
      active.isContentEditable),
  )
  return isFloatingInteractionPaused({ isMapOpen, hasOpenDialog, isFormFocused })
}

/**
 * FIX-06 Unified floating controls wrapper:
 * - Mobile (`< 700px`): single `position: fixed` vertical stack (`right: 16px`,
 *   `bottom: calc(16px + env(safe-area-inset-bottom))`, uniform `12px` gap) placing
 *   FloatingContacts above the circular 48x48 BAY World map icon button; auto-hides on
 *   downward scroll > 24px (reappears on scroll up, > 1.2s idle, or top/bottom edge),
 *   pauses while mobile menu/map/form is open, and temporarily hides via IntersectionObserver
 *   whenever overlapping a primary CTA marked with `data-floating-avoid="true"`.
 * - Desktop (`>= 700px`): transparent layout wrapper (`display: contents`) keeping the
 *   existing desktop minimap and FloatingContacts positioning untouched.
 */
export function FloatingCluster({
  floating,
  zones = [],
  bayWorldEnabled = false,
}: FloatingClusterProps) {
  const pathname = usePathname() ?? '/'
  const { enabled: ctxBayWorldEnabled, isMapOpen } = useBayWorld()
  const isMobile = useSyncExternalStore(
    subscribeMobileViewport,
    getMobileViewportSnapshot,
    getMobileViewportServerSnapshot,
  )

  const effectiveBayWorldEnabled = bayWorldEnabled && ctxBayWorldEnabled
  const showMapButton =
    effectiveBayWorldEnabled && !isCleanModeRoute(pathname, effectiveBayWorldEnabled)
  const hasContacts = Boolean(floating.messengerUrl || floating.zaloUrl)
  const mobileButtonCount =
    (floating.messengerUrl ? 1 : 0) + (floating.zaloUrl ? 1 : 0) + (showMapButton ? 1 : 0)

  const [scrollUiState, setScrollUiState] = useState<{ pathname: string; hidden: boolean }>({
    pathname,
    hidden: false,
  })
  const [avoidUiState, setAvoidUiState] = useState<{ pathname: string; avoiding: boolean }>({
    pathname,
    avoiding: false,
  })
  const [viewportTick, setViewportTick] = useState(0)

  const clusterRef = useRef<HTMLDivElement | null>(null)
  const isMapOpenRef = useRef(isMapOpen)
  const scrollStateRef = useRef<FloatingScrollState>(createInitialFloatingScrollState(0))

  useEffect(() => {
    isMapOpenRef.current = isMapOpen
  }, [isMapOpen])

  // Mobile-only passive scroll listener + requestAnimationFrame + 1.2s idle reveal timer
  useEffect(() => {
    if (!isMobile || mobileButtonCount === 0 || typeof window === 'undefined') {
      return
    }

    scrollStateRef.current = createInitialFloatingScrollState(window.scrollY)
    let rafId: number | null = null
    let idleTimerId: number | null = null

    const clearIdleTimer = () => {
      if (idleTimerId !== null) {
        window.clearTimeout(idleTimerId)
        idleTimerId = null
      }
    }

    const scheduleIdleReveal = () => {
      clearIdleTimer()
      idleTimerId = window.setTimeout(() => {
        idleTimerId = null
        const overlayOpen = checkOverlayOrFormActive(isMapOpenRef.current)
        const revealed = applyFloatingIdleReveal(scrollStateRef.current, {
          isMobile: true,
          overlayOpen,
        })
        scrollStateRef.current = revealed
        if (!overlayOpen) {
          setScrollUiState((prev) =>
            prev.pathname === pathname && !prev.hidden ? prev : { pathname, hidden: false },
          )
        }
      }, FLOATING_IDLE_SHOW_DELAY_MS)
    }

    const processScrollFrame = () => {
      rafId = null
      const overlayOpen = checkOverlayOrFormActive(isMapOpenRef.current)
      const transition = reduceFloatingScroll({
        state: scrollStateRef.current,
        scrollY: window.scrollY,
        viewportHeight: window.innerHeight,
        scrollHeight: document.documentElement.scrollHeight,
        isMobile: true,
        overlayOpen,
      })

      if (transition.ignored) {
        return
      }

      scrollStateRef.current = transition.nextState
      if (transition.shouldScheduleIdleReveal) {
        scheduleIdleReveal()
      } else if (!transition.nextState.scrollHidden) {
        clearIdleTimer()
      }

      const nextHidden = transition.nextState.scrollHidden
      setScrollUiState((prev) =>
        prev.pathname === pathname && prev.hidden === nextHidden
          ? prev
          : { pathname, hidden: nextHidden },
      )
    }

    const onScroll = () => {
      if (rafId !== null) {
        return
      }
      rafId = window.requestAnimationFrame(processScrollFrame)
    }

    window.addEventListener('scroll', onScroll, { passive: true })

    return () => {
      window.removeEventListener('scroll', onScroll)
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
      clearIdleTimer()
    }
  }, [isMobile, mobileButtonCount, pathname])

  // Track mobile viewport height/width changes (orientation, dynamic toolbar) for avoid rootMargin
  useEffect(() => {
    if (!isMobile || mobileButtonCount === 0 || typeof window === 'undefined') {
      return
    }
    let rafId: number | null = null
    const onResize = () => {
      if (rafId !== null) {
        return
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        setViewportTick((n) => n + 1)
      })
    }
    window.addEventListener('resize', onResize, { passive: true })
    return () => {
      window.removeEventListener('resize', onResize)
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
    }
  }, [isMobile, mobileButtonCount])

  // Mobile-only IntersectionObserver for `[data-floating-avoid="true"]` primary CTAs (zero scroll-loop measuring)
  useEffect(() => {
    if (
      !isMobile ||
      mobileButtonCount === 0 ||
      typeof window === 'undefined' ||
      typeof IntersectionObserver !== 'function'
    ) {
      return
    }

    const rootMargin = computeFloatingAvoidRootMargin({
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      clusterWidth: MOBILE_FLOATING_BUTTON_SIZE_PX,
      clusterHeight: estimateMobileClusterHeight(mobileButtonCount),
    })

    const intersectingTargets = new Set<Element>()
    const observedTargets = new Set<Element>()

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            intersectingTargets.add(entry.target)
          } else {
            intersectingTargets.delete(entry.target)
          }
        }
        const avoiding = intersectingTargets.size > 0
        setAvoidUiState((prev) =>
          prev.pathname === pathname && prev.avoiding === avoiding ? prev : { pathname, avoiding },
        )
      },
      {
        root: null,
        rootMargin,
        threshold: 0,
      },
    )

    const observeAvoidTargets = () => {
      const nodes = document.querySelectorAll('[data-floating-avoid="true"]')
      nodes.forEach((node) => {
        if (!observedTargets.has(node)) {
          observedTargets.add(node)
          observer.observe(node)
        }
      })
    }

    observeAvoidTargets()
    const syncRafId =
      typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame(observeAvoidTargets)
        : null

    return () => {
      if (syncRafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(syncRafId)
      }
      observer.disconnect()
    }
  }, [isMobile, mobileButtonCount, pathname, viewportTick])

  const scrollHidden = scrollUiState.pathname === pathname ? scrollUiState.hidden : false
  const avoidingPrimaryAction = avoidUiState.pathname === pathname ? avoidUiState.avoiding : false

  const visibility = resolveFloatingClusterVisibility({
    isMobile,
    scrollHidden,
    avoidingPrimaryAction,
  })
  const mobileHidden = visibility.hidden

  // Prevent ARIA focus-inside-hidden violation if a cluster control had focus when sliding away
  useEffect(() => {
    if (!mobileHidden || typeof document === 'undefined') {
      return
    }
    const active = document.activeElement
    if (active instanceof HTMLElement && clusterRef.current?.contains(active)) {
      active.blur()
    }
  }, [mobileHidden])

  if (!hasContacts && !showMapButton) {
    return null
  }

  const hiddenTabIndex = mobileHidden ? -1 : undefined

  return (
    <div
      ref={clusterRef}
      data-testid="floating-cluster"
      data-floating-hidden={mobileHidden ? 'true' : undefined}
      data-floating-reason={visibility.reason ?? undefined}
      aria-hidden={mobileHidden ? 'true' : undefined}
      className="bay-floating-cluster"
    >
      <FloatingContacts {...floating} linkTabIndex={hiddenTabIndex} />
      {showMapButton ? <BayWorldMinimap zones={zones} buttonTabIndex={hiddenTabIndex} /> : null}
    </div>
  )
}
