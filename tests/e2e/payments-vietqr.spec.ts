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

test.describe('E5-07 — Ghi khoản thu, VietQR nội bộ & xác nhận Đã thanh toán thủ công (BR-REG-08, AC-REG-08, AC-REG-13)', () => {
  test('Configures bank in SiteSettings, renders local VietQR with remaining amount & code, blocks premature PAID, confirms PAID manually, and warns when Admin cancels a payment on PAID', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)

    const isMobile = testInfo.project.name === 'mobile'
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const digits = String(Date.now()).slice(-6)
    const customerPhone = isMobile ? `0981${digits}` : `0982${digits}`
    const customerName = `Học Viên Thanh Toán ${suffix}`

    const admin = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'admin']),
    )
    const consultant = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'consultant']),
    )

    let locationId: number | null = null
    let courseId: number | null = null
    let classId: number | null = null
    let regId: number | null = null

    try {
      const adminLoginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(adminLoginRes.ok()).toBe(true)
      const adminToken = ((await adminLoginRes.json()) as { token?: string }).token ?? ''
      const adminHeaders = { Authorization: `JWT ${adminToken}` }

      // 1. Configure bank account in site-settings (Admin-only)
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

      // 2. Seed Location, Course, Class (7,500,000 VND) and a HELD registration assigned to Consultant
      const locRes = await request.post('/api/locations', {
        headers: adminHeaders,
        data: {
          name: `Sân bay E5-07 ${suffix}`,
          slug: `e5-07-loc-${suffix}`,
          city: 'Hà Nội',
          active: true,
        },
      })
      expect(locRes.ok()).toBe(true)
      locationId = ((await locRes.json()) as { doc: { id: number } }).doc.id

      const courseRes = await request.post('/api/courses', {
        headers: adminHeaders,
        data: {
          title: `[E2E] Khóa Thanh Toán ${suffix}`,
          slug: `e2e-pay-${suffix}`,
          summary: 'Khóa kiểm thử ghi khoản thu và VietQR E5-07.',
          acceptsWaitlist: true,
          availableLocations: [locationId],
          _status: 'published',
        },
      })
      expect(courseRes.ok()).toBe(true)
      courseId = ((await courseRes.json()) as { doc: { id: number } }).doc.id

      const classRes = await request.post('/api/classes', {
        headers: adminHeaders,
        data: {
          name: `Lớp Thanh Toán ${suffix}`,
          course: courseId,
          location: locationId,
          startDate: '2027-04-15T01:00:00.000Z',
          capacity: 8,
          priceVnd: 7_500_000,
          _status: 'published',
        },
      })
      expect(classRes.ok()).toBe(true)
      classId = ((await classRes.json()) as { doc: { id: number } }).doc.id

      const regSeedPayload = Buffer.from(
        JSON.stringify({
          fullName: customerName,
          phone: customerPhone,
          courseId,
          classId,
          status: 'HELD',
          assignedToId: consultant.id,
          amountDueVnd: 7_500_000,
        }),
        'utf8',
      ).toString('base64')

      const reg = parseHelperJson<{ id: number; code: string }>(
        runHelper(['create-registration-with-status', regSeedPayload]),
      )
      regId = reg.id

      // 3. Consultant logs in and opens HELD registration detail page
      const consultantLoginRes = await page.request.post('/api/users/login', {
        data: { email: consultant.email, password: consultant.password },
      })
      expect(consultantLoginRes.ok()).toBe(true)

      await page.goto(`/admin/collections/registrations/${reg.id}`)
      await expect(page.getByTestId('registration-payment-panel')).toBeVisible()
      await expect(page.getByTestId('registration-current-status')).toHaveText('Đã giữ chỗ')

      // AC-REG-13: Local VietQR PNG rendered with full remaining 7.500.000 ₫ & registration code (zero PII)
      await expect(page.getByTestId('payment-amount-due')).toHaveText('7.500.000 ₫')
      await expect(page.getByTestId('payment-total-paid')).toHaveText('0 ₫')
      await expect(page.getByTestId('payment-remaining')).toHaveText('7.500.000 ₫')

      const qrImg = page.getByTestId('vietqr-image')
      await expect(qrImg).toBeVisible()
      const qrSrc = await qrImg.getAttribute('src')
      expect(qrSrc).toBeTruthy()
      expect(qrSrc?.startsWith('data:image/png;base64,')).toBe(true)

      await expect(page.getByTestId('vietqr-amount')).toHaveText('7.500.000 ₫')
      await expect(page.getByTestId('vietqr-content')).toHaveText(reg.code)
      const qrSectionText = await page.getByTestId('vietqr-section').innerText()
      expect(qrSectionText).not.toContain(customerPhone)
      expect(qrSectionText).not.toContain(customerName)

      // 4. Record partial payment 5,000,000 VND (bank_transfer)
      await page.getByTestId('payment-record-open-btn').click()
      await expect(page.getByTestId('payment-record-form')).toBeVisible()
      await page.getByTestId('payment-input-amount').fill('5000000')
      await page.getByTestId('payment-input-method').selectOption('bank_transfer')
      await page.getByTestId('payment-input-bank-ref').fill('FT261209E2E')
      await page.getByTestId('payment-input-note').fill('Đặt cọc đợt 1')
      await page.getByTestId('payment-record-submit-btn').click()

      await expect(page.getByTestId('payment-action-success')).toBeVisible()
      await expect(page.getByTestId('payment-total-paid')).toHaveText('5.000.000 ₫')
      await expect(page.getByTestId('payment-remaining')).toHaveText('2.500.000 ₫')
      // VietQR updates to exact remaining 2.500.000 ₫
      await expect(page.getByTestId('vietqr-amount')).toHaveText('2.500.000 ₫')
      await expect(page.getByTestId('registration-current-status')).toHaveText('Đã giữ chỗ')

      // 5. AC-REG-08 & E5-09 #6: While 2.500.000 ₫ short, "Xác nhận Đã thanh toán" button is disabled with clear shortfall hint
      await expect(page.getByTestId('transition-btn-PAID')).toBeDisabled()
      await expect(page.getByTestId('transition-paid-shortfall-hint')).toContainText(
        'Còn thiếu 2.500.000 ₫',
      )
      await expect(page.getByTestId('registration-current-status')).toHaveText('Đã giữ chỗ')

      // 6. Record remaining 2,500,000 VND (cash) -> MUST stay HELD (no auto-PAID) and unlock "Xác nhận Đã thanh toán"
      await page.getByTestId('payment-record-open-btn').click()
      await expect(page.getByTestId('payment-input-amount')).toHaveValue('2500000')
      await page.getByTestId('payment-input-method').selectOption('cash')
      await page.getByTestId('payment-input-note').fill('Thu nốt phần còn lại')
      await page.getByTestId('payment-record-submit-btn').click()

      await expect(page.getByTestId('payment-total-paid')).toHaveText('7.500.000 ₫')
      await expect(page.getByTestId('payment-remaining')).toHaveText('0 ₫')
      await expect(page.getByTestId('payment-ready-for-paid')).toBeVisible()
      await expect(page.getByTestId('vietqr-image')).toHaveCount(0)
      await expect(page.getByTestId('registration-current-status')).toHaveText('Đã giữ chỗ')

      // 7. Consultant manually clicks now-enabled "Xác nhận Đã thanh toán" -> PAID!
      await expect(page.getByTestId('transition-btn-PAID')).toBeEnabled({ timeout: 15_000 })
      await page.getByTestId('transition-btn-PAID').click()
      await page.locator('#transition-reason-input').fill('Đã đối soát sao kê đủ học phí')
      await page.getByTestId('transition-confirm-submit').click()
      await expect(page.getByTestId('registration-current-status')).toHaveText('Đã thanh toán')

      // 8. Admin logs in, cancels 1 payment on the PAID ticket -> status STAYS PAID + underfunded warning!
      const adminBrowserLoginRes = await page.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(adminBrowserLoginRes.ok()).toBe(true)

      await page.goto(`/admin/collections/registrations/${reg.id}`)
      await expect(page.getByTestId('registration-current-status')).toHaveText('Đã thanh toán')

      const firstCancelOpenBtn = page.locator('[data-testid^="payment-cancel-open-"]').first()
      await expect(firstCancelOpenBtn).toBeVisible()
      await firstCancelOpenBtn.click()
      await page
        .locator('[data-testid^="payment-cancel-reason-"]')
        .first()
        .fill('Ngân hàng hoàn soát giao dịch lỗi')
      await page.locator('[data-testid^="payment-cancel-confirm-"]').first().click()

      await expect(page.getByTestId('payment-underfunded-warning')).toBeVisible()
      await expect(page.getByTestId('registration-current-status')).toHaveText('Đã thanh toán')
    } finally {
      if (regId !== null) {
        runHelper(['delete-registration', String(regId)])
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
      runHelper(['delete', String(consultant.id)])
      runHelper(['delete', String(admin.id)])
    }
  })
})
