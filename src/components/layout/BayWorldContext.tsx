'use client'

import dynamic from 'next/dynamic'
import { usePathname, useRouter } from 'next/navigation'
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import {
  type BayWorldConfig,
  type BayWorldZone,
  normalizeBayWorldPath,
  shouldTriggerMapShortcut,
} from '@/lib/bay-world'
import {
  computeFlightDuration,
  computeMapFlightDistanceMeters,
  evaluatePopstateZoneFlight,
  evaluateZoneFlight,
  FLIGHT_MAX_HOLD_MS,
  type FlightMode,
} from '@/lib/bay-world-flight'

import type { ActiveBayWorldFlight } from './BayWorldFlightOverlay'

const LazyBayWorldMap = dynamic(() => import('./BayWorldMap').then((mod) => mod.BayWorldMap), {
  ssr: false,
})

const loadFlightOverlayModule = () => import('./BayWorldFlightOverlay')

const LazyBayWorldFlightOverlay = dynamic(
  () => loadFlightOverlayModule().then((mod) => mod.BayWorldFlightOverlay),
  { ssr: false },
)

export type { ActiveBayWorldFlight }

export interface BayWorldLandingState {
  pathname: string
  zoneCode: string
  flightId: number
}

export interface BayWorldContextValue {
  enabled: boolean
  zones: readonly BayWorldZone[]
  currentPathname: string
  isMapOpen: boolean
  isFlying: boolean
  activeFlight: ActiveBayWorldFlight | null
  landingState: BayWorldLandingState | null
  openBayWorldMap: (triggerEl?: HTMLElement | null) => void
  closeBayWorldMap: () => void
  toggleBayWorldMap: (triggerEl?: HTMLElement | null) => void
  flyTo: (href: string) => void
  cancelFlight: () => void
}

const NOOP = () => {}

const DEFAULT_CONTEXT_VALUE: BayWorldContextValue = {
  enabled: false,
  zones: [],
  currentPathname: '/',
  isMapOpen: false,
  isFlying: false,
  activeFlight: null,
  landingState: null,
  openBayWorldMap: NOOP,
  closeBayWorldMap: NOOP,
  toggleBayWorldMap: NOOP,
  flyTo: NOOP,
  cancelFlight: NOOP,
}

export const BayWorldContext = createContext<BayWorldContextValue>(DEFAULT_CONTEXT_VALUE)

let activeOpener: ((triggerEl?: HTMLElement | null) => void) | null = null
let activeFlyTo: ((href: string) => void) | null = null

/**
 * Opens the BAY World map dialog from any client component (e.g. Hero CTA)
 * when BAY World is enabled. No-ops safely when disabled or unmounted.
 */
export function openBayWorldMap(triggerEl?: HTMLElement | null): void {
  activeOpener?.(triggerEl)
}

/**
 * Navigates to `href` using a BAY World cross-zone flight when eligible,
 * falling back cleanly to normal navigation otherwise.
 */
export function flyTo(href: string): void {
  activeFlyTo?.(href)
}

export function useBayWorld(): BayWorldContextValue {
  return useContext(BayWorldContext)
}

export function useOpenBayWorldMap(): (triggerEl?: HTMLElement | null) => void {
  return useContext(BayWorldContext).openBayWorldMap
}

export function useFlyTo(): (href: string) => void {
  return useContext(BayWorldContext).flyTo
}

export interface BayWorldProviderProps {
  bayWorld: BayWorldConfig
  zones: readonly BayWorldZone[]
  children: React.ReactNode
}

function getPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Lightweight client context for BAY World map state, global `M` keyboard shortcut,
 * cross-zone FPV flight transitions (NAV-03), Zone Hero landing flag (NAV-04), and on-demand
 * `next/dynamic` loading of both `BayWorldMap` and `BayWorldFlightOverlay`.
 * Rendered in `SiteLayout` ONLY when `bayWorld.enabled === true`.
 */
