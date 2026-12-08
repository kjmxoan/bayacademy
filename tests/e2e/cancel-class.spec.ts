import { execFileSync } from 'node:child_process'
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

function futureIso(daysFromNow: number): string {
  return new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000).toISOString()
}

test.describe('E4-04 — Admin class cancellation with affected-students confirmation (BR-CLS-06, AC-CLS-04)', () => {
  test('Admin cancels a class through the confirmation dialog: lists HELD & PAID without phone, releases HELD -> CONTACTED, marks PAID needsRefundOrTransfer, and hides class publicly', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)

    const isMobile = testInfo.project.name === 'mobile'
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'admin']),
    )
    const consultant = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'consultant']),
    )
    const phoneDigits = String(Date.now()).slice(-6)
    const heldPhone = isMobile ? `0951${phoneDigits}` : `0952${phoneDigits}`
    const paidPhone = isMobile ? `0953${phoneDigits}` : `0954${phoneDigits}`

    let token = ''
    let courseId: number | null = null
    let classId: number | null = null
    const regIds: number[] = []

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      expect(token.length).toBeGreaterThan(0)
      const authHeaders = { Authorization: `JWT ${token}` }

      const locRes = await request.get('/api/locations?limit=1&depth=0', { headers: authHeaders })
      const locationId = ((await locRes.json()) as { docs: Array<{ id: number }> }).docs[0]?.id
      expect(locationId).toBeDefined()

      const courseSlug = `e2e-cancel-class-${suffix}`
      const courseRes = await request.post('/api/courses', {
        headers: authHeaders,
        data: {
          title: `[E2E] Khóa Hủy Lớp ${suffix}`,
          slug: courseSlug,
          summary: 'Khóa kiểm thử hủy lớp có xác nhận học viên bị ảnh hưởng E4-04.',
          acceptsWaitlist: true,
          availableLocations: [locationId],
          referencePriceVnd: 7_500_000,
          _status: 'published',
        },
      })
      expect(courseRes.ok()).toBe(true)
      courseId = ((await courseRes.json()) as { doc: { id: number } }).doc.id

      const className = `[E2E] Lớp Sắp Hủy ${suffix}`
      const classRes = await request.post('/api/classes', {
        headers: authHeaders,
        data: {
          name: className,
          course: courseId,
          location: locationId,
          startDate: futureIso(20),
          scheduleNote: 'T7–CN, 08:00–11:30',
          capacity: 5,
          priceVnd: 7_800_000,
          manuallyClosed: false,
          postponed: false,
          _status: 'published',
        },
      })
      expect(classRes.ok()).toBe(true)
      classId = ((await classRes.json()) as { doc: { id: number } }).doc.id

      // Seed 1 HELD registration and 1 PAID registration on this class
      const heldReg = parseHelperJson<{ id: number; code: string }>(
        runHelper([
          'create-registration-with-status',
          Buffer.from(
            JSON.stringify({
              fullName: `Học Viên Giữ Chỗ ${suffix}`,
              phone: heldPhone,
              courseId,
              classId,
              status: 'HELD',
              assignedToId: consultant.id,
              amountDueVnd: 7_800_000,
            }),
            'utf8',
          ).toString('base64'),
        ]),
      )
      regIds.push(heldReg.id)

      const paidReg = parseHelperJson<{ id: number; code: string }>(
        runHelper([
          'create-registration-with-status',
          Buffer.from(
            JSON.stringify({
              fullName: `Học Viên Đã Đóng ${suffix}`,
              phone: paidPhone,
              courseId,
              classId,
              status: 'PAID',
              amountDueVnd: 7_800_000,
            }),
            'utf8',
          ).toString('base64'),
        ]),
      )
      regIds.push(paidReg.id)

      // 1. Direct API update to publishStatus = 'cancelled' without confirmation MUST be rejected
      const directPatchRes = await request.patch(`/api/classes/${classId}`, {
        headers: authHeaders,
        data: { publishStatus: 'cancelled' },
      })
      expect(directPatchRes.ok()).toBe(false)
      expect(directPatchRes.status()).toBe(400)

      // 2. Before cancellation, class is publicly visible on /courses/{slug}/
      const itemSelector = isMobile
        ? '[data-testid="course-class-card"]'
        : '[data-testid="course-class-row"]'
      await page.goto(`/courses/${courseSlug}/`)
      await expect(page.locator(itemSelector).filter({ hasText: '7.800.000 ₫' })).toBeVisible()

      // 3. Log in as Admin and open Class edit page in Payload Admin
      const browserLogin = await page.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(browserLogin.ok()).toBe(true)

      await page.goto(`/admin/collections/classes/${classId}`)
      const panel = page.locator('[data-testid="class-cancel-panel"]')
      await expect(panel).toBeVisible({ timeout: 20_000 })
      await expect(panel).toContainText('1 phiếu giữ chỗ')
      await expect(panel).toContainText('1 phiếu đã thanh toán')

      // 4. Open "Hủy lớp" confirmation dialog
      await panel.locator('[data-testid="class-cancel-open-btn"]').click()
      const dialog = page.locator('[data-testid="class-cancel-dialog"]')
      await expect(dialog).toBeVisible()

      const affectedList = dialog.locator('[data-testid="class-cancel-affected-list"]')
      await expect(affectedList).toContainText(heldReg.code)
      await expect(affectedList).toContainText(`Học Viên Giữ Chỗ ${suffix}`)
      await expect(affectedList).toContainText('Đã giữ chỗ')
      await expect(affectedList).toContainText('E2E consultant')
      await expect(affectedList).toContainText(paidReg.code)
      await expect(affectedList).toContainText(`Học Viên Đã Đóng ${suffix}`)
      await expect(affectedList).toContainText('Đã thanh toán')
      await expect(affectedList).toContainText('Chưa phân công')

      // Privacy rule: phone numbers MUST NOT appear in the confirmation dialog
      const dialogText = await dialog.innerText()
      expect(dialogText).not.toContain(heldPhone)
      expect(dialogText).not.toContain(paidPhone)

      // 5. Submitting with blank reason shows inline validation error
      await dialog.locator('[data-testid="class-cancel-confirm-btn"]').click()
      await expect(dialog.locator('[data-testid="class-cancel-error"]')).toContainText(
        'Vui lòng nhập lý do hủy lớp',
      )

      // 6. Fill reason and confirm cancellation
      const cancelReason = 'Thời tiết xấu kéo dài không đảm bảo an toàn bay'
      await dialog.locator('[data-testid="class-cancel-reason"]').fill(cancelReason)
      await dialog.locator('[data-testid="class-cancel-confirm-btn"]').click()

      await expect(dialog).toBeHidden({ timeout: 15_000 })
      await expect(panel.locator('[data-testid="class-cancel-status"]')).toHaveText('Đã hủy', {
        timeout: 15_000,
      })
      await expect(panel.locator('[data-testid="class-cancel-summary"]')).toContainText(
        cancelReason,
      )

      // 7. Public course page immediately hides the cancelled class (revalidated) and shows early signup
      await page.goto(`/courses/${courseSlug}/`)
      await expect(page.locator(itemSelector)).toHaveCount(0)
      await expect(page.locator('[data-testid="course-early-signup"]')).toBeVisible()

      // 8. Verify DB state via Admin API: HELD -> CONTACTED + cleared class/heldAt + activity; PAID stays PAID + needsRefundOrTransfer=true
      const heldAfterRes = await request.get(`/api/registrations/${heldReg.id}?depth=0`, {
        headers: authHeaders,
      })
      expect(heldAfterRes.ok()).toBe(true)
      const heldAfter = (await heldAfterRes.json()) as {
        status: string
        class: number | null
        heldAt: string | null
        needsRefundOrTransfer: boolean
      }
      expect(heldAfter.status).toBe('CONTACTED')
      expect(heldAfter.class).toBeNull()
      expect(heldAfter.heldAt).toBeNull()
      expect(heldAfter.needsRefundOrTransfer).toBe(false)

      const heldActsRes = await request.get(
        `/api/registration-activities?where[registration][equals]=${heldReg.id}&depth=0`,
        { headers: authHeaders },
      )
      expect(heldActsRes.ok()).toBe(true)
      const heldActs = (
        (await heldActsRes.json()) as {
          docs: Array<{ kind: string; fromStatus: string; toStatus: string; note: string }>
        }
      ).docs
      expect(heldActs).toHaveLength(1)
      expect(heldActs[0]).toMatchObject({
        kind: 'status_change',
        fromStatus: 'HELD',
        toStatus: 'CONTACTED',
      })
      expect(heldActs[0]?.note).toContain(`Lớp bị hủy: ${cancelReason}`)

      const paidAfterRes = await request.get(`/api/registrations/${paidReg.id}?depth=0`, {
        headers: authHeaders,
      })
      expect(paidAfterRes.ok()).toBe(true)
      const paidAfter = (await paidAfterRes.json()) as {
        status: string
        class: number | null
        needsRefundOrTransfer: boolean
      }
      expect(paidAfter.status).toBe('PAID')
      expect(paidAfter.class).toBe(classId)
      expect(paidAfter.needsRefundOrTransfer).toBe(true)
    } finally {
      for (const regId of regIds) {
        runHelper(['delete-registration', String(regId)])
      }
      if (classId && token) {
        await request
          .delete(`/api/classes/${classId}`, {
            headers: { Authorization: `JWT ${token}` },
          })
          .catch(() => {})
      }
      if (courseId) {
        runHelper(['delete-course', String(courseId)])
      }
      runHelper(['delete', String(consultant.id)])
      runHelper(['delete', String(admin.id)])
    }
  })
})
