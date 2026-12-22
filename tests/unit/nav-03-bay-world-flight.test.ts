import { describe, expect, it } from 'vitest'

import { buildZones, mapPoint } from '@/lib/bay-world'
import {
  computeBearingDeg,
  computeFlightDpr,
  computeFlightDuration,
  computeFlightOverlayOpacity,
  computeFlightRollDeg,
  computeMapFlightDistanceMeters,
  easeInCubic,
  easeInOutCubic,
  easeOutCubic,
  evaluatePopstateZoneFlight,
  evaluateZoneFlight,
  FLIGHT_DESKTOP_MAX_MS,
  FLIGHT_DESKTOP_MIN_MS,
  FLIGHT_MAX_ROLL_DEG,
  FLIGHT_MOBILE_DURATION_MS,
  FLIGHT_POPSTATE_DURATION_MS,
  getFlightPhase,
  interpolateFlightDistanceM,
  interpolateFlightPoint,
  interpolateHeadingDeg,
  isTransactionalFlightDestination,
  sampleFlightFrame,
  shortestHeadingDelta,
} from '@/lib/bay-world-flight'

const TEST_ZONES = buildZones(
  {
    bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
    header: [
      {
        label: 'Khóa học',
        linkType: 'url',
        url: '/courses/',
        visible: true,
        zoneCode: 'TRAINING ZONE',
        distanceM: 450,
        headingDeg: 315,
        mapLabelSide: 'left',
      },
      {
        label: 'Dự án thực tế',
        linkType: 'url',
        url: '/projects/',
        visible: true,
        zoneCode: 'MISSION FIELD',
        distanceM: 650,
        headingDeg: 40,
        mapLabelSide: 'right',
      },
      {
        label: 'Cộng đồng',
        linkType: 'url',
        url: '/blog/',
        visible: true,
        zoneCode: 'PILOT NETWORK',
        distanceM: 800,
        headingDeg: 110,
        mapLabelSide: 'right',
      },
      {
        label: 'Giới thiệu',
        linkType: 'url',
        url: '/about/',
        visible: true,
        zoneCode: 'ORIGIN POINT',
        distanceM: 250,
        headingDeg: 170,
        mapLabelSide: 'below',
      },
      {
        label: 'Liên hệ',
        linkType: 'url',
        url: '/contact/',
        visible: true,
        zoneCode: 'CONTROL TOWER',
        distanceM: 1200,
        headingDeg: 220,
        mapLabelSide: 'left',
      },
    ],
  },
  { store: false },
)

