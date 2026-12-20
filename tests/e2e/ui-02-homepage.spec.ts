import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, type Page, test } from '@playwright/test'

import { getCourseGridDesktopColumns } from '../../src/lib/course-grid-layout'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

interface StaffAccount {
  id: number
  email: string
  password: string
}

function runHelper(args: string[]): string {
  return execFileSync(TSX_BIN, [EDITOR_HELPER, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseUserJson(output: string): StaffAccount {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as StaffAccount
}

function classifyRgbSurfaceGroup(rgb: string): 'dark' | 'light' {
  const match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(rgb)
  if (!match) {
    throw new Error(`Unable to parse RGB backgroundColor: ${rgb}`)
  }
  const r = Number(match[1])
  const g = Number(match[2])
  const b = Number(match[3])
  const avg = (r + g + b) / 3
  return avg < 128 ? 'dark' : 'light'
}

async function assertAdjacentSectionsStrictlyAlternateDarkAndLight(
  page: Page,
  contextLabel: string,
): Promise<Array<{ id: string; slotKey: string | null; bg: string; group: 'dark' | 'light' }>> {
  const rawSections = await page.locator('main > section').evaluateAll((elements) =>
    elements
      .filter((el) => {
        const rect = el.getBoundingClientRect()
        const cs = window.getComputedStyle(el)
        return cs.display !== 'none' && rect.height > 0
      })
      .map((el) => ({
        id: el.id || el.getAttribute('data-testid') || 'unknown',
        slotKey: el.getAttribute('data-slot-key'),
        bg: window.getComputedStyle(el).backgroundColor,
      })),
  )

  expect(
    rawSections.length,
    `${contextLabel}: expected multiple visible homepage sections`,
  ).toBeGreaterThanOrEqual(4)

  const sections = rawSections.map((section) => ({
    ...section,
    group: classifyRgbSurfaceGroup(section.bg),
  }))

  for (let i = 1; i < sections.length; i += 1) {
    const prev = sections[i - 1]!
    const curr = sections[i]!
    expect(
      curr.bg,
      `${contextLabel}: adjacent sections #${prev.id} (${prev.bg}) and #${curr.id} (${curr.bg}) must not share the same background`,
    ).not.toBe(prev.bg)
    expect(
      curr.group,
      `${contextLabel}: adjacent sections #${prev.id} (${prev.group}, ${prev.bg}) and #${curr.id} (${curr.group}, ${curr.bg}) must not belong to the same dark/light surface group`,
    ).not.toBe(prev.group)
  }

  return sections
}

test.describe('UI-02 — BAY Return Home Homepage (Hero FPV HUD, strict alternating dark/light surfaces, 2-col courses, full schedule table/cards, closing CTA)', () => {
  let admin: StaffAccount | null = null
  let adminToken = ''
  let projectsSlotId: number | null = null

  test.beforeAll(async ({ request }) => {
    admin = parseUserJson(runHelper(['create-role', 'admin']))
    const loginRes = await request.post('/api/users/login', {
      data: { email: admin.email, password: admin.password },
    })
    expect(loginRes.ok()).toBe(true)
    adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
    expect(adminToken).toBeTruthy()

    const authHeaders = { Authorization: `JWT ${adminToken}` }
    const slotsRes = await request.get('/api/slots?where[key][equals]=home.projects&limit=1', {
      headers: authHeaders,
    })
    expect(slotsRes.ok()).toBe(true)
    const slotsJson = (await slotsRes.json()) as { docs?: Array<{ id: number }> }
    projectsSlotId = slotsJson.docs?.[0]?.id ?? null
    expect(projectsSlotId).not.toBeNull()

    await request.patch(`/api/slots/${projectsSlotId}`, {
      headers: authHeaders,
      data: { enabled: true },
    })
  })

  test.afterAll(async ({ request }) => {
    if (adminToken && projectsSlotId !== null) {
      await request
        .patch(`/api/slots/${projectsSlotId}`, {
          headers: { Authorization: `JWT ${adminToken}` },
          data: { enabled: true },
        })
        .catch(() => {})
    }
    if (admin?.id) {
      runHelper(['delete', String(admin.id)])
    }
  })

  test('renders dark 100svh Hero with aria-hidden FPV HUD (JetBrains Mono 13px, zero canvas), hides bottom corners <700px, and stops blinking/timer on prefers-reduced-motion', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px and 390px viewports are tested in a single deterministic run',
    )

    // 1. Desktop 1440px with motion enabled
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)

    const hero = page.locator('section#hero')
    await expect(hero).toBeVisible()
    await expect(hero).toHaveAttribute('data-theme', 'dark')

    const heroBox = await hero.boundingBox()
    expect(heroBox).not.toBeNull()
    expect(heroBox!.height).toBeGreaterThanOrEqual(600)

    const hud = hero.getByTestId('hero-fpv-hud')
    await expect(hud.locator('canvas')).toHaveCount(0)
    await expect(hud).toHaveAttribute('aria-hidden', 'true')
    await expect(hud).toContainText('HOMEPOINT')
    await expect(hud).toContainText('ALT 12m')
    await expect(hud).toContainText('GPS 18')
    await expect(hud).toContainText('REC')
    await expect(hero.getByTestId('hero-fpv-battery')).toBeVisible()
    await expect(hero.getByTestId('hero-fpv-crosshair')).toBeVisible()
    await expect(hero.getByTestId('hero-fpv-bottom-left')).toBeVisible()
    await expect(hero.getByTestId('hero-fpv-bottom-right')).toBeVisible()

    const hudStyle = await hud.evaluate((el) => {
      const cs = window.getComputedStyle(el)
      return {
        fontFamily: cs.fontFamily.toLowerCase(),
        fontSize: cs.fontSize,
        textShadow: cs.textShadow,
      }
    })
    expect(hudStyle.fontFamily).toContain('jetbrains mono')
    expect(hudStyle.fontSize).toBe('13px')
    expect(hudStyle.textShadow).not.toBe('none')

    const recDotAnim = await hero
      .getByTestId('hero-fpv-rec-dot')
      .evaluate((el) => window.getComputedStyle(el).animationName)
    expect(recDotAnim).not.toBe('none')

    const timer = hero.getByTestId('hero-fpv-timer')
    const initialTimerText = (await timer.textContent()) ?? ''
    await expect
      .poll(async () => (await timer.textContent()) ?? '', { timeout: 3_500 })
      .not.toBe(initialTimerText)

    // 2. prefers-reduced-motion: reduce stops dot blink animation and keeps timer frozen
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/', { waitUntil: 'load' })

    const reducedHud = page.getByTestId('hero-fpv-hud')
    await expect(reducedHud).toHaveAttribute('data-reduced-motion', 'true')
    const reducedAnim = await page
      .getByTestId('hero-fpv-rec-dot')
      .evaluate((el) => window.getComputedStyle(el).animationName)
    expect(reducedAnim).toBe('none')

    const reducedTimer = page.getByTestId('hero-fpv-timer')
    await expect(reducedTimer).toHaveText('00:00:00')
    await page.waitForTimeout(1_400)
    await expect(reducedTimer).toHaveText('00:00:00')

    // 3. Mobile 390px (< 700px): top HUD visible, bottom 2 corners hidden
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByTestId('hero-fpv-top-left')).toBeVisible()
    await expect(page.getByTestId('hero-fpv-top-right')).toBeVisible()
    await expect(page.getByTestId('hero-fpv-bottom-left')).toBeHidden()
    await expect(page.getByTestId('hero-fpv-bottom-right')).toBeHidden()
  })

  test('strictly alternates dark/light groups (including light StudentStories, dynamic re-alternation when disabling an Admin slot), displays full unwrapped schedule hours at 1440px, and switches schedule to cards at 390px', async ({
    page,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px and 390px viewports + Admin slot toggle run once under desktop project',
    )

    const authHeaders = { Authorization: `JWT ${adminToken}` }

    // 1. Default seeded homepage at 1440px: strict dark <-> light group alternation
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'load' })

    const defaultSections = await assertAdjacentSectionsStrictlyAlternateDarkAndLight(
      page,
      'Default seeded homepage',
    )

    // Schedule & StudentStories land on light #E9E9E9; Projects lands on dark #000000
    expect(defaultSections.find((s) => s.slotKey === 'home.schedule')?.bg).toBe(
      'rgb(233, 233, 233)',
    )
    expect(defaultSections.find((s) => s.slotKey === 'home.projects')?.group).toBe('dark')
    expect(defaultSections.find((s) => s.slotKey === 'home.student_stories')?.bg).toBe(
      'rgb(233, 233, 233)',
    )

    // StudentStories on light surface: white card, #D4D4D4 border, black labels & text (no small orange text on white)
    const storyCard = page
      .locator('section[data-slot-key="home.student_stories"] [data-testid="student-story-card"]')
      .first()
    await expect(storyCard).toBeVisible()
    const storyStyles = await storyCard.evaluate((card) => {
      const cardCs = window.getComputedStyle(card)
      const tags = Array.from(card.querySelectorAll('.bay-mono-tag')).map(
        (el) => window.getComputedStyle(el).color,
      )
      return {
        bg: cardCs.backgroundColor,
        borderColor: cardCs.borderColor,
        tagColors: tags,
      }
    })
    expect(storyStyles.bg).toBe('rgb(255, 255, 255)')
    expect(storyStyles.borderColor).toBe('rgb(212, 212, 212)')
    expect(storyStyles.tagColors.length).toBeGreaterThan(0)
    for (const color of storyStyles.tagColors) {
      expect(color).toBe('rgb(17, 17, 17)')
    }

    // Closing CTA adapts to dark #0A0A0A after light Community, with orange #FF4800 + black #000 button
    const closingCta = page.getByTestId('closing-cta')
    await expect(closingCta).toBeVisible()
    await expect(closingCta).toHaveCSS('background-color', 'rgb(10, 10, 10)')
    await expect(
      closingCta.getByRole('heading', { level: 2, name: 'Sẵn sàng cất cánh?' }),
    ).toBeVisible()
    const closingCtaBtn = closingCta.locator('a[href="/courses/"]').first()
    await expect(closingCtaBtn).toBeVisible()
    await expect(closingCtaBtn).toHaveCSS('background-color', 'rgb(255, 72, 0)')
    await expect(closingCtaBtn).toHaveCSS('color', 'rgb(0, 0, 0)')

    // CourseGrid uses group-count balanced columns on desktop (FIX-05) with "Xem chi tiết →" card footers
    const courseGrid = page.locator('section[data-slot-key="home.courses"]')
    const courseGroupCards = courseGrid.locator('[data-testid="course-group-card"]')
    const courseCardCount = await courseGroupCards.count()
    const courseGridCols = await courseGroupCards.first().evaluate((card) => {
      const parent = card.parentElement
      if (!parent) return 0
      return window.getComputedStyle(parent).gridTemplateColumns.split(' ').length
    })
    expect(courseGridCols).toBe(getCourseGridDesktopColumns(courseCardCount))
    await expect(courseGrid.getByRole('link', { name: 'Xem chi tiết →' }).first()).toBeVisible()

    // Schedule renders semantic table on desktop (1440px) AND shows full schedule hours without truncation/ellipsis
    const scheduleTable = page.getByTestId('schedule-table')
    await expect(scheduleTable).toBeVisible()
    await expect(scheduleTable.locator('thead')).toBeVisible()
    const desktopRowDisplay = await scheduleTable
      .locator('tr[data-testid="schedule-row"]')
      .first()
      .evaluate((el) => window.getComputedStyle(el).display)
    expect(desktopRowDisplay).toBe('table-row')

    const scheduleNotes = await scheduleTable
      .locator('[data-testid="schedule-note"]')
      .evaluateAll((els) =>
        els.map((el) => {
          const cs = window.getComputedStyle(el)
          return {
            text: (el.textContent ?? '').trim(),
            title: el.getAttribute('title') ?? '',
            textOverflow: cs.textOverflow,
            overflow: cs.overflow,
            webkitLineClamp: cs.webkitLineClamp,
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight,
          }
        }),
      )
    expect(scheduleNotes.length).toBeGreaterThanOrEqual(2)
    for (const note of scheduleNotes) {
      expect(note.text.length).toBeGreaterThan(0)
      expect(note.text).toBe(note.title)
      expect(note.textOverflow).not.toBe('ellipsis')
      expect(note.overflow).not.toBe('hidden')
      expect(note.webkitLineClamp).toBe('none')
      expect(
        note.scrollWidth,
        `Schedule hours "${note.text}" must not clip horizontally`,
      ).toBeLessThanOrEqual(note.clientWidth + 1)
      expect(
        note.scrollHeight,
        `Schedule hours "${note.text}" must not clip vertically`,
      ).toBeLessThanOrEqual(note.clientHeight + 1)
    }

    // Verify BAY Return Home status pill contrast & styling
    const enrollingPill = scheduleTable.locator('[data-pill-state="enrolling"]').first()
    if ((await enrollingPill.count()) > 0) {
      await expect(enrollingPill).toHaveCSS('border-style', 'solid')
    }
    const almostFullPill = scheduleTable.locator('[data-pill-state="almost_full"]').first()
    if ((await almostFullPill.count()) > 0) {
      await expect(almostFullPill).toHaveCSS('background-color', 'rgb(255, 72, 0)')
      await expect(almostFullPill).toHaveCSS('color', 'rgb(0, 0, 0)')
    }

    // 2. Schedule switches to stacked cards at 390px with zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(scheduleTable.locator('thead')).toBeHidden()

    const mobileCardMetrics = await scheduleTable
      .locator('tr[data-testid="schedule-row"]')
      .evaluateAll((rows) =>
        rows.map((row) => {
          const cs = window.getComputedStyle(row)
          const rect = row.getBoundingClientRect()
          return {
            display: cs.display,
            flexDirection: cs.flexDirection,
            bg: cs.backgroundColor,
            top: rect.top,
            bottom: rect.bottom,
          }
        }),
      )
    expect(mobileCardMetrics.length).toBeGreaterThanOrEqual(2)
    for (const card of mobileCardMetrics) {
      expect(card.display).toBe('flex')
      expect(card.flexDirection).toBe('column')
      expect(card.bg).toBe('rgb(255, 255, 255)')
    }
    expect(mobileCardMetrics[1]!.top).toBeGreaterThan(mobileCardMetrics[0]!.bottom)

    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(mobileOverflow).toBe(false)

    // 3. Disable a slot in Admin -> hidden on homepage AND remaining sections STILL strictly alternate dark/light (ClosingCta flips to light #E9E9E9!)
    expect(projectsSlotId).not.toBeNull()
    const disableRes = await request.patch(`/api/slots/${projectsSlotId}`, {
      headers: authHeaders,
      data: { enabled: false },
    })
    expect(disableRes.ok()).toBe(true)

    try {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/', { waitUntil: 'load' })

      await expect(page.locator('section[data-slot-key="home.projects"]')).toHaveCount(0)
      const afterDisableSections = await assertAdjacentSectionsStrictlyAlternateDarkAndLight(
        page,
        'Homepage with home.projects disabled',
      )
      expect(afterDisableSections[afterDisableSections.length - 1]?.bg).toBe('rgb(233, 233, 233)')
    } finally {
      const restoreRes = await request.patch(`/api/slots/${projectsSlotId}`, {
        headers: authHeaders,
        data: { enabled: true },
      })
      expect(restoreRes.ok()).toBe(true)
      await page.goto('/', { waitUntil: 'load' })
      await expect(page.locator('section[data-slot-key="home.projects"]')).toHaveCount(1)
    }
  })
})
