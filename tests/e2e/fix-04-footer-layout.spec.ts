import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

const VALID_MAP_EMBED_URL =
  'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3724.0968!2d105.78!3d21.0285!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zMjHCsDAxJzQyLjYiTiAxMDXCsDQ2JzQ4LjAiRQ!5e0!3m2!1svi!2svn!4v1700000000000!5m2!1svi!2svn'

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

const FOOTER_VIEWPORTS = [
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1024', width: 1024, height: 900 },
  { name: '1280', width: 1280, height: 900 },
  { name: '1366', width: 1366, height: 900 },
  { name: '1440', width: 1440, height: 900 },
] as const

test.describe('FIX-04 — Footer responsive column layout & anti-squish verification (390 / 768 / 1024 / 1280 / 1366 / 1440)', () => {
  let admin: StaffAccount | null = null
  let adminToken = ''
  let originalSettings: Record<string, unknown> | null = null

  test.beforeAll(async ({ request }) => {
    admin = parseUserJson(runHelper(['create-role', 'admin']))
    const loginRes = await request.post('/api/users/login', {
      data: { email: admin.email, password: admin.password },
    })
    expect(loginRes.ok()).toBe(true)
    adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
    expect(adminToken).toBeTruthy()

    const authHeaders = { Authorization: `JWT ${adminToken}` }
    const currentRes = await request.get('/api/globals/site-settings?depth=0', {
      headers: authHeaders,
    })
    if (currentRes.ok()) {
      originalSettings = (await currentRes.json()) as Record<string, unknown>
    }

    const populateRes = await request.post('/api/globals/site-settings', {
      headers: authHeaders,
      data: {
        contact: {
          hotline: '0919 789 683',
          email: 'lienhe@bayacademy.com.vn',
          address: 'Ngõ 219/16 Nguyễn Ngọc Vũ, Tổ 11, Phường Yên Hòa, Thành phố Hà Nội',
          zaloUrl: 'https://zalo.me/0919789683',
          fanpageUrl: 'https://facebook.com/bayacademy.vn',
          youtubeUrl: 'https://youtube.com/@bayacademy',
        },
        company: {
          companyName: 'CÔNG TY TNHH FOV',
          tagline: 'Học để bay thật — đào tạo UAV, Flycam, FPV & Dù lượn bài bản.',
          businessRegNumber: '0110693124',
          firstIssuedDate: '2024-04-22T05:00:00.000Z',
          lastAmendedDate: '2025-07-22T05:00:00.000Z',
          amendmentCount: 2,
          issuingAuthority: 'Sở Tài chính Thành phố Hà Nội',
        },
        map: {
          mapEmbedUrl: VALID_MAP_EMBED_URL,
          mapTitle: 'Vị trí',
        },
      },
    })
    expect(populateRes.ok()).toBe(true)
  })

  test.afterAll(async ({ request }) => {
    if (adminToken && originalSettings) {
      const contact = (originalSettings.contact as Record<string, unknown> | undefined) ?? {}
      const company = (originalSettings.company as Record<string, unknown> | undefined) ?? {}
      const map = (originalSettings.map as Record<string, unknown> | undefined) ?? {}
      await request
        .post('/api/globals/site-settings', {
          headers: { Authorization: `JWT ${adminToken}` },
          data: {
            contact: {
              hotline: contact.hotline ?? '0900 000 000',
              email: contact.email ?? 'lienhe@bayacademy.com.vn',
              address: contact.address ?? '',
              zaloUrl: contact.zaloUrl ?? 'https://zalo.me/0900000000',
              fanpageUrl: contact.fanpageUrl ?? '',
              youtubeUrl: contact.youtubeUrl ?? '',
            },
            company: {
              companyName: company.companyName ?? '',
              tagline: company.tagline ?? '',
              businessRegNumber: company.businessRegNumber ?? '',
              firstIssuedDate: company.firstIssuedDate ?? null,
              lastAmendedDate: company.lastAmendedDate ?? null,
              amendmentCount: company.amendmentCount ?? null,
              issuingAuthority: company.issuingAuthority ?? '',
            },
            map: {
              mapEmbedUrl: map.mapEmbedUrl ?? '',
              mapTitle: map.mapTitle ?? 'Vị trí',
            },
          },
        })
        .catch(() => {})
    }
    if (admin?.id) {
      runHelper(['delete', String(admin.id)])
    }
  })

  test('renders 1-col (<768), 2x2 (768-1279), 4-col (>=1280) with zero squished (<80px) long-text elements and single-line ĐKKD/dates/phone/email', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 390/768/1024/1280/1366/1440 viewports run once under desktop project',
    )
    test.setTimeout(90_000)

    for (const vp of FOOTER_VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('/', { waitUntil: 'load' })
      await page.evaluate(() => document.fonts.ready)

      const footer = page.locator('footer#footer')
      await footer.scrollIntoViewIfNeeded()
      await expect(footer).toBeVisible()

      // Expand mobile <details> at 390px so legal text widths are verified there too
      const regDetails = footer.getByTestId('footer-business-reg')
      await expect(regDetails).toBeVisible()
      if (vp.width < 768) {
        const isOpen = await regDetails.evaluate((el) => (el as HTMLDetailsElement).open)
        if (!isOpen) {
          await regDetails.locator('summary').click()
        }
      } else {
        await expect(regDetails).toHaveAttribute('open', '')
      }

      const [companyBox, menuBox, contactBox, mapBox] = await Promise.all([
        footer.getByTestId('footer-block-company').boundingBox(),
        footer.getByTestId('footer-block-menu').boundingBox(),
        footer.getByTestId('footer-block-contact').boundingBox(),
        footer.getByTestId('footer-block-map').boundingBox(),
      ])
      expect(companyBox).not.toBeNull()
      expect(menuBox).not.toBeNull()
      expect(contactBox).not.toBeNull()
      expect(mapBox).not.toBeNull()

      if (vp.width < 768) {
        // 390px: stacked 1-column
        expect(menuBox!.y).toBeGreaterThan(companyBox!.y + companyBox!.height - 2)
        expect(contactBox!.y).toBeGreaterThan(menuBox!.y + menuBox!.height - 2)
        expect(mapBox!.y).toBeGreaterThan(contactBox!.y + contactBox!.height - 2)
      } else if (vp.width < 1280) {
        // 768px & 1024px: 2x2 grid
        expect(Math.abs(companyBox!.y - menuBox!.y)).toBeLessThan(12)
        expect(companyBox!.x).toBeLessThan(menuBox!.x)
        expect(contactBox!.y).toBeGreaterThan(companyBox!.y + 40)
        expect(Math.abs(contactBox!.y - mapBox!.y)).toBeLessThan(12)
        expect(contactBox!.x).toBeLessThan(mapBox!.x)
      } else {
        // 1280px, 1366px, 1440px: 4 columns on 1 horizontal row
        expect(companyBox!.x).toBeLessThan(menuBox!.x)
        expect(menuBox!.x).toBeLessThan(contactBox!.x)
        expect(contactBox!.x).toBeLessThan(mapBox!.x)
        expect(Math.abs(companyBox!.y - menuBox!.y)).toBeLessThan(12)
        expect(Math.abs(companyBox!.y - contactBox!.y)).toBeLessThan(12)
        expect(Math.abs(companyBox!.y - mapBox!.y)).toBeLessThan(12)
      }

      // No visible element inside footer with width < 80px may hold long text (>= 10 chars)
      const squishedElements = await footer.evaluate((footerEl) => {
        const violations: Array<{
          tag: string
          testId: string | null
          width: number
          text: string
        }> = []
        const elements = footerEl.querySelectorAll('*')
        for (const el of elements) {
          if (el.classList.contains('sr-only') || el.closest('.sr-only')) {
            continue
          }
          const cs = window.getComputedStyle(el)
          if (cs.display === 'none' || cs.visibility === 'hidden' || cs.display === 'contents') {
            continue
          }
          const rect = el.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) {
            continue
          }

          // Inspect elements that directly contain non-empty text nodes
          const directText = Array.from(el.childNodes)
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent ?? '')
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim()
          const fullText = (el.textContent ?? '').replace(/\s+/g, ' ').trim()

          if (directText.length >= 10 && rect.width < 80) {
            violations.push({
              tag: el.tagName.toLowerCase(),
              testId: el.getAttribute('data-testid'),
              width: Math.round(rect.width),
              text: fullText.slice(0, 50),
            })
          }
        }
        return violations
      })

      expect(
        squishedElements,
        `Viewport ${vp.name}px has squished (<80px) footer elements with long text: ${JSON.stringify(squishedElements)}`,
      ).toEqual([])

      // ĐKKD number, dates, and phone MUST stay on 1 single unbroken line (no mid-token wrap)
      for (const selector of [
        '[data-testid="footer-business-reg-businessRegNumber"] .legacy-footer-legal-value',
        '[data-testid="footer-business-reg-firstIssuedDate"] .legacy-footer-legal-value',
        '[data-testid="footer-business-reg-lastAmendedDate"] .legacy-footer-legal-value',
        '[data-testid="footer-contact-phone"] span:last-child',
        '[data-testid="footer-contact-email"] span:last-child',
      ]) {
        const lineInfo = await footer.locator(selector).evaluate((el) => {
          const range = document.createRange()
          range.selectNodeContents(el)
          const rects = Array.from(range.getClientRects()).filter(
            (r) => r.width > 0 && r.height > 0,
          )
          const distinctLines = new Set(rects.map((r) => Math.round(r.top / 4)))
          return {
            text: (el.textContent ?? '').trim(),
            lineCount: distinctLines.size,
            width: Math.round(el.getBoundingClientRect().width),
          }
        })
        expect(
          lineInfo.lineCount,
          `Viewport ${vp.name}px: "${lineInfo.text}" (${selector}) must stay on 1 line (width=${lineInfo.width}px)`,
        ).toBe(1)
      }

      // Footer column headings stay single-line
      const wrappedHeadings = await footer.locator('h2').evaluateAll((headings) =>
        headings
          .map((h) => {
            const range = document.createRange()
            range.selectNodeContents(h)
            const rects = Array.from(range.getClientRects()).filter(
              (r) => r.width > 0 && r.height > 0,
            )
            const distinctLines = new Set(rects.map((r) => Math.round(r.top / 4)))
            return { text: (h.textContent ?? '').trim(), lines: distinctLines.size }
          })
          .filter((item) => item.lines > 1),
      )
      expect(
        wrappedHeadings,
        `Viewport ${vp.name}px has wrapped footer headings: ${JSON.stringify(wrappedHeadings)}`,
      ).toEqual([])

      // Zero horizontal overflow
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow, `Viewport ${vp.name}px horizontal overflow`).toBeLessThanOrEqual(1)
    }
  })
})
