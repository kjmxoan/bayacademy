import { describe, expect, it } from 'vitest'

import { buildZones, formatZoneHeroLabel, zoneForZoneHero } from '@/lib/bay-world'
import { computeHorizonGridReach } from '@/lib/bay-world-horizon-renderer'
import { projectGridPoint } from '@/lib/fpv-horizon'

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
        url: '/community/',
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
      {
        label: 'Dịch vụ bay',
        linkType: 'url',
        url: '/p/dich-vu-bay/',
        visible: true,
        zoneCode: 'FLIGHT OPS',
        distanceM: 950,
        headingDeg: 90,
        mapLabelSide: 'right',
      },
    ],
  },
  { store: false },
)

describe('NAV-04 — Zone Hero label builder & eligibility (src/lib/bay-world.ts)', () => {
  it('formatZoneHeroLabel formats "ZONE CODE · D <distance> · <deg>° <CARDINAL>" using formatDistance and cardinal', () => {
    expect(
      formatZoneHeroLabel({ zoneCode: 'TRAINING ZONE', distanceM: 450, headingDeg: 315 }),
    ).toBe('TRAINING ZONE · D 450m · 315° NW')
    expect(
      formatZoneHeroLabel({ zoneCode: 'CONTROL TOWER', distanceM: 1200, headingDeg: 220 }),
    ).toBe('CONTROL TOWER · D 1.2km · 220° SW')
    expect(formatZoneHeroLabel({ zoneCode: 'MISSION FIELD', distanceM: 650, headingDeg: 40 })).toBe(
      'MISSION FIELD · D 650m · 40° NE',
    )
    expect(formatZoneHeroLabel({ zoneCode: 'ORIGIN POINT', distanceM: 250, headingDeg: 170 })).toBe(
      'ORIGIN POINT · D 250m · 170° S',
    )
    expect(formatZoneHeroLabel({ zoneCode: 'NORTH GATE', distanceM: 1000, headingDeg: 360 })).toBe(
      'NORTH GATE · D 1km · 0° N',
    )
  })

  it('zoneForZoneHero matches exact zone listing routes (including query params) and rejects detail routes, homepage, non-zone routes, and disabled state', () => {
    // Exact zone routes (all 5 core routes + dynamically configured admin route)
    expect(zoneForZoneHero('/courses/', TEST_ZONES, true)?.zoneCode).toBe('TRAINING ZONE')
    expect(zoneForZoneHero('/courses', TEST_ZONES, true)?.zoneCode).toBe('TRAINING ZONE')
    expect(zoneForZoneHero('/courses/?linh-vuc=fpv', TEST_ZONES, true)?.zoneCode).toBe(
      'TRAINING ZONE',
    )
    expect(zoneForZoneHero('/projects/', TEST_ZONES, true)?.zoneCode).toBe('MISSION FIELD')
    expect(zoneForZoneHero('/community/', TEST_ZONES, true)?.zoneCode).toBe('PILOT NETWORK')
    expect(zoneForZoneHero('/about/', TEST_ZONES, true)?.zoneCode).toBe('ORIGIN POINT')
    expect(zoneForZoneHero('/contact/', TEST_ZONES, true)?.zoneCode).toBe('CONTROL TOWER')
    // Dynamic admin-configured route — zero hard-coded list
    expect(zoneForZoneHero('/p/dich-vu-bay/', TEST_ZONES, true)?.zoneCode).toBe('FLIGHT OPS')

    // Detail routes MUST NOT use zone hero
    expect(zoneForZoneHero('/courses/chung-chi-uav-hang-a/', TEST_ZONES, true)).toBeNull()
    expect(zoneForZoneHero('/projects/quay-phim-nha-may/', TEST_ZONES, true)).toBeNull()
    expect(zoneForZoneHero('/blog/luat-bay-uav/', TEST_ZONES, true)).toBeNull()

    // Homepage has its own full FPV Horizon hero -> NOT a zone hero
    expect(zoneForZoneHero('/', TEST_ZONES, true)).toBeNull()

    // Unmatched routes -> null
    expect(zoneForZoneHero('/search/', TEST_ZONES, true)).toBeNull()
    expect(zoneForZoneHero('/login/', TEST_ZONES, true)).toBeNull()
    expect(zoneForZoneHero('/p/chinh-sach-bao-mat/', TEST_ZONES, true)).toBeNull()

    // Disabled bayWorld -> ALWAYS null
    expect(zoneForZoneHero('/courses/', TEST_ZONES, false)).toBeNull()
    expect(zoneForZoneHero('/contact/', TEST_ZONES, false)).toBeNull()
    expect(zoneForZoneHero('/projects/', TEST_ZONES, false)).toBeNull()
  })
})

describe('NAV-04 — Mobile & hero 3D ground grid coverage down to bottom viewport edge', () => {
  it('projects longitudinal rays and closest transverse rows past 100% height on 390×844, 360×740, 1440×900, 1440×440, and 390×340', () => {
    const viewports = [
      { width: 390, height: 844 },
      { width: 360, height: 740 },
      { width: 1440, height: 900 },
      { width: 1440, height: 440 },
      { width: 390, height: 340 },
    ]

    for (const viewport of viewports) {
      const reach = computeHorizonGridReach(viewport)
      const pose = { yaw: 0, pitch: 0, roll: 0 }

      // Ray near-plane reaches past bottom edge of viewport (zero bottom black gap)
      const nearRayPt = projectGridPoint(0, reach.rayNearZ, pose, viewport)
      expect(
        nearRayPt,
        `Ray near point missing for ${viewport.width}x${viewport.height}`,
      ).not.toBeNull()
      expect(
        nearRayPt!.y,
        `Ray near Y (${nearRayPt!.y}) did not reach bottom (${viewport.height}) on ${viewport.width}x${viewport.height}`,
      ).toBeGreaterThanOrEqual(viewport.height)

      // Closest transverse row reaches at least 94% of viewport height (and next row covers past 100%)
      const nearRowPt = projectGridPoint(0, reach.minRowZ, pose, viewport)
      expect(nearRowPt).not.toBeNull()
      expect(nearRowPt!.y).toBeGreaterThanOrEqual(viewport.height)
    }
  })
})
