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

test.describe('E6-03 — Create draft class from ready waitlist group & live calling list (AC-WL-04)', () => {
  let fixture: WaitlistFixture | null = null
  const createdClassIds: number[] = []

  test.beforeAll(({}, workerInfo) => {
    const isMobile = workerInfo.project.name === 'mobile'
    const suffix = `${workerInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    fixture = parseHelperJson<WaitlistFixture>(
      runHelper([
        'setup-waitlist-fixture',
        encodeBase64Json({
          suffix,
          locationIndex: isMobile ? 1 : 0,
          preferredMonth: isMobile ? '2028-10' : '2028-09',
          phonePrefix: isMobile ? '0924' : '0923',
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
        classIds: createdClassIds,
        registrationIds: fixture.registrationIds,
        userIds: [fixture.admin.id],
      }),
    ])
    createdClassIds.length = 0
    fixture = null
  })

  test('Admin clicks "Tạo lớp" on ready group, verifies prefilled course/location, saves draft, and sees live WAITING calling list without mutating tickets', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000)
    expect(fixture).not.toBeNull()
    const current = fixture!
    const isMobile = testInfo.project.name === 'mobile'
    const groupKey = `${current.courseId}:${current.locationId}:${current.preferredMonth}`

    const loginRes = await page.request.post('/api/users/login', {
      data: { email: current.admin.email, password: current.admin.password },
    })
    expect(loginRes.ok()).toBe(true)

    // 1. Open Dashboard & click "Tạo lớp" on the ready waitlist group
    await page.goto('/admin')
    const createBtn = page.getByTestId(`waitlist-create-class-${groupKey}`)
    await expect(createBtn).toBeVisible({ timeout: 20_000 })
    await createBtn.click()

    // 2. Verify prefilled Payload class create screen (course, location, day-1 startDate)
    await expect(page).toHaveURL(
      new RegExp(
        `/admin/collections/classes/create\\?.*fromWaitlist=1.*course=${current.courseId}.*location=${current.locationId}.*month=${current.preferredMonth}`,
      ),
      { timeout: 15_000 },
    )
    const banner = page.getByTestId('class-waitlist-prefill-banner')
    await expect(banner).toBeVisible({ timeout: 15_000 })
    await expect(banner).toContainText(current.courseTitle)
    await expect(banner).toContainText(current.locationName)

    await expect(page.locator('#field-course')).toContainText(current.courseTitle, {
      timeout: 15_000,
    })
    await expect(page.locator('#field-location')).toContainText(current.locationName, {
      timeout: 15_000,
    })

    // 3. Fill capacity & price, then save as DRAFT (never publish!)
    await page.locator('#field-capacity').fill('10')
    await page.locator('#field-priceVnd').fill('7500000')

    const saveDraftBtn = page.locator('#action-save-draft')
    await expect(saveDraftBtn).toBeEnabled({ timeout: 10_000 })
    await saveDraftBtn.click()

    // 4. Redirects to saved draft class edit screen -> capture ID for cleanup & verify calling list
    await expect(page).toHaveURL(/\/admin\/collections\/classes\/\d+/, { timeout: 20_000 })
    const match = /\/admin\/collections\/classes\/(\d+)/.exec(page.url())
    expect(match?.[1]).toBeTruthy()
    const createdClassId = Number(match![1])
    createdClassIds.push(createdClassId)

    const callList = page.getByTestId('class-waitlist-call-list')
    await expect(callList).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId('class-waitlist-call-count')).toContainText(
      `${current.threshold} phiếu đang chờ`,
    )
    await expect(callList).toContainText(current.secretCustomerName)
    await expect(callList).toContainText(current.secretCustomerPhone)

    if (isMobile) {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow).toBeLessThanOrEqual(2)
    }

    // 5. AC-WL-04: Verify saved class stays draft AND waiting registration was NOT auto-held/assigned
    const classApiRes = await page.request.get(`/api/classes/${createdClassId}?draft=true`)
    expect(classApiRes.ok()).toBe(true)
    const classDoc = (await classApiRes.json()) as {
      _status?: string
      waitlistOrigin?: { month?: string | null; createdFromGroupAt?: string | null }
    }
    expect(classDoc._status).toBe('draft')
    expect(classDoc.waitlistOrigin?.month).toBe(current.preferredMonth)
    expect(classDoc.waitlistOrigin?.createdFromGroupAt).toBeTruthy()

    const firstRegRes = await page.request.get(`/api/registrations/${current.registrationIds[0]}`)
    expect(firstRegRes.ok()).toBe(true)
    const firstReg = (await firstRegRes.json()) as { status?: string; class?: unknown }
    expect(firstReg.status).toBe('WAITING')
    expect(firstReg.class ?? null).toBeNull()
  })
})
