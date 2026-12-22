import 'dotenv/config'
import { getPayload } from 'payload'

import config from '@/payload.config'
import { seedSampleData } from '@/seed/seed'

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
    } else if (action === 'setup-stats-fixture') {
      const rawPayload = process.argv[3] ?? ''
      const decodedJson = rawPayload.trim().startsWith('{')
        ? rawPayload
        : rawPayload
          ? Buffer.from(rawPayload, 'base64').toString('utf8')
          : '{}'
      const parsed = JSON.parse(decodedJson) as {
        suffix?: string
        secretCustomerName?: string
        secretCustomerPhone?: string
      }
      const unique = parsed.suffix || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const createStaff = async (role: 'admin' | 'consultant' | 'editor') => {
        const email = `e2e-${role}-${unique}@bayacademy.test`
        const password = `E2eStaff!${unique}99`
        const created = await payload.create({
          collection: 'users',
          data: {
            email,
            password,
            name: `E2E ${role} ${unique.slice(-4)}`,
            roles: [role],
            active: true,
          },
          overrideAccess: true,
        })
        return { id: created.id, email, password }
      }

      // Reuse an existing seeded course — NEVER create a published course that alters public pages!
      const coursesRes = await payload.find({
        collection: 'courses',
        where: { _status: { equals: 'published' } },
        sort: 'id',
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      const seededCourse = coursesRes.docs[0]
      if (!seededCourse) {
        throw new Error('Expected at least 1 seeded published course for stats E2E fixture.')
      }

      const admin = await createStaff('admin')
      const consultant = await createStaff('consultant')
      const editor = await createStaff('editor')

      const digits = String(Date.now()).slice(-6)
      const secretCustomerName = parsed.secretCustomerName || `Khách Ẩn Danh ${unique}`
      const secretCustomerPhone = parsed.secretCustomerPhone || `0938${digits}`

      const createdReg = await payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'CONTACTED',
          fullName: secretCustomerName,
          phone: secretCustomerPhone,
          course: seededCourse.id,
          assignedTo: consultant.id,
          source: 'phone',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      })

      process.stdout.write(
        `\nE2E_EDITOR_JSON:${JSON.stringify({
          admin,
          consultant,
          editor,
          courseId: seededCourse.id,
          courseTitle: seededCourse.title,
          registrationId: createdReg.id,
          registrationCode: createdReg.code,
          secretCustomerName,
          secretCustomerPhone,
        })}\n`,
      )
    } else if (action === 'teardown-stats-fixture') {
      const rawPayload = process.argv[3]
      if (rawPayload) {
        const decodedJson = rawPayload.trim().startsWith('{')
          ? rawPayload
          : Buffer.from(rawPayload, 'base64').toString('utf8')
        const parsed = JSON.parse(decodedJson) as {
          registrationId?: number
          userIds?: Array<number | string>
        }
        if (
          typeof parsed.registrationId === 'number' &&
          Number.isInteger(parsed.registrationId) &&
          parsed.registrationId > 0
        ) {
          await payload
            .delete({
              collection: 'payments',
              where: { registration: { equals: parsed.registrationId } },
              overrideAccess: true,
            })
            .catch(() => {})
          await payload
            .delete({
              collection: 'registration-activities',
              where: { registration: { equals: parsed.registrationId } },
              overrideAccess: true,
            })
            .catch(() => {})
          await payload
            .delete({
              collection: 'registrations',
              id: parsed.registrationId,
              overrideAccess: true,
            })
            .catch(() => {})
        }
        for (const uid of parsed.userIds ?? []) {
          await payload
            .delete({
              collection: 'users',
              id: uid,
              overrideAccess: true,
            })
            .catch(() => {})
        }
      }
      process.stdout.write('\nE2E_EDITOR_JSON:{"ok":true}\n')
    } else if (action === 'setup-waitlist-fixture') {
      const rawPayload = process.argv[3] ?? ''
      const decodedJson = rawPayload.trim().startsWith('{')
        ? rawPayload
        : rawPayload
          ? Buffer.from(rawPayload, 'base64').toString('utf8')
          : '{}'
      const parsed = JSON.parse(decodedJson) as {
        suffix?: string
        locationIndex?: number
        preferredMonth?: string
        phonePrefix?: string
      }
      const unique = parsed.suffix || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const email = `e2e-admin-wl-${unique}@bayacademy.test`
      const password = `E2eStaff!${unique}99`
      const adminUser = await payload.create({
        collection: 'users',
        data: {
          email,
          password,
          name: `E2E Admin WL ${unique.slice(-4)}`,
          roles: ['admin'],
          active: true,
        },
        overrideAccess: true,
      })

      // Reuse an existing seeded published course and seeded active location (NEVER create published courses!)
      const [coursesRes, locationsRes, siteSettings] = await Promise.all([
        payload.find({
          collection: 'courses',
          where: { _status: { equals: 'published' } },
          sort: 'id',
          limit: 1,
          depth: 0,
          overrideAccess: true,
        }),
        payload.find({
          collection: 'locations',
          where: { active: { equals: true } },
          sort: 'id',
          limit: 5,
          depth: 0,
          overrideAccess: true,
        }),
        payload.findGlobal({
          slug: 'site-settings',
          depth: 0,
          overrideAccess: true,
        }),
      ])

      const seededCourse = coursesRes.docs[0]
      if (!seededCourse) {
        throw new Error('Expected at least 1 seeded published course for waitlist E2E fixture.')
      }
      const locIdx =
        typeof parsed.locationIndex === 'number' && parsed.locationIndex >= 0
          ? parsed.locationIndex % Math.max(1, locationsRes.docs.length)
          : 0
      const seededLocation = locationsRes.docs[locIdx] ?? locationsRes.docs[0]
      if (!seededLocation) {
        throw new Error('Expected at least 1 seeded active location for waitlist E2E fixture.')
      }

      const defaultThreshold =
        typeof siteSettings.thresholds?.waitlistThresholdDefault === 'number' &&
        Number.isInteger(siteSettings.thresholds.waitlistThresholdDefault) &&
        siteSettings.thresholds.waitlistThresholdDefault >= 1
          ? siteSettings.thresholds.waitlistThresholdDefault
          : 5
      const courseThreshold =
        typeof seededCourse.waitlistThreshold === 'number' &&
        Number.isInteger(seededCourse.waitlistThreshold) &&
        seededCourse.waitlistThreshold >= 1
          ? seededCourse.waitlistThreshold
          : null
      const threshold = courseThreshold ?? defaultThreshold

      const preferredMonth = parsed.preferredMonth || '2028-07'
      const phonePrefix = parsed.phonePrefix || '0921'
      const baseDigits = String(Math.floor(10_000 + Math.random() * 89_000))
      const registrationIds: number[] = []
      let secretCustomerName = ''
      let secretCustomerPhone = ''

      for (let i = 0; i < threshold; i += 1) {
        const phone = `${phonePrefix}${baseDigits}${i}`
        const fullName = `Khách Chờ Bí Mật ${unique.slice(-5)} #${i + 1}`
        if (i === 0) {
          secretCustomerName = fullName
          secretCustomerPhone = phone
        }
        const created = await payload.create({
          collection: 'registrations',
          context: { allowInitialStatus: true },
          data: {
            type: 'waitlist',
            status: 'WAITING',
            fullName,
            phone,
            course: seededCourse.id,
            preferredLocation: seededLocation.id,
            preferredMonth,
            source: 'web',
            consentConfirmed: true,
          } as never,
          overrideAccess: true,
        })
        registrationIds.push(created.id)
      }

      process.stdout.write(
        `\nE2E_EDITOR_JSON:${JSON.stringify({
          admin: { id: adminUser.id, email, password },
          courseId: seededCourse.id,
          courseTitle: seededCourse.title,
          locationId: seededLocation.id,
          locationName: seededLocation.name,
          preferredMonth,
          threshold,
          registrationIds,
          secretCustomerName,
          secretCustomerPhone,
        })}\n`,
      )
    } else if (action === 'teardown-waitlist-fixture') {
      const rawPayload = process.argv[3]
      if (rawPayload) {
        const decodedJson = rawPayload.trim().startsWith('{')
          ? rawPayload
          : Buffer.from(rawPayload, 'base64').toString('utf8')
        const parsed = JSON.parse(decodedJson) as {
          classIds?: number[]
          registrationIds?: number[]
          userIds?: Array<number | string>
        }
        for (const classId of parsed.classIds ?? []) {
          if (typeof classId === 'number' && Number.isInteger(classId) && classId > 0) {
            await payload
              .delete({
                collection: 'classes',
                id: classId,
                overrideAccess: true,
              })
              .catch(() => {})
          }
        }
        for (const regId of parsed.registrationIds ?? []) {
          if (typeof regId === 'number' && Number.isInteger(regId) && regId > 0) {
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
        }
        for (const uid of parsed.userIds ?? []) {
          await payload
            .delete({
              collection: 'users',
              id: uid,
              overrideAccess: true,
            })
            .catch(() => {})
        }
      }
      process.stdout.write('\nE2E_EDITOR_JSON:{"ok":true}\n')
    } else if (action === 'delete-privacy-audit-logs-by-actor') {
      const rawActorId = process.argv[3]
      const actorId = Number(rawActorId)
      if (Number.isInteger(actorId) && actorId > 0) {
        await payload
          .delete({
            collection: 'privacy-audit-logs',
            where: { actor: { equals: actorId } },
            overrideAccess: true,
          })
          .catch(() => {})
      }
      process.stdout.write('\nE2E_EDITOR_JSON:{"ok":true}\n')
    } else if (action === 'delete-system-audit-logs-by-actor') {
      const rawActorId = process.argv[3]
      const actorId = Number(rawActorId)
      if (Number.isInteger(actorId) && actorId > 0) {
        await payload
          .delete({
            collection: 'system-audit-logs',
            where: { actor: { equals: actorId } },
            overrideAccess: true,
          })
          .catch(() => {})
      }
      process.stdout.write('\nE2E_EDITOR_JSON:{"ok":true}\n')
    } else if (action === 'clear-starter-content') {
      // Clears CMS content & CRM demo tables while keeping `users` intact so OPS-01 E2E can test
      // loading starter content into a truly empty content database.
      await payload
        .updateGlobal({
          slug: 'navigation',
          data: { header: [], footer: [] },
          overrideAccess: true,
          context: { disableRevalidate: true },
        })
        .catch(() => {})
      await payload
        .updateGlobal({
          slug: 'site-settings',
          data: {
            seo: {
              defaultOgImage: null,
            },
            contact: {
              hotline: '',
              email: '',
              address: '',
              zaloUrl: '',
              fanpageUrl: '',
              youtubeUrl: '',
            },
            trustStats: [],
          },
          overrideAccess: true,
          context: { disableRevalidate: true },
        })
        .catch(() => {})

      const collectionsInDeleteOrder = [
        'payments',
        'registration-activities',
        'registrations',
        'placement-items',
        'slots',
        'pages',
        'posts',
        'student-stories',
        'projects',
        'classes',
        'courses',
        'terms',
        'vocabularies',
        'people',
        'locations',
        'media',
      ] as const

      for (const collection of collectionsInDeleteOrder) {
        const docs = await payload.find({
          collection,
          limit: 500,
          depth: 0,
          overrideAccess: true,
        })
        for (const doc of docs.docs) {
          await payload
            .delete({
              collection,
              id: doc.id,
              overrideAccess: true,
              context: { disableRevalidate: true },
            })
            .catch(() => {})
        }
      }

      process.stdout.write('\nE2E_EDITOR_JSON:{"ok":true}\n')
    } else if (action === 'restore-full-seed') {
      await seedSampleData(payload)
      process.stdout.write('\nE2E_EDITOR_JSON:{"ok":true}\n')
    } else if (action === 'seed-ops02-finished-class') {
      const courseId = Number(process.argv[3])
      const locationId = Number(process.argv[4])
      const suffix = process.argv[5] || String(Date.now())
      if (!Number.isInteger(courseId) || !Number.isInteger(locationId)) {
        throw new Error('seed-ops02-finished-class requires <courseId> <locationId> [suffix]')
      }

      const cls = await payload.create({
        collection: 'classes',
        data: {
          name: `Lớp OPS02 Kết Thúc ${suffix}`,
          course: courseId,
          location: locationId,
          startDate: '2025-11-10T01:00:00.000Z',
          endDate: '2025-11-12T09:00:00.000Z',
          capacity: 10,
          priceVnd: 5_000_000,
          publishStatus: 'published',
          _status: 'published',
        },
        overrideAccess: true,
      })

      const rPaid = await payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true, allowAssignmentChange: true },
        data: {
          code: '',
          fullName: `Học viên Đã TT ${suffix}`,
          phone: '0901234111',
          course: courseId,
          class: cls.id,
          type: 'class',
          status: 'PAID',
          source: 'manual',
          consentConfirmed: true,
          consentAt: '2025-11-01T02:00:00.000Z',
          lastActivityAt: '2025-11-05T02:00:00.000Z',
          paidAt: '2025-11-05T02:00:00.000Z',
          amountDueVnd: 5_000_000,
        },
        overrideAccess: true,
      })

      const rHeld = await payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true, allowAssignmentChange: true },
        data: {
          code: '',
          fullName: `Học viên Giữ Chỗ ${suffix}`,
          phone: '0902345222',
          course: courseId,
          class: cls.id,
          type: 'class',
          status: 'HELD',
          source: 'manual',
          consentConfirmed: true,
          consentAt: '2025-11-01T02:00:00.000Z',
          lastActivityAt: '2025-11-05T02:00:00.000Z',
          heldAt: '2025-11-05T02:00:00.000Z',
          amountDueVnd: 5_000_000,
        },
        overrideAccess: true,
      })

      process.stdout.write(
        `\nE2E_EDITOR_JSON:${JSON.stringify({
          classId: cls.id,
          className: cls.name,
          paidId: rPaid.id,
          paidCode: rPaid.code,
          heldId: rHeld.id,
          heldCode: rHeld.code,
        })}\n`,
      )
    } else if (action === 'cleanup-ops02-finished-class') {
      const classId = Number(process.argv[3])
      const regIds = process.argv
        .slice(4)
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0)

      for (const regId of regIds) {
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

      if (Number.isInteger(classId) && classId > 0) {
        await payload
          .delete({
            collection: 'classes',
            id: classId,
            overrideAccess: true,
          })
          .catch(() => {})
      }

      await payload
        .delete({
          collection: 'system-audit-logs',
          where: { action: { equals: 'class_complete' } },
          overrideAccess: true,
        })
        .catch(() => {})

      process.stdout.write('\nE2E_EDITOR_JSON:{"ok":true}\n')
    } else if (action === 'set-accounts-feature') {
      const enabled = process.argv[3] === 'true'
      const current = await payload.findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      })
      const previous = current?.features?.accounts === true
      await payload.updateGlobal({
        slug: 'site-settings',
        data: {
          features: {
            store: current?.features?.store === true,
            onlinePayment: current?.features?.onlinePayment === true,
            accounts: enabled,
          },
        },
        overrideAccess: true,
      })
      process.stdout.write(`\nE2E_EDITOR_JSON:${JSON.stringify({ previous, current: enabled })}\n`)
    } else if (action === 'delete-student') {
      const target = process.argv[3]
      if (target) {
        const numericId = Number(target)
        let studentId: number | null =
          Number.isInteger(numericId) && numericId > 0 ? numericId : null
        if (!studentId) {
          const found = await payload.find({
            collection: 'students',
            where: { email: { equals: target.trim().toLowerCase() } },
            limit: 1,
            depth: 0,
            overrideAccess: true,
          })
          studentId = found.docs[0]?.id ?? null
        }
        if (studentId) {
          const regs = await payload.find({
            collection: 'registrations',
            where: { student: { equals: studentId } },
            limit: 50,
            depth: 0,
            overrideAccess: true,
          })
          for (const reg of regs.docs) {
            await payload
              .delete({
                collection: 'payments',
                where: { registration: { equals: reg.id } },
                overrideAccess: true,
              })
              .catch(() => {})
            await payload
              .delete({
                collection: 'registration-activities',
                where: { registration: { equals: reg.id } },
                overrideAccess: true,
              })
              .catch(() => {})
            await payload
              .delete({
                collection: 'registrations',
                id: reg.id,
                overrideAccess: true,
              })
              .catch(() => {})
          }
          await payload
            .delete({
              collection: 'students',
              id: studentId,
              overrideAccess: true,
            })
            .catch(() => {})
        }
      }
      process.stdout.write('\nE2E_EDITOR_JSON:{"ok":true}\n')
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
