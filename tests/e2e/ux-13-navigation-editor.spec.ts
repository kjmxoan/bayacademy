import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

interface StaffUser {
  id: number | string
  email: string
  password: string
  role: string
}

const tsxBin = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const helperPath = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

function runHelper(args: string[]): string {
  return execFileSync(tsxBin, [helperPath, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseUserJson(output: string): StaffUser {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as StaffUser
}

test.describe('UX-13 — Tree Navigation Editor ("Menu điều hướng")', () => {
  let admin: StaffUser | null = null
  let editor: StaffUser | null = null
  let consultant: StaffUser | null = null
  let adminToken = ''
  let originalNavigationSnapshot: Record<string, unknown> | null = null

  test.beforeAll(async ({ request }) => {
    admin = parseUserJson(runHelper(['create-role', 'admin']))
    editor = parseUserJson(runHelper(['create-role', 'editor']))
    consultant = parseUserJson(runHelper(['create-role', 'consultant']))

    const loginRes = await request.post('/api/users/login', {
      data: { email: admin.email, password: admin.password },
    })
    expect(loginRes.ok()).toBe(true)
    const loginBody = (await loginRes.json()) as { token?: string }
    adminToken = loginBody.token ?? ''

    const navRes = await request.get('/api/globals/navigation?depth=0', {
      headers: { Authorization: `JWT ${adminToken}` },
    })
    expect(navRes.ok()).toBe(true)
    const navJson = (await navRes.json()) as Record<string, unknown>
    originalNavigationSnapshot = {
      header: navJson.header ?? [],
      footer: navJson.footer ?? [],
    }
  })

  test.afterAll(async ({ request }) => {
    if (adminToken && originalNavigationSnapshot) {
      await request
        .post('/api/globals/navigation', {
          headers: { Authorization: `JWT ${adminToken}` },
          data: originalNavigationSnapshot,
        })
        .catch(() => {})
    }
    for (const staff of [consultant, editor, admin]) {
      if (staff?.id) {
        runHelper(['delete', String(staff.id)])
      }
    }
  })

  test('Admin uses Quick Add for FPV under Khóa học, moves it to top, hides an item, adds a footer column, saves, and verifies live website + 768px drawer', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Viewport matrix runs under desktop project')
    test.setTimeout(120_000)
    expect(admin).not.toBeNull()

    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })

    try {
      const loginRes = await context.request.post('/api/users/login', {
        data: { email: admin!.email, password: admin!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const page = await context.newPage()
      await page.goto('/admin/globals/navigation')

      const editorRoot = page.getByTestId('navigation-editor-page')
      await expect(editorRoot).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('nav-live-preview')).toBeVisible()
      await expect(page.getByTestId('nav-advanced-mode-link')).toHaveAttribute(
        'href',
        '/admin/globals/navigation/form',
      )

      // BAY Store shows auto-hidden feature flag chip and does NOT appear in live header preview
      const storeRow = page
        .getByTestId('nav-header-row-level1')
        .filter({ hasText: 'BAY Store' })
        .first()
      await expect(storeRow).toBeVisible()
      await expect(storeRow.getByTestId('nav-row-status')).toContainText(
        'Tự ẩn – chờ bật tính năng BAY Store',
      )
      await expect(
        page.getByTestId('nav-preview-header-item').filter({ hasText: 'BAY Store' }),
      ).toHaveCount(0)

      // Locate "Khóa học" branch
      const coursesBranch = page
        .getByTestId('nav-header-branch')
        .filter({
          has: page.getByTestId('nav-header-row-level1').filter({ hasText: 'Khóa học' }),
        })
        .first()
      await expect(coursesBranch).toBeVisible()

      // If seeded "FPV" already exists under Khóa học, delete it first so we exercise Quick Add cleanly
      const existingFpv = coursesBranch
        .getByTestId('nav-header-row-level2')
        .filter({ hasText: /^FPV/ })
        .first()
      if ((await existingFpv.count()) > 0) {
        await existingFpv.click()
        await page.getByTestId('nav-inspector-delete-btn').click()
        await expect(page.getByTestId('nav-delete-confirm-modal')).toBeVisible()
        await page.getByTestId('nav-delete-confirm-btn').click()
      }

      // 1. Open Quick Add ("Thêm nhanh"), search "FPV", select it under "Khóa học", add in 1 click
      await page.getByTestId('nav-quick-add-btn').click()
      const qaModal = page.getByTestId('nav-quick-add-modal')
      await expect(qaModal).toBeVisible()

      const destSelect = qaModal.getByTestId('nav-quick-add-destination')
      const coursesOptionValue = await destSelect.evaluate((el) => {
        const select = el as HTMLSelectElement
        const opt = Array.from(select.options).find((o) => o.textContent?.includes('Khóa học'))
        return opt?.value ?? ''
      })
      expect(coursesOptionValue).not.toBe('')
      await destSelect.selectOption(coursesOptionValue)

      await qaModal.getByTestId('nav-quick-add-search').fill('FPV')
      const fpvOption = qaModal
        .locator('[data-testid^="nav-quick-add-option-term:"]')
        .filter({ hasText: 'FPV' })
        .first()
      await expect(fpvOption).toBeVisible()
      await fpvOption.click()
      await qaModal.getByTestId('nav-quick-add-submit').click()
      await expect(qaModal).toHaveCount(0)

      // Verify FPV is now a child of Khóa học and drag it to the very top of Khóa học's children
      const fpvChildRow = coursesBranch
        .getByTestId('nav-header-row-level2')
        .filter({ hasText: 'FPV' })
        .first()
      await expect(fpvChildRow).toBeVisible()

      const firstChildRow = coursesBranch.getByTestId('nav-header-row-level2').first()
      const firstBox = await firstChildRow.boundingBox()
      expect(firstBox).not.toBeNull()
      await fpvChildRow.dragTo(firstChildRow, {
        targetPosition: { x: Math.round(firstBox!.width / 2), y: 4 },
      })

      // Confirm FPV is now first child in tree AND first child in live preview
      await expect(coursesBranch.getByTestId('nav-header-row-level2').first()).toContainText('FPV')
      await expect(page.getByTestId('nav-preview-header-child').first()).toHaveText('FPV')

      // Check resolved URL in inspector for FPV
      await coursesBranch.getByTestId('nav-header-row-level2').first().click()
      await expect(page.getByTestId('nav-inspector-resolved-url')).toContainText(
        '/courses/?linh-vuc=fpv',
      )

      // 2. Test "Ẩn cả N mục con?" confirmation when hiding parent "Khóa học" (cancel to keep Khóa học visible)
      await coursesBranch.getByTestId('nav-header-row-level1').click()
      await page.getByTestId('nav-inspector-hide-btn').click()
      const hidePrompt = page.getByTestId('nav-hide-children-modal')
      await expect(hidePrompt).toBeVisible()
      await expect(hidePrompt).toContainText(/Ẩn cả \d+ mục con\?/)
      await hidePrompt.getByRole('button', { name: 'Hủy' }).click()
      await expect(hidePrompt).toHaveCount(0)

      // 3. Hide "Cộng đồng" (leaf level-1 item) and confirm live preview immediately omits it
      const communityRow = page
        .getByTestId('nav-header-row-level1')
        .filter({ hasText: 'Cộng đồng' })
        .first()
      await expect(communityRow).toBeVisible()
      await communityRow.click()
      await page.getByTestId('nav-inspector-hide-btn').click()
      await expect(communityRow.getByTestId('nav-row-status')).toHaveText('Ẩn')
      await expect(
        page.getByTestId('nav-preview-header-item').filter({ hasText: 'Cộng đồng' }),
      ).toHaveCount(0)

      // 4. Switch to Footer tab, add a new column "Hỗ trợ học viên", quick-add "Chính sách bảo mật"
      await page.getByTestId('nav-tab-footer').click()
      const initialColCount = await page.getByTestId('nav-footer-col-card').count()
      await page.getByTestId('nav-add-footer-col-btn').click()
      await expect(page.getByTestId('nav-footer-col-card')).toHaveCount(initialColCount + 1)

      const newColCard = page.getByTestId('nav-footer-col-card').last()
      const newColTitleInput = newColCard.getByTestId('nav-footer-col-title-input')
      await newColTitleInput.fill('Hỗ trợ học viên')

      await page.getByTestId('nav-quick-add-btn').click()
      const footerQa = page.getByTestId('nav-quick-add-modal')
      await expect(footerQa).toBeVisible()
      const footerDest = footerQa.getByTestId('nav-quick-add-destination')
      const newColOptVal = await footerDest.evaluate((el) => {
        const select = el as HTMLSelectElement
        const opt = Array.from(select.options).find((o) =>
          o.textContent?.includes('Hỗ trợ học viên'),
        )
        return opt?.value ?? ''
      })
      expect(newColOptVal).not.toBe('')
      await footerDest.selectOption(newColOptVal)
      await footerQa.getByTestId('nav-quick-add-search').fill('Chính sách bảo mật')
      await footerQa
        .locator('[data-testid^="nav-quick-add-option-page:"]')
        .filter({ hasText: 'Chính sách bảo mật' })
        .first()
        .click()
      await footerQa.getByTestId('nav-quick-add-submit').click()

      // Verify live footer preview immediately shows the new column
      await expect(
        page.getByTestId('nav-preview-footer-col').filter({ hasText: 'Hỗ trợ học viên' }),
      ).toBeVisible()

      // Verify unsaved badge + Save button
      await expect(page.getByTestId('nav-unsaved-badge')).toContainText('thay đổi chưa lưu')
      await page.getByTestId('nav-save-btn').click()
      await expect(page.getByTestId('nav-editor-feedback')).toContainText(
        'Đã lưu Menu điều hướng',
        {
          timeout: 20_000,
        },
      )

      // 5. Verify on public website `/`!
      const publicPage = await context.newPage()
      await publicPage.goto('/', { waitUntil: 'load' })

      const headerNav = publicPage.locator('header nav[aria-label="Điều hướng chính"]')
      await expect(headerNav).toBeVisible()

      // "Cộng đồng" must be hidden from public header
      await expect(headerNav.getByRole('link', { name: 'Cộng đồng', exact: true })).toHaveCount(0)

      // Under "Khóa học", "FPV" must be the FIRST submenu link
      const coursesGroup = headerNav.locator('.group', { hasText: 'Khóa học' }).first()
      await expect(coursesGroup).toBeVisible()
      const firstSubmenuLink = coursesGroup.locator('ul li a').first()
      await expect(firstSubmenuLink).toHaveText('FPV')

      // Footer must contain new column "Hỗ trợ học viên"
      const footer = publicPage.locator('footer#footer')
      await expect(footer.getByRole('heading', { name: 'Hỗ trợ học viên' })).toBeVisible()

      await publicPage.close()

      // 6. Verify 768px tablet layout (no overflow + inspector opens as drawer)
      await page.setViewportSize({ width: 768, height: 1024 })
      await page.getByTestId('nav-tab-header').click()
      await page.waitForTimeout(250)

      const overflow768 = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow768).toBeLessThanOrEqual(1)

      await page.getByTestId('nav-header-row-level1').first().click()
      await expect(page.getByTestId('nav-inspector-drawer')).toBeVisible()
      await page.getByTestId('nav-inspector-close').click()
      await expect(page.getByTestId('nav-inspector-drawer')).toHaveCount(0)

      // 7. Verify "Chế độ nâng cao" link opens native Payload form
      await page.getByTestId('nav-advanced-mode-link').click()
      await expect(page).toHaveURL(/\/admin\/globals\/navigation\/form/)
      await expect(page.getByTestId('nav-advanced-back-banner')).toBeVisible()
    } finally {
      await context.close()
    }
  })

  test('Consultant is denied access to Menu điều hướng while Editor can access it cleanly', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'RBAC check runs under desktop project')
    expect(consultant).not.toBeNull()
    expect(editor).not.toBeNull()

    // Consultant: denied on /admin/globals/navigation, /admin/menu, and REST API
    const consultantCtx = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })
    try {
      const loginRes = await consultantCtx.request.post('/api/users/login', {
        data: { email: consultant!.email, password: consultant!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const apiRes = await consultantCtx.request.get('/api/globals/navigation')
      expect(apiRes.status()).toBe(403)

      const page = await consultantCtx.newPage()
      await page.goto('/admin')
      await expect(page.locator('#nav-global-navigation')).toHaveCount(0)

      await page.goto('/admin/globals/navigation')
      await expect(page.getByTestId('navigation-editor-page')).toHaveCount(0)

      await page.goto('/admin/menu')
      await expect(page.getByTestId('navigation-editor-forbidden')).toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId('navigation-editor-page')).toHaveCount(0)
    } finally {
      await consultantCtx.close()
    }

    // Editor: CAN open /admin/globals/navigation and sees tree editor
    const editorCtx = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })
    try {
      const loginRes = await editorCtx.request.post('/api/users/login', {
        data: { email: editor!.email, password: editor!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const page = await editorCtx.newPage()
      await page.goto('/admin/globals/navigation')
      await expect(page.getByTestId('navigation-editor-page')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('nav-live-preview')).toBeVisible()
    } finally {
      await editorCtx.close()
    }
  })
})
