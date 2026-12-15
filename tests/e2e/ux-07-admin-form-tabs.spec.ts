import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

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

const EXPECTED_TABS = ['Thông tin chính', 'Nội dung chi tiết', 'Hiển thị & SEO', 'Nâng cao']

test.describe('UX-07 — Compact tabbed admin forms, sidebar meta/slug warning, View on Web button, and Course create/edit save', () => {
  let admin: StaffAccount | null = null

  test.beforeAll(() => {
    admin = parseUserJson(runHelper(['create-role', 'admin']))
  })

  test.afterAll(() => {
    if (admin?.id) {
      runHelper(['delete', String(admin.id)])
    }
  })

  test('Course edit form shows all 4 tabs, sidebar status/slug/warning, opens correct public URL via "Xem trên web", hides button on unsaved create, and creates + edits a draft course cleanly', async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000)
    expect(admin).not.toBeNull()

    const loginRes = await page.request.post('/api/users/login', {
      data: { email: admin!.email, password: admin!.password },
    })
    expect(loginRes.ok()).toBe(true)
    const token = ((await loginRes.json()) as { token?: string }).token ?? ''
    expect(token).toBeTruthy()
    const authHeaders = { Authorization: `JWT ${token}` }

    // Fetch a published seeded course
    const coursesRes = await request.get(
      '/api/courses?where[_status][equals]=published&limit=1&depth=0',
      { headers: authHeaders },
    )
    expect(coursesRes.ok()).toBe(true)
    const publishedCourse = (
      (await coursesRes.json()) as { docs: Array<{ id: number; slug: string; title: string }> }
    ).docs[0]
    expect(publishedCourse).toBeDefined()

    let createdDraftId: number | null = null

    try {
      // 1. Open published Course edit form
      await page.goto(`/admin/collections/courses/${publishedCourse!.id}`)

      // Verify exact 4 tabs in order
      const tabButtons = page.locator('.tabs-field__tab-button')
      await expect(tabButtons).toHaveCount(4, { timeout: 20_000 })
      const tabLabels = await tabButtons.allInnerTexts()
      expect(tabLabels.map((t) => t.trim())).toEqual(EXPECTED_TABS)

      // Tab 1 active by default -> Title input visible
      await expect(page.locator('input[name="title"]')).toBeVisible()

      // Switch to Tab 3 ("Hiển thị & SEO") -> SEO fields visible
      await tabButtons.nth(2).click()
      await expect(page.locator('input[name="meta.title"]')).toBeVisible()

      // Switch to Tab 4 ("Nâng cao") -> waitlist checkbox visible
      await tabButtons.nth(3).click()
      await expect(page.locator('input[name="acceptsWaitlist"]')).toBeVisible()

      // Sidebar shows status, updatedAt, slug, and published slug warning
      await expect(page.getByTestId('sidebar-doc-meta')).toBeVisible()
      await expect(page.getByTestId('sidebar-publish-status')).toContainText('Đã xuất bản')
      await expect(page.getByTestId('sidebar-updated-at')).toContainText(
        /^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}$/,
      )
      await expect(page.locator('.document-fields__sidebar input[name="slug"]')).toBeVisible()
      await expect(page.getByTestId('published-slug-warning')).toContainText(
        'Đổi đường dẫn sẽ làm link cũ hỏng nếu chưa tạo chuyển hướng',
      )

      // "Xem trên web" button opens exact public URL in a new tab
      const viewOnWebBtn = page.getByTestId('view-on-web-btn')
      await expect(viewOnWebBtn).toBeVisible()
      await expect(viewOnWebBtn).toHaveAttribute('target', '_blank')
      await expect(viewOnWebBtn).toHaveAttribute('data-view-mode', 'published')
      await expect(viewOnWebBtn).toHaveAttribute('href', `/courses/${publishedCourse!.slug}/`)

      const popupPromise = page.waitForEvent('popup')
      await viewOnWebBtn.click()
      const publicTab = await popupPromise
      await publicTab.waitForLoadState('domcontentloaded')
      await expect(publicTab).toHaveURL(new RegExp(`/courses/${publishedCourse!.slug}/?$`))
      await expect(publicTab.getByRole('heading', { level: 1 })).toContainText(
        publishedCourse!.title,
      )
      await publicTab.close()

      // 2. Open /admin/collections/courses/create -> "Xem trên web" MUST be hidden on unsaved doc
      await page.goto('/admin/collections/courses/create')
      await expect(page.locator('.tabs-field__tab-button')).toHaveCount(4, { timeout: 20_000 })
      await expect(page.getByTestId('view-on-web-btn')).toHaveCount(0)
      await expect(page.getByTestId('published-slug-warning')).toHaveCount(0)

      // Create a new draft course and save it
      const suffix = Date.now()
      const draftTitle = `Khoa hoc nhap UX07 ${suffix}`
      const draftSlug = `khoa-hoc-nhap-ux07-${suffix}`
      await page.locator('input[name="title"]').fill(draftTitle)
      await page.locator('.document-fields__sidebar input[name="slug"]').fill(draftSlug)
      await page.locator('textarea[name="summary"]').fill('Mô tả ngắn cho bản nháp kiểm thử UX-07.')

      await page.locator('#action-save-draft').click()
      await expect(page).toHaveURL(/\/admin\/collections\/courses\/\d+/, { timeout: 20_000 })

      const match = page.url().match(/\/admin\/collections\/courses\/(\d+)/)
      expect(match?.[1]).toBeTruthy()
      createdDraftId = Number(match![1])

      // On saved draft course, "Xem trên web" points to /api/preview
      const draftViewBtn = page.getByTestId('view-on-web-btn')
      await expect(draftViewBtn).toBeVisible({ timeout: 15_000 })
      await expect(draftViewBtn).toHaveAttribute('data-view-mode', 'draft')
      await expect(draftViewBtn).toHaveAttribute(
        'href',
        `/api/preview?collection=courses&slug=${draftSlug}`,
      )

      // 3. Edit the draft course across tabs (Tab 1 + Tab 3) and save again
      const summaryField = page.locator('textarea[name="summary"]')
      await expect(summaryField).toHaveValue('Mô tả ngắn cho bản nháp kiểm thử UX-07.')
      const updatedSummary = `Mô tả đã chỉnh sửa UX-07 ${suffix}`
      const updatedMetaTitle = `SEO UX-07 ${suffix}`
      await summaryField.fill(updatedSummary)

      await page.locator('.tabs-field__tab-button').nth(2).click()
      const metaTitleField = page.locator('input[name="meta.title"]')
      await expect(metaTitleField).toBeVisible()
      await metaTitleField.fill(updatedMetaTitle)

      const saveDraftBtn = page.locator('#action-save-draft')
      await expect(saveDraftBtn).toBeEnabled({ timeout: 10_000 })
      await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes(`/api/courses/${createdDraftId}`) &&
            res.request().method() === 'PATCH' &&
            res.ok(),
          { timeout: 15_000 },
        ),
        saveDraftBtn.click(),
      ])

      // Confirm persisted across tabs via API
      const verifyRes = await request.get(`/api/courses/${createdDraftId}?draft=true&depth=0`, {
        headers: authHeaders,
      })
      expect(verifyRes.ok()).toBe(true)
      const savedDoc = (await verifyRes.json()) as {
        title?: string
        summary?: string
        meta?: { title?: string }
      }
      expect(savedDoc.title).toBe(draftTitle)
      expect(savedDoc.summary).toBe(updatedSummary)
      expect(savedDoc.meta?.title).toBe(updatedMetaTitle)
    } finally {
      if (createdDraftId !== null) {
        await request
          .delete(`/api/courses/${createdDraftId}`, { headers: authHeaders })
          .catch(() => {})
      }
    }
  })

  test('Classes, Projects, Posts, Services, and Pages edit forms render all 4 tabs cleanly', async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000)
    expect(admin).not.toBeNull()

    const loginRes = await page.request.post('/api/users/login', {
      data: { email: admin!.email, password: admin!.password },
    })
    expect(loginRes.ok()).toBe(true)
    const token = ((await loginRes.json()) as { token?: string }).token ?? ''
    const authHeaders = { Authorization: `JWT ${token}` }

    const checks: Array<{ slug: string; hasViewOnWeb: boolean }> = [
      { slug: 'classes', hasViewOnWeb: false },
      { slug: 'projects', hasViewOnWeb: true },
      { slug: 'posts', hasViewOnWeb: true },
      { slug: 'pages', hasViewOnWeb: true },
    ]

    for (const check of checks) {
      const listRes = await request.get(`/api/${check.slug}?limit=1&depth=0`, {
        headers: authHeaders,
      })
      expect(listRes.ok()).toBe(true)
      const firstDoc = ((await listRes.json()) as { docs: Array<{ id: number }> }).docs[0]
      expect(firstDoc, `Expected at least 1 seeded doc in ${check.slug}`).toBeDefined()

      await page.goto(`/admin/collections/${check.slug}/${firstDoc!.id}`)
      const tabButtons = page.locator('.tabs-field__tab-button')
      await expect(tabButtons).toHaveCount(4, { timeout: 20_000 })
      const tabLabels = await tabButtons.allInnerTexts()
      expect(tabLabels.map((t) => t.trim())).toEqual(EXPECTED_TABS)
      await expect(page.getByTestId('sidebar-doc-meta')).toBeVisible()

      if (check.hasViewOnWeb) {
        await expect(page.getByTestId('view-on-web-btn')).toBeVisible()
      } else {
        await expect(page.getByTestId('view-on-web-btn')).toHaveCount(0)
      }
    }

    // Services (may have 0 seeded docs) -> verify 4 tabs on /create
    await page.goto('/admin/collections/services/create')
    const serviceTabs = page.locator('.tabs-field__tab-button')
    await expect(serviceTabs).toHaveCount(4, { timeout: 20_000 })
    const serviceLabels = await serviceTabs.allInnerTexts()
    expect(serviceLabels.map((t) => t.trim())).toEqual(EXPECTED_TABS)
    await expect(page.getByTestId('view-on-web-btn')).toHaveCount(0)
  })
})