describe('NAV-03 — Pure flight math & timing (src/lib/bay-world-flight.ts)', () => {
  it('computeMapFlightDistanceMeters converts 400×300 map coordinate separation back to meters via /K', () => {
    const home = mapPoint(0, 0)
    const training = mapPoint(450, 315)
    const control = mapPoint(1200, 220)

    expect(computeMapFlightDistanceMeters(home, home)).toBe(0)
    expect(computeMapFlightDistanceMeters(home, training)).toBeCloseTo(450, 0)
    expect(computeMapFlightDistanceMeters(home, control)).toBeCloseTo(1200, 0)
    // Cross-zone hop between NW (450m @ 315°) and SW (1200m @ 220°)
    const crossDist = computeMapFlightDistanceMeters(training, control)
    expect(crossDist).toBeGreaterThan(1200)
    expect(crossDist).toBeLessThan(1500)
  })

  it('computeFlightDuration follows clamp(800 + distanceM * 0.2, 800, 1100) on desktop, 750ms mobile (<700px), and 450ms popstate', () => {
    // Desktop (>= 700px)
    expect(computeFlightDuration(0, 1440)).toBe(FLIGHT_DESKTOP_MIN_MS)
    expect(computeFlightDuration(450, 1440)).toBe(890)
    expect(computeFlightDuration(1000, 700)).toBe(1000)
    expect(computeFlightDuration(1500, 1440)).toBe(FLIGHT_DESKTOP_MAX_MS)
    expect(computeFlightDuration(4000, 1440)).toBe(FLIGHT_DESKTOP_MAX_MS)
    expect(computeFlightDuration(-100, 1440)).toBe(FLIGHT_DESKTOP_MIN_MS)

    // Mobile (< 700px) fixed 750ms regardless of distance
    expect(computeFlightDuration(0, 699)).toBe(FLIGHT_MOBILE_DURATION_MS)
    expect(computeFlightDuration(450, 390)).toBe(FLIGHT_MOBILE_DURATION_MS)
    expect(computeFlightDuration(3000, 375)).toBe(FLIGHT_MOBILE_DURATION_MS)

    // Back/Forward popstate compact 450ms
    expect(computeFlightDuration(450, 1440, 'popstate')).toBe(FLIGHT_POPSTATE_DURATION_MS)
    expect(computeFlightDuration(1200, 390, 'popstate')).toBe(FLIGHT_POPSTATE_DURATION_MS)
  })

  it('computeBearingDeg computes compass bearing (0°=N, 90°=E, 180°=S, 270°=W) between any two map points', () => {
    const center = { x: 200, y: 150 }
    expect(computeBearingDeg(center, { x: 200, y: 100 })).toBeCloseTo(0, 1)
    expect(computeBearingDeg(center, { x: 250, y: 150 })).toBeCloseTo(90, 1)
    expect(computeBearingDeg(center, { x: 200, y: 200 })).toBeCloseTo(180, 1)
    expect(computeBearingDeg(center, { x: 150, y: 150 })).toBeCloseTo(270, 1)
    expect(computeBearingDeg(center, mapPoint(450, 315))).toBeCloseTo(315, 0)
    expect(computeBearingDeg(center, mapPoint(650, 40))).toBeCloseTo(40, 0)
    expect(computeBearingDeg(center, center)).toBe(0)
  })

  it('shortestHeadingDelta finds minimal signed angular rotation across the 0°/360° seam', () => {
    expect(shortestHeadingDelta(350, 10)).toBe(20)
    expect(shortestHeadingDelta(10, 350)).toBe(-20)
    expect(shortestHeadingDelta(0, 315)).toBe(-45)
    expect(shortestHeadingDelta(315, 40)).toBe(85)
    expect(shortestHeadingDelta(40, 315)).toBe(-85)
    expect(shortestHeadingDelta(90, 90)).toBe(0)
    expect(shortestHeadingDelta(0, 180)).toBe(180)
    expect(shortestHeadingDelta(-10, 10)).toBe(20)
    expect(shortestHeadingDelta(720, 315)).toBe(-45)
  })

  it('interpolateHeadingDeg smoothly sweeps along the shortest arc from start to target bearing', () => {
    expect(interpolateHeadingDeg(350, 10, 0)).toBeCloseTo(350, 5)
    expect(interpolateHeadingDeg(350, 10, 0.5)).toBeCloseTo(0, 5)
    expect(interpolateHeadingDeg(350, 10, 1)).toBeCloseTo(10, 5)
    expect(interpolateHeadingDeg(0, 315, 0.5)).toBeCloseTo(337.5, 5)
  })

  it('easing curves are monotonic, bounded to [0, 1], and exact at boundaries', () => {
    for (const fn of [easeInCubic, easeOutCubic, easeInOutCubic]) {
      expect(fn(-0.5)).toBe(0)
      expect(fn(0)).toBe(0)
      expect(fn(1)).toBe(1)
      expect(fn(1.5)).toBe(1)
      let prev = 0
      for (let i = 1; i <= 20; i += 1) {
        const curr = fn(i / 20)
        expect(curr).toBeGreaterThanOrEqual(prev)
        prev = curr
      }
    }
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 6)
  })

  it('getFlightPhase maps [0, 0.25) -> takeoff, [0.25, 0.70) -> flight, [0.70, 1] -> arrival', () => {
    expect(getFlightPhase(0)).toBe('takeoff')
    expect(getFlightPhase(0.24)).toBe('takeoff')
    expect(getFlightPhase(0.25)).toBe('flight')
    expect(getFlightPhase(0.5)).toBe('flight')
    expect(getFlightPhase(0.699)).toBe('flight')
    expect(getFlightPhase(0.7)).toBe('arrival')
    expect(getFlightPhase(1)).toBe('arrival')
  })

  it('computeFlightRollDeg banks toward the turn direction, stays strictly within ±5°, and levels to 0° at start/end', () => {
    expect(computeFlightRollDeg(0, -45)).toBe(0)
    expect(computeFlightRollDeg(1, -45)).toBe(0)
    expect(computeFlightRollDeg(0.25, -45)).toBeCloseTo(-FLIGHT_MAX_ROLL_DEG, 4)
    expect(computeFlightRollDeg(0.25, 90)).toBeCloseTo(FLIGHT_MAX_ROLL_DEG, 4)
    expect(computeFlightRollDeg(0.5, 0)).toBe(0)

    for (const delta of [-180, -90, -45, -15, 0, 15, 45, 90, 180]) {
      for (let i = 0; i <= 40; i += 1) {
        const roll = computeFlightRollDeg(i / 40, delta)
        expect(Math.abs(roll)).toBeLessThanOrEqual(FLIGHT_MAX_ROLL_DEG + 1e-9)
        if (delta < 0 && i > 0 && i < 40) {
          expect(roll).toBeLessThanOrEqual(0)
        } else if (delta > 0 && i > 0 && i < 40) {
          expect(roll).toBeGreaterThanOrEqual(0)
        }
      }
    }
  })

  it('interpolateFlightDistanceM, interpolateFlightPoint, opacity, DPR and sampleFlightFrame behave consistently', () => {
    expect(interpolateFlightDistanceM(0, 450, 0)).toBe(0)
    expect(interpolateFlightDistanceM(0, 450, 0.5)).toBe(225)
    expect(interpolateFlightDistanceM(0, 450, 1)).toBe(450)
    expect(interpolateFlightDistanceM(1200, 450, 0.5)).toBe(825)

    const pMid = interpolateFlightPoint({ x: 200, y: 150 }, { x: 100, y: 50 }, 0.5)
    expect(pMid.x).toBeCloseTo(150, 1)
    expect(pMid.y).toBeCloseTo(100, 1)

    expect(computeFlightOverlayOpacity(0, 'flight')).toBe(0)
    expect(computeFlightOverlayOpacity(0.5, 'flight')).toBe(1)
    expect(computeFlightOverlayOpacity(1, 'flight')).toBe(0)
    expect(computeFlightOverlayOpacity(0, 'popstate')).toBe(1)
    expect(computeFlightOverlayOpacity(1, 'popstate')).toBe(0)

    expect(computeFlightDpr(1440, 2)).toBe(1.5)
    expect(computeFlightDpr(1440, 1)).toBe(1)
    expect(computeFlightDpr(390, 3)).toBe(1)

    const home = TEST_ZONES[0]!
    const training = TEST_ZONES[1]!
    const frame = sampleFlightFrame({ fromZone: home, toZone: training, t: 0.5 })
    expect(frame.phase).toBe('flight')
    expect(frame.distanceM).toBe(225)
    expect(frame.opacity).toBe(1)
    expect(frame.bearingDeg).toBeCloseTo(315, 0)
    expect(Math.abs(frame.rollDeg)).toBeLessThanOrEqual(FLIGHT_MAX_ROLL_DEG)
  })
})

