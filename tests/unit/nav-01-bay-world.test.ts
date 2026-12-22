import type { Field } from 'payload'
import { describe, expect, it } from 'vitest'

import {
  countNavigationTreeChanges,
  editorTreeToNavigationPayload,
  navigationEditorTreeSchema,
  navigationGlobalToEditorTree,
} from '@/domain/navigation/editor'
import { Navigation } from '@/globals/Navigation'
import {
  type BayWorldConfig,
  buildZoneAriaLabel,
  buildZones,
  cardinal,
  formatDistance,
  mapPoint,
  zoneForPath,
} from '@/lib/bay-world'
import { buildSiteLayoutProps } from '@/lib/layout-props'
import { resolveNavigationGlobalWithBayWorld } from '@/lib/navigation'
import { applyDefaultBayWorldZones } from '@/seed/bay-world-defaults'

const SAMPLE_NAVIGATION = {
  bayWorld: {
    enabled: true,
    homeLabel: 'HOMEPOINT',
  },
  header: [
    {
      id: 'nav-courses',
      label: 'Khóa học',
      linkType: 'url' as const,
      url: '/courses/',
      visible: true,
      zoneCode: 'TRAINING ZONE',
      distanceM: 450,
      headingDeg: 315,
      mapLabelSide: 'right' as const,
      children: [
        {
          id: 'nav-courses-fpv',
          label: 'FPV',
          linkType: 'url' as const,
          url: '/courses/?linh-vuc=fpv',
          visible: true,
        },
      ],
    },
    {
      id: 'nav-projects',
      label: 'Dự án thực tế',
      linkType: 'url' as const,
      url: '/projects/',
      visible: true,
      zoneCode: 'MISSION FIELD',
      distanceM: 650,
      headingDeg: 40,
      mapLabelSide: 'right' as const,
    },
    {
      id: 'nav-community',
      label: 'Cộng đồng',
      linkType: 'url' as const,
      url: '/blog/',
      visible: true,
      zoneCode: 'PILOT NETWORK',
      distanceM: 800,
      headingDeg: 110,
      mapLabelSide: 'left' as const,
    },
    {
      id: 'nav-about',
      label: 'Giới thiệu',
      linkType: 'url' as const,
      url: '/about/',
      visible: true,
      zoneCode: 'ORIGIN POINT',
      distanceM: 250,
      headingDeg: 170,
      mapLabelSide: 'below' as const,
    },
    {
      id: 'nav-contact',
      label: 'Liên hệ',
      linkType: 'url' as const,
      url: '/contact/',
      visible: true,
      zoneCode: 'CONTROL TOWER',
      distanceM: 1200,
      headingDeg: 220,
      mapLabelSide: 'right' as const,
    },
    {
      id: 'nav-store',
      label: 'BAY Store',
      linkType: 'url' as const,
      url: '/store/',
      visible: true,
      featureFlag: 'store' as const,
      zoneCode: 'EQUIPMENT HANGAR',
      distanceM: 1000,
      headingDeg: 270,
      mapLabelSide: 'right' as const,
    },
    {
      id: 'nav-hidden',
      label: 'Mục đang ẩn',
      linkType: 'url' as const,
      url: '/hidden/',
      visible: false,
      zoneCode: 'HIDDEN SECTOR',
      distanceM: 500,
      headingDeg: 90,
      mapLabelSide: 'right' as const,
    },
    {
      id: 'nav-no-zone',
      label: 'Tin tức phụ',
      linkType: 'url' as const,
      url: '/news/',
      visible: true,
      zoneCode: '',
    },
  ],
  footer: [],
}

function findFieldByName(fields: readonly Field[], name: string): Field | undefined {
  for (const field of fields) {
    if ('name' in field && field.name === name) {
      return field
    }
    if (field.type === 'collapsible' || field.type === 'row') {
      const nested = findFieldByName(field.fields, name)
      if (nested) return nested
    }
  }
  return undefined
}

async function runBeforeValidate(data: Record<string, unknown>): Promise<Record<string, unknown>> {
  const hooks = Navigation.hooks?.beforeValidate ?? []
  let current: Record<string, unknown> = structuredClone(data)
  for (const hook of hooks) {
    const result = await hook({
      data: current,
      originalDoc: {},
      req: {} as never,
      context: {},
      global: Navigation as never,
    })
    if (result && typeof result === 'object') {
      current = result as Record<string, unknown>
    }
  }
  return current
}