export function BayWorldProvider({ bayWorld, zones, children }: BayWorldProviderProps) {
  const enabled = bayWorld.enabled === true
  const router = useRouter()
  const rawPathname = usePathname() ?? '/'
  const pathname = normalizeBayWorldPath(rawPathname) ?? rawPathname

  const [isMapOpen, setIsMapOpen] = useState(false)
  const [hasLoadedMap, setHasLoadedMap] = useState(false)
  const [activeFlight, setActiveFlight] = useState<ActiveBayWorldFlight | null>(null)
  const [landingState, setLandingState] = useState<BayWorldLandingState | null>(null)

  const returnFocusRef = useRef<HTMLElement | null>(null)
  const isMapOpenRef = useRef(false)
  const activeFlightRef = useRef<ActiveBayWorldFlight | null>(null)
  const flightIdSeqRef = useRef(0)
  const flightPreloadedRef = useRef(false)
  const lastCommittedPathnameRef = useRef<string>(pathname)
  const safetyTimerRef = useRef<number | null>(null)
  const pushedFlightIdRef = useRef<number | null>(null)

  useEffect(() => {
    isMapOpenRef.current = isMapOpen
  }, [isMapOpen])

  useEffect(() => {
    activeFlightRef.current = activeFlight
  }, [activeFlight])

  useEffect(() => {
    lastCommittedPathnameRef.current = pathname
  }, [pathname])

  // Clear stale landing flag whenever the user navigates away to a different path without a flight
  useEffect(() => {
    if (!landingState) {
      return
    }
    const flightTargetingLanding =
      activeFlightRef.current?.destinationPathname === landingState.pathname
    if (pathname !== landingState.pathname && !flightTargetingLanding) {
      setLandingState(null)
    }
  }, [landingState, pathname])

  const clearSafetyTimer = useCallback(() => {
    if (safetyTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(safetyTimerRef.current)
      safetyTimerRef.current = null
    }
  }, [])

  const preloadFlightModule = useCallback(() => {
    if (!enabled || flightPreloadedRef.current) {
      return
    }
    flightPreloadedRef.current = true
    void loadFlightOverlayModule().catch(() => {
      flightPreloadedRef.current = false
    })
  }, [enabled])

  const cancelFlight = useCallback(() => {
    clearSafetyTimer()
    activeFlightRef.current = null
    setActiveFlight(null)
  }, [clearSafetyTimer])

  const startFlight = useCallback(
    (params: {
      mode: FlightMode
      destination: string
      destinationPathname: string
      fromZone: BayWorldZone
      toZone: BayWorldZone
      needsRouterPush: boolean
    }) => {
      clearSafetyTimer()
      preloadFlightModule()

      if (params.needsRouterPush) {
        router.prefetch?.(params.destination)
      }

      const flightDistanceM = computeMapFlightDistanceMeters(
        params.fromZone.point,
        params.toZone.point,
      )
      const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280
      const durationMs = computeFlightDuration(flightDistanceM, viewportWidth, params.mode)

      flightIdSeqRef.current += 1
      const nextFlight: ActiveBayWorldFlight = {
        id: flightIdSeqRef.current,
        mode: params.mode,
        destination: params.destination,
        destinationPathname: params.destinationPathname,
        fromZone: params.fromZone,
        toZone: params.toZone,
        durationMs,
        flightDistanceM,
        needsRouterPush: params.needsRouterPush,
      }

      setLandingState(null)
      activeFlightRef.current = nextFlight
      setActiveFlight(nextFlight)

      // Hard safety ceiling in case the lazy overlay chunk fails to load on an offline network
      const isFrozen =
        typeof document !== 'undefined' &&
        document.documentElement.dataset.bayFlightFreezeT !== undefined &&
        document.documentElement.dataset.bayFlightFreezeT !== ''

      if (typeof window !== 'undefined' && !isFrozen) {
        const flightId = nextFlight.id
        safetyTimerRef.current = window.setTimeout(
          () => {
            safetyTimerRef.current = null
            if (activeFlightRef.current?.id !== flightId) {
              return
            }
            if (nextFlight.needsRouterPush && pushedFlightIdRef.current !== flightId) {
              pushedFlightIdRef.current = flightId
              router.push(nextFlight.destination)
            }
            activeFlightRef.current = null
            setActiveFlight(null)
          },
          durationMs + FLIGHT_MAX_HOLD_MS + 400,
        )
      }
    },
    [clearSafetyTimer, preloadFlightModule, router],
  )

  const handleFlightMidpointNavigate = useCallback(
    (flightId: number, destination: string) => {
      if (activeFlightRef.current?.id !== flightId) {
        return
      }
      if (pushedFlightIdRef.current === flightId) {
        return
      }
      pushedFlightIdRef.current = flightId
      router.push(destination)
    },
    [router],
  )

  const handleFlightArrivalStart = useCallback((flightId: number) => {
    const flight = activeFlightRef.current
    if (!flight || flight.id !== flightId) {
      return
    }
    if (getPrefersReducedMotion()) {
      return
    }
    setLandingState({
      pathname: flight.destinationPathname,
      zoneCode: flight.toZone.zoneCode,
      flightId: flight.id,
    })
  }, [])

  const handleFlightComplete = useCallback(
    (flightId: number) => {
      const flight = activeFlightRef.current
      if (!flight || flight.id !== flightId) {
        return
      }
      clearSafetyTimer()
      if (!getPrefersReducedMotion()) {
        setLandingState((prev) =>
          prev?.flightId === flight.id
            ? prev
            : {
                pathname: flight.destinationPathname,
                zoneCode: flight.toZone.zoneCode,
                flightId: flight.id,
              },
        )
      }
      activeFlightRef.current = null
      setActiveFlight(null)
    },
    [clearSafetyTimer],
  )

  const openMap = useCallback(
    (triggerEl?: HTMLElement | null) => {
      if (!enabled) {
        return
      }
      if (triggerEl instanceof HTMLElement) {
        returnFocusRef.current = triggerEl
      } else if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        returnFocusRef.current = document.activeElement
      }
      isMapOpenRef.current = true
      setHasLoadedMap(true)
      setIsMapOpen(true)
    },
    [enabled],
  )

  const closeMap = useCallback(() => {
    isMapOpenRef.current = false
    setIsMapOpen(false)
  }, [])

  const toggleMap = useCallback(
    (triggerEl?: HTMLElement | null) => {
      if (!enabled) {
        return
      }
      if (isMapOpenRef.current) {
        closeMap()
      } else {
        openMap(triggerEl)
      }
    },
    [closeMap, enabled, openMap],
  )

  const handleFlyTo = useCallback(
    (href: string) => {
      const trimmed = href.trim()
      if (!trimmed) {
        return
      }
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        if (typeof window !== 'undefined') {
          try {
            const parsed = new URL(trimmed)
            if (parsed.origin !== window.location.origin) {
              window.open(trimmed, '_blank', 'noopener,noreferrer')
              return
            }
          } catch {
            window.open(trimmed, '_blank', 'noopener,noreferrer')
            return
          }
        }
      }

      if (activeFlightRef.current) {
        cancelFlight()
      }

      if (typeof window === 'undefined') {
        router.push(trimmed)
        return
      }

      const decision = evaluateZoneFlight({
        enabled,
        zones,
        href: trimmed,
        currentOrigin: window.location.origin,
        currentPathname: window.location.pathname,
        currentSearch: window.location.search,
        prefersReducedMotion: getPrefersReducedMotion(),
      })

      if (!decision.shouldFly) {
        router.push(trimmed)
        return
      }

      startFlight({
        mode: 'flight',
        destination: decision.destination,
        destinationPathname: decision.destinationPathname,
        fromZone: decision.fromZone,
        toZone: decision.toZone,
        needsRouterPush: true,
      })
    },
    [cancelFlight, enabled, router, startFlight, zones],
  )

  useEffect(() => {
    if (!enabled) {
      return
    }
    activeOpener = openMap
    activeFlyTo = handleFlyTo
    return () => {
      if (activeOpener === openMap) {
        activeOpener = null
      }
      if (activeFlyTo === handleFlyTo) {
        activeFlyTo = null
      }
    }
  }, [enabled, handleFlyTo, openMap])

  useEffect(() => {
    return () => {
      clearSafetyTimer()
    }
  }, [clearSafetyTimer])

  // Idle preload of flight overlay module (never included in initial bundle)
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || flightPreloadedRef.current) {
      return
    }
    if (getPrefersReducedMotion()) {
      return
    }

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }

    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(
        () => {
          preloadFlightModule()
        },
        { timeout: 3500 },
      )
      return () => {
        win.cancelIdleCallback?.(idleId)
      }
    }

    const timerId = window.setTimeout(() => {
      preloadFlightModule()
    }, 2500)
    return () => {
      window.clearTimeout(timerId)
    }
  }, [enabled, preloadFlightModule])

  // Hover / pointerdown preload on the first cross-zone anchor interaction
  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || typeof window === 'undefined') {
      return
    }

    const handleWarmIntent = (event: Event) => {
      if (flightPreloadedRef.current) {
        return
      }
      const targetEl = event.target instanceof Element ? event.target : null
      const anchor = targetEl?.closest<HTMLAnchorElement>('a[href]')
      if (!anchor) {
        return
      }
      const decision = evaluateZoneFlight({
        enabled,
        zones,
        href: anchor.getAttribute('href'),
        currentOrigin: window.location.origin,
        currentPathname: window.location.pathname,
        currentSearch: window.location.search,
        prefersReducedMotion: getPrefersReducedMotion(),
        target: anchor.getAttribute('target'),
        hasDownload: anchor.hasAttribute('download'),
      })
      if (decision.shouldFly) {
        preloadFlightModule()
      }
    }

    document.addEventListener('pointerover', handleWarmIntent, { passive: true })
    document.addEventListener('pointerdown', handleWarmIntent, { passive: true })
    return () => {
      document.removeEventListener('pointerover', handleWarmIntent)
      document.removeEventListener('pointerdown', handleWarmIntent)
    }
  }, [enabled, preloadFlightModule, zones])

  // Global window-capture click interceptor (runs strictly BEFORE document-capture UI-08 FlightViewTransition)
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      return
    }

    const handleWindowCaptureClick = (event: MouseEvent): void => {
      if (event.defaultPrevented) {
        return
      }
      const targetEl = event.target instanceof Element ? event.target : null
      const anchor = targetEl?.closest<HTMLAnchorElement>('a[href]')
      if (!anchor) {
        return
      }

      // Clicking any link while already flying immediately ends the old flight before processing the new click
      if (activeFlightRef.current) {
        cancelFlight()
      }

      const decision = evaluateZoneFlight({
        enabled,
        zones,
        href: anchor.getAttribute('href'),
        currentOrigin: window.location.origin,
        currentPathname: window.location.pathname,
        currentSearch: window.location.search,
        prefersReducedMotion: getPrefersReducedMotion(),
        button: event.button,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        target: anchor.getAttribute('target'),
        hasDownload: anchor.hasAttribute('download'),
      })

      if (!decision.shouldFly) {
        return
      }

      // Prevent both UI-08 FlightViewTransition (document capture) and Next <Link> default push,
      // while letting bubble-phase React onClick handlers (e.g. closing MobileNavDrawer) run normally.
      event.preventDefault()

      if (isMapOpenRef.current) {
        closeMap()
      }

      startFlight({
        mode: 'flight',
        destination: decision.destination,
        destinationPathname: decision.destinationPathname,
        fromZone: decision.fromZone,
        toZone: decision.toZone,
        needsRouterPush: true,
      })
    }

    window.addEventListener('click', handleWindowCaptureClick, { capture: true })
    return () => {
      window.removeEventListener('click', handleWindowCaptureClick, { capture: true })
    }
  }, [cancelFlight, closeMap, enabled, startFlight, zones])

  // Browser Back / Forward (`popstate`) compact 450ms overlay without blocking browser navigation
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      return
    }

    const handlePopstate = (): void => {
      const fromPathname = lastCommittedPathnameRef.current
      const toPathname = window.location.pathname

      if (activeFlightRef.current) {
        cancelFlight()
      }

      const decision = evaluatePopstateZoneFlight({
        enabled,
        zones,
        fromPathname,
        toPathname,
        prefersReducedMotion: getPrefersReducedMotion(),
      })

      if (!decision.shouldFly) {
        return
      }

      if (isMapOpenRef.current) {
        closeMap()
      }

      startFlight({
        mode: 'popstate',
        destination: `${window.location.pathname}${window.location.search}${window.location.hash}`,
        destinationPathname: decision.destinationPathname,
        fromZone: decision.fromZone,
        toZone: decision.toZone,
        needsRouterPush: false,
      })
    }

    window.addEventListener('popstate', handlePopstate)
    return () => {
      window.removeEventListener('popstate', handlePopstate)
    }
  }, [cancelFlight, closeMap, enabled, startFlight, zones])

  // Global `M` shortcut to toggle the BAY World map
  useEffect(() => {
    if (!enabled) {
      return
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (!shouldTriggerMapShortcut(event)) {
        return
      }
      // Do not hijack `M` if another modal (e.g. search overlay or registration modal) is open
      if (!isMapOpenRef.current) {
        const otherModal = document.querySelector(
          '[role="dialog"][aria-modal="true"]:not(#bay-world-map-dialog)',
        )
        if (otherModal) {
          return
        }
      }
      event.preventDefault()
      toggleMap()
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [enabled, toggleMap])

  const value = useMemo<BayWorldContextValue>(
    () => ({
      enabled,
      zones,
      currentPathname: pathname,
      isMapOpen,
      isFlying: activeFlight !== null,
      activeFlight,
      landingState,
      openBayWorldMap: openMap,
      closeBayWorldMap: closeMap,
      toggleBayWorldMap: toggleMap,
      flyTo: handleFlyTo,
      cancelFlight,
    }),
    [
      activeFlight,
      cancelFlight,
      closeMap,
      enabled,
      handleFlyTo,
      isMapOpen,
      landingState,
      openMap,
      pathname,
      toggleMap,
      zones,
    ],
  )

  return (
    <BayWorldContext.Provider value={value}>
      {children}
      {enabled && activeFlight ? (
        <LazyBayWorldFlightOverlay
          key={activeFlight.id}
          flight={activeFlight}
          committedPathname={pathname}
          onMidpointNavigate={handleFlightMidpointNavigate}
          onArrivalStart={handleFlightArrivalStart}
          onComplete={handleFlightComplete}
        />
      ) : null}
      {enabled && hasLoadedMap ? (
        <LazyBayWorldMap
          open={isMapOpen}
          onClose={closeMap}
          zones={zones}
          homeLabel={bayWorld.homeLabel}
          returnFocusRef={returnFocusRef}
        />
      ) : null}
    </BayWorldContext.Provider>
  )
}
