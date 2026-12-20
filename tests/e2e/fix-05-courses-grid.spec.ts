import { expect, test } from '@playwright/test'

import {
  getCourseGridDesktopColumns,
  getCourseGridTabletColumns,
} from '../../src/lib/course-grid-layout'

test.describe('FIX-05 — Balanced CourseGridBlock columns, equal row heights, bottom-pinned footers, and responsive breakpoints', () => {
  test('renders balanced columns at 390px (1 col), 768px (2 cols), 1024px and 1440px (matched to group count), keeps equal row heights and aligned bottom footers, and matches Container width', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 390px, 768px, 1024px, and 1440px checks run once under desktop project',
    )

    await page.emulateMedia({ reducedMotion: 'reduce' })

    const viewports = [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ] as const

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('/', { waitUntil: 'load' })
      await page.evaluate(() => document.fonts.ready)

      const section = page.locator('section[data-slot-key="home.courses"]')
      await expect(section).toBeVisible()

      const grid = section.getByTestId('course-groups-grid')
      await expect(grid).toBeVisible()

      const cardCount = await section.locator('[data-testid="course-group-card"]').count()
      const expectedCols =
        vp.width < 768
          ? 1
          : vp.width < 1024
            ? getCourseGridTabletColumns(cardCount)
            : getCourseGridDesktopColumns(cardCount)

      const colCount = await grid.evaluate((el) => {
        const cols = window.getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/)
        return cols.length
      })
      expect(
        colCount,
        `Expected ${expectedCols} columns for ${cardCount} groups at ${vp.width}px`,
      ).toBe(expectedCols)

      // No horizontal overflow at any viewport
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow, `Zero horizontal overflow at ${vp.width}px`).toBeLessThanOrEqual(1)

      // Cards in the same visual row must have equal height (<= 1px) and aligned bottom footers (<= 1px)
      const cardMetrics = await section
        .locator('[data-testid="course-group-card"]')
        .evaluateAll((cards) =>
          cards.map((card) => {
            const rect = card.getBoundingClientRect()
            const footer = card.querySelector('[data-testid="course-group-footer"]')
            const footerRect = footer?.getBoundingClientRect()
            return {
              top: Math.round(rect.top),
              height: rect.height,
              bottom: rect.bottom,
              footerBottom: footerRect?.bottom ?? 0,
            }
          }),
        )

      expect(cardMetrics.length).toBeGreaterThanOrEqual(2)

      const rows: Array<typeof cardMetrics> = []
      for (const m of cardMetrics) {
        const row = rows.find((r) => Math.abs(r[0]!.top - m.top) <= 8)
        if (row) {
          row.push(m)
        } else {
          rows.push([m])
        }
      }

      for (const row of rows) {
        if (row.length >= 2) {
          const heights = row.map((c) => c.height)
          const footerBottoms = row.map((c) => c.footerBottom)
          expect(
            Math.max(...heights) - Math.min(...heights),
            `Cards in row at ${vp.width}px must share equal height`,
          ).toBeLessThanOrEqual(1)
          expect(
            Math.max(...footerBottoms) - Math.min(...footerBottoms),
            `Card footers in row at ${vp.width}px must align at the bottom`,
          ).toBeLessThanOrEqual(1)
        }
      }

      // Sub-course titles must apply 2-line clamping so narrow 3-col cards never clip awkwardly
      const subTitleClamps = await section
        .locator('[data-testid="course-group-item-title"]')
        .evaluateAll((els) =>
          els.map((el) => {
            const cs = window.getComputedStyle(el)
            return {
              webkitLineClamp: cs.webkitLineClamp,
              overflow: cs.overflow,
            }
          }),
        )
      expect(subTitleClamps.length).toBeGreaterThanOrEqual(2)
      for (const clamp of subTitleClamps) {
        expect(clamp.webkitLineClamp).toBe('2')
        expect(clamp.overflow).toBe('hidden')
      }

      // Container width of #courses matches Container width of #schedule
      const [coursesContainerW, scheduleContainerW] = await Promise.all([
        section
          .locator('> div')
          .first()
          .evaluate((el) => Math.round(el.getBoundingClientRect().width)),
        page
          .locator('section[data-slot-key="home.schedule"] > div')
          .first()
          .evaluate((el) => Math.round(el.getBoundingClientRect().width)),
      ])
      expect(Math.abs(coursesContainerW - scheduleContainerW)).toBeLessThanOrEqual(1)
    }
  })
})
