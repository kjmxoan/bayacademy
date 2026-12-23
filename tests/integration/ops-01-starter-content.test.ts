import fs from 'node:fs'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { resolveMediaDir } from '@/collections/Media'
import { createStarterContentPostHandler } from '@/lib/starter-content-handlers'
import { loadSystemStatusSnapshot } from '@/lib/system-status'
import { getStarterContentDryRunCounts, seedStarterContent } from '@/seed/seed'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

async function cleanupAllMediaRecords(): Promise<void> {
  const existing = await payload.find({
    collection: 'media',
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })
  for (const doc of existing.docs) {
    await payload
      .delete({
        collection: 'media',
        id: doc.id,
        overrideAccess: true,
      })
      .catch(() => {})
  }
}

function listMediaDirFiles(): Set<string> {
  const dir = path.resolve(resolveMediaDir())
  if (!fs.existsSync(dir)) {
    return new Set()
  }
  return new Set(fs.readdirSync(dir))
}

function makeRequest(
  body: unknown,
  headers: Record<string, string> = {},
  url = 'http://localhost:3000/api/admin/starter-content',
): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      'content-type': 'application/json',
      ...headers,
    },
    body: body === undefined ? '' : JSON.stringify(body),
  })
}

describe('OPS-01 — Integration: POST /api/admin/starter-content, seed split, RBAC, rollback, and audit log', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await cleanupAllMediaRecords()
    await resetDatabase(payload)
  })

  afterEach(async () => {
    await cleanupAllMediaRecords()
  })

  afterAll(async () => {
    await cleanupAllMediaRecords()
    await destroyTestPayload(payload)
  })

  async function loginAs(email: string, password: string): Promise<string> {
    const loginRes = await payload.login({
      collection: 'users',
      data: { email, password },
    })
    if (!loginRes.token) {
      throw new Error(`Expected JWT token when logging in ${email}`)
    }
    return loginRes.token
  }

  it('denies guest (401), consultant (403), editor (403), and cross-origin requests (403)', async () => {
    const adminPassword = 'Ops01AdminPassword!123'
    const consultantPassword = 'Ops01ConsultPassword!123'
    const editorPassword = 'Ops01EditorPassword!123'

    const admin = await createUser(payload, {
      roles: ['admin'],
      name: 'Quản trị viên OPS',
      password: adminPassword,
    })
    const consultant = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên OPS',
      password: consultantPassword,
    })
    const editor = await createUser(payload, {
      roles: ['editor'],
      name: 'Biên tập viên OPS',
      password: editorPassword,
    })

    const [adminToken, consultantToken, editorToken] = await Promise.all([
      loginAs(admin.email, adminPassword),
      loginAs(consultant.email, consultantPassword),
      loginAs(editor.email, editorPassword),
    ])

    const post = createStarterContentPostHandler({
      getPayloadInstance: async () => payload,
    })

    // 1. Guest -> 401
    const guestRes = await post(makeRequest({ dryRun: false }))
    expect(guestRes.status).toBe(401)

    // 2. Consultant -> 403
    const consultantRes = await post(
      makeRequest({ dryRun: false }, { authorization: `JWT ${consultantToken}` }),
    )
    expect(consultantRes.status).toBe(403)

    // 3. Editor -> 403
    const editorRes = await post(
      makeRequest({ dryRun: false }, { authorization: `JWT ${editorToken}` }),
    )
    expect(editorRes.status).toBe(403)

    // 4. Cross-origin Admin -> 403 CSRF
    const csrfRes = await post(
      makeRequest(
        { dryRun: false },
        {
          origin: 'https://evil.example',
          authorization: `JWT ${adminToken}`,
        },
      ),
    )
    expect(csrfRes.status).toBe(403)

    // DB must remain completely empty of content
    expect((await payload.count({ collection: 'courses', overrideAccess: true })).totalDocs).toBe(0)
    expect((await payload.count({ collection: 'classes', overrideAccess: true })).totalDocs).toBe(0)
    expect((await payload.count({ collection: 'people', overrideAccess: true })).totalDocs).toBe(0)
  })

  it('dryRun returns expected counts without writing any DB records or media files', async () => {
    const adminPassword = 'Ops01AdminDryRun!123'
    const admin = await createUser(payload, {
      roles: ['admin'],
      name: 'Admin DryRun',
      password: adminPassword,
    })
    const adminToken = await loginAs(admin.email, adminPassword)

    const filesBefore = listMediaDirFiles()
    const post = createStarterContentPostHandler({
      getPayloadInstance: async () => payload,
    })

    const res = await post(makeRequest({ dryRun: true }, { authorization: `JWT ${adminToken}` }))
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      ok: boolean
      dryRun: boolean
      plannedCounts: Record<string, number>
      totalPlanned: number
    }
    expect(body.ok).toBe(true)
    expect(body.dryRun).toBe(true)
    expect(body.plannedCounts).toEqual(getStarterContentDryRunCounts())
    expect(body.totalPlanned).toBeGreaterThan(70)

    // Zero DB writes & zero new media files on disk
    expect((await payload.count({ collection: 'courses', overrideAccess: true })).totalDocs).toBe(0)
    expect((await payload.count({ collection: 'classes', overrideAccess: true })).totalDocs).toBe(0)
    expect((await payload.count({ collection: 'people', overrideAccess: true })).totalDocs).toBe(0)
    expect((await payload.count({ collection: 'media', overrideAccess: true })).totalDocs).toBe(0)
    expect(
      (await payload.count({ collection: 'system-audit-logs', overrideAccess: true })).totalDocs,
    ).toBe(0)
    expect(listMediaDirFiles().size).toBe(filesBefore.size)
  })

  it('seeds full starter content on empty DB with 0 new users, 0 registrations, 0 payments, future classes, audit log, and returns 409 on 2nd run', async () => {
    const adminPassword = 'Ops01AdminSeed!123'
    const consultantPassword = 'Ops01ConsultSeed!123'
    const admin = await createUser(payload, {
      roles: ['admin'],
      name: 'Chủ dự án BAY',
      password: adminPassword,
    })
    const consultant = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên BAY',
      password: consultantPassword,
    })
    const adminToken = await loginAs(admin.email, adminPassword)
    const usersBefore = (await payload.count({ collection: 'users', overrideAccess: true }))
      .totalDocs

    const referenceNow = new Date('2026-12-15T04:00:00.000Z')
    const secretSentinel = 'OPS01_SECRET_MUST_NOT_APPEAR_IN_AUDIT_OR_RESPONSE'
    const post = createStarterContentPostHandler({
      getPayloadInstance: async () => payload,
      now: () => referenceNow,
      env: {
        PAYLOAD_SECRET: secretSentinel,
        PRIVACY_HASH_SALT: secretSentinel,
        NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
      },
    })

    // 1st run on empty content DB -> 200 OK
    const firstRes = await post(
      makeRequest({ dryRun: false }, { authorization: `JWT ${adminToken}` }),
    )
    expect(firstRes.status).toBe(200)
    const rawFirstText = await firstRes.text()
    expect(rawFirstText).not.toContain(secretSentinel)

    const firstBody = JSON.parse(rawFirstText) as {
      ok: boolean
      dryRun: boolean
      createdCounts: Record<string, number>
      totalCreated: number
      auditLogId: number
      actorName: string
      executedAtUtc: string
    }
    expect(firstBody.ok).toBe(true)
    expect(firstBody.dryRun).toBe(false)
    expect(firstBody.createdCounts).toEqual(getStarterContentDryRunCounts())
    expect(firstBody.auditLogId).toBeGreaterThan(0)
    expect(firstBody.actorName).toContain('Chủ dự án BAY')
    expect(firstBody.executedAtUtc).toBe(referenceNow.toISOString())

    // Verify full starter content created
    const [
      mediaCount,
      locationsCount,
      peopleRes,
      vocabCount,
      termCount,
      coursesRes,
      classesRes,
      projectsCount,
      storiesCount,
      postsCount,
      pagesCount,
      slotsCount,
      placementCount,
      usersAfter,
      regsCount,
      activitiesCount,
      paymentsCount,
    ] = await Promise.all([
      payload.count({ collection: 'media', overrideAccess: true }),
      payload.count({ collection: 'locations', overrideAccess: true }),
      payload.find({ collection: 'people', limit: 20, overrideAccess: true }),
      payload.count({ collection: 'vocabularies', overrideAccess: true }),
      payload.count({ collection: 'terms', overrideAccess: true }),
      payload.find({ collection: 'courses', limit: 20, overrideAccess: true }),
      payload.find({ collection: 'classes', limit: 20, overrideAccess: true }),
      payload.count({ collection: 'projects', overrideAccess: true }),
      payload.count({ collection: 'student-stories', overrideAccess: true }),
      payload.count({ collection: 'posts', overrideAccess: true }),
      payload.count({ collection: 'pages', overrideAccess: true }),
      payload.count({ collection: 'slots', overrideAccess: true }),
      payload.count({ collection: 'placement-items', overrideAccess: true }),
      payload.count({ collection: 'users', overrideAccess: true }),
      payload.count({ collection: 'registrations', overrideAccess: true }),
      payload.count({ collection: 'registration-activities', overrideAccess: true }),
      payload.count({ collection: 'payments', overrideAccess: true }),
    ])

    expect(mediaCount.totalDocs).toBe(7)
    expect(locationsCount.totalDocs).toBe(3)
    expect(peopleRes.totalDocs).toBe(4)
    expect(vocabCount.totalDocs).toBe(2)
    expect(termCount.totalDocs).toBe(16)
    expect(coursesRes.totalDocs).toBe(8)
    expect(classesRes.totalDocs).toBe(5)
    expect(projectsCount.totalDocs).toBe(3)
    expect(storiesCount.totalDocs).toBe(2)
    expect(postsCount.totalDocs).toBe(3)
    expect(pagesCount.totalDocs).toBe(5)
    expect(slotsCount.totalDocs).toBe(15)
    expect(placementCount.totalDocs).toBe(9)

    // Strictly ZERO new users, ZERO registrations, ZERO registration-activities, ZERO payments
    expect(usersAfter.totalDocs).toBe(usersBefore)
    expect(regsCount.totalDocs).toBe(0)
    expect(activitiesCount.totalDocs).toBe(0)
    expect(paymentsCount.totalDocs).toBe(0)

    // All seeded classes have startDate strictly in the future relative to run time
    for (const cls of classesRes.docs) {
      expect(Date.parse(cls.startDate)).toBeGreaterThan(referenceNow.getTime())
      expect(cls.name).toContain('[Mẫu]')
    }

    // [Mẫu] markers preserved so Launch Readiness detects them!
    for (const course of coursesRes.docs) {
      expect(course.title).toContain('[Mẫu]')
    }
    for (const person of peopleRes.docs) {
      expect(person.name).toContain('[Mẫu]')
    }
    const statusSnapshot = await loadSystemStatusSnapshot(payload, { now: referenceNow })
    const sampleCheck = statusSnapshot.launchReadiness.items.find(
      (item) => item.id === 'sample_data',
    )
    expect(sampleCheck?.status).toBe('warn')
    expect(sampleCheck?.summary).toContain('8 khóa học mẫu')
    expect(sampleCheck?.summary).toContain('4 giảng viên mẫu')

    // Globals (site-settings & navigation) populated
    const [settings, navigation] = await Promise.all([
      payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }),
      payload.findGlobal({ slug: 'navigation', depth: 0, overrideAccess: true }),
    ])
    expect(settings.siteName).toBe('BAY Academy')
    expect(settings.contact?.hotline).toBeTruthy()
    expect(settings.trustStats?.length).toBeGreaterThan(0)
    expect(navigation.header?.length).toBeGreaterThan(0)
    expect(navigation.footer?.length).toBeGreaterThan(0)

    // Audit log written & Admin-only immutable
    const auditLogs = await payload.find({
      collection: 'system-audit-logs',
      limit: 10,
      user: admin,
      overrideAccess: false,
    })
    expect(auditLogs.totalDocs).toBe(1)
    const auditEntry = auditLogs.docs[0]!
    expect(auditEntry.action).toBe('starter_content_seed')
    expect(auditEntry.actorName).toContain('Chủ dự án BAY')
    expect(auditEntry.totalCreated).toBe(firstBody.totalCreated)
    expect(JSON.stringify(auditEntry)).not.toContain(secretSentinel)

    // Non-admin cannot read system-audit-logs, and nobody can mutate them via API
    await expect(
      payload.find({
        collection: 'system-audit-logs',
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({
        collection: 'system-audit-logs',
        id: auditEntry.id,
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // 2nd run -> 409 Conflict, writes NOTHING and adds no new audit log
    const secondRes = await post(
      makeRequest({ dryRun: false }, { authorization: `JWT ${adminToken}` }),
    )
    expect(secondRes.status).toBe(409)
    const secondBody = (await secondRes.json()) as { ok: boolean; code: string; error: string }
    expect(secondBody.ok).toBe(false)
    expect(secondBody.code).toBe('ALREADY_POPULATED')
    expect(secondBody.error).toContain('Đã có nội dung')

    const dryRunAfterPopulatedRes = await post(
      makeRequest({ dryRun: true }, { authorization: `JWT ${adminToken}` }),
    )
    expect(dryRunAfterPopulatedRes.status).toBe(409)

    const auditCountAfterSecond = await payload.count({
      collection: 'system-audit-logs',
      overrideAccess: true,
    })
    expect(auditCountAfterSecond.totalDocs).toBe(1)
  })

  it('blocks with 409 if only people exist (partial non-empty DB)', async () => {
    const adminPassword = 'Ops01PartialAdmin!123'
    const admin = await createUser(payload, {
      roles: ['admin'],
      name: 'Admin Partial',
      password: adminPassword,
    })
    const adminToken = await loginAs(admin.email, adminPassword)

    await payload.create({
      collection: 'people',
      data: {
        name: 'Giảng viên thật',
        slug: 'giang-vien-that',
        roleTitle: 'Giảng viên',
        kind: ['instructor'],
        _status: 'published',
      },
      overrideAccess: true,
    })

    const post = createStarterContentPostHandler({
      getPayloadInstance: async () => payload,
    })

    const res = await post(makeRequest({ dryRun: false }, { authorization: `JWT ${adminToken}` }))
    expect(res.status).toBe(409)
    expect((await payload.count({ collection: 'courses', overrideAccess: true })).totalDocs).toBe(0)
  })

  it('rolls back entire transaction and cleans up disk media files when an error occurs mid-way', async () => {
    const adminPassword = 'Ops01RollbackAdmin!123'
    const admin = await createUser(payload, {
      roles: ['admin'],
      name: 'Admin Rollback',
      password: adminPassword,
    })
    const adminToken = await loginAs(admin.email, adminPassword)

    const filesBefore = listMediaDirFiles()
    const post = createStarterContentPostHandler({
      getPayloadInstance: async () => payload,
      beforeCommit: () => {
        throw new Error('Simulated mid-transaction failure')
      },
    })

    const res = await post(makeRequest({ dryRun: false }, { authorization: `JWT ${adminToken}` }))
    expect(res.status).toBe(500)
    const body = (await res.json()) as { ok: boolean; code: string; error: string }
    expect(body.ok).toBe(false)
    expect(body.code).toBe('SEED_FAILED')

    // Zero partial rows left in DB
    const [courses, classes, people, locations, media, slots, placements, auditLogs] =
      await Promise.all([
        payload.count({ collection: 'courses', overrideAccess: true }),
        payload.count({ collection: 'classes', overrideAccess: true }),
        payload.count({ collection: 'people', overrideAccess: true }),
        payload.count({ collection: 'locations', overrideAccess: true }),
        payload.count({ collection: 'media', overrideAccess: true }),
        payload.count({ collection: 'slots', overrideAccess: true }),
        payload.count({ collection: 'placement-items', overrideAccess: true }),
        payload.count({ collection: 'system-audit-logs', overrideAccess: true }),
      ])
    expect(courses.totalDocs).toBe(0)
    expect(classes.totalDocs).toBe(0)
    expect(people.totalDocs).toBe(0)
    expect(locations.totalDocs).toBe(0)
    expect(media.totalDocs).toBe(0)
    expect(slots.totalDocs).toBe(0)
    expect(placements.totalDocs).toBe(0)
    expect(auditLogs.totalDocs).toBe(0)

    // Zero orphan media files left on disk
    const filesAfter = listMediaDirFiles()
    const leftover = Array.from(filesAfter).filter((name) => !filesBefore.has(name))
    expect(leftover).toEqual([])
  })

  it('seedStarterContent directly never creates users, registrations, registration-activities, or payments', async () => {
    await seedStarterContent(payload, { now: new Date('2026-12-15T04:00:00.000Z') })

    expect((await payload.count({ collection: 'courses', overrideAccess: true })).totalDocs).toBe(8)
    expect((await payload.count({ collection: 'users', overrideAccess: true })).totalDocs).toBe(0)
    expect(
      (await payload.count({ collection: 'registrations', overrideAccess: true })).totalDocs,
    ).toBe(0)
    expect(
      (await payload.count({ collection: 'registration-activities', overrideAccess: true }))
        .totalDocs,
    ).toBe(0)
    expect((await payload.count({ collection: 'payments', overrideAccess: true })).totalDocs).toBe(
      0,
    )
  })
})
