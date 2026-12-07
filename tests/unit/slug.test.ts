import { describe, expect, it } from 'vitest'

import { canChangeSlug, isValidSlug, slugifyVi } from '@/lib/slug'

describe('E1-01 — src/lib/slug.ts (Vietnamese slugify & immutability after publish)', () => {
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

  it('blocks slug changes after publish while allowing changes on drafts or unchanged slugs', () => {
    expect(
      canChangeSlug({
        isPublished: false,
        currentSlug: 'old-slug',
        nextSlug: 'new-slug',
      }),
    ).toEqual({ allowed: true })

    expect(
      canChangeSlug({
        isPublished: true,
        currentSlug: 'published-slug',
        nextSlug: 'published-slug',
      }),
    ).toEqual({ allowed: true })

    expect(
      canChangeSlug({
        isPublished: true,
        currentSlug: 'published-slug',
        nextSlug: undefined,
      }),
    ).toEqual({ allowed: true })

    const blocked = canChangeSlug({
      isPublished: true,
      currentSlug: 'published-slug',
      nextSlug: 'changed-slug',
    })
    expect(blocked.allowed).toBe(false)
  })
})
