import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, request as playwrightRequest, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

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

test.describe('ACC-01 — Student accounts, feature flag, auth pages, isolation & admin', () => {
  test('enforces feature flag OFF (404 + hidden login button), full student lifecycle, cross-student REST/GraphQL isolation, /admin denial, and admin linking', async ({
    browser,
    baseURL,
  }, testInfo) => {
    test.setTimeout(120_000)
    const isMobile = testInfo.project.name === 'mobile'
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const studentAEmail = `e2e.acc01.a.${unique}@example.com`
    const studentBEmail = `e2e.acc01.b.${unique}@example.com`
    const studentAPhone = `091${String(Date.now()).slice(-7)}`
    const studentBPhone = `092${String(Date.now()).slice(-7)}`
    const admin = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'admin']),
    )

    const adminApi = await playwrightRequest.newContext({ baseURL })
    const adminLogin = await adminApi.post('/api/users/login', {
      data: { email: admin.email, password: admin.password },
    })
    expect(adminLogin.ok()).toBe(true)
    const adminToken = ((await adminLogin.json()) as { token?: string }).token ?? ''

    const currentSettingsRes = await adminApi.get('/api/globals/site-settings', {
      headers: { Authorization: `JWT ${adminToken}` },
    })
    expect(currentSettingsRes.ok()).toBe(true)
    const currentSettings = (await currentSettingsRes.json()) as {
      features?: { store?: boolean; onlinePayment?: boolean; accounts?: boolean }
    }
    const initialFlagState = currentSettings?.features?.accounts === true

    const setAccountsViaApi = async (enabled: boolean) => {
      const res = await adminApi.post('/api/globals/site-settings', {
        headers: { Authorization: `JWT ${adminToken}` },
        data: {
          features: {
            store: currentSettings?.features?.store === true,
            onlinePayment: currentSettings?.features?.onlinePayment === true,
            accounts: enabled,
          },
        },
      })
      expect(res.ok()).toBe(true)
    }

    // Start test with features.accounts = false through the live server so Next.js layout cache revalidates
    await setAccountsViaApi(false)

    const ctxAnon = await browser.newContext({
      baseURL,
      viewport: testInfo.project.use.viewport,
    })
    const ctxStudentA = await browser.newContext({
      baseURL,
      viewport: testInfo.project.use.viewport,
    })
    const ctxStudentB = await browser.newContext({
      baseURL,
      viewport: testInfo.project.use.viewport,
    })
    const ctxAdmin = await browser.newContext({
      baseURL,
      viewport: testInfo.project.use.viewport,
    })

    try {
      // ------------------------------------------------------------------
      // 1. Flag OFF: /register/, /login/, /account/ -> 404, no Login button
      // ------------------------------------------------------------------
      const anonPage = await ctxAnon.newPage()
      for (const route of ['/register/', '/login/', '/account/']) {
        const res = await anonPage.goto(route, { waitUntil: 'domcontentloaded' })
        expect(res?.status(), `${route} must return 404 when features.accounts=false`).toBe(404)
      }

      await anonPage.goto('/', { waitUntil: 'networkidle' })
      if (isMobile) {
        await expect(anonPage.getByTestId('mobile-login-link')).toHaveCount(0)
        await anonPage.locator('button[aria-label="Mở menu điều hướng"]').click()
        await expect(anonPage.getByTestId('mobile-login-link')).toHaveCount(0)
        await anonPage.keyboard.press('Escape')
      } else {
        await expect(anonPage.getByTestId('header-login-link')).toHaveCount(0)
      }

      // ------------------------------------------------------------------
      // 2. Enable features.accounts = true via Admin global update (revalidates layout cache)
      // ------------------------------------------------------------------
      await setAccountsViaApi(true)

      // Reload homepage -> "Đăng nhập" button appears
      await anonPage.goto('/', { waitUntil: 'networkidle' })
      if (isMobile) {
        await anonPage.locator('button[aria-label="Mở menu điều hướng"]').click()
        await expect(anonPage.getByTestId('mobile-login-link')).toBeVisible()
        await anonPage.keyboard.press('Escape')
      } else {
        await expect(anonPage.getByTestId('header-login-link')).toBeVisible()
      }

      // ------------------------------------------------------------------
      // 3. Register Student A via /register/ -> auto-login -> /account/ (empty state)
      // ------------------------------------------------------------------
      const pageA = await ctxStudentA.newPage()
      await pageA.goto('/register/', { waitUntil: 'networkidle' })

      // Verify noindex meta tag
      await expect(pageA.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i)

      await pageA.locator('#register-fullName').fill('Nguyễn Hoàng An')
      await pageA.locator('#register-email').fill(studentAEmail)
      await pageA.locator('#register-phone').fill(studentAPhone)
      await pageA.locator('#register-password').fill('StudentPass123')
      await pageA.locator('#register-confirmPassword').fill('StudentPass123')
      await pageA.locator('#register-consent').check()
      await pageA.getByTestId('register-submit-btn').click()

      await expect(pageA).toHaveURL(/\/account\/?$/, { timeout: 20_000 })
      await expect(pageA.getByTestId('account-courses-empty')).toBeVisible()
      await expect(pageA.getByTestId('account-courses-empty')).toContainText('Khám phá khóa học')

      // Student A CANNOT enter /admin (Payload redirects to /admin/unauthorized or /admin/login)
      await pageA.goto('/admin', { waitUntil: 'domcontentloaded' })
      await expect(pageA).toHaveURL(/\/admin\/(login|unauthorized)/, { timeout: 15_000 })
      await expect(pageA.getByTestId('dashboard-today-tasks')).toHaveCount(0)

      // ------------------------------------------------------------------
      // 4. Signed-in Student A registers for a course -> auto-linked in /account/
      // ------------------------------------------------------------------
      await pageA.goto('/courses/chung-chi-uav-hang-a/', { waitUntil: 'networkidle' })
      const registerCta = pageA.locator('[data-testid="registration-cta"] button').first()
      await expect(registerCta).toBeVisible({ timeout: 15_000 })
      await registerCta.click()

      // Wait > 3s for anti-spam minimum fill time
      await pageA.waitForTimeout(3200)
      const modalForm = pageA.locator('[role="dialog"] form').first()
      await expect(modalForm).toBeVisible({ timeout: 10_000 })
      await modalForm.locator('input[name="fullName"]').fill('Nguyễn Hoàng An')
      await modalForm.locator('input[name="phone"]').fill(studentAPhone)
      await modalForm.locator('input[name="consentConfirmed"]').check()
      await modalForm.locator('button[type="submit"]').click()

      await expect(pageA.locator('text=/BAY-\\d{4}-[A-Z0-9]{4}/').first()).toBeVisible({
        timeout: 15_000,
      })

      // Check /account/ -> "Khóa học của tôi" shows the new registration!
      await pageA.goto('/account/', { waitUntil: 'networkidle' })
      await expect(pageA.getByTestId('account-courses-list')).toBeVisible()
      const courseCards = pageA.getByTestId('account-registration-card')
      await expect(courseCards).toHaveCount(1)

      // ------------------------------------------------------------------
      // 5. Logout, failed login generic error, ?next= open-redirect prevention
      // ------------------------------------------------------------------
      await pageA.getByTestId('account-logout-btn').click()
      await expect(pageA).toHaveURL(/^https?:\/\/[^/]+\/$/, { timeout: 15_000 })

      // Visiting /account/ while signed out redirects to /login/?next=/account/
      await pageA.goto('/account/', { waitUntil: 'domcontentloaded' })
      await expect(pageA).toHaveURL(/\/login\/\?next=(%2F|\/)account(%2F|\/)/, { timeout: 15_000 })

      // 1 failed login shows generic Vietnamese error
      await pageA.locator('#login-email').fill(studentAEmail)
      await pageA.locator('#login-password').fill('WrongPassword999')
      await pageA.getByTestId('login-submit-btn').click()
      await expect(pageA.getByTestId('login-form-error')).toHaveText(
        'Email hoặc mật khẩu không đúng.',
      )

      // Open redirect blocked: ?next=https://evil.com/phish lands on /account/
      await pageA.goto('/login/?next=https://evil.com/phish', { waitUntil: 'networkidle' })
      await pageA.locator('#login-email').fill(studentAEmail)
      await pageA.locator('#login-password').fill('StudentPass123')
      await pageA.getByTestId('login-submit-btn').click()
      await expect(pageA).toHaveURL(/\/account\/?$/, { timeout: 15_000 })

      // ------------------------------------------------------------------
      // 6. Student B isolation (UI + REST + GraphQL)
      // ------------------------------------------------------------------
      const pageB = await ctxStudentB.newPage()
      await pageB.goto('/register/', { waitUntil: 'networkidle' })
      await pageB.locator('#register-fullName').fill('Trần Minh Bình')
      await pageB.locator('#register-email').fill(studentBEmail)
      await pageB.locator('#register-phone').fill(studentBPhone)
      await pageB.locator('#register-password').fill('StudentPassB123')
      await pageB.locator('#register-confirmPassword').fill('StudentPassB123')
      await pageB.locator('#register-consent').check()
      await pageB.getByTestId('register-submit-btn').click()

      await expect(pageB).toHaveURL(/\/account\/?$/, { timeout: 20_000 })
      // Student B sees EMPTY courses (cannot see Student A's registration)
      await expect(pageB.getByTestId('account-courses-empty')).toBeVisible()

      // REST isolation as Student B
      const restRegsB = await ctxStudentB.request.get('/api/registrations')
      expect(restRegsB.ok()).toBe(true)
      const restRegsBJson = (await restRegsB.json()) as { docs?: unknown[] }
      expect(restRegsBJson.docs ?? []).toHaveLength(0)

      const restStudentsB = await ctxStudentB.request.get('/api/students')
      expect(restStudentsB.ok()).toBe(true)
      const restStudentsBJson = (await restStudentsB.json()) as {
        docs?: Array<{ email?: string; hash?: unknown; salt?: unknown }>
      }
      expect(restStudentsBJson.docs ?? []).toHaveLength(1)
      expect(restStudentsBJson.docs?.[0]?.email).toBe(studentBEmail.toLowerCase())
      expect(restStudentsBJson.docs?.[0]?.hash).toBeUndefined()
      expect(restStudentsBJson.docs?.[0]?.salt).toBeUndefined()

      // GraphQL isolation as Student B
      const gqlRes = await ctxStudentB.request.post('/api/graphql', {
        data: {
          query: `query {
            Registrations { docs { id code fullName } }
            Students { docs { id email fullName } }
          }`,
        },
      })
      expect(gqlRes.ok()).toBe(true)
      const gqlJson = (await gqlRes.json()) as {
        data?: {
          Registrations?: { docs?: Array<{ id: number }> }
          Students?: { docs?: Array<{ email?: string }> }
        }
      }
      expect(gqlJson.data?.Registrations?.docs ?? []).toHaveLength(0)
      expect(gqlJson.data?.Students?.docs ?? []).toHaveLength(1)
      expect(gqlJson.data?.Students?.docs?.[0]?.email).toBe(studentBEmail.toLowerCase())

      // ------------------------------------------------------------------
      // 7. Admin sees Students in "Học viên & Đăng ký" & linked student on Registration
      // ------------------------------------------------------------------
      const adminPage = await ctxAdmin.newPage()
      const adminLoginRes = await ctxAdmin.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(adminLoginRes.ok()).toBe(true)

      await adminPage.goto('/admin/collections/students', { waitUntil: 'networkidle' })
      await expect(adminPage.locator('body')).toContainText(studentAEmail.toLowerCase(), {
        timeout: 15_000,
      })

      // Check registration detail shows "Tài khoản học viên" field
      const adminRegListRes = await ctxAdmin.request.get(
        `/api/registrations?where[phone][equals]=${studentAPhone}&limit=1`,
      )
      const adminRegListJson = (await adminRegListRes.json()) as {
        docs?: Array<{ id: number }>
      }
      const regAId = adminRegListJson.docs?.[0]?.id
      expect(regAId).toBeTruthy()
      await adminPage.goto(`/admin/collections/registrations/${regAId}`, {
        waitUntil: 'networkidle',
      })
      await expect(adminPage.getByTestId('workspace-linked-student')).toContainText(
        'Nguyễn Hoàng An',
      )
      await expect(adminPage.getByTestId('workspace-student-select')).toBeVisible()
    } finally {
      await ctxAnon.close().catch(() => {})
      await ctxStudentA.close().catch(() => {})
      await ctxStudentB.close().catch(() => {})
      await ctxAdmin.close().catch(() => {})

      // Restore feature flag via live Admin API so Next.js cache tag revalidates cleanly
      try {
        await setAccountsViaApi(initialFlagState)
      } catch {
        runHelper(['set-accounts-feature', String(initialFlagState)])
      } finally {
        await adminApi.dispose().catch(() => {})
      }

      runHelper(['delete-student', studentAEmail])
      runHelper(['delete-student', studentBEmail])
      runHelper(['delete', String(admin.id)])
    }
  })
})
