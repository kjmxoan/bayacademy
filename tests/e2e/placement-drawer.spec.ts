import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

function runEditorHelper(args: string[]): string {
  return execFileSync(TSX_BIN, [EDITOR_HELPER, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseUserJson(output: string): { id: number; email: string; password: string } {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as { id: number; email: string; password: string }
}

test.describe('E3-05 — Placement Drawer in Admin edit views (BR-PLC-05)', () => {
  test('shows unsaved notice on create view, lets editor add/toggle/reorder/remove on Course edit view and revalidates homepage, and renders read-only for consultant', async ({
    browser,
    page,
  }, testInfo) => {
    test.setTimeout(90_000)

    const editor = parseUserJson(runEditorHelper(['create-role', 'editor']))
    const consultant = parseUserJson(runEditorHelper(['create-role', 'consultant']))

    let targetCourseId: number | null = null
    let hotTrendSlotId: number | null = null
    let editorToken = ''

    try {
      // Authenticate browser context as Editor (sets payload-token cookie for /admin)
      const loginRes = await page.request.post('/api/users/login', {
        data: { email: editor.email, password: editor.password },
      })
      expect(loginRes.ok()).toBe(true)
      const loginBody = (await loginRes.json()) as { token?: string }
      editorToken = loginBody.token ?? ''
      expect(editorToken.length).toBeGreaterThan(0)

      // 1. Unsaved document notice (Requirement #4)
      await page.goto('/admin/collections/courses/create', { waitUntil: 'domcontentloaded' })
      const unsavedDrawer = page.locator('[data-testid="placement-drawer"]')
      await expect(unsavedDrawer).toBeVisible({ timeout: 20_000 })
      await expect(unsavedDrawer.locator('[data-testid="placement-drawer-unsaved"]')).toContainText(
        'Lưu nội dung trước để chọn vị trí hiển thị',
      )

      // 2. Warm homepage cache and pick a published seeded Course NOT currently shown in home.hot_trend
      await page.goto('/')
      const hotTrendSection = page.locator('section[data-slot-key="home.hot_trend"]')
      await expect(hotTrendSection).toBeVisible()
      const hotTrendTextBefore = (await hotTrendSection.textContent()) ?? ''

      const coursesRes = await page.request.get(
        '/api/courses?where[_status][equals]=published&limit=50&depth=0',
        {
          headers: { Authorization: `JWT ${editorToken}` },
        },
      )
      expect(coursesRes.ok()).toBe(true)
      const coursesBody = (await coursesRes.json()) as {
        docs: Array<{ id: number; title: string }>
      }
      const targetCourse = coursesBody.docs.find(
        (course) => !hotTrendTextBefore.includes(course.title),
      )
      expect(
        targetCourse,
        'Expected at least one published course outside home.hot_trend',
      ).toBeDefined()
      targetCourseId = targetCourse!.id
      const courseTitle = targetCourse!.title

      await expect(hotTrendSection.getByText(courseTitle)).toHaveCount(0)

      // 3. Open Course edit view and add it to `home.hot_trend` via "Hiển thị ở đâu" drawer
      await page.goto(`/admin/collections/courses/${targetCourseId}`, {
        waitUntil: 'domcontentloaded',
      })
      const drawer = page.locator('[data-testid="placement-drawer"]')
      await expect(drawer).toBeVisible({ timeout: 20_000 })
      await expect(drawer.getByRole('heading', { name: 'Hiển thị ở đâu' })).toBeVisible()

      await drawer.locator('[data-testid="placement-drawer-add-open"]').click()
      const addPanel = drawer.locator('[data-testid="placement-drawer-add-panel"]')
      await expect(addPanel).toBeVisible()

      // Select `home.hot_trend` option dynamically by slot key text
      const slotSelect = addPanel.locator('[data-testid="placement-drawer-slot-select"]')
      const hotTrendOptionValue = await slotSelect.locator('option').evaluateAll((options) => {
        const match = options.find((opt) => opt.textContent?.includes('home.hot_trend'))
        return match ? (match as HTMLOptionElement).value : ''
      })
      expect(hotTrendOptionValue).not.toBe('')
      hotTrendSlotId = Number(hotTrendOptionValue)
      await slotSelect.selectOption(hotTrendOptionValue)

      await addPanel.locator('[data-testid="placement-drawer-order-input"]').fill('-100')
      await addPanel.locator('[data-testid="placement-drawer-add-submit"]').click()

      // Drawer lists the newly added placement-item with slot name, order, and enabled status
      const hotTrendItem = drawer.locator(
        '[data-testid="placement-drawer-item"][data-slot-key="home.hot_trend"]',
      )
      await expect(hotTrendItem).toHaveCount(1, { timeout: 15_000 })
      await expect(hotTrendItem).toHaveAttribute('data-item-enabled', 'true')
      await expect(hotTrendItem.locator('[data-testid="placement-item-status-badge"]')).toHaveText(
        'Đang bật',
      )
      await expect(hotTrendItem.locator('[data-testid="placement-item-order-input"]')).toHaveValue(
        '-100',
      )

      // Homepage immediately shows the course card in `home.hot_trend` (revalidation)
      await page.goto('/')
      await expect(
        page.locator('section[data-slot-key="home.hot_trend"]').getByText(courseTitle),
      ).toBeVisible()

      // 4. Consultant opens the same Course edit view -> strictly read-only (Requirement #5)
      const consultantContext = await browser.newContext({
        baseURL: testInfo.project.use.baseURL,
        viewport: testInfo.project.use.viewport,
      })
      try {
        const consultantLogin = await consultantContext.request.post('/api/users/login', {
          data: { email: consultant.email, password: consultant.password },
        })
        expect(consultantLogin.ok()).toBe(true)

        const consultantPage = await consultantContext.newPage()
        await consultantPage.goto(`/admin/collections/courses/${targetCourseId}`, {
          waitUntil: 'domcontentloaded',
        })
        const consultantDrawer = consultantPage.locator('[data-testid="placement-drawer"]')
        await expect(consultantDrawer).toBeVisible({ timeout: 20_000 })
        await expect(
          consultantDrawer.locator('[data-testid="placement-drawer-readonly-badge"]'),
        ).toHaveText('Chỉ xem')
        await expect(
          consultantDrawer.locator(
            '[data-testid="placement-drawer-item"][data-slot-key="home.hot_trend"]',
          ),
        ).toHaveCount(1)
        await expect(
          consultantDrawer.locator('[data-testid="placement-drawer-add-open"]'),
        ).toHaveCount(0)
        await expect(consultantDrawer.locator('[data-testid="placement-item-toggle"]')).toHaveCount(
          0,
        )
        await expect(consultantDrawer.locator('[data-testid="placement-item-remove"]')).toHaveCount(
          0,
        )
      } finally {
        await consultantContext.close()
      }

      // 5. Editor edits order, toggles OFF -> hidden from homepage, then removes item
      await page.goto(`/admin/collections/courses/${targetCourseId}`, {
        waitUntil: 'domcontentloaded',
      })
      await expect(hotTrendItem).toHaveCount(1, { timeout: 20_000 })

      await hotTrendItem.locator('[data-testid="placement-item-order-input"]').fill('-90')
      await hotTrendItem.locator('[data-testid="placement-item-save-order"]').click()
      await expect(drawer.locator('[data-testid="placement-drawer-status"]')).toContainText(
        'Đã cập nhật thứ tự',
      )

      await hotTrendItem.locator('[data-testid="placement-item-toggle"]').click()
      await expect(hotTrendItem).toHaveAttribute('data-item-enabled', 'false', { timeout: 15_000 })
      await expect(hotTrendItem.locator('[data-testid="placement-item-status-badge"]')).toHaveText(
        'Đang tắt',
      )

      await page.goto('/')
      await expect(
        page.locator('section[data-slot-key="home.hot_trend"]').getByText(courseTitle),
      ).toHaveCount(0)

      // Remove item from drawer
      await page.goto(`/admin/collections/courses/${targetCourseId}`, {
        waitUntil: 'domcontentloaded',
      })
      await expect(hotTrendItem).toHaveCount(1, { timeout: 20_000 })
      await hotTrendItem.locator('[data-testid="placement-item-remove"]').click()
      await expect(hotTrendItem).toHaveCount(0, { timeout: 15_000 })
    } finally {
      if (targetCourseId !== null && hotTrendSlotId !== null && editorToken) {
        const itemsRes = await page.request
          .get('/api/placement-items?limit=100&depth=0', {
            headers: { Authorization: `JWT ${editorToken}` },
          })
          .catch(() => null)
        if (itemsRes?.ok()) {
          const body = (await itemsRes.json()) as {
            docs: Array<{
              id: number
              slot?: number | { id?: number }
              content?: { relationTo?: string; value?: number }
            }>
          }
          for (const item of body.docs) {
            const itemSlotId = typeof item.slot === 'object' ? item.slot?.id : item.slot
            if (
              itemSlotId === hotTrendSlotId &&
              item.content?.relationTo === 'courses' &&
              item.content?.value === targetCourseId
            ) {
              await page.request
                .delete(`/api/placement-items/${item.id}`, {
                  headers: { Authorization: `JWT ${editorToken}` },
                })
                .catch(() => {})
            }
          }
        }
      }
      runEditorHelper(['delete', String(editor.id)])
      runEditorHelper(['delete', String(consultant.id)])
    }
  })
})
