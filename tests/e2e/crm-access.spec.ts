import { expect, request as playwrightRequest, test } from '@playwright/test'

test.describe('E5-01 (AC-REG-12) — CRM REST API access protection & zero PII leakage', () => {
  test('denies unauthenticated access to registrations, activities, and payments APIs and leaks zero PII on public pages', async ({
    page,
  }, testInfo) => {
    const anonRequest = await playwrightRequest.newContext({
      baseURL: testInfo.project.use.baseURL,
    })

    try {
      for (const endpoint of [
        '/api/registrations',
        '/api/registration-activities',
        '/api/payments',
      ]) {
        const res = await anonRequest.get(endpoint)
        expect([401, 403]).toContain(res.status())
        const body = await res.text()
        expect(body).not.toContain('0901000001')
        expect(body).not.toContain('mau.an@bayacademy.test')
        expect(body).not.toContain('BAY-2612-M2A3')
      }

      // Public course page renders class seat counts without leaking any registration PII
      const courseRes = await page.goto('/courses/chung-chi-uav-hang-a/')
      expect(courseRes?.status()).toBe(200)
      const html = await page.content()
      expect(html).not.toContain('0901000001')
      expect(html).not.toContain('0901000004')
      expect(html).not.toContain('mau.huy@bayacademy.test')
      expect(html).not.toContain('BAY-2612-M5D6')
    } finally {
      await anonRequest.dispose()
    }
  })
})
