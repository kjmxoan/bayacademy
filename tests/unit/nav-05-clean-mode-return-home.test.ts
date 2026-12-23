import { describe, expect, it } from 'vitest'

import {
  HOMEPOINT_FIRST_VISIT_DELAY_MS,
  HOMEPOINT_FIRST_VISIT_DURATION_MS,
  HOMEPOINT_RETURNED_DURATION_MS,
  resolveHomepointToast,
} from '@/lib/bay-world'
import { isCleanModeRoute, isTransactionalFlightDestination } from '@/lib/bay-world-flight'
import { buildSiteLayoutProps } from '@/lib/layout-props'

describe('NAV-05 — Clean mode route detection (single source of truth via isTransactionalFlightDestination)', () => {
  it('activates clean mode for /login/, /register/, /account/*, /dang-ky/*, and /courses/<slug>/ ONLY when bayWorld is enabled', () => {
    const cleanPaths = [
      '/login/',
      '/login',
      '/register/',
      '/account/',
      '/account/profile/',
      '/account/courses/',
      '/dang-ky/',
      '/dang-ky/khoa-uav/',
      '/courses/chung-chi-uav-hang-a/',
      '/courses/fpv-co-ban',
    ]

    for (const p of cleanPaths) {
      expect(isTransactionalFlightDestination(p), `Expected transactional: ${p}`).toBe(true)
      expect(isCleanModeRoute(p, true), `Expected clean mode ON for ${p}`).toBe(true)
      expect(isCleanModeRoute(p, false), `Expected clean mode OFF when disabled for ${p}`).toBe(
        false,
      )
    }
  })

  it('keeps non-transactional routes (/, /courses/, /projects/, /community/, /about/, /contact/, /blog/) out of clean mode', () => {
    const standardPaths = [
      '/',
      '/courses/',
      '/courses/?linh-vuc=fpv',
      '/projects/',
      '/projects/du-an-a/',
      '/community/',
      '/blog/',
      '/about/',
      '/contact/',
      '/search/',
      '/p/chinh-sach-bao-mat/',
    ]

    for (const p of standardPaths) {
      expect(isTransactionalFlightDestination(p), `Expected non-transactional: ${p}`).toBe(false)
      expect(isCleanModeRoute(p, true), `Expected clean mode OFF for ${p}`).toBe(false)
    }
  })
})

describe('NAV-05 — Homepoint toast decision logic (resolveHomepointToast)', () => {
  it('returns HOMEPOINT IS UPDATED on first visit to / in a session with 700ms delay and 1500ms duration', () => {
    const toast = resolveHomepointToast({
      enabled: true,
      pathname: '/',
      isCleanMode: false,
      hasSeenSessionToast: false,
      arrivedViaFlightHome: false,
    })

    expect(toast).toEqual({
      kind: 'updated',
      title: 'HOMEPOINT IS UPDATED',
      subtitle: 'D 0m · GPS 18',
      delayMs: HOMEPOINT_FIRST_VISIT_DELAY_MS,
      durationMs: HOMEPOINT_FIRST_VISIT_DURATION_MS,
    })
    expect(HOMEPOINT_FIRST_VISIT_DELAY_MS).toBe(700)
    expect(HOMEPOINT_FIRST_VISIT_DURATION_MS).toBe(1500)
  })

  it('does NOT repeat HOMEPOINT IS UPDATED on subsequent / visits (F5) in the same session', () => {
    const toast = resolveHomepointToast({
      enabled: true,
      pathname: '/',
      isCleanMode: false,
      hasSeenSessionToast: true,
      arrivedViaFlightHome: false,
    })
    expect(toast).toBeNull()
  })

  it('returns RETURNED TO HOMEPOINT (1400ms) after flying back to / from another zone even if session toast was already shown', () => {
    const toast = resolveHomepointToast({
      enabled: true,
      pathname: '/',
      isCleanMode: false,
      hasSeenSessionToast: true,
      arrivedViaFlightHome: true,
    })

    expect(toast).toEqual({
      kind: 'returned',
      title: 'RETURNED TO HOMEPOINT',
      subtitle: 'D 0m · Chào mừng bạn trở về',
      delayMs: 0,
      durationMs: HOMEPOINT_RETURNED_DURATION_MS,
    })
    expect(HOMEPOINT_RETURNED_DURATION_MS).toBe(1400)
  })

  it('NEVER shows Homepoint toast on clean routes, non-home routes, or when bayWorld is disabled', () => {
    expect(
      resolveHomepointToast({
        enabled: true,
        pathname: '/login/',
        isCleanMode: true,
        hasSeenSessionToast: false,
        arrivedViaFlightHome: false,
      }),
    ).toBeNull()

    expect(
      resolveHomepointToast({
        enabled: true,
        pathname: '/',
        isCleanMode: true,
        hasSeenSessionToast: false,
        arrivedViaFlightHome: true,
      }),
    ).toBeNull()

    expect(
      resolveHomepointToast({
        enabled: true,
        pathname: '/courses/',
        isCleanMode: false,
        hasSeenSessionToast: false,
        arrivedViaFlightHome: false,
      }),
    ).toBeNull()

    expect(
      resolveHomepointToast({
        enabled: false,
        pathname: '/',
        isCleanMode: false,
        hasSeenSessionToast: false,
        arrivedViaFlightHome: false,
      }),
    ).toBeNull()

    expect(
      resolveHomepointToast({
        enabled: false,
        pathname: '/',
        isCleanMode: false,
        hasSeenSessionToast: true,
        arrivedViaFlightHome: true,
      }),
    ).toBeNull()
  })
})

describe('NAV-05 — Light surface brand logo wiring in buildSiteLayoutProps', () => {
  it('resolves header.logoOnLight via resolveBrandLogoForSurface("light") separately from dark header.logo', () => {
    const lightLogo = { url: '/media/logo-light.svg', alt: 'BAY', width: 200, height: 60 }
    const darkLogo = { url: '/media/logo-dark.svg', alt: 'BAY', width: 200, height: 60 }

    const props = buildSiteLayoutProps({
      navigation: { header: [], footer: [] },
      settings: {
        siteName: 'BAY Academy',
        logo: lightLogo,
        logoOnDark: darkLogo,
      },
    })

    expect(props.header.logo?.url).toBe('/media/logo-dark.svg')
    expect(props.header.logoOnLight?.url).toBe('/media/logo-light.svg')
  })
})
