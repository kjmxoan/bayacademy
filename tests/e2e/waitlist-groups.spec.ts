import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

interface WaitlistFixture {
  admin: { id: number; email: string; password: string }
  courseId: number
  courseTitle: string
  locationId: number
  locationName: string
  preferredMonth: string
  threshold: number
  registrationIds: number[]
  secretCustomerName: string
  secretCustomerPhone: string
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

function encodeBase64Json(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64')
}

test.describe('E6-01 + E6-02 — Dashboard waitlist ready groups block & pre-filtered list', () => {
  let fixture: WaitlistFixture | null = null

  test.beforeAll(({}, workerInfo) => {
    const isMobile = workerInfo.project.name === 'mobile'
    const suffix = `${workerInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    fixture = parseHelperJson<WaitlistFixture>(
      runHelper([
        'setup-waitlist-fixture',
        encodeBase64Json({
          suffix,
          locationIndex: isMobile ? 1 : 0,
          preferredMonth: isMobile ? '2028-08' : '2028-07',
          phonePrefix: isMobile ? '0922' : '0921',
        }),
      ]),
    )
  })

  test.afterAll(() => {
    if (!fixture) {
      return
    }
    runHelper([
      'teardown-waitlist-fixture',
      encodeBase64Json({
        registrationIds: fixture.registrationIds,
        userIds: [fixture.admin.id],
      }),
    ])
    fixture = null
  })

  test('Admin sees ready waitlist group on Dashboard without PII and opens pre-filtered WAITING list via "Xem danh sách"', async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000)
    expect(fixture).not.toBeNull()
    const current = fixture!
    const isMobile = testInfo.project.name === 'mobile'
    const groupKey = `${current.courseId}:${current.locationId}:${current.preferredMonth}`
    const expectedMonthLabel = isMobile ? 'Tháng 08/2028' : 'Tháng 07/2028'

    const loginRes = await page.request.post('/api/users/login', {
      data: { email: current.admin.email, password: current.admin.password },
    })
    expect(loginRes.ok()).toBe(true)

    await page.goto('/admin')
    const waitlistSection = page.getByTestId('dashboard-waitlist-groups')
    await expect(waitlistSection).toBeVisible({ timeout: 20_000 })

    const groupRow = page.getByTestId(`waitlist-ready-group-${groupKey}`)
    await expect(groupRow).toBeVisible({ timeout: 15_000 })
    await expect(groupRow).toContainText(current.courseTitle)
    await expect(groupRow).toContainText(current.locationName)
    await expect(groupRow).toContainText(expectedMonthLabel)
    await expect(page.getByTestId(`waitlist-ready-ratio-${groupKey}`)).toHaveText(
      `${current.threshold} / ${current.threshold}`,
    )

    // Zero customer PII in ready group row & Admin sees "Tạo lớp" action (E6-03)
    const readyCardText = await page.getByTestId('waitlist-ready-card').innerText()
    expect(readyCardText).not.toContain(current.secretCustomerName)
    expect(readyCardText).not.toContain(current.secretCustomerPhone)
    await expect(page.getByTestId(`waitlist-create-class-${groupKey}`)).toBeVisible()

    if (isMobile) {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow).toBeLessThanOrEqual(2)
    }

    // Click "Xem danh sách" -> opens pre-filtered E5-08 registration list
    await page.getByTestId(`waitlist-view-list-${groupKey}`).click()
    await expect(page).toHaveURL(
      new RegExp(
        `/admin/collections/registrations\\?.*status=WAITING.*course=${current.courseId}.*location=${current.locationId}.*month=${current.preferredMonth}`,
      ),
      { timeout: 15_000 },
    )
    expect(page.url()).not.toContain(current.secretCustomerPhone)

    await expect(page.getByTestId('registration-list-workspace')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('reg-filter-status')).toHaveValue('WAITING')
    await expect(page.getByTestId('reg-filter-course')).toHaveValue(String(current.courseId))
    await expect(page.getByTestId('reg-filter-location')).toHaveValue(String(current.locationId))
    await expect(page.getByTestId('reg-filter-month')).toHaveValue(current.preferredMonth)
    await expect(page.getByTestId('reg-list-total')).toHaveText(`${current.threshold} phiếu`)
  })
})
