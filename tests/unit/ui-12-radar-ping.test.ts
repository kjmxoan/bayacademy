import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { HERO_SECONDARY_CTA_OPTIONS, Slots } from '@/collections/Slots'
import {
  getStudentLoginPageSubtitle,
  STUDENT_LOGIN_SUBTITLE_EMAIL_ONLY,
  STUDENT_LOGIN_SUBTITLE_WITH_GOOGLE,
} from '@/domain/student/shared'
import {
  BAY_WORLD_MAP_VIEWBOX,
  BAY_WORLD_MINIMAP_PING_CYCLE_S,
  BAY_WORLD_PING_CYCLE_S,
  BAY_WORLD_PING_EXPAND_S,
  BAY_WORLD_PING_MAX_RADIUS,
  computeRadarPingDelaySec,
  formatRadarPingDelay,
  mapPoint,
} from '@/lib/bay-world'
import {
  HERO_SECONDARY_CTA_DESCRIPTION,
  HERO_SECONDARY_CTA_SELECT_OPTIONS,
} from '@/lib/homepage-editor-shared'
import {
  GOOGLE_JWKS_URL,
  GOOGLE_TOKEN_URL,
  resolveGoogleJwksUrl,
  resolveGoogleTokenEndpoint,
} from '@/lib/student-google-oauth'

