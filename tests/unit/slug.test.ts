import { describe, expect, it } from 'vitest'

import { canChangeSlug, computeNextSlugLocked, isValidSlug, slugifyVi } from '@/lib/slug'

describe('E1-01 / E1-02 — src/lib/slug.ts (Vietnamese slugify & permanent slug lock)', () => {
  it('converts Vietnamese strings including đ/Đ and diacritics to lowercase kebab-case slugs', () => {
    expect(slugifyVi('Sân bay Hòa Lạc — Hà Nội')).toBe('san-bay-hoa-lac-ha-noi')
    expect(slugifyVi('Đào tạo Flycam & FPV Cơ Bản')).toBe('dao-tao-flycam-fpv-co-ban')
    expect(slugifyVi('Nguyễn Đức Ánh')).toBe('nguyen-duc-anh')
    expect(slugifyVi('  TP. Hồ Chí Minh (Quận 7)  ')).toBe('tp-ho-chi-minh-quan-7')
    expect(slugifyVi('---Multiple   Spaces---')).toBe('multiple-spaces')
  })

  it('validates canonical lowercase kebab-case slugs', () => {
    expect(isValidSlug('san-bay-hoa-lac')).toBe(true)
    expect(isValidSlug('fpv-2026')).toBe(true)
    expect(isValidSlug('a')).toBe(true)

    expect(isValidSlug('')).toBe(false)
    expect(isValidSlug('San-Bay')).toBe(false)
    expect(isValidSlug('san_bay')).toBe(false)
    expect(isValidSlug('-leading')).toBe(false)
    expect(isValidSlug('trailing-')).toBe(false)
    expect(isValidSlug('double--dash')).toBe(false)
    expect(isValidSlug('hà-nội')).toBe(false)
  })

  it('blocks slug changes once locked while allowing changes when unlocked or unchanged', () => {
    expect(
      canChangeSlug({
        isLocked: false,
        currentSlug: 'old-slug',
        nextSlug: 'new-slug',
      }),
    ).toEqual({ allowed: true })

    expect(
      canChangeSlug({
        isLocked: true,
        currentSlug: 'published-slug',
        nextSlug: 'published-slug',
      }),
    ).toEqual({ allowed: true })

    expect(
      canChangeSlug({
        isLocked: true,
        currentSlug: 'published-slug',
        nextSlug: undefined,
      }),
    ).toEqual({ allowed: true })

    const blocked = canChangeSlug({
      isLocked: true,
      currentSlug: 'published-slug',
      nextSlug: 'changed-slug',
    })
    expect(blocked.allowed).toBe(false)
  })

  it('permanently locks slug once true and never resets back to false', () => {
    expect(computeNextSlugLocked({ wasLocked: false, shouldLockNow: false })).toBe(false)
    expect(computeNextSlugLocked({ wasLocked: false, shouldLockNow: true })).toBe(true)
    expect(computeNextSlugLocked({ wasLocked: true, shouldLockNow: false })).toBe(true)
    expect(computeNextSlugLocked({ wasLocked: true, shouldLockNow: true })).toBe(true)
  })
})
