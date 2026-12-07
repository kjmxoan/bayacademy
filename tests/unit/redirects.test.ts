import { describe, expect, it } from 'vitest'

import {
  buildContentPath,
  detectRedirectLoop,
  normalizeRedirectFromPath,
  REDIRECT_ERROR_CODES,
  resolveFinalRedirectTarget,
  validateRedirectToUrl,
} from '@/domain/redirects'

describe('E2-04 — Redirects pure domain paths & loop detection', () => {
  it('builds canonical BR-URL-01 paths with trailing slash for all URL collections', () => {
    expect(buildContentPath('courses', 'fpv-co-ban')).toBe('/courses/fpv-co-ban/')
    expect(buildContentPath('projects', 'le-hoi-am-nhac')).toBe('/projects/le-hoi-am-nhac/')
    expect(buildContentPath('posts', 'phap-ly-uav')).toBe('/blog/phap-ly-uav/')
    expect(buildContentPath('services', 'giay-phep-bay')).toBe('/service/giay-phep-bay/')
    expect(buildContentPath('pages', 'chinh-sach-bao-mat')).toBe('/p/chinh-sach-bao-mat/')
    expect(buildContentPath('people', 'nguyen-minh-quan')).toBe('/team/nguyen-minh-quan/')
    expect(buildContentPath('student-stories', 'anh-minh')).toBe('/student-stories/anh-minh/')
  })

  it('normalizes internal redirect paths and rejects unsafe or external from paths', () => {
    expect(normalizeRedirectFromPath('/courses/fpv-co-ban')).toEqual({
      valid: true,
      path: '/courses/fpv-co-ban/',
    })
    expect(normalizeRedirectFromPath('  //courses//fpv-co-ban/  ')).toEqual({
      valid: true,
      path: '/courses/fpv-co-ban/',
    })
    expect(normalizeRedirectFromPath('/')).toEqual({
      valid: true,
      path: '/',
    })

    for (const invalid of [
      '',
      '   ',
      'courses/no-leading-slash',
      'https://example.com/courses/a/',
      'javascript:alert(1)',
      '/courses/a?foo=1',
      '/courses/a#hash',
    ]) {
      const result = normalizeRedirectFromPath(invalid)
      expect(result.valid, `Expected "${invalid}" to be rejected`).toBe(false)
      if (!result.valid) {
        expect(result.code).toBe(REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH)
      }
    }
  })

  it('validates custom destination URLs (internal paths and http/https, blocks javascript/data)', () => {
    expect(validateRedirectToUrl('/courses/fpv-ready-to-fly')).toEqual({
      valid: true,
      url: '/courses/fpv-ready-to-fly/',
    })
    expect(validateRedirectToUrl('https://bayacademy.com.vn/courses/fpv/')).toEqual({
      valid: true,
      url: 'https://bayacademy.com.vn/courses/fpv/',
    })

    for (const unsafe of ['', 'javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com/a']) {
      const result = validateRedirectToUrl(unsafe)
      expect(result.valid, `Expected "${unsafe}" to be rejected`).toBe(false)
    }
  })

  it('detects direct self-loops and multi-hop redirect cycles', () => {
    // Self-loop
    expect(
      detectRedirectLoop({
        candidate: { from: '/courses/a/', to: '/courses/a/' },
        existing: [],
      }).hasLoop,
    ).toBe(true)

    // 2-hop cycle: A -> B, candidate B -> A
    expect(
      detectRedirectLoop({
        candidate: { from: '/courses/b/', to: '/courses/a/' },
        existing: [{ id: 1, from: '/courses/a/', to: '/courses/b/' }],
      }).hasLoop,
    ).toBe(true)

    // 3-hop cycle: A -> B -> C, candidate C -> A
    expect(
      detectRedirectLoop({
        candidate: { from: '/courses/c/', to: '/courses/a/' },
        existing: [
          { id: 1, from: '/courses/a/', to: '/courses/b/' },
          { id: 2, from: '/courses/b/', to: '/courses/c/' },
        ],
      }).hasLoop,
    ).toBe(true)

    // Valid acyclic chain: A -> B, B -> C
    expect(
      detectRedirectLoop({
        candidate: { from: '/courses/b/', to: '/courses/c/' },
        existing: [{ id: 1, from: '/courses/a/', to: '/courses/b/' }],
      }).hasLoop,
    ).toBe(false)

    // Updating existing edge id=1 from A->B to A->C is valid
    expect(
      detectRedirectLoop({
        candidate: { id: 1, from: '/courses/a/', to: '/courses/c/' },
        existing: [{ id: 1, from: '/courses/a/', to: '/courses/b/' }],
      }).hasLoop,
    ).toBe(false)
  })

  it('resolves final redirect target flattening multi-hop chains safely', () => {
    const edges = [
      { from: '/courses/fpv-v1/', to: '/courses/fpv-v2/', statusCode: 301 as const },
      { from: '/courses/fpv-v2/', to: '/courses/fpv-ready-to-fly/', statusCode: 301 as const },
      { from: '/blog/temp/', to: '/blog/moi/', statusCode: 302 as const },
    ]

    expect(resolveFinalRedirectTarget({ from: '/courses/fpv-v1', edges })).toEqual({
      destination: '/courses/fpv-ready-to-fly/',
      statusCode: 301,
    })
    expect(resolveFinalRedirectTarget({ from: '/blog/temp/', edges })).toEqual({
      destination: '/blog/moi/',
      statusCode: 302,
    })
    expect(resolveFinalRedirectTarget({ from: '/courses/unknown/', edges })).toBeNull()

    // Corrupted cyclic table terminates safely and returns null
    const cyclic = [
      { from: '/a/', to: '/b/', statusCode: 301 as const },
      { from: '/b/', to: '/a/', statusCode: 301 as const },
    ]
    expect(resolveFinalRedirectTarget({ from: '/a/', edges: cyclic })).toBeNull()
  })
})
