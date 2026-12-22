import { describe, expect, it } from 'vitest'

import {
  BAY_WORLD_RANGE_RINGS,
  generateBayWorldContours,
  mapPoint,
  shouldShowBayWorldMinimap,
  shouldTriggerMapShortcut,
  zoneButtonPositionPercent,
} from '@/lib/bay-world'

describe('NAV-02 — Pure BAY World map geometry, contours, minimap routes & shortcut rules', () => {
  describe('generateBayWorldContours', () => {
    it('is strictly deterministic (same input always yields identical SVG paths) with valid closed paths', () => {
      const run1 = generateBayWorldContours()
      const run2 = generateBayWorldContours()

      expect(run1).toEqual(run2)
      expect(run1.length).toBeGreaterThanOrEqual(5)

      for (const contour of run1) {
        expect(contour.id).toBeTruthy()
        expect(contour.d.startsWith('M ')).toBe(true)
        expect(contour.d.endsWith(' Z')).toBe(true)
        expect(contour.d).not.toContain('NaN')
        expect(contour.d).not.toContain('Infinity')
      }

      // Deterministic for explicit custom parameters too
      const custom1 = generateBayWorldContours({ segments: 24 })
      const custom2 = generateBayWorldContours({ segments: 24 })
      expect(custom1).toEqual(custom2)
      expect(custom1).not.toEqual(run1)
    })
  })

  describe('BAY_WORLD_RANGE_RINGS', () => {
    it('defines 3 concentric range rings at 500m, 1km, and 1.5km around Homepoint', () => {
      expect(BAY_WORLD_RANGE_RINGS.map((r) => r.distanceM)).toEqual([500, 1000, 1500])
      expect(BAY_WORLD_RANGE_RINGS.map((r) => r.label)).toEqual(['500m', '1km', '1.5km'])
      expect(BAY_WORLD_RANGE_RINGS[0]?.radius).toBe(43.3)
      expect(BAY_WORLD_RANGE_RINGS[1]?.radius).toBe(86.7)
      expect(BAY_WORLD_RANGE_RINGS[2]?.radius).toBe(130)
    })
  })

  describe('zoneButtonPositionPercent', () => {
    it('converts viewBox (400x300) coordinates to exact CSS percentages (x/4, y/3)', () => {
      expect(zoneButtonPositionPercent({ x: 200, y: 150 })).toEqual({
        leftPct: 50,
        topPct: 50,
      })
      expect(zoneButtonPositionPercent({ x: 0, y: 0 })).toEqual({
        leftPct: 0,
        topPct: 0,
      })
      expect(zoneButtonPositionPercent({ x: 400, y: 300 })).toEqual({
        leftPct: 100,
        topPct: 100,
      })

      // TRAINING ZONE: 450m @ 315° -> (172.4, 122.4) -> (43.1%, 40.8%)
      const trainingPt = mapPoint(450, 315)
      expect(zoneButtonPositionPercent(trainingPt)).toEqual({
        leftPct: 43.1,
        topPct: 40.8,
      })

      // MISSION FIELD: 650m @ 40° -> (236.2, 106.8) -> (59.05%, 35.6%)
      const missionPt = mapPoint(650, 40)
      expect(zoneButtonPositionPercent(missionPt)).toEqual({
        leftPct: 59.05,
        topPct: 35.6,
      })
    })
  })

  describe('shouldShowBayWorldMinimap', () => {
    it('hides minimap on /login, /register, /account, and course detail/registration routes, and shows on public browsing routes', () => {
      expect(shouldShowBayWorldMinimap('/')).toBe(true)
      expect(shouldShowBayWorldMinimap('/courses/')).toBe(true)
      expect(shouldShowBayWorldMinimap('/courses')).toBe(true)
      expect(shouldShowBayWorldMinimap('/projects/')).toBe(true)
      expect(shouldShowBayWorldMinimap('/projects/du-an-fpv/')).toBe(true)
      expect(shouldShowBayWorldMinimap('/community/')).toBe(true)
      expect(shouldShowBayWorldMinimap('/blog/')).toBe(true)
      expect(shouldShowBayWorldMinimap('/about/')).toBe(true)
      expect(shouldShowBayWorldMinimap('/contact/')).toBe(true)

      // Hidden routes
      expect(shouldShowBayWorldMinimap('/login')).toBe(false)
      expect(shouldShowBayWorldMinimap('/login/')).toBe(false)
      expect(shouldShowBayWorldMinimap('/register')).toBe(false)
      expect(shouldShowBayWorldMinimap('/register/')).toBe(false)
      expect(shouldShowBayWorldMinimap('/account')).toBe(false)
      expect(shouldShowBayWorldMinimap('/account/')).toBe(false)
      expect(shouldShowBayWorldMinimap('/account/settings/')).toBe(false)
      expect(shouldShowBayWorldMinimap('/courses/chung-chi-uav-hang-a/')).toBe(false)
      expect(shouldShowBayWorldMinimap('/courses/fpv-ready-to-fly')).toBe(false)
      expect(shouldShowBayWorldMinimap('/dang-ky/')).toBe(false)
    })
  })

  describe('shouldTriggerMapShortcut', () => {
    it('triggers on bare M/m outside editable fields and ignores modifier combos or text inputs', () => {
      const makeTarget = (tagName: string, contentEditable = false) =>
        ({
          tagName,
          isContentEditable: contentEditable,
          getAttribute: (name: string) =>
            name === 'contenteditable' && contentEditable ? 'true' : null,
          closest: (selector: string) =>
            contentEditable && selector.includes('contenteditable') ? {} : null,
        }) as unknown as EventTarget

      expect(
        shouldTriggerMapShortcut({
          key: 'm',
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          repeat: false,
          target: makeTarget('BODY'),
        }),
      ).toBe(true)

      expect(
        shouldTriggerMapShortcut({
          key: 'M',
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          repeat: false,
          target: makeTarget('BUTTON'),
        }),
      ).toBe(true)

      // Modifier keys blocked
      expect(
        shouldTriggerMapShortcut({
          key: 'm',
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          repeat: false,
          target: makeTarget('BODY'),
        }),
      ).toBe(false)
      expect(
        shouldTriggerMapShortcut({
          key: 'm',
          ctrlKey: false,
          metaKey: true,
          altKey: false,
          repeat: false,
          target: makeTarget('BODY'),
        }),
      ).toBe(false)
      expect(
        shouldTriggerMapShortcut({
          key: 'm',
          ctrlKey: false,
          metaKey: false,
          altKey: true,
          repeat: false,
          target: makeTarget('BODY'),
        }),
      ).toBe(false)

      // Key repeat & other keys blocked
      expect(
        shouldTriggerMapShortcut({
          key: 'm',
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          repeat: true,
          target: makeTarget('BODY'),
        }),
      ).toBe(false)
      expect(
        shouldTriggerMapShortcut({
          key: 'k',
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          repeat: false,
          target: makeTarget('BODY'),
        }),
      ).toBe(false)

      // Editable elements blocked
      for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) {
        expect(
          shouldTriggerMapShortcut({
            key: 'm',
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            repeat: false,
            target: makeTarget(tag),
          }),
        ).toBe(false)
      }
      expect(
        shouldTriggerMapShortcut({
          key: 'm',
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          repeat: false,
          target: makeTarget('DIV', true),
        }),
      ).toBe(false)
    })
  })
})