describe('NAV-01 — Pure BAY World helpers (src/lib/bay-world.ts)', () => {
  describe('formatDistance', () => {
    it('formats distances < 1000m as integer meters and >= 1000m as km without trailing zeros', () => {
      expect(formatDistance(0)).toBe('0m')
      expect(formatDistance(50)).toBe('50m')
      expect(formatDistance(450)).toBe('450m')
      expect(formatDistance(999)).toBe('999m')
      expect(formatDistance(1000)).toBe('1km')
      expect(formatDistance(1200)).toBe('1.2km')
      expect(formatDistance(1250)).toBe('1.25km')
      expect(formatDistance(1050)).toBe('1.05km')
      expect(formatDistance(2000)).toBe('2km')
      expect(formatDistance(5000)).toBe('5km')
      expect(formatDistance(-100)).toBe('0m')
      expect(formatDistance(Number.NaN)).toBe('0m')
    })
  })

  describe('cardinal', () => {
    it('maps 0–359° to 8 cardinal directions rounded to 45° sectors and handles negative and >=360 angles', () => {
      expect(cardinal(0)).toBe('N')
      expect(cardinal(22)).toBe('N')
      expect(cardinal(22.5)).toBe('NE')
      expect(cardinal(40)).toBe('NE')
      expect(cardinal(45)).toBe('NE')
      expect(cardinal(90)).toBe('E')
      expect(cardinal(110)).toBe('E')
      expect(cardinal(135)).toBe('SE')
      expect(cardinal(170)).toBe('S')
      expect(cardinal(180)).toBe('S')
      expect(cardinal(220)).toBe('SW')
      expect(cardinal(225)).toBe('SW')
      expect(cardinal(270)).toBe('W')
      expect(cardinal(315)).toBe('NW')
      expect(cardinal(337.5)).toBe('N')
      expect(cardinal(359)).toBe('N')
      // >= 360 and negative wrap-around
      expect(cardinal(360)).toBe('N')
      expect(cardinal(405)).toBe('NE')
      expect(cardinal(720)).toBe('N')
      expect(cardinal(-45)).toBe('NW')
      expect(cardinal(-90)).toBe('W')
      expect(cardinal(-180)).toBe('S')
      expect(cardinal(-360)).toBe('N')
      expect(cardinal(-405)).toBe('NW')
    })
  })

  describe('mapPoint', () => {
    it('projects (distanceM, headingDeg) onto 400x300 viewBox centered at (200, 150) with K=130/1500 rounded to 1 decimal', () => {
      expect(mapPoint(0, 0)).toEqual({ x: 200, y: 150 })
      expect(mapPoint(1500, 0)).toEqual({ x: 200, y: 20 })
      expect(mapPoint(1500, 90)).toEqual({ x: 330, y: 150 })
      expect(mapPoint(1500, 180)).toEqual({ x: 200, y: 280 })
      expect(mapPoint(1500, 270)).toEqual({ x: 70, y: 150 })

      // 450m @ 315°: D*K = 39, sin(315) = -0.70710678, cos(315) = 0.70710678 -> (172.4, 122.4)
      expect(mapPoint(450, 315)).toEqual({ x: 172.4, y: 122.4 })
      // 650m @ 40°: D*K = 56.3333..., x = 200 + 36.210 = 236.2, y = 150 - 43.154 = 106.8
      expect(mapPoint(650, 40)).toEqual({ x: 236.2, y: 106.8 })
    })
  })

  describe('buildZones', () => {
    it('always starts with HOMEPOINT (href "/", D 0), includes visible level-1 zones, and respects featureFlags', () => {
      const zonesStoreOff = buildZones(SAMPLE_NAVIGATION, {
        store: false,
        accounts: false,
        onlinePayment: false,
      })

      expect(zonesStoreOff[0]).toEqual({
        zoneCode: 'HOMEPOINT',
        label: 'HOMEPOINT',
        href: '/',
        distanceM: 0,
        headingDeg: 0,
        cardinal: 'N',
        mapLabelSide: 'right',
        point: { x: 200, y: 150 },
        isHome: true,
      })

      expect(zonesStoreOff.map((z) => z.zoneCode)).toEqual([
        'HOMEPOINT',
        'TRAINING ZONE',
        'MISSION FIELD',
        'PILOT NETWORK',
        'ORIGIN POINT',
        'CONTROL TOWER',
      ])

      const training = zonesStoreOff.find((z) => z.zoneCode === 'TRAINING ZONE')
      expect(training).toMatchObject({
        label: 'Khóa học',
        href: '/courses/',
        distanceM: 450,
        headingDeg: 315,
        cardinal: 'NW',
        mapLabelSide: 'right',
        point: { x: 172.4, y: 122.4 },
        isHome: false,
      })

      // Hidden item & empty zoneCode excluded; Store excluded while store=false
      expect(zonesStoreOff.some((z) => z.zoneCode === 'EQUIPMENT HANGAR')).toBe(false)
      expect(zonesStoreOff.some((z) => z.zoneCode === 'HIDDEN SECTOR')).toBe(false)

      // Enabling store feature flag includes EQUIPMENT HANGAR
      const zonesStoreOn = buildZones(SAMPLE_NAVIGATION, {
        store: true,
        accounts: false,
        onlinePayment: false,
      })
      expect(zonesStoreOn.map((z) => z.zoneCode)).toContain('EQUIPMENT HANGAR')
    })

    it('uses custom bayWorld.homeLabel and filters out items targeting unpublished pages/content', () => {
      const zones = buildZones(
        {
          bayWorld: { enabled: true, homeLabel: 'BASE CAMP' },
          header: [
            {
              label: 'Trang nháp',
              linkType: 'page',
              visible: true,
              pageTarget: { id: 1, slug: 'nhap', status: 'draft' },
              zoneCode: 'DRAFT ZONE',
              distanceM: 300,
              headingDeg: 90,
            },
            {
              label: 'Trang đã xuất bản',
              linkType: 'page',
              visible: true,
              pageTarget: { id: 2, slug: 'gioi-thieu', status: 'published' },
              zoneCode: 'ORIGIN POINT',
              distanceM: 250,
              headingDeg: 170,
            },
          ],
        },
        { store: false, accounts: false, onlinePayment: false },
      )

      expect(zones[0]?.zoneCode).toBe('BASE CAMP')
      expect(zones.map((z) => z.zoneCode)).toEqual(['BASE CAMP', 'ORIGIN POINT'])
      expect(zones[1]?.href).toBe('/p/gioi-thieu/')
    })
  })

  describe('zoneForPath', () => {
    it('matches longest path prefix, exact "/" for HOMEPOINT, and returns null when unmatched', () => {
      const zones = buildZones(SAMPLE_NAVIGATION, {
        store: false,
        accounts: false,
        onlinePayment: false,
      })

      expect(zoneForPath('/', zones)?.zoneCode).toBe('HOMEPOINT')
      expect(zoneForPath('/?utm_source=test', zones)?.zoneCode).toBe('HOMEPOINT')
      expect(zoneForPath('/courses/', zones)?.zoneCode).toBe('TRAINING ZONE')
      expect(zoneForPath('/courses', zones)?.zoneCode).toBe('TRAINING ZONE')
      expect(zoneForPath('/courses/fpv-co-ban/', zones)?.zoneCode).toBe('TRAINING ZONE')
      expect(zoneForPath('/courses/fpv-co-ban', zones)?.zoneCode).toBe('TRAINING ZONE')
      expect(zoneForPath('/contact/', zones)?.zoneCode).toBe('CONTROL TOWER')
      expect(zoneForPath('/contact/?type=complaint', zones)?.zoneCode).toBe('CONTROL TOWER')

      // Non-matching paths MUST NOT fall back to HOMEPOINT
      expect(zoneForPath('/search/', zones)).toBeNull()
      expect(zoneForPath('/courses-other/', zones)).toBeNull()
      expect(zoneForPath('/privacy-policy/', zones)).toBeNull()
      expect(zoneForPath('', zones)).toBeNull()
    })

    it('prefers the longest matching path prefix when nested zones exist', () => {
      const nestedZones = buildZones(
        {
          header: [
            {
              label: 'Khóa học',
              linkType: 'url',
              url: '/courses/',
              visible: true,
              zoneCode: 'TRAINING ZONE',
              distanceM: 450,
              headingDeg: 315,
            },
            {
              label: 'FPV chuyên sâu',
              linkType: 'url',
              url: '/courses/fpv/',
              visible: true,
              zoneCode: 'FPV ARENA',
              distanceM: 600,
              headingDeg: 330,
            },
          ],
        },
        { store: false, accounts: false, onlinePayment: false },
      )

      expect(zoneForPath('/courses/fpv/pro/', nestedZones)?.zoneCode).toBe('FPV ARENA')
      expect(zoneForPath('/courses/flycam/', nestedZones)?.zoneCode).toBe('TRAINING ZONE')
    })
  })

  describe('buildZoneAriaLabel', () => {
    it('produces Vietnamese aria-label describing distance from Homepoint and zone name', () => {
      const zones = buildZones(SAMPLE_NAVIGATION, {
        store: false,
        accounts: false,
        onlinePayment: false,
      })
      const training = zoneForPath('/courses/', zones)!
      const home = zoneForPath('/', zones)!
      const contact = zoneForPath('/contact/', zones)!

      expect(buildZoneAriaLabel(training)).toBe(
        'Khoảng cách từ Homepoint: 450 mét, khu vực Training Zone',
      )
      expect(buildZoneAriaLabel(home)).toBe('Khoảng cách từ Homepoint: 0 mét, khu vực Homepoint')
      expect(buildZoneAriaLabel(contact)).toBe(
        'Khoảng cách từ Homepoint: 1200 mét, khu vực Control Tower',
      )
    })
  })
})

