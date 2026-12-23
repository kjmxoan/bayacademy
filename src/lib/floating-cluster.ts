/**
 * Pure state-transition and geometry helpers for the FIX-06 unified mobile floating cluster
 * (FloatingContacts + circular BAY World map trigger).
 *
 * All rules in this module apply strictly to mobile viewports (`< 700px`);
 * desktop (`>= 700px`) keeps the existing tactical minimap and floating contacts untouched.
 */

export const MOBILE_FLOATING_BREAKPOINT_PX = 700
export const FLOATING_HIDE_SCROLL_DOWN_THRESHOLD_PX = 24
export const FLOATING_IDLE_SHOW_DELAY_MS = 1200
export const FLOATING_EDGE_THRESHOLD_PX = 4

export const MOBILE_FLOATING_BUTTON_SIZE_PX = 48
export const MOBILE_FLOATING_BUTTON_GAP_PX = 12
export const MOBILE_FLOATING_EDGE_INSET_PX = 16
export const MOBILE_FLOATING_AVOID_BUFFER_PX = 8

export interface FloatingScrollState {
  scrollHidden: boolean
  lastScrollY: number
  downwardDeltaPx: number
}

export interface FloatingScrollInput {
  state: FloatingScrollState
  scrollY: number
  viewportHeight: number
  scrollHeight: number
  isMobile: boolean
  overlayOpen: boolean
}

export interface FloatingScrollTransition {
  nextState: FloatingScrollState
  shouldScheduleIdleReveal: boolean
  ignored: boolean
}

export type FloatingHideReason = 'scroll' | 'avoid-cta' | null

export interface FloatingVisibilityInput {
  isMobile: boolean
  scrollHidden: boolean
  avoidingPrimaryAction: boolean
}

export interface FloatingVisibilityResult {
  hidden: boolean
  reason: FloatingHideReason
}

export interface FloatingAvoidRootMarginInput {
  viewportWidth: number
  viewportHeight: number
  clusterWidth: number
  clusterHeight: number
  rightOffsetPx?: number
  bottomOffsetPx?: number
  bufferPx?: number
}

export function createInitialFloatingScrollState(initialScrollY = 0): FloatingScrollState {
  return {
    scrollHidden: false,
    lastScrollY: Math.max(0, initialScrollY),
    downwardDeltaPx: 0,
  }
}

export function isFloatingInteractionPaused(params: {
  isMapOpen: boolean
  hasOpenDialog: boolean
  isFormFocused: boolean
}): boolean {
  return params.isMapOpen || params.hasOpenDialog || params.isFormFocused
}

export function reduceFloatingScroll(input: FloatingScrollInput): FloatingScrollTransition {
  const y = Math.max(0, input.scrollY)

  if (!input.isMobile) {
    return {
      nextState: {
        scrollHidden: false,
        lastScrollY: y,
        downwardDeltaPx: 0,
      },
      shouldScheduleIdleReveal: false,
      ignored: true,
    }
  }

  if (input.overlayOpen) {
    return {
      nextState: input.state,
      shouldScheduleIdleReveal: false,
      ignored: true,
    }
  }

  const maxScroll = Math.max(0, input.scrollHeight - input.viewportHeight)
  const atTop = y <= FLOATING_EDGE_THRESHOLD_PX
  const atBottom =
    maxScroll <= FLOATING_EDGE_THRESHOLD_PX || y >= maxScroll - FLOATING_EDGE_THRESHOLD_PX

  if (atTop || atBottom) {
    return {
      nextState: {
        scrollHidden: false,
        lastScrollY: y,
        downwardDeltaPx: 0,
      },
      shouldScheduleIdleReveal: false,
      ignored: false,
    }
  }

  const delta = y - input.state.lastScrollY

  if (delta < 0) {
    return {
      nextState: {
        scrollHidden: false,
        lastScrollY: y,
        downwardDeltaPx: 0,
      },
      shouldScheduleIdleReveal: false,
      ignored: false,
    }
  }

  if (delta > 0) {
    const nextDownwardDelta = input.state.downwardDeltaPx + delta
    const nextHidden =
      input.state.scrollHidden || nextDownwardDelta > FLOATING_HIDE_SCROLL_DOWN_THRESHOLD_PX
    return {
      nextState: {
        scrollHidden: nextHidden,
        lastScrollY: y,
        downwardDeltaPx: nextDownwardDelta,
      },
      shouldScheduleIdleReveal: nextHidden,
      ignored: false,
    }
  }

  return {
    nextState: input.state,
    shouldScheduleIdleReveal: false,
    ignored: false,
  }
}

