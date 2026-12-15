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

interface SeededOps02Fixture {
  classId: number
  className: string
  paidId: number
  paidCode: string
  heldId: number
  heldCode: string
}

function runHelper(args: string[]): string {
  return execFileSync(TSX_BIN, [EDITOR_HELPER, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseHelperJson<T>(output: string): T {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as T
}

test.describe('OPS-02 — Class progress filtering, roster panel, bulk class completion & Dashboard cards', () => {
  let admin: StaffAccount | null = null
  let editor: StaffAccount | null = null

  test.beforeAll(() => {
    admin = parseHelperJson<StaffAccount>(runHelper(['create-role', 'admin']))
    editor = parseHelperJson<StaffAccount>(runHelper(['create-role', 'editor']))
  })

  test.afterAll(() => {
    for (const staff of [editor, admin]) {
      if (staff?.id) {
        runHelper(['delete', String(staff.id)])
      }
    }
  })

  test('Admin filters "Đã kết thúc", sees Học viên column, opens finished class, completes PAID students to "Hoàn thành khóa học", updates certificateNumber, verifies Dashboard cards; Editor cannot see roster', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)
    expect(admin).not.toBeNull()
    expect(editor).not.toBeNull()

    const loginRes = await page.request.post('/api/users/login', {
      data: { email: admin!.email, password: admin!.password },
    })
    expect(loginRes.ok()).toBe(true)
    const token = ((await loginRes.json()) as { token?: string }).token ?? ''
    expect(token).toBeTruthy()
    const authHeaders = { Authorization: `JWT ${token}` }

    const suffix = `${testInfo.project.name}-${Date.now()}`
    let fixture: SeededOps02Fixture | null = null

    try {
      const [coursesRes, locationsRes] = await Promise.all([
        request.get('/api/courses?limit=1&depth=0', { headers: authHeaders }),
        request.get('/api/locations?limit=1&depth=0', { headers: authHeaders }),
      ])
      expect(coursesRes.ok()).toBe(true)
      expect(locationsRes.ok()).toBe(true)
      const courseId = ((await coursesRes.json()) as { docs: Array<{ id: number }> }).docs[0]?.id
      const locationId = ((await locationsRes.json()) as { docs: Array<{ id: number }> }).docs[0]
        ?.id
      expect(courseId).toBeTruthy()
      expect(locationId).toBeTruthy()

      fixture = parseHelperJson<SeededOps02Fixture>(
        runHelper(['seed-ops02-finished-class', String(courseId), String(locationId), suffix]),
      )

      // 1. Dashboard shows "Lớp đang đào tạo" and "Lớp đã kết thúc chưa chốt" cards
      await page.goto('/admin')
      await expect(page.getByTestId('today-card-ongoing-classes')).toBeVisible({ timeout: 20_000 })
      const uncompletedCard = page.getByTestId('today-card-uncompleted-classes')
      await expect(uncompletedCard).toBeVisible()
      await expect(uncompletedCard).toContainText('Lớp đã kết thúc chưa chốt')

      // Click "Lớp đã kết thúc chưa chốt" -> opens pre-filtered classes list
      await uncompletedCard.click()
      await expect(page).toHaveURL(/\/admin\/collections\/classes\?phase=finished&uncompleted=1/, {
        timeout: 15_000,
      })
      await expect(page.getByTestId('classes-uncompleted-banner')).toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId(`admin-class-row-${fixture.classId}`)).toBeVisible()

      // 2. Click "Đã kết thúc" pill directly and verify "Đang đào tạo" label + "Học viên" column
      await page.getByTestId('classes-phase-finished').click()
      await expect(page).toHaveURL(/phase=finished/, { timeout: 15_000 })
      await expect(page.getByTestId('classes-phase-ongoing')).toContainText('Đang đào tạo')

      const targetRow = page.getByTestId(`admin-class-row-${fixture.classId}`)
      await expect(targetRow).toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId(`class-paid-ratio-${fixture.classId}`)).toContainText(
        '1/10 đã TT',
      )
      await expect(page.getByTestId(`class-held-count-${fixture.classId}`)).toContainText(
        'Giữ chỗ: 1',
      )

      // 3. Open finished class -> verify "Học viên của lớp" panel in Tab 1
      await targetRow.locator('a').first().click()
      await expect(page).toHaveURL(new RegExp(`/admin/collections/classes/${fixture.classId}`), {
        timeout: 15_000,
      })

      const rosterPanel = page.getByTestId('class-students-panel')
      await expect(rosterPanel).toBeVisible({ timeout: 20_000 })

      // Masked phone (090****111) — full phone MUST NOT appear
      await expect(page.getByTestId(`class-student-phone-${fixture.paidCode}`)).toHaveText(
        '090****111',
      )
      await expect(rosterPanel).not.toContainText('0901234111')
      await expect(page.getByTestId(`class-student-status-${fixture.paidCode}`)).toContainText(
        'Đã thanh toán',
      )
      await expect(page.getByTestId(`class-student-status-${fixture.heldCode}`)).toContainText(
        'Đã giữ chỗ',
      )

      // 4. Click "Chốt hoàn thành cả lớp" -> confirmation dialog shows exact count -> confirm
      const completeBtn = page.getByTestId('complete-class-btn')
      await expect(completeBtn).toBeVisible()
      await expect(completeBtn).toBeEnabled()
      await completeBtn.click()

      const dialog = page.getByTestId('complete-class-dialog')
      await expect(dialog).toBeVisible()
      await expect(page.getByTestId('complete-class-dialog-summary')).toContainText('1 học viên')

      await page.getByTestId('complete-class-confirm-btn').click()

      // Result banner shown & student status updates live to "Hoàn thành khóa học"
      await expect(page.getByTestId('complete-class-result')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId(`class-student-status-${fixture.paidCode}`)).toContainText(
        'Hoàn thành khóa học',
        { timeout: 15_000 },
      )
      // Non-PAID registration remains untouched ("Đã giữ chỗ")
      await expect(page.getByTestId(`class-student-status-${fixture.heldCode}`)).toContainText(
        'Đã giữ chỗ',
      )
      // Complete button is now disabled (0 PAID remaining)
      await expect(page.getByTestId('complete-class-btn')).toBeDisabled()

      // 5. Click student row -> opens registration detail and Admin sets certificateNumber
      await page.getByTestId(`class-student-row-${fixture.paidCode}`).click()
      await expect(page).toHaveURL(
        new RegExp(`/admin/collections/registrations/${fixture.paidId}`),
        {
          timeout: 15_000,
        },
      )
      const certCode = `BAY-OPS02-${Date.now()}`
      await page.getByTestId('certificate-input').fill(certCode)
      await page.getByTestId('certificate-save-btn').click()
      await expect(page.getByTestId('workspace-certificate-number')).toHaveText(certCode, {
        timeout: 15_000,
      })

      // Re-open class -> certificate number appears in roster table
      await page.goto(`/admin/collections/classes/${fixture.classId}`)
      await expect(page.getByTestId(`class-student-cert-${fixture.paidCode}`)).toHaveText(
        certCode,
        {
          timeout: 20_000,
        },
      )

      // 6. Editor cannot see "Học viên của lớp" panel at all
      const editorLogin = await page.request.post('/api/users/login', {
        data: { email: editor!.email, password: editor!.password },
      })
      expect(editorLogin.ok()).toBe(true)
      await page.goto(`/admin/collections/classes/${fixture.classId}`)
      await expect(page.locator('input[name="name"]')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('class-students-panel')).toHaveCount(0)
    } finally {
      if (fixture) {
        runHelper([
          'cleanup-ops02-finished-class',
          String(fixture.classId),
          String(fixture.paidId),
          String(fixture.heldId),
        ])
      }
    }
  })
})
