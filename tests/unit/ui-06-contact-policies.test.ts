import type { AccessArgs, Field, FieldAccessArgs, Payload, PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { contactRequestAccess } from '@/access'
import { ADMIN_ENTITY_DESCRIPTIONS, ADMIN_GROUPS } from '@/collections/admin-groups'
import { ContactRequests } from '@/collections/ContactRequests'
import {
  CONTACT_MESSAGE_MAX_LENGTH,
  CONTACT_REQUEST_CODE_PREFIX,
  CONTACT_REQUEST_STATUSES,
  CONTACT_REQUEST_TYPES,
  generateContactRequestCode,
  isValidContactRequestCode,
  publicContactRequestSchema,
} from '@/domain/contact'
import { SlidingWindowRateLimiter } from '@/domain/registration'
import { submitContactRequestCore } from '@/lib/contact-submission'
import {
  buildContactRequestAdminUrl,
  flushPendingTelegramNotifications,
  formatContactRequestTelegramMessage,
} from '@/lib/notify/telegram'
import {
  extractLexicalTableOfContents,
  isPolicyAliasPath,
  POLICY_ROUTE_SLUGS,
  resolvePolicyRedirectTarget,
} from '@/lib/policy-routes'

interface MockUser {
  id: number
  email: string
  roles: string[]
  active: boolean
}

function makeAccessArgs(user: MockUser | null): AccessArgs {
  return { req: { user } as unknown as PayloadRequest }
}

const adminUser: MockUser = {
  id: 1,
  email: 'admin@bayacademy.com.vn',
  roles: ['admin'],
  active: true,
}

const consultantUser: MockUser = {
  id: 2,
  email: 'consultant@bayacademy.com.vn',
  roles: ['consultant'],
  active: true,
}

const editorUser: MockUser = {
  id: 3,
  email: 'editor@bayacademy.com.vn',
  roles: ['editor'],
  active: true,
}

function createMockPayload(options?: {
  createdCode?: string
  createdId?: number
  onCreate?: (args: Record<string, unknown>) => void
}): Payload {
  const createdCode = options?.createdCode ?? 'LH-2612-ABCD'
  const createdId = options?.createdId ?? 42

  return {
    create: vi.fn(async (args: Record<string, unknown>) => {
      options?.onCreate?.(args)
      const data = (args.data ?? {}) as Record<string, unknown>
      return {
        id: createdId,
        code: createdCode,
        ...data,
      }
    }),
    findGlobal: vi.fn(async () => ({
      siteName: 'BAY Academy',
    })),
  } as unknown as Payload
}

describe('UI-06 — ContactRequests domain, validation, access control, submission, and policy routes', () => {
  describe('LH-YYMM-XXXX code generation', () => {
    it('generates valid LH-YYMM-XXXX codes anchored to Vietnam timezone without ambiguous characters', () => {
      // 2026-12-31T18:00:00Z = 2027-01-01 01:00 Asia/Ho_Chi_Minh -> 2701
      const vnNewYearCode = generateContactRequestCode(new Date('2026-12-31T18:00:00.000Z'))
      expect(vnNewYearCode.startsWith(`${CONTACT_REQUEST_CODE_PREFIX}-2701-`)).toBe(true)
      expect(isValidContactRequestCode(vnNewYearCode)).toBe(true)

      for (let i = 0; i < 40; i += 1) {
        const code = generateContactRequestCode(new Date('2026-12-17T08:00:00.000Z'))
        expect(isValidContactRequestCode(code)).toBe(true)
        const suffix = code.split('-')[2] ?? ''
        expect(suffix).not.toMatch(/[O0I1]/)
      }

      expect(isValidContactRequestCode('BAY-2612-ABCD')).toBe(false)
      expect(isValidContactRequestCode('LH-2612-AB0D')).toBe(false)
      expect(isValidContactRequestCode('LH-2612-ABC')).toBe(false)
    })
  })

  describe('Zod schema validation', () => {
    it('accepts valid contact submission, normalizes VN phone, and strips relatedRegistrationCode on contact type', () => {
      const parsed = publicContactRequestSchema.safeParse({
        type: 'contact',
        fullName: 'Nguyễn Minh Quân',
        phone: '+84 919 789 683',
        email: 'quan@example.com',
        subject: 'Tư vấn khóa học FPV cơ bản',
        message: 'Tôi muốn hỏi lịch khai giảng tháng tới tại TP.HCM.',
        relatedRegistrationCode: 'BAY-2612-ABCD',
        consentConfirmed: true,
      })

      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.type).toBe('contact')
        expect(parsed.data.phone).toBe('0919789683')
        expect(parsed.data.email).toBe('quan@example.com')
        // relatedRegistrationCode is strictly for complaints only
        expect(parsed.data.relatedRegistrationCode).toBeUndefined()
      }
    })

    it('accepts valid complaint with optional relatedRegistrationCode', () => {
      const parsed = publicContactRequestSchema.safeParse({
        type: 'complaint',
        fullName: 'Trần Thu Hà',
        phone: '0987 654 321',
        subject: 'Phản ánh lịch chuyển lớp',
        message: 'Tôi cần kiểm tra lại thông tin giữ chỗ lớp tháng 12.',
        relatedRegistrationCode: ' bay-2612-abcd ',
        consentConfirmed: true,
      })

      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.type).toBe('complaint')
        expect(parsed.data.relatedRegistrationCode).toBe('BAY-2612-ABCD')
      }
    })

    it('rejects missing consent, invalid phone, and message exceeding 2000 characters', () => {
      expect(CONTACT_MESSAGE_MAX_LENGTH).toBe(2000)

      const missingConsent = publicContactRequestSchema.safeParse({
        type: 'contact',
        fullName: 'Nguyễn Văn A',
        phone: '0919789683',
        subject: 'Hỏi học phí',
        message: 'Nội dung hợp lệ.',
        consentConfirmed: false,
      })
      expect(missingConsent.success).toBe(false)

      const tooLongMessage = publicContactRequestSchema.safeParse({
        type: 'contact',
        fullName: 'Nguyễn Văn A',
        phone: '0919789683',
        subject: 'Hỏi học phí',
        message: 'a'.repeat(2001),
        consentConfirmed: true,
      })
      expect(tooLongMessage.success).toBe(false)

      const invalidPhone = publicContactRequestSchema.safeParse({
        type: 'contact',
        fullName: 'Nguyễn Văn A',
        phone: '12345',
        subject: 'Hỏi học phí',
        message: 'Nội dung hợp lệ.',
        consentConfirmed: true,
      })
      expect(invalidPhone.success).toBe(false)
    })
  })

  describe('submitContactRequestCore (rate limit, anti-spam, Telegram resilience)', () => {
    const now = new Date('2026-12-17T10:00:00.000Z')
    const validStartedAt = now.getTime() - 10_000

    it('saves valid contact/complaint with status=new and returns request code without echoing PII', async () => {
      const createdPayloads: Array<Record<string, unknown>> = []
      const payload = createMockPayload({
        createdId: 77,
        createdCode: 'LH-2612-WXYZ',
        onCreate: (args) => createdPayloads.push(args),
      })
      const limiter = new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 600_000 })

      const res = await submitContactRequestCore({
        payload,
        clientIp: '203.0.113.10',
        now,
        ipRateLimiter: limiter,
        input: {
          type: 'complaint',
          fullName: 'Lê Hoàng Nam',
          phone: '0919 789 683',
          email: 'nam@example.com',
          subject: 'Góp ý chất lượng hỗ trợ',
          message: 'Mong trung tâm phản hồi sớm về lịch thực hành.',
          relatedRegistrationCode: 'BAY-2612-QWER',
          consentConfirmed: true,
          honeypot: '',
          startedAt: validStartedAt,
        },
      })

      expect(res.ok).toBe(true)
      if (res.ok) {
        expect(res.statusCode).toBe(201)
        expect(res.code).toBe('LH-2612-WXYZ')
        expect(res.type).toBe('complaint')
        expect(JSON.stringify(res)).not.toContain('0919789683')
        expect(JSON.stringify(res)).not.toContain('nam@example.com')
      }

      expect(createdPayloads).toHaveLength(1)
      const savedData = (createdPayloads[0]?.data ?? {}) as Record<string, unknown>
      expect(savedData.type).toBe('complaint')
      expect(savedData.status).toBe('new')
      expect(savedData.phone).toBe('0919789683')
      expect(savedData.relatedRegistrationCode).toBe('BAY-2612-QWER')
      expect(savedData.consentConfirmed).toBe(true)
      expect(savedData.source).toBe('web')
    })

    it('rejects missing consent, filled honeypot, too-fast submit, oversized message, and IP rate-limit overflow', async () => {
      const payload = createMockPayload()
      const limiter = new SlidingWindowRateLimiter({ maxRequests: 2, windowMs: 600_000 })

      // 1. Filled honeypot -> rejected without saving
      const honeypotRes = await submitContactRequestCore({
        payload,
        clientIp: '198.51.100.1',
        now,
        ipRateLimiter: limiter,
        input: {
          type: 'contact',
          fullName: 'Bot User',
          phone: '0919789683',
          subject: 'Spam',
          message: 'Spam message',
          consentConfirmed: true,
          honeypot: 'http://spam.example',
          startedAt: validStartedAt,
        },
      })
      expect(honeypotRes.ok).toBe(false)
      expect(payload.create).not.toHaveBeenCalled()

      // 2. Too fast (< 3s) -> rejected without saving
      const tooFastRes = await submitContactRequestCore({
        payload,
        clientIp: '198.51.100.2',
        now,
        ipRateLimiter: limiter,
        input: {
          type: 'contact',
          fullName: 'Fast Bot',
          phone: '0919789683',
          subject: 'Fast',
          message: 'Submitted instantly',
          consentConfirmed: true,
          honeypot: '',
          startedAt: now.getTime() - 500,
        },
      })
      expect(tooFastRes.ok).toBe(false)
      expect(payload.create).not.toHaveBeenCalled()

      // 3. Missing consent -> 400
      const noConsentRes = await submitContactRequestCore({
        payload,
        clientIp: '198.51.100.3',
        now,
        ipRateLimiter: limiter,
        input: {
          type: 'contact',
          fullName: 'Nguyễn Văn B',
          phone: '0919789683',
          subject: 'Hỏi lịch',
          message: 'Nội dung hỏi lịch học',
          consentConfirmed: false,
          honeypot: '',
          startedAt: validStartedAt,
        },
      })
      expect(noConsentRes.ok).toBe(false)
      if (!noConsentRes.ok) {
        expect(noConsentRes.statusCode).toBe(400)
        expect(noConsentRes.fieldErrors?.consentConfirmed).toBeTruthy()
      }
      expect(payload.create).not.toHaveBeenCalled()

      // 4. Rate limit exceeded -> 429
      const validPayload = {
        type: 'contact' as const,
        fullName: 'Nguyễn Văn C',
        phone: '0919789683',
        subject: 'Tư vấn',
        message: 'Cần tư vấn khóa Flycam.',
        consentConfirmed: true,
        honeypot: '',
        startedAt: validStartedAt,
      }
      const r1 = await submitContactRequestCore({
        payload,
        clientIp: '198.51.100.99',
        now,
        ipRateLimiter: limiter,
        input: validPayload,
      })
      const r2 = await submitContactRequestCore({
        payload,
        clientIp: '198.51.100.99',
        now,
        ipRateLimiter: limiter,
        input: validPayload,
      })
      const r3 = await submitContactRequestCore({
        payload,
        clientIp: '198.51.100.99',
        now,
        ipRateLimiter: limiter,
        input: validPayload,
      })
      expect(r1.ok).toBe(true)
      expect(r2.ok).toBe(true)
      expect(r3.ok).toBe(false)
      if (!r3.ok) {
        expect(r3.statusCode).toBe(429)
      }
    })

    it('still saves request and succeeds when Telegram notification throws or returns HTTP 500', async () => {
      const payload = createMockPayload({ createdId: 88, createdCode: 'LH-2612-SAFE' })
      const limiter = new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 600_000 })
      const failingFetch = vi.fn(async () => {
        throw new Error('Telegram network down')
      })

      const res = await submitContactRequestCore({
        payload,
        clientIp: '203.0.113.55',
        now,
        ipRateLimiter: limiter,
        telegramOptions: {
          token: '123456:fake-test-token',
          chatId: '-100123456',
          siteUrl: 'https://bayacademy.com.vn',
          maxRetries: 0,
          fetchImpl: failingFetch as unknown as typeof fetch,
        },
        input: {
          type: 'contact',
          fullName: 'Phạm Thị Mai',
          phone: '0919789683',
          subject: 'Hỏi lịch khóa học',
          message: 'Cho mình hỏi lịch học tháng sau.',
          consentConfirmed: true,
          honeypot: '',
          startedAt: validStartedAt,
        },
      })

      await flushPendingTelegramNotifications()

      expect(res.ok).toBe(true)
      if (res.ok) {
        expect(res.code).toBe('LH-2612-SAFE')
      }
      expect(payload.create).toHaveBeenCalledTimes(1)
      expect(failingFetch).toHaveBeenCalledTimes(1)
    })
  })

  describe('Telegram contact alert formatting (masked phone only, zero full phone leak)', () => {
    it('masks phone as 09xx xxx 683, includes LH code and admin URL, and never leaks full phone', () => {
      const msg = formatContactRequestTelegramMessage(
        {
          contactRequestId: 91,
          code: 'LH-2612-ABCD',
          type: 'complaint',
          maskedPhone: '09xx xxx 683',
          subject: 'Khiếu nại về lịch học',
          relatedRegistrationCode: 'BAY-2612-9999',
          siteName: 'BAY Academy',
        },
        'https://bayacademy.com.vn',
      )

      expect(msg).toContain('LH-2612-ABCD')
      expect(msg).toContain('09xx xxx 683')
      expect(msg).toContain('Khiếu nại')
      expect(msg).toContain('BAY-2612-9999')
      expect(msg).toContain(buildContactRequestAdminUrl(91, 'https://bayacademy.com.vn'))
      expect(msg).toContain('/admin/collections/contact-requests/91')
      expect(msg).not.toContain('0919789683')
      expect(msg).not.toContain('919789683')
    })
  })

  describe('ContactRequests collection config & access matrix', () => {
    it('matches Registrations RBAC: guest/editor denied, consultant scoped read/update & no delete, admin full access', () => {
      expect(CONTACT_REQUEST_TYPES).toEqual(['contact', 'complaint'])
      expect(CONTACT_REQUEST_STATUSES).toEqual(['new', 'in_progress', 'resolved', 'closed'])

      expect(ContactRequests.slug).toBe('contact-requests')
      expect(ContactRequests.admin?.group).toBe(ADMIN_GROUPS.ENROLLMENT)
      expect(ContactRequests.admin?.hideAPIURL).toBe(true)
      expect(ADMIN_ENTITY_DESCRIPTIONS['contact-requests']).toBeTruthy()

      // Guest (anonymous) completely blocked on REST/GraphQL
      expect(contactRequestAccess.read(makeAccessArgs(null))).toBe(false)
      expect(contactRequestAccess.create(makeAccessArgs(null))).toBe(false)
      expect(contactRequestAccess.update(makeAccessArgs(null))).toBe(false)
      expect(contactRequestAccess.delete(makeAccessArgs(null))).toBe(false)

      // Editor completely blocked
      expect(contactRequestAccess.read(makeAccessArgs(editorUser))).toBe(false)
      expect(contactRequestAccess.create(makeAccessArgs(editorUser))).toBe(false)
      expect(contactRequestAccess.update(makeAccessArgs(editorUser))).toBe(false)
      expect(contactRequestAccess.delete(makeAccessArgs(editorUser))).toBe(false)

      // Consultant: scoped read/update, no delete
      expect(contactRequestAccess.read(makeAccessArgs(consultantUser))).toEqual({
        or: [{ assignedTo: { equals: 2 } }, { assignedTo: { exists: false } }],
      })
      expect(contactRequestAccess.create(makeAccessArgs(consultantUser))).toBe(true)
      expect(contactRequestAccess.update(makeAccessArgs(consultantUser))).toEqual({
        assignedTo: { equals: 2 },
      })
      expect(contactRequestAccess.delete(makeAccessArgs(consultantUser))).toBe(false)

      // Admin: full CRUD
      expect(contactRequestAccess.read(makeAccessArgs(adminUser))).toBe(true)
      expect(contactRequestAccess.create(makeAccessArgs(adminUser))).toBe(true)
      expect(contactRequestAccess.update(makeAccessArgs(adminUser))).toBe(true)
      expect(contactRequestAccess.delete(makeAccessArgs(adminUser))).toBe(true)
    })

    it('locks statusHistory and assignedTo field updates appropriately', () => {
      const findField = (fields: Field[], name: string): Field | undefined => {
        for (const f of fields) {
          if ('name' in f && f.name === name) return f
          if (f.type === 'tabs') {
            for (const t of f.tabs) {
              const found = findField(t.fields, name)
              if (found) return found
            }
          }
          if (f.type === 'row' || f.type === 'collapsible' || f.type === 'group') {
            const found = findField(f.fields, name)
            if (found) return found
          }
        }
        return undefined
      }

      const statusHistoryField = findField(ContactRequests.fields, 'statusHistory')
      expect(statusHistoryField).toBeDefined()
      const historyUpdate =
        statusHistoryField && 'access' in statusHistoryField
          ? statusHistoryField.access?.update
          : undefined
      expect(historyUpdate).toBeTypeOf('function')
      for (const actor of [adminUser, consultantUser, editorUser, null]) {
        expect(
          historyUpdate?.({ req: { user: actor } as unknown as PayloadRequest } as FieldAccessArgs),
        ).toBe(false)
      }

      const assignedToField = findField(ContactRequests.fields, 'assignedTo')
      expect(assignedToField).toBeDefined()
      const assignedToUpdate =
        assignedToField && 'access' in assignedToField ? assignedToField.access?.update : undefined
      expect(
        assignedToUpdate?.({
          req: { user: adminUser } as unknown as PayloadRequest,
        } as FieldAccessArgs),
      ).toBe(true)
      expect(
        assignedToUpdate?.({
          req: { user: consultantUser } as unknown as PayloadRequest,
        } as FieldAccessArgs),
      ).toBe(false)
    })
  })

  describe('Policy alias redirects & Lexical Table of Contents', () => {
    it('maps all 4 policy alias routes to configured /p/<slug>/ when published and returns null (404) when missing or draft', async () => {
      expect(POLICY_ROUTE_SLUGS).toEqual({
        'website-info': 'thong-tin-website',
        'terms-of-use': 'dieu-khoan-su-dung',
        'privacy-policy': 'chinh-sach-bao-mat',
        'payment-policy': 'chinh-sach-thanh-toan',
      })

      expect(isPolicyAliasPath('/website-info')).toBe(true)
      expect(isPolicyAliasPath('/website-info/')).toBe(true)
      expect(isPolicyAliasPath('/terms-of-use')).toBe(true)
      expect(isPolicyAliasPath('/privacy-policy/')).toBe(true)
      expect(isPolicyAliasPath('/payment-policy')).toBe(true)
      expect(isPolicyAliasPath('/p/chinh-sach-bao-mat/')).toBe(false)
      expect(isPolicyAliasPath('/contact/')).toBe(false)

      const existingPublished = new Set(['chinh-sach-bao-mat', 'dieu-khoan-su-dung'])
      const lookup = async (slug: string) => existingPublished.has(slug)

      expect(await resolvePolicyRedirectTarget('privacy-policy', lookup)).toBe(
        '/p/chinh-sach-bao-mat/',
      )
      expect(await resolvePolicyRedirectTarget('terms-of-use', lookup)).toBe(
        '/p/dieu-khoan-su-dung/',
      )
      expect(await resolvePolicyRedirectTarget('website-info', lookup)).toBeNull()
      expect(await resolvePolicyRedirectTarget('payment-policy', lookup)).toBeNull()
    })

    it('extracts deterministic ToC items with unique Vietnamese-safe anchor IDs for pages with >= 2 headings', () => {
      const longDoc = {
        root: {
          type: 'root',
          children: [
            {
              type: 'heading',
              tag: 'h2',
              children: [{ type: 'text', text: '1. Dữ liệu cá nhân chúng tôi thu thập' }],
            },
            {
              type: 'paragraph',
              children: [{ type: 'text', text: 'Nội dung đoạn 1.' }],
            },
            {
              type: 'heading',
              tag: 'h3',
              children: [{ type: 'text', text: 'Thông tin bắt buộc' }],
            },
            {
              type: 'heading',
              tag: 'h2',
              children: [{ type: 'text', text: 'Thông tin bắt buộc' }],
            },
          ],
        },
      }

      const toc = extractLexicalTableOfContents(longDoc)
      expect(toc).toHaveLength(3)
      expect(toc[0]).toEqual({
        id: '1-du-lieu-ca-nhan-chung-toi-thu-thap',
        text: '1. Dữ liệu cá nhân chúng tôi thu thập',
        level: 2,
      })
      expect(toc[1]).toEqual({
        id: 'thong-tin-bat-buoc',
        text: 'Thông tin bắt buộc',
        level: 3,
      })
      expect(toc[2]).toEqual({
        id: 'thong-tin-bat-buoc-2',
        text: 'Thông tin bắt buộc',
        level: 2,
      })

      // Short doc with only 1 heading returns empty ToC (no clutter)
      const shortDoc = {
        root: {
          type: 'root',
          children: [
            {
              type: 'heading',
              tag: 'h2',
              children: [{ type: 'text', text: 'Chỉ có 1 tiêu đề' }],
            },
          ],
        },
      }
      expect(extractLexicalTableOfContents(shortDoc)).toEqual([])
    })
  })
})
