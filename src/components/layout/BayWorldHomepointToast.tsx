'use client'

import React, { useEffect, useRef, useState } from 'react'

import {
  HOMEPOINT_TOAST_SESSION_KEY,
  type HomepointToastSpec,
  resolveHomepointToast,
} from '@/lib/bay-world'
import { isCleanModeRoute } from '@/lib/bay-world-flight'

import { useBayWorld } from './BayWorldContext'

function readSessionToastSeen(): boolean {
  if (typeof window === 'undefined') {
    return false
  }
  try {
    return window.sessionStorage.getItem(HOMEPOINT_TOAST_SESSION_KEY) === '1'
  } catch {
    return false
  }
}

function writeSessionToastSeen(): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.sessionStorage.setItem(HOMEPOINT_TOAST_SESSION_KEY, '1')
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

/**
 * NAV-05: Non-blocking top-center Homepoint telemetry toast (`aria-live="polite"`, `pointer-events: none`).
 * - First visit to `/` in a session: after 700ms displays `"HOMEPOINT IS UPDATED"` / `"D 0m · GPS 18"` for 1.5s.
 * - After flying back to `/` from another zone: displays `"RETURNED TO HOMEPOINT"` / `"D 0m · Chào mừng bạn trở về"` for 1.4s.
 * - Never steals focus, never causes CLS, never renders on clean routes or when `bayWorld.enabled = false`.
 */
export function BayWorldHomepointToast() {
  const { enabled, currentPathname, isFlying, landingState } = useBayWorld()
  const [toast, setToast] = useState<HomepointToastSpec | null>(null)
  const handledLandingFlightIdRef = useRef<number | null>(null)

  useEffect(() => {
    if (!enabled || isFlying) {
      return
    }

    const isCleanMode = isCleanModeRoute(currentPathname, enabled)
    const arrivedViaFlightHome = Boolean(
      landingState &&
      landingState.pathname === '/' &&
      currentPathname === '/' &&
      handledLandingFlightIdRef.current !== landingState.flightId,
    )

    const spec = resolveHomepointToast({
      enabled,
      pathname: currentPathname,
      isCleanMode,
      hasSeenSessionToast: readSessionToastSeen(),
      arrivedViaFlightHome,
    })

    if (!spec) {
      return
    }

    let showTimerId: number | null = null
    let hideTimerId: number | null = null

    const showNow = () => {
      if (arrivedViaFlightHome && landingState) {
        handledLandingFlightIdRef.current = landingState.flightId
      }
      writeSessionToastSeen()
      setToast(spec)
      hideTimerId = window.setTimeout(() => {
        setToast((current) => (current === spec ? null : current))
      }, spec.durationMs)
    }

    if (spec.delayMs > 0) {
      showTimerId = window.setTimeout(showNow, spec.delayMs)
    } else {
      showTimerId = window.setTimeout(showNow, 0)
    }

    return () => {
      if (showTimerId !== null) {
        window.clearTimeout(showTimerId)
      }
      if (hideTimerId !== null) {
        window.clearTimeout(hideTimerId)
      }
    }
  }, [currentPathname, enabled, isFlying, landingState])

  if (!enabled) {
    return null
  }

  return (
    <div aria-live="polite" aria-atomic="true" className="bay-world-toast-region">
      {toast ? (
        <div
          data-testid="bay-world-homepoint-toast"
          data-toast-kind={toast.kind}
          className="bay-world-toast"
        >
          <p className="bay-world-toast-title">{toast.title}</p>
          <p className="bay-world-toast-subtitle">{toast.subtitle}</p>
        </div>
      ) : null}
    </div>
  )
}
