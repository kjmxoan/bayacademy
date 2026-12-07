import fs from 'node:fs'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createMedia, createTestPngFile } from '../factories/media.factory'
import { buildUserInput, createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const uploadedFilenames: string[] = []

function trackUploadedFile(filename: string | null | undefined): void {
  if (filename) {
    uploadedFilenames.push(filename)
  }
}

describe('E0-05 — Roles & Permissions integration matrix (PostgreSQL + Payload Local API)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    for (const filename of uploadedFilenames) {
      const filePath = path.resolve(process.cwd(), 'media', filename)
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath)
      }
    }
    await destroyTestPayload(payload)
  })

  describe('users collection permissions & security', () => {
    it('bootstraps the very first user with admin role when roles are omitted', async () => {
      const firstUser = await payload.create({
        collection: 'users',
        data: {
          email: 'first-admin@bayacademy.test',
          password: 'FirstAdmin!2026#Secure',
          name: 'First Admin',
          roles: [],
          active: true,
        },
        overrideAccess: true,
      })

      expect(firstUser.roles).toEqual(['admin'])
      expect(firstUser.active).toBe(true)
    })

    it('rejects passwords shorter than 12 characters', async () => {
      await expect(
        createUser(payload, {
          email: 'weak@bayacademy.test',
          password: 'Short123!',
          roles: ['consultant'],
        }),
      ).rejects.toThrow()
    })

    it('allows admin full CRUD on users', async () => {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

      const created = await payload.create({
        collection: 'users',
        data: buildUserInput({ roles: ['consultant'], name: 'Created By Admin' }),
        user: admin,
        overrideAccess: false,
      })
      expect(created.roles).toEqual(['consultant'])

      const list = await payload.find({
        collection: 'users',
        user: admin,
        overrideAccess: false,
      })
      expect(list.totalDocs).toBe(2)

      const updated = await payload.update({
        collection: 'users',
        id: created.id,
        data: { roles: ['consultant', 'editor'], name: 'Promoted Staff' },
        user: admin,
        overrideAccess: false,
      })
      expect(updated.roles).toEqual(['consultant', 'editor'])
      expect(updated.name).toBe('Promoted Staff')

      const deleted = await payload.delete({
        collection: 'users',
        id: created.id,
        user: admin,
        overrideAccess: false,
      })
      expect(deleted.id).toBe(created.id)
    })

    it('allows consultant and editor to read/update own name and password, while blocking roles/active escalation and other users', async () => {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
      const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })
      const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })

      for (const staff of [consultant, editor]) {
        const originalRoles = [...staff.roles]

        // Allowed: read only self
        const list = await payload.find({
          collection: 'users',
          user: staff,
          overrideAccess: false,
        })
        expect(list.totalDocs).toBe(1)
        expect(list.docs[0]?.id).toBe(staff.id)

        const ownDoc = await payload.findByID({
          collection: 'users',
          id: staff.id,
          user: staff,
          overrideAccess: false,
        })
        expect(ownDoc.id).toBe(staff.id)

        // Allowed: update own name & password (>= 12 chars); field-level access keeps roles/active unchanged
        const newPassword = `UpdatedPass!2026#${staff.id}`
        const updatedSelf = await payload.update({
          collection: 'users',
          id: staff.id,
          data: {
            name: `${staff.name} Updated`,
            password: newPassword,
            roles: ['admin'],
            active: false,
          },
          user: staff,
          overrideAccess: false,
        })
        expect(updatedSelf.name).toBe(`${staff.name} Updated`)
        expect(updatedSelf.roles).toEqual(originalRoles)
        expect(updatedSelf.active).toBe(true)

        const loginResult = await payload.login({
          collection: 'users',
          data: {
            email: staff.email,
            password: newPassword,
          },
        })
        expect(loginResult.user?.id).toBe(staff.id)

        // Denied: weak password (< 12 chars) on self-update
        await expect(
          payload.update({
            collection: 'users',
            id: staff.id,
            data: { password: 'short' },
            user: staff,
            overrideAccess: false,
          }),
        ).rejects.toThrow()

        // Denied: read another user
        await expect(
          payload.findByID({
            collection: 'users',
            id: admin.id,
            user: staff,
            overrideAccess: false,
          }),
        ).rejects.toThrow()

        // Denied: update another user
        await expect(
          payload.update({
            collection: 'users',
            id: admin.id,
            data: { name: 'Tampered Admin' },
            user: staff,
            overrideAccess: false,
          }),
        ).rejects.toThrow()

        // Denied: create or delete any user (including self)
        await expect(
          payload.create({
            collection: 'users',
            data: buildUserInput({ roles: ['consultant'] }),
            user: staff,
            overrideAccess: false,
          }),
        ).rejects.toThrow()

        await expect(
          payload.delete({
            collection: 'users',
            id: staff.id,
            user: staff,
            overrideAccess: false,
          }),
        ).rejects.toThrow()
      }
    })

    it('denies anonymous users all CRUD operations on users', async () => {
      const admin = await createUser(payload, { roles: ['admin'] })

      await expect(
        payload.find({
          collection: 'users',
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.findByID({
          collection: 'users',
          id: admin.id,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.create({
          collection: 'users',
          data: buildUserInput({ roles: ['admin'] }),
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.update({
          collection: 'users',
          id: admin.id,
          data: { name: 'Hacked' },
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.delete({
          collection: 'users',
          id: admin.id,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    })

    it('blocks deactivated users from accessing collections and logging in', async () => {
      const password = 'InactiveAdmin!2026#Pass'
      const inactiveAdmin = await createUser(payload, {
        email: 'disabled-admin@bayacademy.test',
        password,
        roles: ['admin'],
        active: false,
      })

      await expect(
        payload.find({
          collection: 'users',
          user: inactiveAdmin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.login({
          collection: 'users',
          data: {
            email: inactiveAdmin.email,
            password,
          },
        }),
      ).rejects.toThrow()
    })
  })

  describe('media collection permission matrix', () => {
    it('allows admin CRUD, editor CRU (denies D), and restricts consultant/guest to read-only', async () => {
      const admin = await createUser(payload, { roles: ['admin'] })
      const consultant = await createUser(payload, { roles: ['consultant'] })
      const editor = await createUser(payload, { roles: ['editor'] })
      const multiRole = await createUser(payload, { roles: ['consultant', 'editor'] })

      // Editor can create & update media
      const editorMedia = await payload.create({
        collection: 'media',
        data: { alt: 'Created by editor' },
        file: createTestPngFile('editor-upload.png'),
        user: editor,
        overrideAccess: false,
      })
      trackUploadedFile(editorMedia.filename)

      const updatedByEditor = await payload.update({
        collection: 'media',
        id: editorMedia.id,
        data: { alt: 'Updated by editor' },
        user: editor,
        overrideAccess: false,
      })
      expect(updatedByEditor.alt).toBe('Updated by editor')

      // Multi-role (consultant + editor) inherits editor update permission
      const updatedByMulti = await payload.update({
        collection: 'media',
        id: editorMedia.id,
        data: { alt: 'Updated by multi-role' },
        user: multiRole,
        overrideAccess: false,
      })
      expect(updatedByMulti.alt).toBe('Updated by multi-role')

      // Editor cannot delete media
      await expect(
        payload.delete({
          collection: 'media',
          id: editorMedia.id,
          user: editor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Consultant can read, cannot create/update/delete
      const consultantRead = await payload.find({
        collection: 'media',
        user: consultant,
        overrideAccess: false,
      })
      expect(consultantRead.totalDocs).toBe(1)

      await expect(
        payload.create({
          collection: 'media',
          data: { alt: 'Blocked consultant upload' },
          file: createTestPngFile('consultant-blocked.png'),
          user: consultant,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.update({
          collection: 'media',
          id: editorMedia.id,
          data: { alt: 'Blocked consultant update' },
          user: consultant,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.delete({
          collection: 'media',
          id: editorMedia.id,
          user: consultant,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Guest (anonymous) can read, cannot create/update/delete
      const guestRead = await payload.find({
        collection: 'media',
        overrideAccess: false,
      })
      expect(guestRead.totalDocs).toBe(1)

      await expect(
        payload.create({
          collection: 'media',
          data: { alt: 'Blocked guest upload' },
          file: createTestPngFile('guest-blocked.png'),
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.delete({
          collection: 'media',
          id: editorMedia.id,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Admin can create & delete
      const seededMedia = await createMedia(payload, { alt: 'Admin delete target' })
      trackUploadedFile(seededMedia.filename)

      const deletedByAdmin = await payload.delete({
        collection: 'media',
        id: seededMedia.id,
        user: admin,
        overrideAccess: false,
      })
      expect(deletedByAdmin.id).toBe(seededMedia.id)
    })
  })
})
