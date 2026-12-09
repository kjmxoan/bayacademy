import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { expect, test } from '@playwright/test'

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

test.describe('E5-08 — Registration list workspace & 1-screen detail view (desktop + mobile 375px)', () => {
  test('Consultant filters "Phiếu của tôi", searches phone in multiple formats without leaking PII to URL, opens 1-screen detail, copies Zalo message, adds quick note to timeline, and verifies mobile layout', async ({
    context,
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)

    const isMobile = testInfo.project.name === 'mobile'
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const digits = String(Date.now()).slice(-6)
    const ownPhone = isMobile ? `0971${digits}` : `0972${digits}`
    const ownPhoneWithSpaces = `${ownPhone.slice(0, 4)} ${ownPhone.slice(4, 7)} ${ownPhone.slice(7)}`
    const ownPhonePlus84 = `+84${ownPhone.slice(1)}`
    const otherPhone = isMobile ? `0973${digits}` : `0974${digits}`
    const unassignedPhone = isMobile ? `0975${digits}` : `0976${digits}`

    const admin = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'admin']),
    )
    const consultantA = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'consultant']),
    )
    const consultantB = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'consultant']),
    )

    let locationId: number | null = null
    let courseId: number | null = null
    let classId: number | null = null
    const regIds: number[] = []

    try {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])

      const adminLoginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(adminLoginRes.ok()).toBe(true)
      const adminToken = ((await adminLoginRes.json()) as { token?: string }).token ?? ''
      const adminHeaders = { Authorization: `JWT ${adminToken}` }

      // Configure bank account in site-settings so VietQR & Zalo copy message include full bank details
      const bankConfigRes = await request.post('/api/globals/site-settings', {
        headers: adminHeaders,
        data: {
          bank: {
            bankBin: '970436',
            accountNumber: '0123456789',
            accountName: 'CONG TY BAY ACADEMY',
          },
        },
      })
      expect(bankConfigRes.ok()).toBe(true)

      const locRes = await request.post('/api/locations', {
        headers: adminHeaders,
        data: {
          name: `Sân bay E5-08 ${suffix}`,
          slug: `e5-08-loc-${suffix}`,
          city: 'Hà Nội',
          active: true,
        },
      })
      expect(locRes.ok()).toBe(true)
      locationId = ((await locRes.json()) as { doc: { id: number } }).doc.id

      const courseTitle = `[E2E] Khóa FPV Workspace ${suffix}`
      const courseRes = await request.post('/api/courses', {
        headers: adminHeaders,
        data: {
          title: courseTitle,
          slug: `e2e-ws-${suffix}`,
          summary: 'Khóa kiểm thử màn danh sách và chi tiết phiếu E5-08.',
          acceptsWaitlist: true,
          availableLocations: [locationId],
          _status: 'published',
        },
      })
      expect(courseRes.ok()).toBe(true)
      courseId = ((await courseRes.json()) as { doc: { id: number } }).doc.id

      const className = `Lớp FPV K08 ${suffix}`
      const classRes = await request.post('/api/classes', {
        headers: adminHeaders,
        data: {
          name: className,
          course: courseId,
          location: locationId,
          startDate: '2027-04-20T01:00:00.000Z',
          capacity: 8,
          priceVnd: 7_500_000,
          _status: 'published',
        },
      })
      expect(classRes.ok()).toBe(true)
      classId = ((await classRes.json()) as { doc: { id: number } }).doc.id

      // Seed 3 registrations:
      // 1) HELD assigned to Consultant A with partial payment 5,000,000 -> remaining 2,500,000
      const regMinePayload = Buffer.from(
        JSON.stringify({
          fullName: 'Nguyễn Minh Hải',
          phone: ownPhone,
          courseId,
          classId,
          status: 'HELD',
          assignedToId: consultantA.id,
          amountDueVnd: 7_500_000,
        }),
        'utf8',
      ).toString('base64')
      const regMine = parseHelperJson<{ id: number; code: string }>(
        runHelper(['create-registration-with-status', regMinePayload]),
      )
      regIds.push(regMine.id)

      // Record 5,000,000 partial payment on regMine via Admin API
      const payRes = await request.post('/api/payments', {
        headers: adminHeaders,
        data: {
          registration: regMine.id,
          amountVnd: 5_000_000,
          method: 'bank_transfer',
          paidAt: '2026-12-09T03:00:00.000Z',
          bankRef: 'FT261209WS1',
          note: 'Đặt cọc đợt 1',
        },
      })
      expect(payRes.ok()).toBe(true)

      // 2) Unassigned NEW ticket
      const regUnassignedRes = await request.post('/api/registrations', {
        headers: adminHeaders,
        data: {
          type: 'waitlist',
          fullName: `Khách Chưa Nhận ${suffix}`,
          phone: unassignedPhone,
          course: courseId,
          source: 'web',
          consentConfirmed: true,
        },
      })
      expect(regUnassignedRes.ok()).toBe(true)
      const regUnassigned = (
        (await regUnassignedRes.json()) as { doc: { id: number; code: string } }
      ).doc
      regIds.push(regUnassigned.id)

      // 3) Ticket assigned to Consultant B (Consultant A MUST NEVER see it)
      const regOtherRes = await request.post('/api/registrations', {
        headers: adminHeaders,
        data: {
          type: 'class',
          fullName: `Khách Của B ${suffix}`,
          phone: otherPhone,
          course: courseId,
          class: classId,
          assignedTo: consultantB.id,
          source: 'zalo',
          consentConfirmed: true,
        },
      })
      expect(regOtherRes.ok()).toBe(true)
      const regOther = ((await regOtherRes.json()) as { doc: { id: number; code: string } }).doc
      regIds.push(regOther.id)

      // 1. Log in as Consultant A and open /admin/collections/registrations
      const loginARes = await page.request.post('/api/users/login', {
        data: { email: consultantA.email, password: consultantA.password },
      })
      expect(loginARes.ok()).toBe(true)

      await page.goto('/admin/collections/registrations')
      await expect(page.getByTestId('registration-list-workspace')).toBeVisible({ timeout: 20_000 })

      // Check 375px mobile list view has zero horizontal overflow
      if (isMobile) {
        const listOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        )
        expect(listOverflow).toBeLessThanOrEqual(2)
      }

      // Consultant A filters "Phiếu của tôi" -> sees regMine, hides unassigned & Consultant B's ticket
      await page.getByTestId('reg-filter-mine').click()
      const linkTestId = `reg-link-${regMine.code}`
      await expect(page.getByTestId(linkTestId)).toBeVisible({ timeout: 15_000 })
      await expect(page.getByText(regUnassigned.code)).toHaveCount(0)
      await expect(page.getByText(regOther.code)).toHaveCount(0)
      await expect(page.getByTestId('registration-list-workspace')).toContainText('2.500.000 ₫')

      // 2. Search phone with spaces ("097x xxx xxx") -> finds regMine & NEVER leaks phone into URL
      await page.getByTestId('reg-search-input').fill(ownPhoneWithSpaces)
      await page.getByTestId('reg-search-submit').click()
      await expect(page.getByTestId(linkTestId)).toBeVisible({ timeout: 15_000 })
      expect(page.url()).not.toContain(ownPhone)
      expect(page.url()).not.toContain(digits)

      // Search phone with "+84" prefix -> still finds regMine & NEVER leaks phone into URL
      await page.getByTestId('reg-search-input').fill(ownPhonePlus84)
      await page.getByTestId('reg-search-submit').click()
      await expect(page.getByTestId(linkTestId)).toBeVisible({ timeout: 15_000 })
      expect(page.url()).not.toContain(ownPhone)
      expect(page.url()).not.toContain(digits)

      // 3. Open 1-screen detail view by clicking registration code
      await page.getByTestId(linkTestId).click()
      await expect(page.getByTestId('registration-detail-workspace')).toBeVisible({
        timeout: 20_000,
      })

      // Verify customer links & panels
      await expect(page.getByTestId('workspace-call-link')).toHaveAttribute(
        'href',
        `tel:${ownPhone}`,
      )
      await expect(page.getByTestId('workspace-zalo-link')).toHaveAttribute(
        'href',
        `https://zalo.me/${ownPhone}`,
      )
      await expect(page.getByTestId('registration-assignment-panel')).toBeVisible()
      await expect(page.getByTestId('registration-transition-panel')).toBeVisible()
      await expect(page.getByTestId('registration-payment-panel')).toBeVisible()
      await expect(page.getByTestId('vietqr-image')).toBeVisible()

      // Verify responsive layout: desktop 2 columns side-by-side, mobile 375px stacked 1 column with zero overflow
      const leftBox = await page.getByTestId('workspace-left-col').boundingBox()
      const rightBox = await page.getByTestId('workspace-right-col').boundingBox()
      expect(leftBox).not.toBeNull()
      expect(rightBox).not.toBeNull()
      if (leftBox && rightBox) {
        if (isMobile) {
          expect(rightBox.y).toBeGreaterThan(leftBox.y)
          expect(Math.abs(rightBox.x - leftBox.x)).toBeLessThanOrEqual(4)
          const detailOverflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          )
          expect(detailOverflow).toBeLessThanOrEqual(2)
        } else {
          expect(rightBox.x).toBeGreaterThan(leftBox.x)
        }
      }

      // 4. Click "Copy nội dung gửi Zalo" -> shows "Đã copy" & clipboard contains exact code + remaining 2.500.000 ₫ + bank details (no customer phone)
      await page.getByTestId('copy-zalo-message-btn').click()
      await expect(page.getByTestId('copy-zalo-feedback')).toContainText('Đã copy')

      const clipboardText = await page.evaluate(() => navigator.clipboard.readText())
      expect(clipboardText).toContain(courseTitle)
      expect(clipboardText).toContain(className)
      expect(clipboardText).toContain('20/04/2027')
      expect(clipboardText).toContain('2.500.000 ₫')
      expect(clipboardText).toContain('0123456789')
      expect(clipboardText).toContain('CONG TY BAY ACADEMY')
      expect(clipboardText).toContain(regMine.code)
      expect(clipboardText).not.toContain(ownPhone)

      // 5. Add a quick note directly on the timeline -> appears immediately at the top & persists after reload
      const noteText = `Đã gọi nhắc học viên chuyển nốt 2,5 triệu (${suffix})`
      await page.getByTestId('quick-note-input').fill(noteText)
      await page.getByTestId('quick-note-submit').click()
      await expect(page.getByTestId('quick-note-success')).toBeVisible({ timeout: 15_000 })

      const firstTimelineItem = page.getByTestId('registration-timeline').locator('article').first()
      await expect(firstTimelineItem).toContainText(noteText)

      // Optional screenshot capture when E2E_CAPTURE_SCREENSHOTS=1
      if (process.env.E2E_CAPTURE_SCREENSHOTS === '1') {
        const screenshotDir = path.resolve(process.cwd(), 'docs/design/screenshots')
        fs.mkdirSync(screenshotDir, { recursive: true })
        const fileName = isMobile
          ? 'e5-08-registration-detail-mobile.png'
          : 'e5-08-registration-detail-desktop.png'
        await page.screenshot({
          path: path.join(screenshotDir, fileName),
          fullPage: true,
        })
      }

      // Reload & verify timeline persistence
      await page.reload()
      await expect(
        page.getByTestId('registration-timeline').locator('article').first(),
      ).toContainText(noteText, { timeout: 15_000 })
    } finally {
      for (const id of regIds) {
        runHelper(['delete-registration', String(id)])
      }
      if (classId !== null || locationId !== null) {
        const loginRes = await request
          .post('/api/users/login', {
            data: { email: admin.email, password: admin.password },
          })
          .catch(() => null)
        if (loginRes && loginRes.ok()) {
          const token = ((await loginRes.json()) as { token?: string }).token ?? ''
          const headers = { Authorization: `JWT ${token}` }
          if (classId !== null) {
            await request.delete(`/api/classes/${classId}`, { headers }).catch(() => {})
          }
          if (courseId !== null) {
            runHelper(['delete-course', String(courseId)])
          }
          if (locationId !== null) {
            await request.delete(`/api/locations/${locationId}`, { headers }).catch(() => {})
          }
        }
      } else if (courseId !== null) {
        runHelper(['delete-course', String(courseId)])
      }
      runHelper(['delete', String(consultantB.id)])
      runHelper(['delete', String(consultantA.id)])
      runHelper(['delete', String(admin.id)])
    }
  })
})