export function applyFloatingIdleReveal(
  state: FloatingScrollState,
  context: { isMobile: boolean; overlayOpen: boolean },
): FloatingScrollState {
  if (!context.isMobile) {
    return {
      scrollHidden: false,
      lastScrollY: state.lastScrollY,
      downwardDeltaPx: 0,
    }
  }
  if (context.overlayOpen) {
    return state
  }
  return {
    scrollHidden: false,
    lastScrollY: state.lastScrollY,
    downwardDeltaPx: 0,
  }
}

export function resolveFloatingClusterVisibility(
  input: FloatingVisibilityInput,
): FloatingVisibilityResult {
  if (!input.isMobile) {
    return { hidden: false, reason: null }
  }
  if (input.scrollHidden) {
    return { hidden: true, reason: 'scroll' }
  }
  if (input.avoidingPrimaryAction) {
    return { hidden: true, reason: 'avoid-cta' }
  }
  return { hidden: false, reason: null }
}

export function estimateMobileClusterHeight(buttonCount: number): number {
  const safeCount = Math.max(1, Math.floor(buttonCount))
  return (
    safeCount * MOBILE_FLOATING_BUTTON_SIZE_PX +
    Math.max(0, safeCount - 1) * MOBILE_FLOATING_BUTTON_GAP_PX
  )
}

/**
 * Computes a viewport-relative negative `rootMargin` string that shrinks an IntersectionObserver's
 * root box to the exact bottom-right bounding rectangle occupied by the mobile floating cluster
 * (plus a small safety buffer). Allows zero-reflow overlap detection with `[data-floating-avoid="true"]`
 * CTAs without measuring layout inside a scroll loop.
 */
export function computeFloatingAvoidRootMargin(input: FloatingAvoidRootMarginInput): string {
  const rightOffset = input.rightOffsetPx ?? MOBILE_FLOATING_EDGE_INSET_PX
  const bottomOffset = input.bottomOffsetPx ?? MOBILE_FLOATING_EDGE_INSET_PX
  const buffer = input.bufferPx ?? MOBILE_FLOATING_AVOID_BUFFER_PX
  const clusterW = Math.max(MOBILE_FLOATING_BUTTON_SIZE_PX, Math.round(input.clusterWidth))
  const clusterH = Math.max(MOBILE_FLOATING_BUTTON_SIZE_PX, Math.round(input.clusterHeight))

  const rightInset = Math.max(0, Math.round(rightOffset - buffer))
  const bottomInset = Math.max(0, Math.round(bottomOffset - buffer))
  const maxTopInset = Math.max(0, Math.round(input.viewportHeight - bottomInset - 1))
  const maxLeftInset = Math.max(0, Math.round(input.viewportWidth - rightInset - 1))

  const topInset = Math.min(
    maxTopInset,
    Math.max(0, Math.round(input.viewportHeight - bottomOffset - clusterH - buffer)),
  )
  const leftInset = Math.min(
    maxLeftInset,
    Math.max(0, Math.round(input.viewportWidth - rightOffset - clusterW - buffer)),
  )

  return `-${topInset}px -${rightInset}px -${bottomInset}px -${leftInset}px`
}
