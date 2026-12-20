'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

import {
  isEligibleInternalNavigation,
  shouldRunViewTransition,
  VIEW_TRANSITION_SETTLE_TIMEOUT_MS,
} from '@/lib/view-transitions'

type StartViewTransitionFn = (updateCallback: () => void | Promise<void>) => unknown

function getStartViewTransition(doc: Document): StartViewTransitionFn | null {
  const candidate = (doc as { startViewTransition?: unknown }).startViewTransition
  return typeof candidate === 'function' ? (candidate.bind(doc) as StartViewTransitionFn) : null
}

/**
 * Lightweight View Transitions API controller for internal App Router navigations (UI-08):
 * - Triggers a brief (<= 350ms) non-blocking "fly-through" glide+fade transition on desktop (>= 768px).
 * - Strictly disabled on mobile (< 768px), `prefers-reduced-motion: reduce`, and unsupported browsers
 *   (falls back seamlessly to standard Next.js navigation with zero interception).
 * - Renders no DOM nodes and adds zero animation libraries so LCP/TBT/CLS stay unaffected.
 */
export function FlightViewTransition(): null {
  const router = useRouter()
  const pathname = usePathname()
  const pendingResolveRef = useRef<(() => void) | null>(null)

  // Resolve any in-flight view transition snapshot as soon as the destination route commits
  useEffect(() => {
    if (pendingResolveRef.current) {
      const resolve = pendingResolveRef.current
      pendingResolveRef.current = null
      resolve()
    }
  }, [pathname])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return
    }

    const reducedMotionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null

    const handleCaptureClick = (event: MouseEvent): void => {
      if (event.defaultPrevented) {
        return
      }

      const startViewTransition = getStartViewTransition(document)
      const prefersReducedMotion = reducedMotionQuery?.matches ?? false

      if (
        !shouldRunViewTransition({
          viewportWidth: window.innerWidth,
          prefersReducedMotion,
          supportsStartViewTransition: startViewTransition !== null,
        })
      ) {
        return
      }

      const targetEl = event.target instanceof Element ? event.target : null
      const anchor = targetEl?.closest<HTMLAnchorElement>('a[href]')
      if (!anchor || anchor.hasAttribute('data-no-view-transition')) {
        return
      }

      const destination = isEligibleInternalNavigation({
        href: anchor.getAttribute('href'),
        currentOrigin: window.location.origin,
        currentPathname: window.location.pathname,
        currentSearch: window.location.search,
        target: anchor.getAttribute('target'),
        hasDownload: anchor.hasAttribute('download'),
        isModifiedClick: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
        button: event.button,
      })

      if (!destination) {
        return
      }

      // Prevent Next.js Link's default push while allowing React onClick handlers (e.g. closing overlays) to run
      event.preventDefault()

      // Immediately release any prior pending transition so rapid clicks never stall
      if (pendingResolveRef.current) {
        const previousResolve = pendingResolveRef.current
        pendingResolveRef.current = null
        previousResolve()
      }

      let resolved = false
      let settleTimer: number | null = null
      let resolvePromise: (() => void) | null = null

      const finishRouteWait = (): void => {
        if (resolved) {
          return
        }
        resolved = true
        if (settleTimer !== null) {
          window.clearTimeout(settleTimer)
          settleTimer = null
        }
        if (pendingResolveRef.current === finishRouteWait) {
          pendingResolveRef.current = null
        }
        resolvePromise?.()
      }

      const waitForRouteCommit = new Promise<void>((resolve) => {
        resolvePromise = resolve
        settleTimer = window.setTimeout(finishRouteWait, VIEW_TRANSITION_SETTLE_TIMEOUT_MS)
      })

      pendingResolveRef.current = finishRouteWait

      try {
        startViewTransition?.(() => {
          router.push(destination)
          return waitForRouteCommit
        })
      } catch {
        finishRouteWait()
        router.push(destination)
      }
    }

    document.addEventListener('click', handleCaptureClick, { capture: true })
    return () => {
      document.removeEventListener('click', handleCaptureClick, { capture: true })
      if (pendingResolveRef.current) {
        const resolve = pendingResolveRef.current
        pendingResolveRef.current = null
        resolve()
      }
    }
  }, [router])

  return null
}