describe('NAV-03 — Flight eligibility decision (evaluateZoneFlight & evaluatePopstateZoneFlight)', () => {
  const baseInput = {
    enabled: true,
    zones: TEST_ZONES,
    currentOrigin: 'https://bayacademy.com.vn',
    currentPathname: '/',
    currentSearch: '',
    prefersReducedMotion: false,
  }

  it('flies when clicking an internal link from HOMEPOINT (/) to TRAINING ZONE (/courses/) or between distinct zones', () => {
    const res1 = evaluateZoneFlight({ ...baseInput, href: '/courses/' })
    expect(res1.shouldFly).toBe(true)
    if (res1.shouldFly) {
      expect(res1.fromZone.zoneCode).toBe('HOMEPOINT')
      expect(res1.toZone.zoneCode).toBe('TRAINING ZONE')
      expect(res1.destination).toBe('/courses/')
    }

    const res2 = evaluateZoneFlight({
      ...baseInput,
      currentPathname: '/courses/',
      href: '/contact/',
    })
    expect(res2.shouldFly).toBe(true)
    if (res2.shouldFly) {
      expect(res2.fromZone.zoneCode).toBe('TRAINING ZONE')
      expect(res2.toZone.zoneCode).toBe('CONTROL TOWER')
    }

    // Course detail belongs to TRAINING ZONE -> flying out to /contact/ is cross-zone & allowed
    const res3 = evaluateZoneFlight({
      ...baseInput,
      currentPathname: '/courses/chung-chi-uav-hang-a/',
      href: '/contact/',
    })
    expect(res3.shouldFly).toBe(true)
    if (res3.shouldFly) {
      expect(res3.fromZone.zoneCode).toBe('TRAINING ZONE')
      expect(res3.toZone.zoneCode).toBe('CONTROL TOWER')
    }
  })

  it('NEVER flies to transactional destinations (/login/, /register/, /account/, /dang-ky/, /courses/<slug>/)', () => {
    expect(isTransactionalFlightDestination('/login/')).toBe(true)
    expect(isTransactionalFlightDestination('/register/')).toBe(true)
    expect(isTransactionalFlightDestination('/account/')).toBe(true)
    expect(isTransactionalFlightDestination('/dang-ky/')).toBe(true)
    expect(isTransactionalFlightDestination('/courses/fpv-co-ban/')).toBe(true)
    expect(isTransactionalFlightDestination('/courses/')).toBe(false)
    expect(isTransactionalFlightDestination('/')).toBe(false)

    for (const href of [
      '/login/',
      '/register/',
      '/account/',
      '/dang-ky/',
      '/courses/chung-chi-uav-hang-a/',
    ]) {
      const res = evaluateZoneFlight({ ...baseInput, href })
      expect(res.shouldFly, `Expected no flight to ${href}`).toBe(false)
    }

    // Clicking a course card from /courses/ (same TRAINING ZONE + detail page) does NOT fly
    const sameZoneDetail = evaluateZoneFlight({
      ...baseInput,
      currentPathname: '/courses/',
      href: '/courses/chung-chi-uav-hang-a/',
    })
    expect(sameZoneDetail.shouldFly).toBe(false)

    // Returning from course detail to /courses/ is same zone (TRAINING ZONE) -> does NOT fly
    const detailToList = evaluateZoneFlight({
      ...baseInput,
      currentPathname: '/courses/chung-chi-uav-hang-a/',
      href: '/courses/',
    })
    expect(detailToList.shouldFly).toBe(false)
  })

  it('skips flight for disabled bayWorld, reduced-motion, modifier keys, middle click, target=_blank, download, external links, same-page hash, same zone, and non-zone routes', () => {
    expect(evaluateZoneFlight({ ...baseInput, enabled: false, href: '/courses/' }).shouldFly).toBe(
      false,
    )
    expect(
      evaluateZoneFlight({ ...baseInput, prefersReducedMotion: true, href: '/courses/' }).shouldFly,
    ).toBe(false)

    // Modifier keys: Ctrl, Meta, Shift, Alt
    expect(evaluateZoneFlight({ ...baseInput, ctrlKey: true, href: '/courses/' }).shouldFly).toBe(
      false,
    )
    expect(evaluateZoneFlight({ ...baseInput, metaKey: true, href: '/courses/' }).shouldFly).toBe(
      false,
    )
    expect(evaluateZoneFlight({ ...baseInput, shiftKey: true, href: '/courses/' }).shouldFly).toBe(
      false,
    )
    expect(evaluateZoneFlight({ ...baseInput, altKey: true, href: '/courses/' }).shouldFly).toBe(
      false,
    )

    // Middle click & right click
    expect(evaluateZoneFlight({ ...baseInput, button: 1, href: '/courses/' }).shouldFly).toBe(false)
    expect(evaluateZoneFlight({ ...baseInput, button: 2, href: '/courses/' }).shouldFly).toBe(false)

    // target="_blank", download, external URL, mailto/tel
    expect(
      evaluateZoneFlight({ ...baseInput, target: '_blank', href: '/courses/' }).shouldFly,
    ).toBe(false)
    expect(
      evaluateZoneFlight({ ...baseInput, hasDownload: true, href: '/courses/' }).shouldFly,
    ).toBe(false)
    expect(
      evaluateZoneFlight({ ...baseInput, href: 'https://example.com/courses/' }).shouldFly,
    ).toBe(false)
    expect(evaluateZoneFlight({ ...baseInput, href: 'tel:0912345678' }).shouldFly).toBe(false)
    expect(evaluateZoneFlight({ ...baseInput, href: 'mailto:info@bay.vn' }).shouldFly).toBe(false)

    // Hash-only navigation on same page
    expect(evaluateZoneFlight({ ...baseInput, href: '#chuong-trinh' }).shouldFly).toBe(false)
    expect(
      evaluateZoneFlight({ ...baseInput, currentPathname: '/courses/', href: '/courses/#list' })
        .shouldFly,
    ).toBe(false)

    // Same zone (query filter change on /courses/)
    expect(
      evaluateZoneFlight({
        ...baseInput,
        currentPathname: '/courses/',
        href: '/courses/?level=co-ban',
      }).shouldFly,
    ).toBe(false)

    // Unmatched non-zone destination or origin
    expect(evaluateZoneFlight({ ...baseInput, href: '/search/' }).shouldFly).toBe(false)
    expect(
      evaluateZoneFlight({ ...baseInput, currentPathname: '/search/', href: '/courses/' })
        .shouldFly,
    ).toBe(false)
  })

  it('evaluatePopstateZoneFlight triggers compact 450ms flight only between distinct zones and respects reduced-motion / disabled / transactional exclusions', () => {
    const ok = evaluatePopstateZoneFlight({
      enabled: true,
      zones: TEST_ZONES,
      fromPathname: '/courses/',
      toPathname: '/',
      prefersReducedMotion: false,
    })
    expect(ok.shouldFly).toBe(true)
    if (ok.shouldFly) {
      expect(ok.fromZone.zoneCode).toBe('TRAINING ZONE')
      expect(ok.toZone.zoneCode).toBe('HOMEPOINT')
    }

    // Same zone popstate -> no flight
    expect(
      evaluatePopstateZoneFlight({
        enabled: true,
        zones: TEST_ZONES,
        fromPathname: '/courses/chung-chi-uav-hang-a/',
        toPathname: '/courses/',
        prefersReducedMotion: false,
      }).shouldFly,
    ).toBe(false)

    // Reduced motion or disabled -> no flight
    expect(
      evaluatePopstateZoneFlight({
        enabled: true,
        zones: TEST_ZONES,
        fromPathname: '/courses/',
        toPathname: '/',
        prefersReducedMotion: true,
      }).shouldFly,
    ).toBe(false)
    expect(
      evaluatePopstateZoneFlight({
        enabled: false,
        zones: TEST_ZONES,
        fromPathname: '/courses/',
        toPathname: '/',
        prefersReducedMotion: false,
      }).shouldFly,
    ).toBe(false)

    // Transactional destination -> no flight
    expect(
      evaluatePopstateZoneFlight({
        enabled: true,
        zones: TEST_ZONES,
        fromPathname: '/',
        toPathname: '/courses/chung-chi-uav-hang-a/',
        prefersReducedMotion: false,
      }).shouldFly,
    ).toBe(false)
  })
})