describe('NAV-01 — Navigation global schema, validation & layout-props wiring', () => {
  it('defines bayWorld global group and level-1-only collapsible "Khu vực BAY World" fields', () => {
    const bayWorldGroup = findFieldByName(Navigation.fields, 'bayWorld')
    expect(bayWorldGroup?.type).toBe('group')
    if (bayWorldGroup?.type === 'group') {
      expect(bayWorldGroup.label).toBe('BAY World')
      const enabledField = findFieldByName(bayWorldGroup.fields, 'enabled')
      const homeLabelField = findFieldByName(bayWorldGroup.fields, 'homeLabel')
      expect(enabledField?.type).toBe('checkbox')
      if (enabledField?.type === 'checkbox') {
        expect(enabledField.defaultValue).toBe(false)
        expect(enabledField.admin?.description).toBe('Bật lớp điều hướng BAY World trên web')
      }
      expect(homeLabelField?.type).toBe('text')
      expect(
        homeLabelField && 'defaultValue' in homeLabelField ? homeLabelField.defaultValue : null,
      ).toBe('HOMEPOINT')
    }

    const headerArray = findFieldByName(Navigation.fields, 'header')
    expect(headerArray?.type).toBe('array')
    if (headerArray?.type === 'array') {
      const collapsible = headerArray.fields.find(
        (f) => f.type === 'collapsible' && f.label === 'Khu vực BAY World',
      )
      expect(collapsible).toBeDefined()
      const zoneCode = findFieldByName(headerArray.fields, 'zoneCode')
      const distanceM = findFieldByName(headerArray.fields, 'distanceM')
      const headingDeg = findFieldByName(headerArray.fields, 'headingDeg')
      const mapLabelSide = findFieldByName(headerArray.fields, 'mapLabelSide')

      expect(zoneCode?.type).toBe('text')
      expect(zoneCode && 'maxLength' in zoneCode ? zoneCode.maxLength : null).toBe(24)
      expect(distanceM?.type).toBe('number')
      expect(distanceM && 'min' in distanceM ? distanceM.min : null).toBe(50)
      expect(distanceM && 'max' in distanceM ? distanceM.max : null).toBe(5000)
      expect(headingDeg?.type).toBe('number')
      expect(headingDeg && 'min' in headingDeg ? headingDeg.min : null).toBe(0)
      expect(headingDeg && 'max' in headingDeg ? headingDeg.max : null).toBe(359)
      expect(mapLabelSide?.type).toBe('select')
      expect(
        mapLabelSide && 'defaultValue' in mapLabelSide ? mapLabelSide.defaultValue : null,
      ).toBe('right')

      // Children (level 2) MUST NOT have zone fields
      const childrenField = findFieldByName(headerArray.fields, 'children')
      expect(childrenField?.type).toBe('array')
      if (childrenField?.type === 'array') {
        expect(findFieldByName(childrenField.fields, 'zoneCode')).toBeUndefined()
      }
    }

    // Footer items MUST NOT have zone fields
    const footerArray = findFieldByName(Navigation.fields, 'footer')
    expect(footerArray?.type).toBe('array')
    if (footerArray?.type === 'array') {
      const footerItems = findFieldByName(footerArray.fields, 'items')
      expect(footerItems?.type).toBe('array')
      if (footerItems?.type === 'array') {
        expect(findFieldByName(footerItems.fields, 'zoneCode')).toBeUndefined()
      }
    }
  })

  it('auto-uppercases zoneCode, allows headingDeg=0 and empty zoneCode, and rejects missing distance/heading, out-of-range, >24 chars, or duplicate zoneCode', async () => {
    // Valid: auto-uppercases lowercase zoneCode and allows headingDeg = 0 and empty zoneCode item
    const valid = await runBeforeValidate({
      bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
      header: [
        {
          label: 'Khóa học',
          linkType: 'url',
          url: '/courses/',
          visible: true,
          zoneCode: '  training zone  ',
          distanceM: 450,
          headingDeg: 0,
          mapLabelSide: 'right',
        },
        {
          label: 'Trang phụ',
          linkType: 'url',
          url: '/extra/',
          visible: true,
          zoneCode: '   ',
        },
      ],
      footer: [],
    })

    const validHeader = valid.header as Array<Record<string, unknown>>
    expect(validHeader[0]?.zoneCode).toBe('TRAINING ZONE')
    expect(validHeader[0]?.headingDeg).toBe(0)
    expect(validHeader[1]?.zoneCode).toBeNull()

    // Invalid: zoneCode set without distanceM
    await expect(
      runBeforeValidate({
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
            zoneCode: 'TRAINING ZONE',
            headingDeg: 315,
          },
        ],
      }),
    ).rejects.toThrow()

    // Invalid: zoneCode set without headingDeg
    await expect(
      runBeforeValidate({
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
            zoneCode: 'TRAINING ZONE',
            distanceM: 450,
          },
        ],
      }),
    ).rejects.toThrow()

    // Invalid: distanceM out of range (<50 or >5000)
    await expect(
      runBeforeValidate({
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
            zoneCode: 'TRAINING ZONE',
            distanceM: 25,
            headingDeg: 315,
          },
        ],
      }),
    ).rejects.toThrow()

    await expect(
      runBeforeValidate({
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
            zoneCode: 'TRAINING ZONE',
            distanceM: 5500,
            headingDeg: 315,
          },
        ],
      }),
    ).rejects.toThrow()

    // Invalid: headingDeg out of range (<0 or >359)
    await expect(
      runBeforeValidate({
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
            zoneCode: 'TRAINING ZONE',
            distanceM: 450,
            headingDeg: 360,
          },
        ],
      }),
    ).rejects.toThrow()

    // Invalid: zoneCode > 24 characters
    await expect(
      runBeforeValidate({
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
            zoneCode: 'THIS ZONE CODE IS WAY TOO LONG',
            distanceM: 450,
            headingDeg: 315,
          },
        ],
      }),
    ).rejects.toThrow()

    // Invalid: duplicate zoneCode (case-insensitive)
    await expect(
      runBeforeValidate({
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
            zoneCode: 'training zone',
            distanceM: 450,
            headingDeg: 315,
          },
          {
            label: 'Dự án',
            linkType: 'url',
            url: '/projects/',
            visible: true,
            zoneCode: 'TRAINING ZONE',
            distanceM: 650,
            headingDeg: 40,
          },
        ],
      }),
    ).rejects.toThrow()
  })

  it('populates default BAY World seed presets ONLY when empty and never overwrites admin values', () => {
    const existingHeader = [
      {
        label: 'Khóa học',
        linkType: 'url',
        url: '/courses/',
        visible: true,
        // Admin customized this zone -> MUST NOT be overwritten
        zoneCode: 'CUSTOM ACADEMY',
        distanceM: 500,
        headingDeg: 300,
        mapLabelSide: 'left' as const,
      },
      {
        label: 'Dự án thực tế',
        linkType: 'url',
        url: '/projects/',
        visible: true,
        zoneCode: null,
      },
      {
        label: 'Cộng đồng',
        linkType: 'url',
        url: '/blog/',
        visible: true,
      },
      {
        label: 'Giới thiệu',
        linkType: 'url',
        url: '/about/',
        visible: true,
      },
      {
        label: 'Liên hệ',
        linkType: 'url',
        url: '/contact/',
        visible: true,
      },
      {
        label: 'BAY Store',
        linkType: 'url',
        url: '/store/',
        visible: true,
        featureFlag: 'store',
      },
    ]

    const { header, changed } = applyDefaultBayWorldZones(existingHeader)
    expect(changed).toBe(true)

    // Admin's custom item is preserved untouched
    expect(header[0]).toMatchObject({
      zoneCode: 'CUSTOM ACADEMY',
      distanceM: 500,
      headingDeg: 300,
      mapLabelSide: 'left',
    })

    // Empty matching items receive exact NAV-01 default presets
    expect(header[1]).toMatchObject({
      zoneCode: 'MISSION FIELD',
      distanceM: 650,
      headingDeg: 40,
      mapLabelSide: 'right',
    })
    expect(header[2]).toMatchObject({
      zoneCode: 'PILOT NETWORK',
      distanceM: 800,
      headingDeg: 110,
    })
    expect(header[3]).toMatchObject({
      zoneCode: 'ORIGIN POINT',
      distanceM: 250,
      headingDeg: 170,
    })
    expect(header[4]).toMatchObject({
      zoneCode: 'CONTROL TOWER',
      distanceM: 1200,
      headingDeg: 220,
    })
    expect(header[5]).toMatchObject({
      zoneCode: 'EQUIPMENT HANGAR',
      distanceM: 1000,
      headingDeg: 270,
    })

    // Running a second time is strictly idempotent (changed = false)
    const secondPass = applyDefaultBayWorldZones(header)
    expect(secondPass.changed).toBe(false)
  })

  it('passes bayWorld and zones into SiteLayoutProps and SiteHeaderProps', () => {
    const bayWorld: BayWorldConfig = { enabled: true, homeLabel: 'HOMEPOINT' }
    const zones = buildZones(SAMPLE_NAVIGATION, {
      store: false,
      accounts: false,
      onlinePayment: false,
    })

    const layoutProps = buildSiteLayoutProps({
      navigation: { header: [], footer: [] },
      settings: { siteName: 'BAY Academy', contact: {}, trustStats: [] },
      bayWorld,
      zones,
    })

    expect(layoutProps.bayWorld).toEqual(bayWorld)
    expect(layoutProps.zones).toEqual(zones)
    expect(layoutProps.header.bayWorld).toEqual(bayWorld)
    expect(layoutProps.header.zones).toEqual(zones)
  })

  it('resolves navigation + bayWorld + zones from a single navigation doc without extra queries', () => {
    const resultStoreOff = resolveNavigationGlobalWithBayWorld(SAMPLE_NAVIGATION, {
      store: false,
      accounts: false,
      onlinePayment: false,
    })
    expect(resultStoreOff.bayWorld).toEqual({ enabled: true, homeLabel: 'HOMEPOINT' })
    expect(resultStoreOff.zones.map((z) => z.zoneCode)).toEqual([
      'HOMEPOINT',
      'TRAINING ZONE',
      'MISSION FIELD',
      'PILOT NETWORK',
      'ORIGIN POINT',
      'CONTROL TOWER',
    ])
    expect(resultStoreOff.navigation.header.map((i) => i.label)).not.toContain('BAY Store')

    const resultStoreOn = resolveNavigationGlobalWithBayWorld(SAMPLE_NAVIGATION, {
      store: true,
      accounts: false,
      onlinePayment: false,
    })
    expect(resultStoreOn.zones.map((z) => z.zoneCode)).toContain('EQUIPMENT HANGAR')
  })

  it('round-trips bayWorld & level-1 zone fields in Navigation Editor tree and validates duplicates/missing numbers', () => {
    const tree = navigationGlobalToEditorTree(SAMPLE_NAVIGATION)
    expect(tree.bayWorld).toEqual({ enabled: true, homeLabel: 'HOMEPOINT' })
    expect(tree.header[0]).toMatchObject({
      zoneCode: 'TRAINING ZONE',
      distanceM: 450,
      headingDeg: 315,
      mapLabelSide: 'right',
    })

    const payload = editorTreeToNavigationPayload(tree)
    expect(payload.bayWorld).toEqual({ enabled: true, homeLabel: 'HOMEPOINT' })
    expect(payload.header[0]).toMatchObject({
      zoneCode: 'TRAINING ZONE',
      distanceM: 450,
      headingDeg: 315,
      mapLabelSide: 'right',
    })

    // Detect change when bayWorld.enabled or zoneCode changes
    const modified = structuredClone(tree)
    modified.bayWorld!.enabled = false
    modified.header[0]!.distanceM = 500
    expect(countNavigationTreeChanges(tree, modified)).toBe(2)

    // Schema rejects duplicate zoneCode in editor tree
    const dupTree = structuredClone(tree)
    dupTree.header[1]!.zoneCode = 'training zone'
    expect(navigationEditorTreeSchema.safeParse(dupTree).success).toBe(false)

    // Schema rejects zoneCode without distanceM
    const missingDist = structuredClone(tree)
    missingDist.header[0]!.distanceM = null
    expect(navigationEditorTreeSchema.safeParse(missingDist).success).toBe(false)
  })
})
