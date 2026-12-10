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

function parseUserJson(output: string): { id: number; email: string; password: string } {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as { id: number; email: string; password: string }
}

function makeRichText(text: string) {
  return {
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      children: [
        {
          type: 'paragraph',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          textFormat: 0,
          textStyle: '',
          children: [
            {
              type: 'text',
              version: 1,
              text,
              detail: 0,
              format: 0,
              mode: 'normal',
              style: '',
            },
          ],
        },
      ],
    },
  }
}

function futureIso(daysFromNow: number): string {
  return new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000).toISOString()
}

test.describe('E4-01 & E4-02 — Course detail page, AC-CRS-01, AC-CLS-03, 404/Preview, and 301 redirects', () => {
  test('AC-CRS-01 & AC-CLS-03: renders course details, "Từ ..." min price, class statuses/CTAs, FAQ accordion, testimonials slot, mobile cards, and revalidation', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(60_000)
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const isMobile = testInfo.project.name === 'mobile'
    const admin = parseUserJson(runHelper(['create-role', 'admin']))

    let token = ''
    let courseId: number | null = null
    const classIds: number[] = []
    let testimonialId: number | null = null

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      expect(token.length).toBeGreaterThan(0)
      const authHeaders = { Authorization: `JWT ${token}` }

      const [locRes, peopleRes] = await Promise.all([
        request.get('/api/locations?limit=1&depth=0', { headers: authHeaders }),
        request.get('/api/people?where[_status][equals]=published&limit=1&depth=0', {
          headers: authHeaders,
        }),
      ])
      const locationId = ((await locRes.json()) as { docs: Array<{ id: number }> }).docs[0]?.id
      const instructorId = ((await peopleRes.json()) as { docs: Array<{ id: number }> }).docs[0]?.id
      expect(locationId).toBeDefined()
      expect(instructorId).toBeDefined()

      const courseSlug = `e2e-course-${suffix}`
      const initialTitle = `[E2E] Khóa học Bay FPV ${suffix}`

      const courseRes = await request.post('/api/courses', {
        headers: authHeaders,
        data: {
          title: initialTitle,
          slug: courseSlug,
          summary: 'Mô tả ngắn khóa học FPV kiểm thử E4-01 và E4-02.',
          intro: makeRichText('Giới thiệu tổng quan khóa học kiểm thử.'),
          outcomes: makeRichText('Đầu ra đạt chuẩn thực hành bay an toàn.'),
          audienceNote: makeRichText('Dành cho người mới và kỹ thuật viên.'),
          curriculum: makeRichText('Buổi 1 lý thuyết, Buổi 2 sân bay thực hành.'),
          learningMode: 'offline',
          instructors: [instructorId],
          referencePriceVnd: 12_000_000,
          acceptsWaitlist: true,
          faq: [
            {
              question: 'Khóa học có cấp thiết bị bay mẫu không?',
              answer: 'Học viện cung cấp thiết bị thực hành trong toàn bộ buổi sân bay.',
            },
          ],
          _status: 'published',
        },
      })
      expect(courseRes.ok()).toBe(true)
      courseId = ((await courseRes.json()) as { doc: { id: number } }).doc.id

      // Create 4 upcoming published classes:
      // 1) Open @ 9.000.000, 2) Almost full @ 7.500.000 (AC-CRS-01 min!), 3) Full @ 8.200.000 (AC-CLS-03), 4) Postponed @ 8.500.000
      const classSpecs = [
        {
          name: `[E2E] Đợt mở ${suffix}`,
          startDate: futureIso(12),
          scheduleNote: 'T7–CN, 08:00–11:30',
          capacity: 12,
          priceVnd: 9_000_000,
          postponed: false,
        },
        {
          name: `[E2E] Đợt sắp đủ ${suffix}`,
          startDate: futureIso(18),
          scheduleNote: 'T2–T4–T6, 18:30–21:00',
          capacity: 2,
          priceVnd: 7_500_000,
          postponed: false,
        },
        {
          name: `[E2E] Đợt đầy ${suffix}`,
          startDate: futureIso(24),
          scheduleNote: 'T3–T5, 18:30–21:00',
          capacity: 6,
          priceVnd: 8_200_000,
          postponed: false,
        },
        {
          name: `[E2E] Đợt tạm hoãn ${suffix}`,
          startDate: futureIso(30),
          scheduleNote: 'Cuối tuần, 08:00–16:00',
          capacity: 8,
          priceVnd: 8_500_000,
          postponed: true,
          postponedNote: 'Tạm hoãn do thời tiết gió mạnh.',
        },
      ]

      for (const spec of classSpecs) {
        const res = await request.post('/api/classes', {
          headers: authHeaders,
          data: {
            ...spec,
            course: courseId,
            location: locationId,
            manuallyClosed: false,
            _status: 'published',
          },
        })
        expect(res.ok()).toBe(true)
        const id = ((await res.json()) as { doc: { id: number } }).doc.id
        classIds.push(id)
      }

      // Mark the 3rd class as full (seatsLeft = 0) before first render of the course page
      runHelper(['set-class-full', String(classIds[2])])

      // Add a published testimonial for this course so slot `course.testimonials` renders
      const testimonialRes = await request.post('/api/testimonials', {
        headers: authHeaders,
        data: {
          quote: `Cảm nhận thực tế từ học viên khóa ${suffix}.`,
          authorName: 'Nguyễn Minh Khôi',
          course: courseId,
          rating: 5,
          _status: 'published',
        },
      })
      expect(testimonialRes.ok()).toBe(true)
      testimonialId = ((await testimonialRes.json()) as { doc: { id: number } }).doc.id

      // Navigate to /courses/{slug}/
      await page.goto(`/courses/${courseSlug}/`)

      // Zero horizontal overflow (especially on 375px mobile)
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      expect(hasOverflow).toBe(false)

      // Course title, summary, MediaPlaceholder fallback (no heroImage set), SEO metadata
      await expect(page.getByRole('heading', { level: 1 })).toContainText(initialTitle)
      await expect(page.locator('[data-testid="media-placeholder"]')).toBeVisible()
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href')
      expect(canonical).toMatch(new RegExp(`/courses/${courseSlug}/$`))
      const metaDesc = await page.locator('meta[name="description"]').getAttribute('content')
      expect(metaDesc).toContain('Mô tả ngắn khóa học FPV')

      // AC-CRS-01: lowest listed class price = "Từ 7.500.000 ₫"
      await expect(page.locator('[data-testid="course-display-price"]')).toHaveText(
        'Từ 7.500.000 ₫',
      )

      // Course content sections, instructors, FAQ accordion, and testimonials slot
      await expect(page.locator('[data-testid="course-section-dau-ra"]')).toContainText(
        'Đầu ra đạt chuẩn thực hành bay an toàn.',
      )
      await expect(page.locator('[data-testid="course-section-doi-tuong"]')).toContainText(
        'Dành cho người mới và kỹ thuật viên.',
      )
      await expect(page.locator('[data-testid="course-section-lo-trinh"]')).toContainText(
        'Buổi 1 lý thuyết',
      )
      await expect(page.locator('[data-testid="course-instructor-card"]')).toHaveCount(1)

      // FAQ accordion opens on click
      const faqItem = page.locator('[data-testid="course-faq-item"]').first()
      await faqItem.locator('summary').click()
      await expect(faqItem).toHaveAttribute('open', '')
      await expect(faqItem).toContainText('cung cấp thiết bị thực hành')

      // Testimonials slot renders course testimonial
      const testimonialsSlot = page.locator('section[data-slot-key="course.testimonials"]')
      await expect(testimonialsSlot).toBeVisible()
      await expect(testimonialsSlot).toContainText('Nguyễn Minh Khôi')

      // Responsive class list: cards on mobile, table rows on desktop
      const itemSelector = isMobile
        ? '[data-testid="course-class-card"]'
        : '[data-testid="course-class-row"]'
      const classItems = page.locator(itemSelector)
      await expect(classItems).toHaveCount(4)

      if (isMobile) {
        await expect(page.locator('[data-testid="course-class-row"]').first()).toBeHidden()
      } else {
        await expect(page.locator('[data-testid="course-class-card"]').first()).toBeHidden()
      }

      // Open class -> "Còn chỗ" + "Đăng ký" (E5-02 interactive registration CTA button)
      const openItem = page.locator(`${itemSelector}[data-class-status="open"]`)
      await expect(openItem).toContainText('Còn chỗ')
      const openCta = openItem.locator('[data-testid="registration-cta"][data-cta-mode="class"]')
      await expect(openCta).toHaveCount(1)
      await expect(openCta.getByRole('button', { name: /Đăng ký/ })).toBeVisible()

      // Almost-full class -> "Còn 2 chỗ" + "Đăng ký"
      const almostFullItem = page.locator(`${itemSelector}[data-class-status="almost_full"]`)
      await expect(almostFullItem).toContainText('Còn 2 chỗ')
      await expect(
        almostFullItem.locator('[data-testid="registration-cta"][data-cta-mode="class"]'),
      ).toHaveCount(1)

      // AC-CLS-03: Full class -> "Đã đủ chỗ" + "Đăng ký chờ đợt sau", ZERO select/register class button
      const fullItem = page.locator(`${itemSelector}[data-class-status="full"]`)
      await expect(fullItem).toContainText('Đã đủ chỗ')
      await expect(
        fullItem.locator('[data-testid="registration-cta"][data-cta-mode="waitlist"]'),
      ).toContainText('Đăng ký chờ đợt sau')
      await expect(
        fullItem.locator('[data-testid="registration-cta"][data-cta-mode="class"]'),
      ).toHaveCount(0)

      // Postponed class -> "Tạm hoãn" + "Đăng ký chờ đợt sau"
      const postponedItem = page.locator(`${itemSelector}[data-class-status="postponed"]`)
      await expect(postponedItem).toContainText('Tạm hoãn')
      await expect(
        postponedItem.locator('[data-testid="registration-cta"][data-cta-mode="waitlist"]'),
      ).toContainText('Đăng ký chờ đợt sau')

      // Revalidation: editing course title immediately updates /courses/{slug}/ on next load
      const updatedTitle = `[E2E] Khóa học Bay FPV Đã Cập Nhật ${suffix}`
      const patchRes = await request.patch(`/api/courses/${courseId}`, {
        headers: authHeaders,
        data: { title: updatedTitle, _status: 'published' },
      })
      expect(patchRes.ok()).toBe(true)

      await page.goto(`/courses/${courseSlug}/`)
      await expect(page.getByRole('heading', { level: 1 })).toContainText(updatedTitle)
    } finally {
      const authHeaders = token ? { Authorization: `JWT ${token}` } : undefined
      if (authHeaders) {
        if (testimonialId !== null) {
          await request
            .delete(`/api/testimonials/${testimonialId}`, { headers: authHeaders })
            .catch(() => {})
        }
        for (const id of classIds) {
          await request.delete(`/api/classes/${id}`, { headers: authHeaders }).catch(() => {})
        }
        if (courseId !== null) {
          await request.delete(`/api/courses/${courseId}`, { headers: authHeaders }).catch(() => {})
        }
      }
      runHelper(['delete', String(admin.id)])
    }
  })

  test('returns real 404 for missing or draft courses and allows authorized Admin draft preview', async ({
    page,
    request,
  }, testInfo) => {
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    const anonRequest = await playwrightRequest.newContext({
      baseURL: testInfo.project.use.baseURL,
    })
    let token = ''
    let draftCourseId: number | null = null

    try {
      // Missing slug -> 404
      const missingRes = await anonRequest.get('/courses/khoa-khong-ton-tai-404/')
      expect(missingRes.status()).toBe(404)

      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      const authHeaders = { Authorization: `JWT ${token}` }

      const draftSlug = `e2e-draft-course-${suffix}`
      const draftTitle = `[E2E Draft] Khóa học nháp ${suffix}`
      const createDraftRes = await request.post('/api/courses?draft=true', {
        headers: authHeaders,
        data: {
          title: draftTitle,
          slug: draftSlug,
          summary: 'Bản nháp chỉ xem qua chế độ preview admin.',
          acceptsWaitlist: true,
          _status: 'draft',
        },
      })
      expect(createDraftRes.ok()).toBe(true)
      draftCourseId = ((await createDraftRes.json()) as { doc: { id: number } }).doc.id

      // Guest (clean unauthenticated context) cannot view draft course (real 404) and cannot enable preview (403)
      const guestDraftRes = await anonRequest.get(`/courses/${draftSlug}/`)
      expect(guestDraftRes.status()).toBe(404)

      const guestPreviewRes = await anonRequest.get(
        `/api/preview?collection=courses&slug=${draftSlug}`,
        { maxRedirects: 0 },
      )
      expect(guestPreviewRes.status()).toBe(403)

      // Authenticate browser context as admin and enter preview mode
      const browserLogin = await page.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(browserLogin.ok()).toBe(true)

      await page.goto(`/api/preview?collection=courses&slug=${draftSlug}`)
      await expect(page).toHaveURL(new RegExp(`/courses/${draftSlug}/?$`))
      await expect(page.locator('[data-testid="course-preview-banner"]')).toBeVisible()
      await expect(page.getByRole('heading', { level: 1 })).toContainText(draftTitle)

      // Exit preview -> draft course returns 404 again
      const exitRes = await page.request.get(
        `/api/preview/exit?redirect=${encodeURIComponent(`/courses/${draftSlug}/`)}`,
        { maxRedirects: 0 },
      )
      expect(exitRes.status()).toBe(307)

      const afterExitRes = await page.request.get(`/courses/${draftSlug}/`)
      expect(afterExitRes.status()).toBe(404)
    } finally {
      await anonRequest.dispose()
      if (draftCourseId !== null && token) {
        await request
          .delete(`/api/courses/${draftCourseId}`, {
            headers: { Authorization: `JWT ${token}` },
          })
          .catch(() => {})
      }
      runHelper(['delete', String(admin.id)])
    }
  })

  test('AC-URL-01: renaming a published course slug immediately serves HTTP 301 from old URL to new URL via RAM-cached proxy', async ({
    request,
  }, testInfo) => {
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    let token = ''
    let courseId: number | null = null
    const oldSlug = `e2e-old-slug-${suffix}`
    const newSlug = `e2e-new-slug-${suffix}`

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      const authHeaders = { Authorization: `JWT ${token}` }

      const createRes = await request.post('/api/courses', {
        headers: authHeaders,
        data: {
          title: `[E2E 301] Khóa đổi slug ${suffix}`,
          slug: oldSlug,
          summary: 'Kiểm thử chuyển hướng 301 khi đổi slug khóa đã xuất bản.',
          acceptsWaitlist: true,
          _status: 'published',
        },
      })
      expect(createRes.ok()).toBe(true)
      courseId = ((await createRes.json()) as { doc: { id: number } }).doc.id

      // Warm proxy RAM cache with a normal 200 OK request on the canonical trailing-slash URL before renaming
      const beforeRenameRes = await request.get(`/courses/${oldSlug}/`, { maxRedirects: 0 })
      expect(beforeRenameRes.status()).toBe(200)

      // Admin renames published course slug with allowSlugChange=true -> auto-creates 301 redirect & invalidates RAM cache
      const renameRes = await request.patch(`/api/courses/${courseId}`, {
        headers: authHeaders,
        data: {
          slug: newSlug,
          allowSlugChange: true,
          _status: 'published',
        },
      })
      expect(renameRes.ok()).toBe(true)

      // Old URL immediately returns HTTP 301 pointing to /courses/{newSlug}/
      const redirectRes = await request.get(`/courses/${oldSlug}`, { maxRedirects: 0 })
      expect(redirectRes.status()).toBe(301)
      expect(redirectRes.headers().location).toMatch(new RegExp(`/courses/${newSlug}/$`))

      // Following the trailing-slash old URL also arrives at the new URL with 200 OK
      const followedRes = await request.get(`/courses/${oldSlug}/`)
      expect(followedRes.status()).toBe(200)
      expect(followedRes.url()).toMatch(new RegExp(`/courses/${newSlug}/?$`))

      // New canonical trailing-slash URL returns 200 OK directly
      const newUrlRes = await request.get(`/courses/${newSlug}/`, { maxRedirects: 0 })
      expect(newUrlRes.status()).toBe(200)
    } finally {
      if (token) {
        const authHeaders = { Authorization: `JWT ${token}` }
        const redirectQuery = await request
          .get(`/api/redirects?where[from][equals]=${encodeURIComponent(`/courses/${oldSlug}/`)}`, {
            headers: authHeaders,
          })
          .catch(() => null)
        if (redirectQuery?.ok()) {
          const body = (await redirectQuery.json()) as { docs: Array<{ id: number }> }
          for (const doc of body.docs) {
            await request
              .delete(`/api/redirects/${doc.id}`, { headers: authHeaders })
              .catch(() => {})
          }
        }
        if (courseId !== null) {
          await request.delete(`/api/courses/${courseId}`, { headers: authHeaders }).catch(() => {})
        }
      }
      runHelper(['delete', String(admin.id)])
    }
  })
})
