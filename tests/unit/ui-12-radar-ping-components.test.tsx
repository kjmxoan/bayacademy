// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BayWorldMinimap, BayWorldProvider } from '@/components/layout'
import { BayWorldMap } from '@/components/layout/BayWorldMap'
import { buildZones, formatRadarPingDelay } from '@/lib/bay-world'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mockedPathname = '/courses/'

vi.mock('next/navigation', () => ({
  usePathname: () => mockedPathname,
  useRouter: () => ({ push: vi.fn() }),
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
  { store: false, accounts: false, onlinePayment: false },
)

describe('UI-12 — BayWorldMap & BayWorldMinimap radar ping, --ping-delay, hover radial & document.hidden pause', () => {
  let container: HTMLDivElement
  let root: Root
  let hiddenValue = false

  beforeEach(() => {
    mockedPathname = '/courses/'
    hiddenValue = false
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hiddenValue,
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    document.body.style.overflow = ''
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    document.body.style.overflow = ''
  })

  it('renders single decorative SVG radar ping, sets --ping-delay per zone, toggles radial active class on hover/focus, and pauses on document.hidden', () => {
    act(() => {
      root.render(
        React.createElement(BayWorldMap, {
          open: true,
          onClose: vi.fn(),
          zones: SAMPLE_ZONES,
          homeLabel: 'HOMEPOINT',
        }),
      )
    })

    const dialog = document.getElementById('bay-world-map-dialog')
    expect(dialog).not.toBeNull()

    // Exactly 1 ping circle with non-scaling-stroke, r=130, aria-hidden="true"
    const pings = dialog!.querySelectorAll('[data-testid="bay-world-map-ping"]')
    expect(pings).toHaveLength(1)
    const ping = pings[0]!
    expect(ping.getAttribute('r')).toBe('130')
    expect(ping.getAttribute('vector-effect')).toBe('non-scaling-stroke')
    expect(ping.getAttribute('aria-hidden')).toBe('true')

    // Each non-home zone button carries exact --ping-delay CSS custom property
    const trainingZone = SAMPLE_ZONES.find((z) => z.zoneCode === 'TRAINING ZONE')!
    const contactZone = SAMPLE_ZONES.find((z) => z.zoneCode === 'CONTROL TOWER')!

    const trainingBtn = dialog!.querySelector<HTMLButtonElement>(
      '[data-testid="bay-world-map-zone"][data-zone-code="TRAINING ZONE"]',
    )!
    const contactBtn = dialog!.querySelector<HTMLButtonElement>(
      '[data-testid="bay-world-map-zone"][data-zone-code="CONTROL TOWER"]',
    )!
    const homeBtn = dialog!.querySelector<HTMLButtonElement>(
      '[data-testid="bay-world-map-zone"][data-zone-code="HOMEPOINT"]',
    )!

    expect(trainingBtn.style.getPropertyValue('--ping-delay')).toBe(
      formatRadarPingDelay(trainingZone.point),
    )
    expect(contactBtn.style.getPropertyValue('--ping-delay')).toBe(
      formatRadarPingDelay(contactZone.point),
    )
    expect(homeBtn.style.getPropertyValue('--ping-delay')).toBe('')

    // Radial lines start inactive; hovering zone activates matching radial line, leaving resets it
    const contactRadial = dialog!.querySelector<SVGLineElement>(
      '[data-testid="bay-world-map-radial"][data-zone-code="CONTROL TOWER"]',
    )!
    const trainingRadial = dialog!.querySelector<SVGLineElement>(
      '[data-testid="bay-world-map-radial"][data-zone-code="TRAINING ZONE"]',
    )!
    expect(contactRadial.classList.contains('active')).toBe(false)
    expect(trainingRadial.classList.contains('active')).toBe(false)

    act(() => {
      contactBtn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    })
    expect(contactRadial.classList.contains('active')).toBe(true)
    expect(trainingRadial.classList.contains('active')).toBe(false)

    act(() => {
      contactBtn.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    })
    expect(contactRadial.classList.contains('active')).toBe(false)

    // Keyboard focus activates radial line; blur resets it
    act(() => {
      trainingBtn.focus()
    })
    expect(trainingRadial.classList.contains('active')).toBe(true)

    act(() => {
      trainingBtn.blur()
    })
    expect(trainingRadial.classList.contains('active')).toBe(false)

    // Pausing animations when document.hidden becomes true
    expect(dialog!.getAttribute('data-animations-paused')).toBeNull()
    act(() => {
      hiddenValue = true
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(dialog!.getAttribute('data-animations-paused')).toBe('true')

    act(() => {
      hiddenValue = false
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(dialog!.getAttribute('data-animations-paused')).toBeNull()
  })

  it('renders single subtle radar ping on BayWorldMinimap without zone catch-wave and pauses when document.hidden', () => {
    act(() => {
      root.render(
        <BayWorldProvider bayWorld={{ enabled: true, homeLabel: 'HOMEPOINT' }} zones={SAMPLE_ZONES}>
          <BayWorldMinimap zones={SAMPLE_ZONES} />
        </BayWorldProvider>,
      )
    })

    const minimap = container.querySelector('[data-testid="bay-world-minimap"]')
    expect(minimap).not.toBeNull()
    const miniPings = minimap!.querySelectorAll('[data-testid="bay-world-minimap-ping"]')
    expect(miniPings).toHaveLength(1)
    expect(miniPings[0]!.getAttribute('r')).toBe('130')
    expect(miniPings[0]!.getAttribute('vector-effect')).toBe('non-scaling-stroke')
    expect(miniPings[0]!.getAttribute('aria-hidden')).toBe('true')
    expect(minimap!.querySelector('.bay-world-map-diamond')).toBeNull()

    expect(minimap!.getAttribute('data-animations-paused')).toBeNull()
    act(() => {
      hiddenValue = true
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(minimap!.getAttribute('data-animations-paused')).toBe('true')
  })
})
