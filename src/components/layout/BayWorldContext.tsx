'use client'

import dynamic from 'next/dynamic'
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { type BayWorldConfig, type BayWorldZone, shouldTriggerMapShortcut } from '@/lib/bay-world'

const LazyBayWorldMap = dynamic(() => import('./BayWorldMap').then((mod) => mod.BayWorldMap), {
  ssr: false,
})

export interface BayWorldContextValue {
  enabled: boolean
  isMapOpen: boolean
  openBayWorldMap: (triggerEl?: HTMLElement | null) => void
  closeBayWorldMap: () => void
  toggleBayWorldMap: (triggerEl?: HTMLElement | null) => void
}

const NOOP = () => {}

const DEFAULT_CONTEXT_VALUE: BayWorldContextValue = {
  enabled: false,
  isMapOpen: false,
  openBayWorldMap: NOOP,
  closeBayWorldMap: NOOP,
  toggleBayWorldMap: NOOP,
}

export const BayWorldContext = createContext<BayWorldContextValue>(DEFAULT_CONTEXT_VALUE)

let activeOpener: ((triggerEl?: HTMLElement | null) => void) | null = null

/**
 * Opens the BAY World map dialog from any client component (e.g. Hero CTA in NAV-03+)
 * when BAY World is enabled. No-ops safely when disabled or unmounted.
 */
export function openBayWorldMap(triggerEl?: HTMLElement | null): void {
  activeOpener?.(triggerEl)
}

export function useBayWorld(): BayWorldContextValue {
  return useContext(BayWorldContext)
}

export function useOpenBayWorldMap(): (triggerEl?: HTMLElement | null) => void {
  return useContext(BayWorldContext).openBayWorldMap
}

export interface BayWorldProviderProps {
  bayWorld: BayWorldConfig
  zones: readonly BayWorldZone[]
  children: React.ReactNode
}

/**
 * Lightweight client context for BAY World map state, global `M` keyboard shortcut,
 * and on-demand `next/dynamic` loading of `BayWorldMap` (JS chunk only loads on first open).
 * Rendered in `SiteLayout` ONLY when `bayWorld.enabled === true`.
 */
export function BayWorldProvider({ bayWorld, zones, children }: BayWorldProviderProps) {
  const enabled = bayWorld.enabled === true
  const [isMapOpen, setIsMapOpen] = useState(false)
  const [hasLoadedMap, setHasLoadedMap] = useState(false)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const isMapOpenRef = useRef(false)

  useEffect(() => {
    isMapOpenRef.current = isMapOpen
  }, [isMapOpen])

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

  useEffect(() => {
    if (!enabled) {
      return
    }
    activeOpener = openMap
    return () => {
      if (activeOpener === openMap) {
        activeOpener = null
      }
    }
  }, [enabled, openMap])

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
      isMapOpen,
      openBayWorldMap: openMap,
      closeBayWorldMap: closeMap,
      toggleBayWorldMap: toggleMap,
    }),
    [enabled, isMapOpen, openMap, closeMap, toggleMap],
  )

  return (
    <BayWorldContext.Provider value={value}>
      {children}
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
