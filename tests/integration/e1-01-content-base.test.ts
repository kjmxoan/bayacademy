import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { MAX_MEDIA_FILE_SIZE_BYTES } from '@/collections/Media'

import { createMedia, createSizedTestPngFile, createTestPngFile } from '../factories/media.factory'
import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const createdMediaIds: number[] = []

async function cleanupCreatedMedia(): Promise<void> {
  while (createdMediaIds.length > 0) {
    const id = createdMediaIds.pop()
    if (id !== undefined) {
      await payload
        .delete({
          collection: 'media',
          id,
          overrideAccess: true,
        })
        .catch(() => {})
    }
  }
}

describe('E1-01 — media, locations, and people integration tests', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await cleanupCreatedMedia()
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await cleanupCreatedMedia()
    await destroyTestPayload(payload)
  })

  describe('media collection validation, imageSizes, and permissions', () => {
    it('validates required alt text, rejects SVG/non-image/oversized files, and generates WebP sizes', async () => {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

      // Rejects missing / whitespace-only alt
      await expect(
        payload.create({
          collection: 'media',
          data: { alt: '   ' },
          file: createTestPngFile('blank-alt.png'),
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Blocks SVG uploads
      const svgBuffer = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>',
        'utf8',
      )
      await expect(
        payload.create({
          collection: 'media',
          data: { alt: 'Chặn SVG' },
          file: {
            name: 'malicious.svg',
            data: svgBuffer,
            mimetype: 'image/svg+xml',
            size: svgBuffer.byteLength,
          },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Blocks non-image files (PDF / plain text)
      const txtBuffer = Buffer.from('not an image', 'utf8')
      await expect(
        payload.create({
          collection: 'media',
          data: { alt: 'Chặn file text' },
          file: {
            name: 'doc.txt',
            data: txtBuffer,
            mimetype: 'text/plain',
            size: txtBuffer.byteLength,
          },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Blocks files larger than 10MB
      const validPng = createTestPngFile('oversized.png')
      await expect(
        payload.create({
          collection: 'media',
          data: { alt: 'Ảnh quá 10MB' },
          file: {
            ...validPng,
            size: MAX_MEDIA_FILE_SIZE_BYTES + 1,
          },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Accepts valid 1920x1080 PNG and creates WebP thumbnail/card/hero sizes
      const uploaded = await payload.create({
        collection: 'media',
        data: { alt: 'Ảnh huấn luyện FPV tại Hòa Lạc' },
        file: await createSizedTestPngFile(1920, 1080, 'valid-fpv.png'),
        user: admin,
        overrideAccess: false,
      })
      createdMediaIds.push(uploaded.id)

      expect(uploaded.alt).toBe('Ảnh huấn luyện FPV tại Hòa Lạc')
      expect(uploaded.sizes?.thumbnail?.mimeType).toBe('image/webp')
      expect(uploaded.sizes?.thumbnail?.width).toBe(400)
      expect(uploaded.sizes?.thumbnail?.height).toBe(300)
      expect(uploaded.sizes?.card?.mimeType).toBe('image/webp')
      expect(uploaded.sizes?.card?.width).toBe(800)
      expect(uploaded.sizes?.card?.height).toBe(600)
      expect(uploaded.sizes?.hero?.mimeType).toBe('image/webp')
      expect(uploaded.sizes?.hero?.width).toBe(1600)
      expect(uploaded.sizes?.thumbnail?.filename).toMatch(/\.webp$/)
      expect(uploaded.sizes?.card?.filename).toMatch(/\.webp$/)
      expect(uploaded.sizes?.hero?.filename).toMatch(/\.webp$/)
    })
  })

  describe('locations collection permissions & slug immutability', () => {
    it('enforces CRUD permissions for admin, editor, consultant, and anonymous users', async () => {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
      const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
      const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

      // Editor can create active & inactive locations with auto Vietnamese slug
      const activeLoc = await payload.create({
        collection: 'locations',
        data: {
          name: 'Sân bay Hòa Lạc',
          slug: '',
          city: 'Hà Nội',
          address: 'Khu CNC Hòa Lạc, Thạch Thất, Hà Nội',
          mapUrl: 'https://maps.google.com/?q=21.01,105.52',
          active: true,
        },
        user: editor,
        overrideAccess: false,
      })
      expect(activeLoc.slug).toBe('san-bay-hoa-lac')

      const inactiveLoc = await payload.create({
        collection: 'locations',
        data: {
          name: 'Cơ sở Đà Nẵng',
          slug: '',
          city: 'Đà Nẵng',
          active: false,
        },
        user: editor,
        overrideAccess: false,
      })
      expect(inactiveLoc.slug).toBe('co-so-da-nang')

      // Anonymous sees only active locations
      const guestList = await payload.find({
        collection: 'locations',
        overrideAccess: false,
      })
      expect(guestList.totalDocs).toBe(1)
      expect(guestList.docs[0]?.id).toBe(activeLoc.id)

      // Consultant sees all locations but cannot create/update/delete
      const consultantList = await payload.find({
        collection: 'locations',
        user: consultant,
        overrideAccess: false,
      })
      expect(consultantList.totalDocs).toBe(2)

      for (const deniedActor of [consultant, undefined]) {
        await expect(
          payload.create({
            collection: 'locations',
            data: { name: 'Blocked', slug: 'blocked', city: 'HN', active: true },
            user: deniedActor,
            overrideAccess: false,
          }),
        ).rejects.toThrow()

        await expect(
          payload.update({
            collection: 'locations',
            id: activeLoc.id,
            data: { city: 'Hacked' },
            user: deniedActor,
            overrideAccess: false,
          }),
        ).rejects.toThrow()

        await expect(
          payload.delete({
            collection: 'locations',
            id: activeLoc.id,
            user: deniedActor,
            overrideAccess: false,
          }),
        ).rejects.toThrow()
      }

      // Editor can update but cannot delete
      const updatedLoc = await payload.update({
        collection: 'locations',
        id: activeLoc.id,
        data: { address: 'Địa chỉ mới Hòa Lạc' },
        user: editor,
        overrideAccess: false,
      })
      expect(updatedLoc.address).toBe('Địa chỉ mới Hòa Lạc')

      await expect(
        payload.delete({
          collection: 'locations',
          id: inactiveLoc.id,
          user: editor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Admin can delete
      const deleted = await payload.delete({
        collection: 'locations',
        id: inactiveLoc.id,
        user: admin,
        overrideAccess: false,
      })
      expect(deleted.id).toBe(inactiveLoc.id)
    })

    it('allows changing slug while inactive and blocks changing slug once active (published)', async () => {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

      const draftLoc = await payload.create({
        collection: 'locations',
        data: {
          name: 'Sân bay Củ Chi',
          slug: '',
          city: 'TP. Hồ Chí Minh',
          active: false,
        },
        user: admin,
        overrideAccess: false,
      })
      expect(draftLoc.slug).toBe('san-bay-cu-chi')

      // Allowed while inactive
      const renamed = await payload.update({
        collection: 'locations',
        id: draftLoc.id,
        data: { slug: 'cu-chi-hcm' },
        user: admin,
        overrideAccess: false,
      })
      expect(renamed.slug).toBe('cu-chi-hcm')

      // Publish (active: true)
      await payload.update({
        collection: 'locations',
        id: draftLoc.id,
        data: { active: true },
        user: admin,
        overrideAccess: false,
      })

      // Blocked once active/published
      await expect(
        payload.update({
          collection: 'locations',
          id: draftLoc.id,
          data: { slug: 'cu-chi-changed' },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Updating other fields while keeping same slug still works
      const updated = await payload.update({
        collection: 'locations',
        id: draftLoc.id,
        data: { address: 'Củ Chi, TP.HCM' },
        user: admin,
        overrideAccess: false,
      })
      expect(updated.slug).toBe('cu-chi-hcm')
      expect(updated.address).toBe('Củ Chi, TP.HCM')
    })

    it('permanently locks location slug once active across deactivation and API slugLocked=false spoofing', async () => {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

      // Inactive location starts unlocked
      const loc = await payload.create({
        collection: 'locations',
        data: {
          name: 'Sân bay Nha Trang',
          slug: '',
          city: 'Khánh Hòa',
          active: false,
        },
        user: admin,
        overrideAccess: false,
      })
      expect(loc.slug).toBe('san-bay-nha-trang')
      expect(loc.slugLocked).toBe(false)

      // Activate (publish) locks slug permanently (even if caller sends slugLocked=false)
      const activeLoc = await payload.update({
        collection: 'locations',
        id: loc.id,
        data: {
          active: true,
          slugLocked: false,
        },
        user: admin,
        overrideAccess: false,
      })
      expect(activeLoc.active).toBe(true)
      expect(activeLoc.slugLocked).toBe(true)

      // Bypass attempt 1: deactivate (unpublish, active=false) -> change slug -> must be blocked
      const deactivated = await payload.update({
        collection: 'locations',
        id: loc.id,
        data: { active: false },
        user: admin,
        overrideAccess: false,
      })
      expect(deactivated.active).toBe(false)
      expect(deactivated.slugLocked).toBe(true)

      await expect(
        payload.update({
          collection: 'locations',
          id: loc.id,
          data: { slug: 'nha-trang-bypass-unpublish' },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Bypass attempt 2: deactivate + change slug in the same request on an active location
      const createdActive = await payload.create({
        collection: 'locations',
        data: {
          name: 'Sân bay Cần Thơ',
          slug: '',
          city: 'Cần Thơ',
          active: true,
          slugLocked: false,
        },
        user: admin,
        overrideAccess: false,
      })
      expect(createdActive.slugLocked).toBe(true)

      await expect(
        payload.update({
          collection: 'locations',
          id: createdActive.id,
          data: { active: false, slug: 'can-tho-bypass' },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Bypass attempt 3: admin sends slugLocked=false via API -> ignored
      const spoofAttempt = await payload.update({
        collection: 'locations',
        id: loc.id,
        data: {
          address: 'Nha Trang, Khánh Hòa',
          slugLocked: false,
        },
        user: admin,
        overrideAccess: false,
      })
      expect(spoofAttempt.slugLocked).toBe(true)

      await expect(
        payload.update({
          collection: 'locations',
          id: loc.id,
          data: {
            slug: 'nha-trang-bypass-flag',
            slugLocked: false,
          },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Persisted slug remains unchanged
      const reloaded = await payload.findByID({
        collection: 'locations',
        id: loc.id,
        user: admin,
        overrideAccess: false,
      })
      expect(reloaded.slug).toBe('san-bay-nha-trang')
      expect(reloaded.slugLocked).toBe(true)
    })
  })

  describe('people collection permissions, drafts, and slug immutability', () => {
    it('enforces CRUD + draft-only delete for editor, published-only read for guests, and immutable slug after publish', async () => {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
      const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
      const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

      const avatar = await createMedia(payload, { alt: 'Ảnh giảng viên Nguyễn Đức Ánh' })
      createdMediaIds.push(avatar.id)

      // Editor creates a draft person with auto Vietnamese slug
      const draftPerson = await payload.create({
        collection: 'people',
        draft: true,
        data: {
          name: 'Nguyễn Đức Ánh',
          slug: '',
          roleTitle: 'Giảng viên trưởng FPV',
          avatar: avatar.id,
          kind: ['instructor', 'pilot'],
          _status: 'draft',
        },
        user: editor,
        overrideAccess: false,
      })
      expect(draftPerson.slug).toBe('nguyen-duc-anh')
      expect(draftPerson._status).toBe('draft')

      // Slug CAN be changed while draft
      const renamedDraft = await payload.update({
        collection: 'people',
        id: draftPerson.id,
        draft: true,
        data: { slug: 'duc-anh-fpv' },
        user: editor,
        overrideAccess: false,
      })
      expect(renamedDraft.slug).toBe('duc-anh-fpv')

      // Guest cannot see draft person
      const guestBeforePublish = await payload.find({
        collection: 'people',
        overrideAccess: false,
      })
      expect(guestBeforePublish.totalDocs).toBe(0)

      // Consultant CAN read draft person, cannot create/update/delete
      const consultantList = await payload.find({
        collection: 'people',
        user: consultant,
        overrideAccess: false,
      })
      expect(consultantList.totalDocs).toBe(1)

      await expect(
        payload.create({
          collection: 'people',
          data: {
            name: 'Blocked Consultant',
            slug: 'blocked-consultant',
            kind: ['staff'],
            _status: 'published',
          },
          user: consultant,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.update({
          collection: 'people',
          id: draftPerson.id,
          data: { roleTitle: 'Blocked' },
          user: consultant,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Publish the person
      const publishedPerson = await payload.update({
        collection: 'people',
        id: draftPerson.id,
        data: { _status: 'published' },
        user: editor,
        overrideAccess: false,
      })
      expect(publishedPerson._status).toBe('published')

      // Guest now sees published person
      const guestAfterPublish = await payload.find({
        collection: 'people',
        overrideAccess: false,
      })
      expect(guestAfterPublish.totalDocs).toBe(1)
      expect(guestAfterPublish.docs[0]?.slug).toBe('duc-anh-fpv')

      // Slug CANNOT be changed after publish (even by admin)
      await expect(
        payload.update({
          collection: 'people',
          id: publishedPerson.id,
          data: { slug: 'duc-anh-new-slug' },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Updating other fields on published person still works
      const updatedPublished = await payload.update({
        collection: 'people',
        id: publishedPerson.id,
        data: { roleTitle: 'Chuyên gia UAV' },
        user: editor,
        overrideAccess: false,
      })
      expect(updatedPublished.roleTitle).toBe('Chuyên gia UAV')
      expect(updatedPublished.slug).toBe('duc-anh-fpv')

      // Editor CANNOT delete published person
      await expect(
        payload.delete({
          collection: 'people',
          id: publishedPerson.id,
          user: editor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Editor CAN delete a draft person
      const secondDraft = await payload.create({
        collection: 'people',
        draft: true,
        data: {
          name: 'Nhân sự nháp',
          slug: '',
          kind: ['staff'],
          _status: 'draft',
        },
        user: editor,
        overrideAccess: false,
      })
      const deletedDraft = await payload.delete({
        collection: 'people',
        id: secondDraft.id,
        user: editor,
        overrideAccess: false,
      })
      expect(deletedDraft.id).toBe(secondDraft.id)

      // Anonymous CANNOT create/update/delete
      await expect(
        payload.create({
          collection: 'people',
          data: { name: 'Guest', slug: 'guest', kind: ['alumni'], _status: 'published' },
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.delete({
          collection: 'people',
          id: publishedPerson.id,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Admin CAN delete published person
      const deletedPublished = await payload.delete({
        collection: 'people',
        id: publishedPerson.id,
        user: admin,
        overrideAccess: false,
      })
      expect(deletedPublished.id).toBe(publishedPerson.id)
    })

    it('permanently locks person slug once published across draft edits, unpublish, and slugLocked=false spoofing', async () => {
      const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
      const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })

      const person = await payload.create({
        collection: 'people',
        draft: true,
        data: {
          name: 'Trần Văn Minh',
          slug: '',
          kind: ['instructor'],
          _status: 'draft',
        },
        user: editor,
        overrideAccess: false,
      })
      expect(person.slugLocked).toBe(false)

      const published = await payload.update({
        collection: 'people',
        id: person.id,
        data: { _status: 'published' },
        user: editor,
        overrideAccess: false,
      })
      expect(published.slugLocked).toBe(true)

      // Publish -> save draft -> change slug -> blocked
      const draftOverPublished = await payload.update({
        collection: 'people',
        id: person.id,
        draft: true,
        data: { roleTitle: 'Giảng viên cao cấp' },
        user: editor,
        overrideAccess: false,
      })
      expect(draftOverPublished.slugLocked).toBe(true)

      await expect(
        payload.update({
          collection: 'people',
          id: person.id,
          draft: true,
          data: { slug: 'tran-van-minh-bypass-draft' },
          user: editor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Unpublish -> change slug -> blocked
      const unpublished = await payload.update({
        collection: 'people',
        id: person.id,
        data: { _status: 'draft' },
        user: admin,
        overrideAccess: false,
      })
      expect(unpublished.slugLocked).toBe(true)

      await expect(
        payload.update({
          collection: 'people',
          id: person.id,
          data: { slug: 'tran-van-minh-bypass-unpublish' },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      // Admin sends slugLocked=false -> ignored
      const spoofAttempt = await payload.update({
        collection: 'people',
        id: person.id,
        data: {
          roleTitle: 'Chuyên gia bay',
          slugLocked: false,
        },
        user: admin,
        overrideAccess: false,
      })
      expect(spoofAttempt.slugLocked).toBe(true)
    })
  })
})
