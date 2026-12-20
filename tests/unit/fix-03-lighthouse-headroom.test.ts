import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8')
}

describe('FIX-03 — Lighthouse Mobile headroom (3-run median, below-the-fold content-visibility, font weight pruning)', () => {
  it('configures lighthouserc.mjs with numberOfRuns: 3 and median aggregation without altering any assertion thresholds', async () => {
    const lhciRaw = readRepoFile('lighthouserc.mjs')
    const lhciModule = (await import('../../lighthouserc.mjs')) as {
      default: {
        ci: {
          collect: { url: string[]; numberOfRuns: number }
          assert: {
            assertMatrix: Array<{
              matchingUrlPattern: string
              aggregationMethod?: string
              assertions: Record<string, unknown>
            }>
          }
        }
      }
    }

    const { collect, assert } = lhciModule.default.ci

    expect(collect.numberOfRuns).toBe(3)
    expect(collect.url).toHaveLength(3)
    expect(assert.assertMatrix).toHaveLength(2)

    for (const entry of assert.assertMatrix) {
      expect(entry.aggregationMethod).toBe('median')
    }

    // Strict thresholds MUST remain completely unchanged
    expect(lhciRaw).toContain("'categories:performance': ['error', { minScore: 0.85 }]")
    expect(lhciRaw).toContain("'categories:accessibility': ['error', { minScore: 0.95 }]")
    expect(lhciRaw).toContain("'categories:best-practices': ['error', { minScore: 0.95 }]")
    expect(lhciRaw).toContain("'categories:seo': ['error', { minScore: 0.95 }]")
    expect(lhciRaw).toContain("'largest-contentful-paint': ['error', { maxNumericValue: 2500 }]")
    expect(lhciRaw).toContain("'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }]")
    expect(lhciRaw).toContain("'total-blocking-time': ['error', { maxNumericValue: 300 }]")
    expect(lhciRaw).toContain("'categories:performance': ['warn', { minScore: 0.9 }]")
  })

  it('prunes redundant Be Vietnam Pro weights and uses variable (or single-weight) JetBrains Mono while keeping all 3 BAY Return Home fonts with display:swap and preload:false', () => {
    const layoutSrc = readRepoFile('src/app/(site)/layout.tsx')

    // All 3 BAY Return Home fonts present with vietnamese subset, display: swap, preload: false
    expect(layoutSrc).toContain('Chakra_Petch')
    expect(layoutSrc).toContain('Be_Vietnam_Pro')
    expect(layoutSrc).toContain('JetBrains_Mono')

    const swapMatches = layoutSrc.match(/display:\s*['"]swap['"]/g) ?? []
    expect(swapMatches.length).toBe(3)

    const preloadFalseMatches = layoutSrc.match(/preload:\s*false/g) ?? []
    expect(preloadFalseMatches.length).toBe(3)

    const vietnameseSubsetMatches =
      layoutSrc.match(/subsets:\s*\[\s*['"]latin['"]\s*,\s*['"]vietnamese['"]\s*\]/g) ?? []
    expect(vietnameseSubsetMatches.length).toBe(3)

    // Be Vietnam Pro drops redundant weights (must NOT request all 4 weights 400/500/600/700)
    const beVietnamBlock = /const\s+beVietnamPro\s*=\s*Be_Vietnam_Pro\(\{[\s\S]*?\}\)/.exec(
      layoutSrc,
    )?.[0]
    expect(beVietnamBlock, 'Expected beVietnamPro font config block').toBeTruthy()
    expect(beVietnamBlock).toContain("'400'")
    expect(beVietnamBlock).toContain("'700'")
    expect(beVietnamBlock).not.toContain("'500'")
    expect(beVietnamBlock).not.toContain("'600'")

    // JetBrains Mono uses variable (with vietnamese subset) or single weight — never multi-weight array
    const jetbrainsBlock = /const\s+jetbrainsMono\s*=\s*JetBrains_Mono\(\{[\s\S]*?\}\)/.exec(
      layoutSrc,
    )?.[0]
    expect(jetbrainsBlock, 'Expected jetbrainsMono font config block').toBeTruthy()
    expect(jetbrainsBlock).not.toMatch(/weight:\s*\[/)
    expect(jetbrainsBlock).toMatch(/weight:\s*['"](?:variable|500|700)['"]/)
  })

  it('defines safe content-visibility:auto + contain-intrinsic-size utilities in styles.css without forcing horizontal width', () => {
    const css = readRepoFile('src/app/(site)/styles.css')

    expect(css).toContain('.bay-cv-auto-sm')
    expect(css).toContain('.bay-cv-auto-md')
    expect(css).toContain('.bay-cv-auto-lg')
    expect(css).toContain('.bay-cv-auto-xl')
    expect(css).toContain('content-visibility: auto;')
    expect(css).toMatch(/contain-intrinsic-size:\s*none\s+auto\s+\d+px;/)
  })

  it('applies content-visibility deferral only to below-the-fold homepage sections and never to Hero or TrustStrip', () => {
    const heroSrc = readRepoFile('src/blocks/HeroBlock.tsx')
    const trustSrc = readRepoFile('src/components/layout/TrustStrip.tsx')
    const homePageSrc = readRepoFile('src/app/(site)/page.tsx')

    // Above-the-fold Hero & TrustStrip must NEVER use content-visibility
    expect(heroSrc).not.toContain('bay-cv-auto')
    expect(heroSrc).not.toContain('content-visibility')
    expect(trustSrc).not.toContain('bay-cv-auto')
    expect(trustSrc).not.toContain('content-visibility')

    // When hero is absent, homepage keeps first visible section eager (not deferred)
    expect(homePageSrc).toContain('deferOffscreen')

    const belowFoldBlocks = [
      'src/blocks/HotTrendBlock.tsx',
      'src/blocks/CourseGridBlock.tsx',
      'src/blocks/ScheduleListBlock.tsx',
      'src/blocks/ProjectFeatureGridBlock.tsx',
      'src/blocks/StudentStoriesBlock.tsx',
      'src/blocks/WhyBayBlock.tsx',
      'src/blocks/CommunityBlock.tsx',
      'src/blocks/ClosingCtaBand.tsx',
    ]

    for (const file of belowFoldBlocks) {
      const src = readRepoFile(file)
      expect(src, `${file} should support below-the-fold content-visibility utility`).toContain(
        'bay-cv-auto',
      )
    }
  })

  it('applies content-visibility to below-the-fold detail page sections without wrapping hero or sticky ancestors', () => {
    const detailHeroSrc = readRepoFile('src/components/detail/DetailHero.tsx')
    const courseTabsSrc = readRepoFile('src/components/course/CourseSectionTabs.tsx')
    const tuitionCardSrc = readRepoFile('src/components/course/CourseTuitionCard.tsx')
    const coursePageSrc = readRepoFile('src/app/(site)/courses/[slug]/page.tsx')
    const blogPageSrc = readRepoFile('src/app/(site)/blog/[slug]/page.tsx')
    const projectPageSrc = readRepoFile('src/app/(site)/projects/[slug]/page.tsx')
    const storyPageSrc = readRepoFile('src/app/(site)/student-stories/[slug]/page.tsx')
    const relatedSrc = readRepoFile('src/components/detail/RelatedItemsSection.tsx')
    const storiesSectionSrc = readRepoFile('src/components/course/CourseStoriesSection.tsx')
    const testimonialsSectionSrc = readRepoFile(
      'src/components/course/CourseTestimonialsSection.tsx',
    )
    const footerSrc = readRepoFile('src/components/layout/SiteFooter.tsx')

    // Hero and sticky UI elements must NEVER have content-visibility
    expect(detailHeroSrc).not.toContain('bay-cv-auto')
    expect(courseTabsSrc).not.toContain('bay-cv-auto')
    expect(tuitionCardSrc).not.toContain('bay-cv-auto')

    // The outer <section> in /courses/[slug]/page.tsx wraps sticky CourseTuitionCard — must NOT have bay-cv-auto!
    const outerCourseBodySection =
      /<section\s+data-surface-tone="light"[^>]*className="([^"]*)"/.exec(coursePageSrc)?.[1] ?? ''
    expect(outerCourseBodySection).toContain('bay-section-light')
    expect(outerCourseBodySection).not.toContain('bay-cv-auto')

    // #tong-quan stays eager near the top; below-the-fold course sections use bay-cv-auto
    const tongQuanTag = /<div\s+id="tong-quan"[^>]*>/.exec(coursePageSrc)?.[0] ?? ''
    expect(tongQuanTag).not.toContain('bay-cv-auto')

    for (const belowFoldId of [
      'lo-trinh',
      've-chung-chi',
      'lich-khai-giang',
      'dang-ky-khoa-hoc',
      'giang-vien',
      'cau-hoi-thuong-gap',
    ]) {
      const idIndex = coursePageSrc.indexOf(`id="${belowFoldId}"`)
      expect(idIndex, `Expected #${belowFoldId} in course detail page`).toBeGreaterThan(-1)
      const snippet = coursePageSrc.slice(idIndex, idIndex + 260)
      expect(snippet, `Expected #${belowFoldId} to have bay-cv-auto-*`).toContain('bay-cv-auto')
    }

    expect(coursePageSrc).toMatch(/data-testid="course-related-projects"[^>]*bay-cv-auto/)
    expect(storiesSectionSrc).toContain('bay-cv-auto')
    expect(testimonialsSectionSrc).toContain('bay-cv-auto')

    // Other detail pages & shared RelatedItemsSection + SiteFooter
    expect(relatedSrc).toContain('bay-cv-auto')
    expect(blogPageSrc).toContain('bay-cv-auto')
    expect(projectPageSrc).toContain('bay-cv-auto')
    expect(storyPageSrc).toContain('bay-cv-auto')
    expect(footerSrc).toContain('bay-cv-auto')
  })
})
