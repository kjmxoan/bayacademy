import 'dotenv/config'
import { getPayload } from 'payload'

import config from '@/payload.config'

async function main(): Promise<void> {
  const action = process.argv[2]
  const payload = await getPayload({ config })

  try {
    if (action === 'create' || action === 'create-role') {
      const roleArg = action === 'create-role' ? process.argv[3] : 'editor'
      const role =
        roleArg === 'admin' || roleArg === 'consultant' || roleArg === 'editor' ? roleArg : 'editor'
      const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const email = `e2e-${role}-${unique}@bayacademy.test`
      const password = `E2eStaff!${unique}99`
      const created = await payload.create({
        collection: 'users',
        data: {
          email,
          password,
          name: `E2E ${role}`,
          roles: [role],
          active: true,
        },
        overrideAccess: true,
      })
      process.stdout.write(
        `\nE2E_EDITOR_JSON:${JSON.stringify({ id: created.id, email, password })}\n`,
      )
    } else if (action === 'delete') {
      const rawId = process.argv[3]
      if (rawId) {
        const id = Number.isNaN(Number(rawId)) ? rawId : Number(rawId)
        await payload
          .delete({
            collection: 'users',
            id,
            overrideAccess: true,
          })
          .catch(() => {})
      }
    } else if (action === 'delete-course') {
      const rawId = process.argv[3]
      if (rawId) {
        const id = Number.isNaN(Number(rawId)) ? rawId : Number(rawId)
        await payload
          .delete({
            collection: 'courses',
            id,
            overrideAccess: true,
          })
          .catch(() => {})
      }
    } else if (action === 'delete-registration') {
      const rawId = process.argv[3]
      const regId = Number(rawId)
      if (Number.isInteger(regId) && regId > 0) {
        await payload
          .delete({
            collection: 'payments',
            where: { registration: { equals: regId } },
            overrideAccess: true,
          })
          .catch(() => {})
        await payload
          .delete({
            collection: 'registration-activities',
            where: { registration: { equals: regId } },
            overrideAccess: true,
          })
          .catch(() => {})
        await payload
          .delete({
            collection: 'registrations',
            id: regId,
            overrideAccess: true,
          })
          .catch(() => {})
      }
    } else if (action === 'set-class-full') {
      const rawId = process.argv[3]
      const classId = Number(rawId)
      if (!Number.isInteger(classId) || classId <= 0) {
        throw new Error(`Invalid classId for set-class-full: ${String(rawId)}`)
      }
      const db = payload.db as unknown as {
        pool?: { query: (sql: string, params?: unknown[]) => Promise<unknown> }
      }
      if (!db.pool) {
        throw new Error('PostgreSQL pool unavailable')
      }
      // Sets capacity = 0 purely in E2E test setup to exercise BR-CLS-03/AC-CLS-03 full state before E5-01 adds registrations
      await db.pool.query('UPDATE "classes" SET capacity = 0 WHERE id = $1', [classId])
    } else if (action === 'create-registration-with-status') {
      const rawPayload = process.argv[3]
      if (!rawPayload) {
        throw new Error('Missing base64 JSON payload for create-registration-with-status')
      }
      const decodedJson = rawPayload.trim().startsWith('{')
        ? rawPayload
        : Buffer.from(rawPayload, 'base64').toString('utf8')
      const parsed = JSON.parse(decodedJson) as {
        fullName: string
        phone: string
        courseId: number
        classId?: number | null
        status: 'NEW' | 'CONTACTED' | 'WAITING' | 'HELD' | 'PAID'
        assignedToId?: number | null
        amountDueVnd?: number
        heldAt?: string | null
        nextFollowUpAt?: string | null
        needsRefundOrTransfer?: boolean
        backdateCreatedAt?: string | null
      }
      const nowIso = new Date().toISOString()
      const created = await payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: parsed.status,
          fullName: parsed.fullName,
          phone: parsed.phone,
          course: parsed.courseId,
          ...(parsed.classId ? { class: parsed.classId } : {}),
          ...(parsed.assignedToId ? { assignedTo: parsed.assignedToId } : {}),
          ...(parsed.status === 'HELD' ? { heldAt: parsed.heldAt ?? nowIso } : {}),
          ...(parsed.status === 'PAID' ? { paidAt: nowIso } : {}),
          ...(parsed.nextFollowUpAt ? { nextFollowUpAt: parsed.nextFollowUpAt } : {}),
          ...(parsed.needsRefundOrTransfer ? { needsRefundOrTransfer: true } : {}),
          ...(parsed.amountDueVnd !== undefined ? { amountDueVnd: parsed.amountDueVnd } : {}),
          source: 'phone',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      })
      if (parsed.backdateCreatedAt) {
        const db = payload.db as unknown as {
          pool?: { query: (sql: string, params?: unknown[]) => Promise<unknown> }
        }
        if (db.pool) {
          await db.pool.query(
            'UPDATE "registrations" SET created_at = $1::timestamptz WHERE id = $2',
            [parsed.backdateCreatedAt, created.id],
          )
        }
      }
      process.stdout.write(
        `\nE2E_EDITOR_JSON:${JSON.stringify({ id: created.id, code: created.code })}\n`,
      )
    } else {
      throw new Error(`Unknown action: ${String(action)}`)
    }
  } finally {
    await Promise.race([
      payload.destroy(),
      new Promise<void>((resolve) => setTimeout(resolve, 3_000).unref()),
    ])
  }

  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
