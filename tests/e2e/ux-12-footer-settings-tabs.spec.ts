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

const EXPECTED_TABS = [
  'Thương hiệu & SEO',
  'Chân trang · Doanh nghiệp',
  'Chân trang · Liên hệ & Mạng xã hội',
  'Chân trang · Vị trí',
  'Thanh toán',
  'Vận hành',
] as const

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

test.describe('UX-12 — Uniform 4-block Footer & 7-tab SiteSettings', () => {
  let admin: StaffAccount | null = null
  let editor: StaffAccount | null = null
  let consultant: StaffAccount | null = null
  let adminToken = ''
  let originalHotline = '0900 000 000'
  let originalZaloUrl = 'https://zalo.me/0900000000'

  test.beforeAll(async ({ request }) => {
    admin = parseUserJson(runHelper(['create-role', 'admin']))
    editor = parseUserJson(runHelper(['create-role', 'editor']))
    consultant = parseUserJson(runHelper(['create-role', 'consultant']))

    const loginRes = await request.post('/api/users/login', {
      data: { email: admin.email, password: admin.password },
    })
    expect(loginRes.ok()).toBe(true)
    adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
    expect(adminToken).toBeTruthy()

    const currentRes = await request.get('/api/globals/site-settings?depth=0', {
      headers: { Authorization: `JWT ${adminToken}` },
    })
    if (currentRes.ok()) {
      const current = (await currentRes.json()) as {
        contact?: { hotline?: string; zaloUrl?: string }
      }
      if (current.contact?.hotline) originalHotline = current.contact.hotline
      if (current.contact?.zaloUrl) originalZaloUrl = current.contact.zaloUrl
    }
  })

  test.afterAll(async ({ request }) => {
    if (adminToken) {
      await request
        .post('/api/globals/site-settings', {
          headers: { Authorization: `JWT ${adminToken}` },
          data: {
            contact: {
              hotline: originalHotline,
              zaloUrl: originalZaloUrl,
            },
            company: {
              companyName: '',
              tagline: '',
              businessRegNumber: '',
              firstIssuedDate: null,
              lastAmendedDate: null,
              amendmentCount: null,
              issuingAuthority: '',
            },
            map: {
              mapEmbedUrl: '',
              mapTitle: 'Vị trí',
            },
          },
        })
        .catch(() => {})
    }
    for (const staff of [consultant, editor, admin]) {
      if (staff?.id) {
        runHelper(['delete', String(staff.id)])
      }
    }
  })

  test('Admin navigates all 7 tabs of SiteSettings, updates Hotline & social URL, sees VietQR warning, and verifies 4-block Footer at 1440/768/375', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Viewport matrix runs under desktop project')
    test.setTimeout(120_000)

    expect(admin).not.toBeNull()
    const authHeaders = { Authorization: `JWT ${adminToken}` }

    // Server-side validation checks: future amended date, amended before first issued, invalid social scheme
    const futureRes = await request.post('/api/globals/site-settings', {
      headers: authHeaders,
      data: {
        company: {
          firstIssuedDate: '2020-05-15T05:00:00.000Z',
          lastAmendedDate: '2099-01-01T05:00:00.000Z',
        },
      },
    })
    expect(futureRes.status()).toBe(400)

    const beforeFirstRes = await request.post('/api/globals/site-settings', {
      headers: authHeaders,
      data: {
        company: {
          firstIssuedDate: '2022-05-15T05:00:00.000Z',
          lastAmendedDate: '2020-01-01T05:00:00.000Z',
        },
      },
    })
    expect(beforeFirstRes.status()).toBe(400)

    const badSocialRes = await request.post('/api/globals/site-settings', {
      headers: authHeaders,
      data: {
        contact: {
          zaloUrl: 'javascript:alert(1)',
        },
      },
    })
    expect(badSocialRes.status()).toBe(400)

    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })

    try {
      const loginRes = await context.request.post('/api/users/login', {
        data: { email: admin!.email, password: admin!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const adminPage = await context.newPage()
      await adminPage.goto('/admin/globals/site-settings')

      const tabButtons = adminPage.locator(
        '.tabs-field__tabs button.tabs-field__tab-button:not(.tabs-field__tab-button--hidden)',
      )
      await expect(tabButtons).toHaveCount(6, { timeout: 20_000 })

      const tabLabels = await tabButtons.evaluateAll((els) =>
        els.map((el) => (el.textContent ?? '').trim()),
      )
      expect(tabLabels).toEqual([...EXPECTED_TABS])

      // Click through all 7 tabs cleanly
      for (const tabLabel of EXPECTED_TABS) {
        const btn = tabButtons.filter({ hasText: tabLabel }).first()
        await btn.click()
        await expect(btn).toHaveClass(/tabs-field__tab-button--active/)

        if (tabLabel.startsWith('Chân trang')) {
          const previewLink = adminPage
            .locator('[data-testid="tab-hint-preview-link"]:visible')
            .first()
          await expect(previewLink).toBeVisible()
          await expect(previewLink).toHaveAttribute('href', '/#footer')
        }
      }

      // Check Tab "Thanh toán": warning hidden when bank fields are complete, appears live when incomplete, and hides when restored
      await tabButtons.filter({ hasText: 'Thanh toán' }).first().click()
      const bankAccountInput = adminPage.locator('input[name="bank.accountNumber"]')
      await expect(bankAccountInput).toBeVisible()
      const prevBankAccount = await bankAccountInput.inputValue()
      if (prevBankAccount.trim().length > 0) {
        await expect(adminPage.getByTestId('site-settings-bank-warning')).toHaveCount(0)
      }
      await bankAccountInput.fill('')
      await expect(adminPage.getByTestId('site-settings-bank-warning')).toBeVisible()
      await expect(adminPage.getByTestId('site-settings-bank-warning')).toContainText(
        'Chưa có tài khoản nhận chuyển khoản',
      )
      await bankAccountInput.fill(prevBankAccount)
      if (prevBankAccount.trim().length > 0) {
        await expect(adminPage.getByTestId('site-settings-bank-warning')).toHaveCount(0)
      }

      // Edit Hotline + protocol-less Zalo URL on "Chân trang · Liên hệ & Mạng xã hội", save, reload, verify persistence + normalization
      await tabButtons.filter({ hasText: 'Chân trang · Liên hệ & Mạng xã hội' }).first().click()
      const hotlineInput = adminPage.locator('input[name="contact.hotline"]')
      const zaloInput = adminPage.locator('input[name="contact.zaloUrl"]')
      await expect(hotlineInput).toBeVisible()
      await hotlineInput.fill('0912 345 678')
      await zaloInput.fill('zalo.me/0912345678')

      // Scroll down and confirm sticky Save button stays pinned near top
      await adminPage.evaluate(() => window.scrollTo(0, 500))
      const saveBox = await adminPage.locator('#action-save').boundingBox()
      expect(saveBox).not.toBeNull()
      expect(saveBox!.y).toBeLessThanOrEqual(140)

      await adminPage.locator('#action-save').click()
      await expect(adminPage.locator('.payload-toast-container')).toContainText(
        /đã lưu|thành công/i,
        {
          timeout: 15_000,
        },
      )

      await adminPage.reload()
      await expect(tabButtons).toHaveCount(6, { timeout: 20_000 })
      await tabButtons.filter({ hasText: 'Chân trang · Liên hệ & Mạng xã hội' }).first().click()
      await expect(adminPage.locator('input[name="contact.hotline"]')).toHaveValue('0912 345 678')
      await expect(adminPage.locator('input[name="contact.zaloUrl"]')).toHaveValue(
        'https://zalo.me/0912345678',
      )

      // Populate full company + map for public Footer 4-block verification at 1440 / 768 / 375
      const populateRes = await request.post('/api/globals/site-settings', {
        headers: authHeaders,
        data: {
          company: {
            companyName: 'Công ty TNHH Đào tạo Bay UAV BAY Academy',
            tagline: 'Học để bay thật — đào tạo UAV, Flycam, FPV & Dù lượn bài bản.',
            businessRegNumber: '0109876543',
            firstIssuedDate: '2020-05-15T05:00:00.000Z',
            lastAmendedDate: '2025-11-20T05:00:00.000Z',
            amendmentCount: 3,
            issuingAuthority: 'Sở Kế hoạch và Đầu tư TP. Hà Nội',
          },
          map: {
            mapEmbedUrl: VALID_MAP_EMBED_URL,
            mapTitle: 'Vị trí',
          },
        },
      })
      expect(populateRes.ok()).toBe(true)

      const publicPage = await context.newPage()

      for (const vp of [
        { name: '1440px', width: 1440, height: 900 },
        { name: '768px', width: 768, height: 1024 },
        { name: '375px', width: 375, height: 812 },
      ]) {
        await publicPage.setViewportSize({ width: vp.width, height: vp.height })
        await publicPage.goto('/', { waitUntil: 'load' })

        const footer = publicPage.locator('footer#footer')
        await expect(footer).toBeVisible()
        await footer.scrollIntoViewIfNeeded()

        // 4 blocks rendered
        const companyBlock = footer.getByTestId('footer-block-company')
        const menuBlock = footer.getByTestId('footer-block-menu')
        const contactBlock = footer.getByTestId('footer-block-contact')
        const mapBlock = footer.getByTestId('footer-block-map')

        await expect(companyBlock).toBeVisible()
        await expect(menuBlock).toBeVisible()
        await expect(contactBlock).toBeVisible()
        await expect(mapBlock).toBeVisible()

        // Block 1: ĐKKD table (collapsible on mobile <= 768px) with 4 rows, NO plain address inside company block
        await expect(companyBlock.getByTestId('footer-company-name')).toHaveText(
          'Công ty TNHH Đào tạo Bay UAV BAY Academy',
        )
        const regDetails = companyBlock.getByTestId('footer-business-reg')
        await expect(regDetails).toBeVisible()
        if (vp.width <= 768) {
          const isOpen = await regDetails.evaluate((el) => (el as HTMLDetailsElement).open)
          if (!isOpen) {
            await regDetails.locator('summary').click()
          }
        }
        const regRows = companyBlock.locator('[data-testid^="footer-business-reg-"]')
        await expect(regRows).toHaveCount(4)
        await expect(
          companyBlock.getByTestId('footer-business-reg-businessRegNumber'),
        ).toContainText('0109876543')
        await expect(companyBlock.getByTestId('footer-business-reg-firstIssuedDate')).toContainText(
          '15/05/2020',
        )
        await expect(companyBlock.getByTestId('footer-business-reg-lastAmendedDate')).toContainText(
          '20/11/2025',
        )
        await expect(
          companyBlock.getByTestId('footer-business-reg-issuingAuthority'),
        ).toContainText('Cơ quan cấp')
        await expect(companyBlock.getByTestId('footer-address')).toHaveCount(0)

        // Block 3: Address card FIRST in Contact block, then Phone & Email, then circular social icons
        const addrCard = contactBlock.getByTestId('footer-contact-address')
        const phoneCard = contactBlock.getByTestId('footer-contact-phone')
        const emailCard = contactBlock.getByTestId('footer-contact-email')
        await expect(addrCard).toBeVisible()
        await expect(phoneCard).toContainText('0912 345 678')
        await expect(emailCard).toBeVisible()

        const [addrBox, phoneBox] = await Promise.all([
          addrCard.boundingBox(),
          phoneCard.boundingBox(),
        ])
        expect(addrBox!.y).toBeLessThan(phoneBox!.y)

        // Circular social icon buttons in footer bottom bar with exact aria-labels (TikTok hidden since unconfigured)
        const socialBar = footer.getByTestId('footer-social-links')
        await expect(socialBar.getByRole('link', { name: 'Facebook' })).toBeVisible()
        await expect(socialBar.getByRole('link', { name: 'YouTube' })).toBeVisible()
        await expect(socialBar.getByRole('link', { name: 'Zalo' })).toBeVisible()
        await expect(socialBar.getByRole('link', { name: 'TikTok' })).toHaveCount(0)

        // Desktop 1440px: 4 blocks sit horizontally across 1 row
        if (vp.width === 1440) {
          const boxes = await Promise.all([
            companyBlock.boundingBox(),
            menuBlock.boundingBox(),
            contactBlock.boundingBox(),
            mapBlock.boundingBox(),
          ])
          expect(boxes[0]!.x).toBeLessThan(boxes[1]!.x)
          expect(boxes[1]!.x).toBeLessThan(boxes[2]!.x)
          expect(boxes[2]!.x).toBeLessThan(boxes[3]!.x)
        }

        // Mobile 375px: blocks stack vertically
        if (vp.width === 375) {
          const [b1, b2, b3, b4] = await Promise.all([
            companyBlock.boundingBox(),
            menuBlock.boundingBox(),
            contactBlock.boundingBox(),
            mapBlock.boundingBox(),
          ])
          expect(b2!.y).toBeGreaterThan(b1!.y + b1!.height - 2)
          expect(b3!.y).toBeGreaterThan(b2!.y + b2!.height - 2)
          expect(b4!.y).toBeGreaterThan(b3!.y + b3!.height - 2)
        }

        // Zero horizontal overflow across 1440 / 768 / 375
        const overflow = await publicPage.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        )
        expect(overflow, `Footer must not overflow at ${vp.name}`).toBeLessThanOrEqual(1)
      }

      // When map is empty, Vị trí block hides and 3 blocks stretch across 1440px
      await request.post('/api/globals/site-settings', {
        headers: authHeaders,
        data: { map: { mapEmbedUrl: '' } },
      })
      await publicPage.setViewportSize({ width: 1440, height: 900 })
      await publicPage.goto('/', { waitUntil: 'load' })
      await expect(publicPage.locator('footer#footer').getByTestId('footer-block-map')).toHaveCount(
        0,
      )

      await publicPage.close()
    } finally {
      await context.close()
    }
  })

  test('Editor and Consultant NEVER see Thanh toán or Vận hành tabs in SiteSettings', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'RBAC checks run once under desktop project')
    test.setTimeout(60_000)

    expect(editor).not.toBeNull()
    expect(consultant).not.toBeNull()

    // 1. Editor: cannot access SiteSettings -> never sees Thanh toán or Vận hành tabs
    const editorCtx = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })
    try {
      const loginRes = await editorCtx.request.post('/api/users/login', {
        data: { email: editor!.email, password: editor!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const page = await editorCtx.newPage()
      await page.goto('/admin/globals/site-settings')
      await page.waitForTimeout(500)
      await expect(page.locator('.tabs-field__tab-button', { hasText: 'Thanh toán' })).toHaveCount(
        0,
      )
      await expect(page.locator('.tabs-field__tab-button', { hasText: 'Vận hành' })).toHaveCount(0)
    } finally {
      await editorCtx.close()
    }

    // 2. Consultant: reads non-admin tabs only -> does NOT see Thanh toán or Vận hành tabs
    const consultantCtx = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })
    try {
      const loginRes = await consultantCtx.request.post('/api/users/login', {
        data: { email: consultant!.email, password: consultant!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const page = await consultantCtx.newPage()
      await page.goto('/admin/globals/site-settings')
      await expect(
        page.locator('.tabs-field__tab-button', { hasText: 'Thương hiệu & SEO' }),
      ).toBeVisible({ timeout: 20_000 })
      await expect(page.locator('.tabs-field__tab-button', { hasText: 'Thanh toán' })).toBeHidden()
      await expect(page.locator('.tabs-field__tab-button', { hasText: 'Vận hành' })).toBeHidden()
    } finally {
      await consultantCtx.close()
    }
  })
})
