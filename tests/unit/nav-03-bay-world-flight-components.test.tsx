// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  BayWorldDistanceChip,
  BayWorldMinimap,
  BayWorldProvider,
  flyTo,
  useBayWorld,
} from '@/components/layout'
import { BayWorldFlightOverlay } from '@/components/layout/BayWorldFlightOverlay'
import { BayWorldMap } from '@/components/layout/BayWorldMap'
import { buildZones } from '@/lib/bay-world'
import { publishFlightLiveFrame } from '@/lib/bay-world-flight'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mockedPathname = '/'
const pushMock = vi.fn()
const prefetchMock = vi.fn()

vi.mock('next/navigation', () => ({
  usePathname: () => mockedPathname,
  useRouter: () => ({ push: pushMock, prefetch: prefetchMock }),
}))

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
    [key: string]: unknown
  }) => React.createElement('a', { href, ...rest }, children),
}))

const SAMPLE_ZONES = buildZones(
  {
    bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
    header: [
      {
        id: 'nav-courses',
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
        id: 'nav-contact',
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

describe('NAV-03 — Flight overlay, BayWorldContext flyTo, EN ROUTE chip & minimap arrow', () => {
  let container: HTMLDivElement
  let root: Root
  let getContextSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    mockedPathname = '/'
    pushMock.mockReset()
    prefetchMock.mockReset()
    window.history.replaceState({}, '', '/')
    delete document.documentElement.dataset.bayFlightFreezeT
    const fakeGrad = { addColorStop: vi.fn() }
    const fakeCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      createLinearGradient: vi.fn(() => fakeGrad),
      createRadialGradient: vi.fn(() => fakeGrad),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
    }
    getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(fakeCtx as unknown as CanvasRenderingContext2D)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    getContextSpy.mockRestore()
    container.remove()
    delete document.documentElement.dataset.bayFlightFreezeT
  })

  it('BayWorldFlightOverlay renders aria-hidden overlay + HUD + canvas, respects freezeT, and does not steal focus', () => {
    document.documentElement.dataset.bayFlightFreezeT = '0.5'
    const focusAnchor = document.createElement('button')
    focusAnchor.textContent = 'Keep focus'
    document.body.appendChild(focusAnchor)
    focusAnchor.focus()

    try {
      const onMidpoint = vi.fn()
      const onComplete = vi.fn()
      act(() => {
        root.render(
          <BayWorldFlightOverlay
            flight={{
              id: 1,
              mode: 'flight',
              destination: '/courses/',
              destinationPathname: '/courses/',
              fromZone: SAMPLE_ZONES[0]!,
              toZone: SAMPLE_ZONES[1]!,
              durationMs: 890,
              flightDistanceM: 450,
              needsRouterPush: true,
            }}
            committedPathname="/"
            onMidpointNavigate={onMidpoint}
            onComplete={onComplete}
          />,
        )
      })

      const overlay = document.body.querySelector<HTMLElement>(
        '[data-testid="bay-world-flight-overlay"]',
      )
      expect(overlay).not.toBeNull()
      expect(overlay!.getAttribute('aria-hidden')).toBe('true')
      expect(overlay!.getAttribute('data-flight-phase')).toBe('flight')
      expect(document.activeElement).toBe(focusAnchor)

      expect(document.body.querySelector('[data-testid="bay-world-flight-compass"]')).not.toBeNull()
      expect(document.body.querySelector('[data-testid="bay-world-flight-reticle"]')).not.toBeNull()
      expect(
        document.body.querySelector('[data-testid="bay-world-flight-distance"]')?.textContent,
      ).toContain('D 225m')
      expect(
        document.body.querySelector('[data-testid="bay-world-flight-destination"]')?.textContent,
      ).toContain('TRAINING ZONE')
      expect(
        document.body.querySelector('[data-testid="bay-world-flight-destination"]')?.textContent,
      ).toContain('Khóa học')
      expect(
        document.body.querySelector('[data-testid="bay-world-flight-progress"]'),
      ).not.toBeNull()
    } finally {
      focusAnchor.remove()
    }
  })

  it('flyTo starts cross-zone flight (prefetching immediately), switches chip to EN ROUTE, animates minimap arrow, and restores destination zone when finished', () => {
    document.documentElement.dataset.bayFlightFreezeT = '0.5'

    let latestCtx: ReturnType<typeof useBayWorld> | null = null
    function Probe() {
      latestCtx = useBayWorld()
      return null
    }

    act(() => {
      root.render(
        <BayWorldProvider bayWorld={{ enabled: true, homeLabel: 'HOMEPOINT' }} zones={SAMPLE_ZONES}>
          <BayWorldDistanceChip zones={SAMPLE_ZONES} homeLabel="HOMEPOINT" />
          <BayWorldMinimap zones={SAMPLE_ZONES} />
          <Probe />
        </BayWorldProvider>,
      )
    })

    // Initially idle at HOMEPOINT
    const chip = container.querySelector<HTMLElement>('[data-testid="bay-world-chip"]')
    expect(chip?.textContent).toContain('HOMEPOINT')
    expect(chip?.getAttribute('data-en-route')).toBeNull()

    // Trigger cross-zone flight via exported flyTo('/courses/')
    act(() => {
      flyTo('/courses/')
    })

    expect(prefetchMock).toHaveBeenCalledWith('/courses/')
    expect(latestCtx!.isFlying).toBe(true)
    expect(chip?.getAttribute('data-en-route')).toBe('true')
    expect(chip?.textContent).toContain('EN ROUTE')

    const minimap = container.querySelector<HTMLElement>('[data-testid="bay-world-minimap"]')
    expect(minimap?.getAttribute('data-flight-active')).toBe('true')
    expect(container.querySelector('[data-testid="bay-world-minimap-flight-path"]')).not.toBeNull()

    // Live frame moves minimap arrow & updates header chip D readout without React re-render
    act(() => {
      publishFlightLiveFrame({
        active: true,
        progress: 0.5,
        phase: 'flight',
        distanceM: 225,
        headingDeg: 337,
        bearingDeg: 315,
        point: { x: 186.2, y: 136.2 },
        fromPoint: SAMPLE_ZONES[0]!.point,
        toPoint: SAMPLE_ZONES[1]!.point,
        toZoneCode: 'TRAINING ZONE',
      })
    })
    expect(chip?.textContent).toContain('225m')
    expect(chip?.textContent).toContain('EN ROUTE')
    expect(chip?.getAttribute('data-en-route')).toBe('true')
    const arrow = container.querySelector<SVGGElement>('[data-testid="bay-world-minimap-arrow"]')
    expect(arrow?.getAttribute('transform')).toBe('translate(186.2 136.2) rotate(315)')

    // NAV-04 (2a): Entering ARRIVAL phase (t >= 0.7) switches chip immediately to destination zone name
    // BEFORE the flight overlay finishes and unmounts
    act(() => {
      publishFlightLiveFrame({
        active: true,
        progress: 0.72,
        phase: 'arrival',
        distanceM: 380,
        headingDeg: 318,
        bearingDeg: 315,
        point: { x: 176.0, y: 126.0 },
        fromPoint: SAMPLE_ZONES[0]!.point,
        toPoint: SAMPLE_ZONES[1]!.point,
        toZoneCode: 'TRAINING ZONE',
      })
    })
    expect(latestCtx!.isFlying).toBe(true)
    expect(chip?.getAttribute('data-en-route')).toBeNull()
    expect(chip?.getAttribute('data-arrived')).toBe('true')
    expect(chip?.textContent).toContain('TRAINING ZONE')
    expect(chip?.textContent).not.toContain('EN ROUTE')

    // Finishing flight + route commit keeps destination zone name cleanly
    mockedPathname = '/courses/'
    act(() => {
      latestCtx!.cancelFlight()
    })
    act(() => {
      root.render(
        <BayWorldProvider bayWorld={{ enabled: true, homeLabel: 'HOMEPOINT' }} zones={SAMPLE_ZONES}>
          <BayWorldDistanceChip zones={SAMPLE_ZONES} homeLabel="HOMEPOINT" />
          <BayWorldMinimap zones={SAMPLE_ZONES} />
          <Probe />
        </BayWorldProvider>,
      )
    })
    expect(chip?.getAttribute('data-en-route')).toBeNull()
    expect(chip?.textContent).toContain('TRAINING ZONE')
  })

  it('BayWorldMap routes zone clicks through BayWorldContext flyTo() instead of direct router.push()', () => {
    document.documentElement.dataset.bayFlightFreezeT = '0.5'
    const onClose = vi.fn()
    let latestCtx: ReturnType<typeof useBayWorld> | null = null
    function Probe() {
      latestCtx = useBayWorld()
      return null
    }

    act(() => {
      root.render(
        <BayWorldProvider bayWorld={{ enabled: true, homeLabel: 'HOMEPOINT' }} zones={SAMPLE_ZONES}>
          <BayWorldMap open onClose={onClose} zones={SAMPLE_ZONES} homeLabel="HOMEPOINT" />
          <Probe />
        </BayWorldProvider>,
      )
    })

    const contactBtn = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="bay-world-map-zone"][data-zone-code="CONTROL TOWER"]',
    )
    expect(contactBtn).not.toBeNull()

    act(() => {
      contactBtn!.click()
    })

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(prefetchMock).toHaveBeenCalledWith('/contact/')
    expect(pushMock).not.toHaveBeenCalled()
    expect(latestCtx!.isFlying).toBe(true)
    expect(latestCtx!.activeFlight?.toZone.zoneCode).toBe('CONTROL TOWER')
  })
})
