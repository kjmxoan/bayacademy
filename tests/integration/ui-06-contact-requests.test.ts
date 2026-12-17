import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { isValidContactRequestCode } from '@/domain/contact'
import { ANONYMIZED_FULL_NAME, isAnonymizedPhoneHash } from '@/domain/privacy'
import { SlidingWindowRateLimiter } from '@/domain/registration'
import {
  handleContactRequestPost,
  resetContactIpRateLimiter,
  submitContactRequestCore,
} from '@/lib/contact-submission'
import { flushPendingTelegramNotifications } from '@/lib/notify/telegram'
import {
  executePrivacyDataRequest,
  exportPrivacyDataByPhone,
  lookupPrivacyDataByPhone,
  resetPrivacyLookupRateLimiter,
} from '@/lib/privacy-requests'
import * as addContactRequestsMigration from '@/migrations/20261217_162141_add_contact_requests'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

function getRawDrizzleDb(p: Payload) {
  return (p.db as unknown as { drizzle: MigrateUpArgs['db'] }).drizzle
}

describe('UI-06 — ContactRequests persistence, RBAC, audit trail, privacy anonymization, Telegram masking & migration up/down', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
    resetContactIpRateLimiter()
    resetPrivacyLookupRateLimiter()
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('creates valid contact and complaint records via POST handler, masks phone in Telegram, and persists even if Telegram fails', async () => {
    const sentTelegramTexts: string[] = []
    const okFetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { text?: string }
      if (body.text) {
        sentTelegramTexts.push(body.text)
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    })

    const now = new Date('2026-12-17T11:00:00.000Z')
    const validStartedAt = now.getTime() - 8_000
    const limiter = new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 600_000 })

    // 1. Valid contact request via handleContactRequestPost
    const contactReq = new Request('http://localhost:3000/api/contact-requests', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.10',
      },
      body: JSON.stringify({
        type: 'contact',
        fullName: 'Nguyễn Minh Tâm',
        phone: '+84 919 789 683',
        email: 'tam@example.com',
        subject: 'Tư vấn lịch học FPV',
        message: 'Mình muốn hỏi lịch học khóa FPV cơ bản tháng sau.',
        relatedRegistrationCode: 'BAY-2612-IGNORED',
        consentConfirmed: true,
        honeypot: '',
        startedAt: validStartedAt,
      }),
    })

    const contactRes = await handleContactRequestPost(contactReq, {
      payload,
      ipRateLimiter: limiter,
      now,
      telegramOptions: {
        token: '123456:test-token',
        chatId: '-100999',
        siteUrl: 'https://bayacademy.com.vn',
        maxRetries: 0,
        fetchImpl: okFetch as unknown as typeof fetch,
      },
    })

    await flushPendingTelegramNotifications()

    expect(contactRes.status).toBe(201)
    expect(contactRes.headers.get('cache-control')).toBe('no-store, private')
    const contactJson = (await contactRes.json()) as {
      ok: boolean
      code: string
      type: string
    }
    expect(contactJson.ok).toBe(true)
    expect(contactJson.type).toBe('contact')
    expect(isValidContactRequestCode(contactJson.code)).toBe(true)

    // Verify DB record
    const savedContactRes = await payload.find({
      collection: 'contact-requests',
      where: { code: { equals: contactJson.code } },
      depth: 0,
      overrideAccess: true,
    })
    expect(savedContactRes.docs).toHaveLength(1)
    const savedContact = savedContactRes.docs[0]!
    expect(savedContact.type).toBe('contact')
    expect(savedContact.status).toBe('new')
    expect(savedContact.phone).toBe('0919789683')
    expect(savedContact.relatedRegistrationCode).toBeNull()
    expect(savedContact.consentConfirmed).toBe(true)
    expect(savedContact.statusHistory).toHaveLength(1)
    expect(savedContact.statusHistory?.[0]?.toStatus).toBe('new')

    // Verify Telegram message contains masked phone `09xx xxx 683`, request code, admin link — NEVER full phone
    expect(sentTelegramTexts).toHaveLength(1)
    const telegramText = sentTelegramTexts[0]!
    expect(telegramText).toContain(contactJson.code)
    expect(telegramText).toContain('09xx xxx 683')
    expect(telegramText).toContain(`/admin/collections/contact-requests/${savedContact.id}`)
    expect(telegramText).not.toContain('0919789683')
    expect(telegramText).not.toContain('919789683')

    // 2. Valid complaint with failing Telegram -> STILL saves cleanly to DB
    const failingFetch = vi.fn(async () => new Response('Bad Gateway', { status: 502 }))
    const complaintResult = await submitContactRequestCore({
      payload,
      clientIp: '203.0.113.11',
      now,
      ipRateLimiter: limiter,
      telegramOptions: {
        token: '123456:test-token',
        chatId: '-100999',
        siteUrl: 'https://bayacademy.com.vn',
        maxRetries: 0,
        fetchImpl: failingFetch as unknown as typeof fetch,
      },
      input: {
        type: 'complaint',
        fullName: 'Trần Gia Bảo',
        phone: '0987 654 321',
        subject: 'Phản ánh đổi lịch',
        message: 'Lớp tuần trước bị đổi ngày nhưng mình chưa nhận tin nhắn xác nhận.',
        relatedRegistrationCode: 'bay-2612-abcd',
        consentConfirmed: true,
        honeypot: '',
        startedAt: validStartedAt,
      },
    })

    await flushPendingTelegramNotifications()

    expect(complaintResult.ok).toBe(true)
    if (complaintResult.ok) {
      const savedComplaint = await payload.find({
        collection: 'contact-requests',
        where: { code: { equals: complaintResult.code } },
        depth: 0,
        overrideAccess: true,
      })
      expect(savedComplaint.docs).toHaveLength(1)
      expect(savedComplaint.docs[0]?.type).toBe('complaint')
      expect(savedComplaint.docs[0]?.relatedRegistrationCode).toBe('BAY-2612-ABCD')
    }
    expect(failingFetch).toHaveBeenCalledTimes(1)
  })

  it('rejects missing consent, filled honeypot, oversized message, and IP rate-limit overflow without creating DB records', async () => {
    const now = new Date('2026-12-17T12:00:00.000Z')
    const validStartedAt = now.getTime() - 10_000
    const limiter = new SlidingWindowRateLimiter({ maxRequests: 1, windowMs: 600_000 })

    // Missing consent
    const rConsent = await submitContactRequestCore({
      payload,
      clientIp: '198.51.100.1',
      now,
      ipRateLimiter: limiter,
      input: {
        type: 'contact',
        fullName: 'Nguyễn A',
        phone: '0919789683',
        subject: 'Tư vấn',
        message: 'Nội dung hợp lệ',
        consentConfirmed: false,
        honeypot: '',
        startedAt: validStartedAt,
      },
    })
    expect(rConsent.ok).toBe(false)

    // Filled honeypot
    const rHoneypot = await submitContactRequestCore({
      payload,
      clientIp: '198.51.100.2',
      now,
      ipRateLimiter: limiter,
      input: {
        type: 'contact',
        fullName: 'Bot',
        phone: '0919789683',
        subject: 'Spam',
        message: 'Nội dung spam',
        consentConfirmed: true,
        honeypot: 'filled-by-bot',
        startedAt: validStartedAt,
      },
    })
    expect(rHoneypot.ok).toBe(false)

    // Message > 2000 chars
    const rTooLong = await submitContactRequestCore({
      payload,
      clientIp: '198.51.100.3',
      now,
      ipRateLimiter: limiter,
      input: {
        type: 'contact',
        fullName: 'Nguyễn B',
        phone: '0919789683',
        subject: 'Quá dài',
        message: 'x'.repeat(2001),
        consentConfirmed: true,
        honeypot: '',
        startedAt: validStartedAt,
      },
    })
    expect(rTooLong.ok).toBe(false)

    const countBeforeValid = await payload.count({
      collection: 'contact-requests',
      overrideAccess: true,
    })
    expect(countBeforeValid.totalDocs).toBe(0)

    // Rate limit: 1st succeeds, 2nd from same IP returns 429
    const first = await submitContactRequestCore({
      payload,
      clientIp: '198.51.100.50',
      now,
      ipRateLimiter: limiter,
      input: {
        type: 'contact',
        fullName: 'Nguyễn C',
        phone: '0919789683',
        subject: 'Tư vấn hợp lệ',
        message: 'Nội dung hợp lệ để kiểm tra rate limit.',
        consentConfirmed: true,
        honeypot: '',
        startedAt: validStartedAt,
      },
    })
    const second = await submitContactRequestCore({
      payload,
      clientIp: '198.51.100.50',
      now,
      ipRateLimiter: limiter,
      input: {
        type: 'contact',
        fullName: 'Nguyễn C',
        phone: '0919789683',
        subject: 'Tư vấn hợp lệ lần 2',
        message: 'Nội dung hợp lệ lần 2 để kiểm tra rate limit.',
        consentConfirmed: true,
        honeypot: '',
        startedAt: validStartedAt,
      },
    })
    expect(first.ok).toBe(true)
    expect(second.ok).toBe(false)
    if (!second.ok) {
      expect(second.statusCode).toBe(429)
    }
  })

  it('enforces strict RBAC (guest/editor denied, consultant scoped read/update & no delete, admin full CRUD) and appends statusHistory + resolvedAt', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin UI06' })
    const consultantA = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn A' })
    const consultantB = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn B' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Biên tập viên' })

    const unassignedDoc = await payload.create({
      collection: 'contact-requests',
      data: {
        type: 'contact',
        status: 'new',
        fullName: 'Khách chưa phân công',
        phone: '0912345678',
        subject: 'Hỏi thông tin',
        message: 'Cần tư vấn khóa học.',
        consentConfirmed: true,
        source: 'web',
      } as never,
      overrideAccess: true,
    })

    const assignedToADoc = await payload.create({
      collection: 'contact-requests',
      data: {
        type: 'complaint',
        status: 'new',
        fullName: 'Khách của A',
        phone: '0987654321',
        subject: 'Khiếu nại của A',
        message: 'Cần hỗ trợ lịch học.',
        assignedTo: consultantA.id,
        consentConfirmed: true,
        source: 'web',
      } as never,
      overrideAccess: true,
    })

    // Anonymous guest denied read, create, update, delete
    await expect(
      payload.find({ collection: 'contact-requests', overrideAccess: false }),
    ).rejects.toThrow()
    await expect(
      payload.create({
        collection: 'contact-requests',
        data: {
          type: 'contact',
          fullName: 'Anon',
          phone: '0912345678',
          subject: 'Bypass',
          message: 'Attempt bypass',
          consentConfirmed: true,
        } as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'contact-requests',
        id: unassignedDoc.id,
        data: { status: 'closed' },
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({
        collection: 'contact-requests',
        id: unassignedDoc.id,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Editor denied completely
    await expect(
      payload.find({ collection: 'contact-requests', user: editor, overrideAccess: false }),
    ).rejects.toThrow()

    // Consultant A sees unassigned + own assigned; Consultant B sees ONLY unassigned (not A's)
    const consultantARead = await payload.find({
      collection: 'contact-requests',
      user: consultantA,
      overrideAccess: false,
    })
    expect(consultantARead.docs.map((d) => d.id).sort()).toEqual(
      [unassignedDoc.id, assignedToADoc.id].sort(),
    )

    const consultantBRead = await payload.find({
      collection: 'contact-requests',
      user: consultantB,
      overrideAccess: false,
    })
    expect(consultantBRead.docs.map((d) => d.id)).toEqual([unassignedDoc.id])

    // Consultant A can update own assigned ticket -> appends statusHistory & stamps resolvedAt
    const updatedByA = await payload.update({
      collection: 'contact-requests',
      id: assignedToADoc.id,
      user: consultantA,
      overrideAccess: false,
      data: { status: 'resolved', internalNote: 'Đã gọi giải quyết xong.' },
    })
    expect(updatedByA.status).toBe('resolved')
    expect(updatedByA.resolvedAt).toBeTruthy()
    expect(updatedByA.statusHistory).toHaveLength(2)
    expect(updatedByA.statusHistory?.[1]?.fromStatus).toBe('new')
    expect(updatedByA.statusHistory?.[1]?.toStatus).toBe('resolved')

    // Consultant A CANNOT delete
    await expect(
      payload.delete({
        collection: 'contact-requests',
        id: assignedToADoc.id,
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Admin CAN read all and delete
    const adminRead = await payload.find({
      collection: 'contact-requests',
      user: admin,
      overrideAccess: false,
    })
    expect(adminRead.totalDocs).toBe(2)

    await payload.delete({
      collection: 'contact-requests',
      id: unassignedDoc.id,
      user: admin,
      overrideAccess: false,
    })
    const afterDelete = await payload.count({
      collection: 'contact-requests',
      overrideAccess: true,
    })
    expect(afterDelete.totalDocs).toBe(1)
  })

  it('includes ContactRequests in privacy lookup, export, and anonymization', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Privacy Admin' })
    const phone = '0933445566'

    const created = await payload.create({
      collection: 'contact-requests',
      data: {
        type: 'complaint',
        status: 'in_progress',
        fullName: 'Phạm Bảo Trâm',
        phone,
        email: 'tram@example.com',
        subject: 'Khiếu nại cần ẩn danh',
        message: 'Nội dung chứa thông tin cá nhân cần ẩn danh.',
        internalNote: 'Ghi chú nội bộ cần xóa.',
        consentConfirmed: true,
        source: 'web',
      } as never,
      overrideAccess: true,
    })

    const lookup = await lookupPrivacyDataByPhone(payload, {
      phone,
      user: admin,
    })
    expect(lookup.counts.contactRequests).toBe(1)
    expect(lookup.eligibility.hasData).toBe(true)

    const exportedCsv = await exportPrivacyDataByPhone(payload, {
      phone,
      format: 'csv',
      user: admin,
    })
    expect(exportedCsv.content).toContain(created.code)
    expect(exportedCsv.content).toContain('Yêu cầu liên hệ')

    const anonRes = await executePrivacyDataRequest(payload, {
      phone,
      mode: 'anonymize',
      confirmLast4: '5566',
      reason: 'Chủ thể dữ liệu yêu cầu ẩn danh dữ liệu liên hệ.',
      user: admin,
    })
    expect(anonRes.affectedContactRequests).toBe(1)
    expect(anonRes.affectedCodes).toContain(created.code)

    const reloaded = await payload.findByID({
      collection: 'contact-requests',
      id: created.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(reloaded.fullName).toBe(ANONYMIZED_FULL_NAME)
    expect(isAnonymizedPhoneHash(reloaded.phone)).toBe(true)
    expect(reloaded.email).toBeNull()
    expect(reloaded.internalNote).toBeNull()
    expect(reloaded.subject).toBe('[Đã ẩn danh]')
    expect(reloaded.anonymizedAt).toBeTruthy()
    // Non-PII operational metadata preserved
    expect(reloaded.code).toBe(created.code)
    expect(reloaded.type).toBe('complaint')
    expect(reloaded.status).toBe('in_progress')
  })

  it('runs 20261217_162141_add_contact_requests migration cleanly down and back up on test PostgreSQL', async () => {
    const db = getRawDrizzleDb(payload)
    const args = { db, payload, req: {} as MigrateUpArgs['req'] }

    // Down cleanly removes new tables & rels column
    await addContactRequestsMigration.down(args as MigrateDownArgs)

    const afterDown = await db.execute(sql`
      SELECT
        to_regclass('public.contact_requests') AS main_table,
        to_regclass('public.contact_requests_status_history') AS history_table
    `)
    const downRow = (afterDown as unknown as { rows?: Array<Record<string, unknown>> }).rows?.[0]
    expect(downRow?.main_table).toBeNull()
    expect(downRow?.history_table).toBeNull()

    // Up cleanly recreates new tables, enums, indexes, and FKs
    await addContactRequestsMigration.up(args as MigrateUpArgs)

    const afterUp = await db.execute(sql`
      SELECT
        to_regclass('public.contact_requests') AS main_table,
        to_regclass('public.contact_requests_status_history') AS history_table
    `)
    const upRow = (afterUp as unknown as { rows?: Array<Record<string, unknown>> }).rows?.[0]
    expect(upRow?.main_table).toBe('contact_requests')
    expect(upRow?.history_table).toBe('contact_requests_status_history')

    // Smoke-test inserting a ContactRequest right after re-migrating up
    const smokeDoc = await payload.create({
      collection: 'contact-requests',
      data: {
        type: 'contact',
        fullName: 'Smoke After Migrate',
        phone: '0911223344',
        subject: 'Kiểm tra sau migrate up',
        message: 'Bảng hoạt động bình thường sau khi chạy down và up.',
        consentConfirmed: true,
        source: 'web',
      } as never,
      overrideAccess: true,
    })
    expect(isValidContactRequestCode(smokeDoc.code)).toBe(true)
  })
})
