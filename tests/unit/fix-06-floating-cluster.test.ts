import { describe, expect, it } from 'vitest'

import {
  applyFloatingIdleReveal,
  computeFloatingAvoidRootMargin,
  createInitialFloatingScrollState,
  FLOATING_EDGE_THRESHOLD_PX,
  FLOATING_HIDE_SCROLL_DOWN_THRESHOLD_PX,
  FLOATING_IDLE_SHOW_DELAY_MS,
  isFloatingInteractionPaused,
  MOBILE_FLOATING_BREAKPOINT_PX,
  reduceFloatingScroll,
  resolveFloatingClusterVisibility,
} from '@/lib/floating-cluster'

describe('FIX-06 pure floating cluster scroll & visibility rules', () => {
  it('exports the exact spec thresholds (700px mobile breakpoint, 24px down-scroll, 1200ms idle)', () => {
    expect(MOBILE_FLOATING_BREAKPOINT_PX).toBe(700)
    expect(FLOATING_HIDE_SCROLL_DOWN_THRESHOLD_PX).toBe(24)
    expect(FLOATING_IDLE_SHOW_DELAY_MS).toBe(1200)
    expect(FLOATING_EDGE_THRESHOLD_PX).toBeGreaterThanOrEqual(2)
  })

  it('hides only when scrolling down strictly past 24px on mobile and reveals immediately on scroll up', () => {
    let state = createInitialFloatingScrollState(100)

    // Small downward scroll <= 24px keeps cluster visible
    const step1 = reduceFloatingScroll({
      state,
      scrollY: 124,
      viewportHeight: 844,
      scrollHeight: 3200,
      isMobile: true,
      overlayOpen: false,
    })
    expect(step1.ignored).toBe(false)
    expect(step1.nextState.scrollHidden).toBe(false)
    expect(step1.nextState.downwardDeltaPx).toBe(24)
    expect(step1.shouldScheduleIdleReveal).toBe(false)
    state = step1.nextState

    // Scrolling 1 more px down crosses 24px threshold -> hidden + schedules idle reveal
    const step2 = reduceFloatingScroll({
      state,
      scrollY: 125,
      viewportHeight: 844,
      scrollHeight: 3200,
      isMobile: true,
      overlayOpen: false,
    })
    expect(step2.nextState.scrollHidden).toBe(true)
    expect(step2.nextState.downwardDeltaPx).toBe(25)
    expect(step2.shouldScheduleIdleReveal).toBe(true)
    state = step2.nextState

    // Scrolling up even slightly reveals immediately and resets downward delta
    const step3 = reduceFloatingScroll({
      state,
      scrollY: 120,
      viewportHeight: 844,
      scrollHeight: 3200,
      isMobile: true,
      overlayOpen: false,
    })
    expect(step3.nextState.scrollHidden).toBe(false)
    expect(step3.nextState.downwardDeltaPx).toBe(0)
    expect(step3.shouldScheduleIdleReveal).toBe(false)
  })

  it('reveals immediately when touching top or bottom edge of the page', () => {
    const hiddenState = {
      scrollHidden: true,
      lastScrollY: 1500,
      downwardDeltaPx: 200,
    }

    // Touching top edge
    const atTop = reduceFloatingScroll({
      state: hiddenState,
      scrollY: 0,
      viewportHeight: 844,
      scrollHeight: 3200,
      isMobile: true,
      overlayOpen: false,
    })
    expect(atTop.nextState.scrollHidden).toBe(false)
    expect(atTop.shouldScheduleIdleReveal).toBe(false)

    // Touching bottom edge (even though scrollY increased downwards!)
    const atBottom = reduceFloatingScroll({
      state: { scrollHidden: true, lastScrollY: 2200, downwardDeltaPx: 300 },
      scrollY: 2356, // 2356 + 844 = 3200
      viewportHeight: 844,
      scrollHeight: 3200,
      isMobile: true,
      overlayOpen: false,
    })
    expect(atBottom.nextState.scrollHidden).toBe(false)
    expect(atBottom.shouldScheduleIdleReveal).toBe(false)
  })

  it('reveals after idle delay (1.2s) only when no overlay/menu/map/form is open', () => {
    const hiddenState = {
      scrollHidden: true,
      lastScrollY: 400,
      downwardDeltaPx: 120,
    }

    // While menu/map/form is open -> do not mutate
    const paused = applyFloatingIdleReveal(hiddenState, {
      isMobile: true,
      overlayOpen: true,
    })
    expect(paused).toEqual(hiddenState)

    // When idle and no overlay -> reveal cleanly
    const revealed = applyFloatingIdleReveal(hiddenState, {
      isMobile: true,
      overlayOpen: false,
    })
    expect(revealed.scrollHidden).toBe(false)
    expect(revealed.downwardDeltaPx).toBe(0)
    expect(revealed.lastScrollY).toBe(400)
  })

  it('ignores scroll events on desktop or while mobile menu, map dialog, or form is open', () => {
    const initial = createInitialFloatingScrollState(200)

    // Desktop never hides on scroll
    const desktop = reduceFloatingScroll({
      state: { scrollHidden: true, lastScrollY: 200, downwardDeltaPx: 80 },
      scrollY: 600,
      viewportHeight: 900,
      scrollHeight: 4000,
      isMobile: false,
      overlayOpen: false,
    })
    expect(desktop.ignored).toBe(true)
    expect(desktop.nextState.scrollHidden).toBe(false)

    // Overlay open (menu, map, form) -> ignored, state untouched
    const overlayResult = reduceFloatingScroll({
      state: initial,
      scrollY: 600,
      viewportHeight: 844,
      scrollHeight: 4000,
      isMobile: true,
      overlayOpen: true,
    })
    expect(overlayResult.ignored).toBe(true)
    expect(overlayResult.nextState).toEqual(initial)
    expect(overlayResult.shouldScheduleIdleReveal).toBe(false)

    expect(
      isFloatingInteractionPaused({
        isMapOpen: true,
        hasOpenDialog: false,
        isFormFocused: false,
      }),
    ).toBe(true)
    expect(
      isFloatingInteractionPaused({
        isMapOpen: false,
        hasOpenDialog: true,
        isFormFocused: false,
      }),
    ).toBe(true)
    expect(
      isFloatingInteractionPaused({
        isMapOpen: false,
        hasOpenDialog: false,
        isFormFocused: true,
      }),
    ).toBe(true)
    expect(
      isFloatingInteractionPaused({
        isMapOpen: false,
        hasOpenDialog: false,
        isFormFocused: false,
      }),
    ).toBe(false)
  })

  it('resolves visibility combining mobile breakpoint, scroll-hide, and primary CTA avoidance', () => {
    // Desktop always visible regardless of scroll/avoid flags
    expect(
      resolveFloatingClusterVisibility({
        isMobile: false,
        scrollHidden: true,
        avoidingPrimaryAction: true,
      }),
    ).toEqual({ hidden: false, reason: null })

    // Mobile scroll hide
    expect(
      resolveFloatingClusterVisibility({
        isMobile: true,
        scrollHidden: true,
        avoidingPrimaryAction: false,
      }),
    ).toEqual({ hidden: true, reason: 'scroll' })

    // Mobile primary CTA avoidance
    expect(
      resolveFloatingClusterVisibility({
        isMobile: true,
        scrollHidden: false,
        avoidingPrimaryAction: true,
      }),
    ).toEqual({ hidden: true, reason: 'avoid-cta' })

    // Mobile clear & idle
    expect(
      resolveFloatingClusterVisibility({
        isMobile: true,
        scrollHidden: false,
        avoidingPrimaryAction: false,
      }),
    ).toEqual({ hidden: false, reason: null })
  })

  it('computes a valid viewport rootMargin matching the bottom-right mobile cluster box', () => {
    // 390x844 viewport, 2 buttons (Zalo + Map = 48 + 12 + 48 = 108px), right 16px, bottom 16px, buffer 8px
    const margin = computeFloatingAvoidRootMargin({
      viewportWidth: 390,
      viewportHeight: 844,
      clusterWidth: 48,
      clusterHeight: 108,
      rightOffsetPx: 16,
      bottomOffsetPx: 16,
      bufferPx: 8,
    })
    // top = 844 - 16 - 108 - 8 = 712; right = 8; bottom = 8; left = 390 - 16 - 48 - 8 = 318
    expect(margin).toBe('-712px -8px -8px -318px')

    // Clamps safely on tiny viewports so observer box never collapses negative
    const tiny = computeFloatingAvoidRootMargin({
      viewportWidth: 60,
      viewportHeight: 60,
      clusterWidth: 48,
      clusterHeight: 168,
      rightOffsetPx: 16,
      bottomOffsetPx: 16,
      bufferPx: 8,
    })
    expect(tiny).toBe('-0px -8px -8px -0px')
  })
})