describe('UI-12 — Radar ping delay math, OAuth mock endpoint gating, login subtitle & hero CTA option label', () => {
  describe('computeRadarPingDelaySec & formatRadarPingDelay', () => {
    it('exports expected radar timing and radius constants', () => {
      expect(BAY_WORLD_PING_EXPAND_S).toBe(2.4)
      expect(BAY_WORLD_PING_CYCLE_S).toBe(3.5)
      expect(BAY_WORLD_PING_MAX_RADIUS).toBe(130)
      expect(BAY_WORLD_MINIMAP_PING_CYCLE_S).toBe(8)
    })

    it('returns 0s at Homepoint center, 1.2s halfway (750m), 2.4s at 1.5km edge, and clamps beyond 1.5km to 2.4s', () => {
      // Center (200, 150) -> 0s
      expect(
        computeRadarPingDelaySec({
          x: BAY_WORLD_MAP_VIEWBOX.homeX,
          y: BAY_WORLD_MAP_VIEWBOX.homeY,
        }),
      ).toBe(0)
      expect(formatRadarPingDelay(mapPoint(0, 0))).toBe('0s')

      // Halfway to 1.5km ring (radius = 65 -> 750m) -> 1.2s
      expect(computeRadarPingDelaySec({ x: 265, y: 150 })).toBe(1.2)
      expect(computeRadarPingDelaySec({ x: 200, y: 85 })).toBe(1.2)
      expect(formatRadarPingDelay(mapPoint(750, 90))).toBe('1.2s')

      // Typical intermediate zones
      expect(computeRadarPingDelaySec(mapPoint(500, 0))).toBeCloseTo(0.8, 2)
      expect(computeRadarPingDelaySec(mapPoint(1000, 180))).toBeCloseTo(1.6, 2)

      // Exact 1.5km edge (radius = 130) -> 2.4s
      expect(computeRadarPingDelaySec({ x: 330, y: 150 })).toBe(2.4)
      expect(computeRadarPingDelaySec({ x: 200, y: 20 })).toBe(2.4)
      expect(formatRadarPingDelay(mapPoint(1500, 270))).toBe('2.4s')

      // Further than 1.5km -> clamped strictly to 2.4s
      expect(computeRadarPingDelaySec({ x: 380, y: 150 })).toBe(2.4)
      expect(computeRadarPingDelaySec({ x: 0, y: 0 })).toBe(2.4)
      expect(computeRadarPingDelaySec(mapPoint(2200, 45))).toBe(2.4)
      expect(formatRadarPingDelay(mapPoint(3000, 135))).toBe('2.4s')

      // Non-finite coordinates safely return 0
      expect(computeRadarPingDelaySec({ x: Number.NaN, y: 150 })).toBe(0)
      expect(computeRadarPingDelaySec({ x: 200, y: Number.POSITIVE_INFINITY })).toBe(0)
    })
  })

  describe('OAuth endpoint override gating (NODE_ENV=test or E2E_GOOGLE_OAUTH_MOCK=1)', () => {
    const localToken = 'http://127.0.0.1:41234/token'
    const localJwks = 'http://localhost:41234/jwks'

    it('uses loopback override ONLY when NODE_ENV === "test" or E2E_GOOGLE_OAUTH_MOCK === "1"', () => {
      // Allowed under NODE_ENV=test regardless of SITE_ENV
      expect(
        resolveGoogleTokenEndpoint({
          NODE_ENV: 'test',
          SITE_ENV: 'production',
          GOOGLE_OAUTH_TOKEN_URL_OVERRIDE: localToken,
        }),
      ).toBe(localToken)
      expect(
        resolveGoogleJwksUrl({
          NODE_ENV: 'test',
          SITE_ENV: 'production',
          GOOGLE_OAUTH_JWKS_URL_OVERRIDE: localJwks,
        }),
      ).toBe(localJwks)

      // Allowed under E2E_GOOGLE_OAUTH_MOCK=1 even when NODE_ENV=production and SITE_ENV=production
      expect(
        resolveGoogleTokenEndpoint({
          NODE_ENV: 'production',
          SITE_ENV: 'production',
          E2E_GOOGLE_OAUTH_MOCK: '1',
          GOOGLE_OAUTH_TOKEN_URL_OVERRIDE: localToken,
        }),
      ).toBe(localToken)
      expect(
        resolveGoogleJwksUrl({
          NODE_ENV: 'production',
          SITE_ENV: 'production',
          E2E_GOOGLE_OAUTH_MOCK: '1',
          GOOGLE_OAUTH_JWKS_URL_OVERRIDE: localJwks,
        }),
      ).toBe(localJwks)
    })

    it('ALWAYS returns official Google endpoints when neither NODE_ENV=test nor E2E_GOOGLE_OAUTH_MOCK=1 (regardless of SITE_ENV)', () => {
      const disallowedEnvs: Array<Record<string, string | undefined>> = [
        {
          NODE_ENV: 'development',
          SITE_ENV: 'local',
          GOOGLE_OAUTH_TOKEN_URL_OVERRIDE: localToken,
          GOOGLE_OAUTH_JWKS_URL_OVERRIDE: localJwks,
        },
        {
          NODE_ENV: 'production',
          SITE_ENV: 'staging',
          GOOGLE_OAUTH_TOKEN_URL_OVERRIDE: localToken,
          GOOGLE_OAUTH_JWKS_URL_OVERRIDE: localJwks,
        },
        {
          NODE_ENV: 'production',
          SITE_ENV: undefined,
          E2E_GOOGLE_OAUTH_MOCK: '0',
          GOOGLE_OAUTH_TOKEN_URL_OVERRIDE: localToken,
          GOOGLE_OAUTH_JWKS_URL_OVERRIDE: localJwks,
        },
        {
          NODE_ENV: 'development',
          SITE_ENV: 'local',
          E2E_GOOGLE_OAUTH_MOCK: 'true',
          GOOGLE_OAUTH_TOKEN_URL_OVERRIDE: localToken,
          GOOGLE_OAUTH_JWKS_URL_OVERRIDE: localJwks,
        },
      ]

      for (const env of disallowedEnvs) {
        expect(resolveGoogleTokenEndpoint(env)).toBe(GOOGLE_TOKEN_URL)
        expect(resolveGoogleJwksUrl(env)).toBe(GOOGLE_JWKS_URL)
      }
    })

    it('rejects non-loopback override URLs even when NODE_ENV=test or E2E_GOOGLE_OAUTH_MOCK=1', () => {
      const evilEnv = {
        NODE_ENV: 'test',
        E2E_GOOGLE_OAUTH_MOCK: '1',
        GOOGLE_OAUTH_TOKEN_URL_OVERRIDE: 'https://evil.example/token',
        GOOGLE_OAUTH_JWKS_URL_OVERRIDE: 'https://evil.example/jwks',
      }
      expect(resolveGoogleTokenEndpoint(evilEnv)).toBe(GOOGLE_TOKEN_URL)
      expect(resolveGoogleJwksUrl(evilEnv)).toBe(GOOGLE_JWKS_URL)
    })
  })

  describe('Small UI fixes: login subtitle & hero secondary CTA auto option label', () => {
    it('switches /login/ subtitle based on whether Google sign-in is available', () => {
      expect(getStudentLoginPageSubtitle(true)).toBe(
        'Đăng nhập để truy cập trang Tài khoản của tôi.',
      )
      expect(getStudentLoginPageSubtitle(false)).toBe(
        'Đăng nhập bằng email và mật khẩu để truy cập trang Tài khoản của tôi.',
      )
      expect(STUDENT_LOGIN_SUBTITLE_WITH_GOOGLE).toBe(
        'Đăng nhập để truy cập trang Tài khoản của tôi.',
      )
      expect(STUDENT_LOGIN_SUBTITLE_EMAIL_ONLY).toBe(
        'Đăng nhập bằng email và mật khẩu để truy cập trang Tài khoản của tôi.',
      )
    })

    it('uses concise "Tự động (khuyên dùng)" option label and moves full explanation into description', () => {
      expect(HERO_SECONDARY_CTA_SELECT_OPTIONS[0]).toEqual({
        value: 'auto',
        label: 'Tự động (khuyên dùng)',
      })
      expect(HERO_SECONDARY_CTA_OPTIONS[0]).toEqual({
        value: 'auto',
        label: 'Tự động (khuyên dùng)',
      })
      expect(HERO_SECONDARY_CTA_DESCRIPTION).toContain('BAY World')
      expect(HERO_SECONDARY_CTA_DESCRIPTION).toContain('showreel')

      const slotField = Slots.fields.find((f) => 'name' in f && f.name === 'heroSecondaryCta')
      expect(slotField).toBeDefined()
      if (slotField && slotField.type === 'select') {
        expect(String(slotField.admin?.description ?? '')).toContain('BAY World')
        expect(String(slotField.admin?.description ?? '')).toContain('showreel')
      }
    })
  })

  describe('CSS radar ping keyframes, pause state & reduced-motion rules', () => {
    it('defines radar ping (3.5s, 0.55->0, non-scaling-stroke), diamond ping (3.5s, --ping-delay), radial dash flow (1.2s), minimap ping (8s, 0.35->0), paused state, and reduced-motion override', () => {
      const css = fs.readFileSync(
        path.resolve(import.meta.dirname, '../../src/app/(site)/styles.css'),
        'utf8',
      )

      expect(css).toContain('@keyframes bay-world-radar-ping')
      expect(css).toContain('vector-effect: non-scaling-stroke;')
      expect(css).toContain('opacity: 0.55;')
      expect(css).toContain('68.57%')
      expect(css).toContain('3.5s')
      expect(css).toContain('@keyframes bay-world-diamond-ping')
      expect(css).toContain('var(--ping-delay')
      expect(css).toContain('@keyframes bay-world-radial-flow')
      expect(css).toContain('stroke-dashoffset')
      expect(css).toContain('1.2s')
      expect(css).toContain('@keyframes bay-world-minimap-ping')
      expect(css).toContain('opacity: 0.35;')
      expect(css).toContain('8s')
      expect(css).toContain('animation-play-state: paused;')

      const reducedIdx = css.indexOf('@media (prefers-reduced-motion: reduce)')
      expect(reducedIdx).toBeGreaterThan(-1)
      const reducedCss = css.slice(reducedIdx)
      expect(reducedCss).toContain('.bay-world-map-ping')
      expect(reducedCss).toContain('.bay-world-minimap-ping')
      expect(reducedCss).toContain('.bay-world-map-radial.active')
    })
  })
})
