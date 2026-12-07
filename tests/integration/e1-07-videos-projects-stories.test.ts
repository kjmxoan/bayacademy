import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createMedia } from '../factories/media.factory'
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

async function expectConsentRequiredError(promise: Promise<unknown>): Promise<void> {
  let caught: unknown
  try {
    await promise
  } catch (err) {
    caught = err
  }
  expect(caught).toBeDefined()
  const serialized = JSON.stringify(caught)
  expect(serialized).toContain('CONSENT_REQUIRED')
}

describe('E1-07 — videos[] validation, projects, and student-stories integration tests', () => {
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

  it('validates videos[] on courses and testimonials (extracts videoId and rejects unsupported URLs)', async () => {
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const poster = await createMedia(payload, { alt: 'Ảnh poster video khóa FPV' })
    createdMediaIds.push(poster.id)

    // Rejects non-YouTube/Vimeo URL on course
    await expect(
      payload.create({
        collection: 'courses',
        data: {
          title: 'FPV Cơ Bản Video Lỗi',
          slug: '',
          acceptsWaitlist: true,
          videos: [
            {
              provider: 'youtube',
              url: 'https://www.tiktok.com/@bayacademy/video/9999999',
              title: 'Video sai nguồn',
            },
          ],
          _status: 'published',
        },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Rejects provider mismatch (Vimeo URL with YouTube provider)
    await expect(
      payload.create({
        collection: 'courses',
        data: {
          title: 'FPV Cơ Bản Lệch Provider',
          slug: '',
          acceptsWaitlist: true,
          videos: [
            {
              provider: 'youtube',
              url: 'https://vimeo.com/123456789',
              title: 'Lệch provider',
            },
          ],
          _status: 'published',
        },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Accepts valid YouTube and Vimeo URLs and extracts videoId on server
    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'FPV Cinematic Video Chuẩn',
        slug: '',
        acceptsWaitlist: true,
        videos: [
          {
            provider: 'youtube',
            url: 'https://youtu.be/dQw4w9WgXcQ?t=10',
            title: 'Giới thiệu khóa học FPV',
            poster: poster.id,
            durationSec: 185,
            featured: true,
          },
          {
            provider: 'vimeo',
            url: 'https://vimeo.com/76979871',
            title: 'Hậu trường sân bay Hòa Lạc',
          },
        ],
        _status: 'published',
      },
      user: editor,
      overrideAccess: false,
    })

    expect(course.videos).toHaveLength(2)
    expect(course.videos?.[0]?.provider).toBe('youtube')
    expect(course.videos?.[0]?.videoId).toBe('dQw4w9WgXcQ')
    expect(course.videos?.[0]?.url).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    expect(course.videos?.[1]?.provider).toBe('vimeo')
    expect(course.videos?.[1]?.videoId).toBe('76979871')

    // Testimonials uses shared videos[] and rejects invalid URLs
    await expect(
      payload.create({
        collection: 'testimonials',
        data: {
          quote: 'Tuyệt vời',
          authorName: 'Học viên A',
          videos: [
            {
              provider: 'youtube',
              url: 'javascript:alert(1)',
              title: 'Link nguy hiểm',
            },
          ],
          _status: 'published',
        },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    const testimonial = await payload.create({
      collection: 'testimonials',
      data: {
        quote: 'Giảng viên rất nhiệt tình.',
        authorName: 'Học viên B',
        videos: [
          {
            provider: 'youtube',
            url: 'https://www.youtube.com/shorts/AbCdEf12_34',
            title: 'Cảm nhận sau buổi bay đầu tiên',
            poster: poster.id,
          },
        ],
        _status: 'published',
      },
      user: editor,
      overrideAccess: false,
    })
    expect(testimonial.videos?.[0]?.videoId).toBe('AbCdEf12_34')
  })

  it('enforces projects permissions, drafts, permanent slug lock, videos[], and SEO fallback', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    const cover = await createMedia(payload, { alt: 'Ảnh bìa dự án quay FPV sự kiện' })
    createdMediaIds.push(cover.id)

    const pilot = await payload.create({
      collection: 'people',
      data: { name: 'Nguyễn Đức Anh', slug: '', kind: ['pilot'], _status: 'published' },
      overrideAccess: true,
    })
    const course = await payload.create({
      collection: 'courses',
      data: { title: 'FPV Cinematic', slug: '', acceptsWaitlist: true, _status: 'published' },
      overrideAccess: true,
    })

    // Editor creates draft project
    const draftProject = await payload.create({
      collection: 'projects',
      draft: true,
      data: {
        title: 'Quay FPV Lễ hội Âm nhạc Hà Nội 2027',
        slug: '',
        summary: 'Dự án quay FPV xuyên sân khấu trực tiếp cho sự kiện 15.000 khán giả.',
        clientName: 'Đối tác Sự kiện ABC',
        projectDate: '2027-02-15T00:00:00+07:00',
        cover: cover.id,
        videos: [
          {
            provider: 'youtube',
            url: 'https://youtu.be/dQw4w9WgXcQ',
            title: 'Highlight dự án FPV sự kiện',
            poster: cover.id,
            featured: true,
          },
        ],
        relatedCourses: [course.id],
        crew: [pilot.id],
        _status: 'draft',
      },
      user: editor,
      overrideAccess: false,
    })

    expect(draftProject.slug).toBe('quay-fpv-le-hoi-am-nhac-ha-noi-2027')
    expect(draftProject.slugLocked).toBe(false)
    expect(draftProject.videos?.[0]?.videoId).toBe('dQw4w9WgXcQ')
    expect(draftProject.meta?.title).toBe('Quay FPV Lễ hội Âm nhạc Hà Nội 2027 | BAY Academy')
    expect(draftProject.meta?.description).toBe(
      'Dự án quay FPV xuyên sân khấu trực tiếp cho sự kiện 15.000 khán giả.',
    )

    // Guest cannot see draft; consultant can read, cannot create/update
    expect((await payload.find({ collection: 'projects', overrideAccess: false })).totalDocs).toBe(
      0,
    )
    expect(
      (await payload.find({ collection: 'projects', user: consultant, overrideAccess: false }))
        .totalDocs,
    ).toBe(1)

    await expect(
      payload.update({
        collection: 'projects',
        id: draftProject.id,
        data: { clientName: 'Blocked' },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Publish project -> locks slug permanently
    const published = await payload.update({
      collection: 'projects',
      id: draftProject.id,
      data: { _status: 'published' },
      user: editor,
      overrideAccess: false,
    })
    expect(published._status).toBe('published')
    expect(published.slugLocked).toBe(true)

    // Guest sees published project
    expect((await payload.find({ collection: 'projects', overrideAccess: false })).totalDocs).toBe(
      1,
    )

    // Bypass attempts after publish (draft edit, unpublish, slugLocked=false) all blocked
    await payload.update({
      collection: 'projects',
      id: published.id,
      draft: true,
      data: { summary: 'Nháp mới' },
      user: editor,
      overrideAccess: false,
    })
    await expect(
      payload.update({
        collection: 'projects',
        id: published.id,
        draft: true,
        data: { slug: 'project-bypass-draft' },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await payload.update({
      collection: 'projects',
      id: published.id,
      data: { _status: 'draft' },
      user: admin,
      overrideAccess: false,
    })
    await expect(
      payload.update({
        collection: 'projects',
        id: published.id,
        data: { slug: 'project-bypass-unpublish', slugLocked: false },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Re-publish; editor cannot delete published, admin can
    await payload.update({
      collection: 'projects',
      id: published.id,
      data: { _status: 'published' },
      user: admin,
      overrideAccess: false,
    })
    await expect(
      payload.delete({
        collection: 'projects',
        id: published.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    expect(
      (
        await payload.delete({
          collection: 'projects',
          id: published.id,
          user: admin,
          overrideAccess: false,
        })
      ).id,
    ).toBe(published.id)
  })

  it('AC-STY-01: enforces student-stories consentConfirmed + consentNote on publish (CONSENT_REQUIRED), allows draft, enforces slug lock and permissions', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    const avatar = await createMedia(payload, { alt: 'Ảnh đại diện học viên Minh' })
    createdMediaIds.push(avatar.id)

    const course = await payload.create({
      collection: 'courses',
      data: { title: 'FPV Ready to Fly', slug: '', acceptsWaitlist: true, _status: 'published' },
      overrideAccess: true,
    })

    // Saving draft WITHOUT consent succeeds
    const draftStory = await payload.create({
      collection: 'student-stories',
      draft: true,
      data: {
        title: 'Anh Minh — từ người mới đến phi công sự kiện',
        slug: '',
        studentName: 'Nguyễn Văn Minh',
        avatar: avatar.id,
        course: course.id,
        outcomeHeadline: 'Nhận job quay FPV sự kiện đầu tiên sau 6 tuần',
        summary: 'Hành trình học từ mô phỏng đến làm dự án thương mại.',
        videos: [
          {
            provider: 'youtube',
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            title: 'Showreel của học viên Minh',
            poster: avatar.id,
          },
        ],
        consentConfirmed: false,
        _status: 'draft',
      },
      user: editor,
      overrideAccess: false,
    })

    expect(draftStory._status).toBe('draft')
    expect(draftStory.slug).toBe('anh-minh-tu-nguoi-moi-den-phi-cong-su-kien')
    expect(draftStory.slugLocked).toBe(false)

    // Guest cannot see draft; consultant can read, cannot create/update
    expect(
      (await payload.find({ collection: 'student-stories', overrideAccess: false })).totalDocs,
    ).toBe(0)
    expect(
      (
        await payload.find({
          collection: 'student-stories',
          user: consultant,
          overrideAccess: false,
        })
      ).totalDocs,
    ).toBe(1)

    // Attempting to publish with consentConfirmed = false -> rejected with CONSENT_REQUIRED
    await expectConsentRequiredError(
      payload.update({
        collection: 'student-stories',
        id: draftStory.id,
        data: { _status: 'published' },
        user: editor,
        overrideAccess: false,
      }),
    )

    // Attempting to publish with consentConfirmed = true but missing consentNote -> rejected with CONSENT_REQUIRED
    await expectConsentRequiredError(
      payload.update({
        collection: 'student-stories',
        id: draftStory.id,
        data: { consentConfirmed: true, consentNote: '   ', _status: 'published' },
        user: admin,
        overrideAccess: false,
      }),
    )

    // Publishing with BOTH consentConfirmed = true and consentNote succeeds, locks slug, sets UTC publishedAt
    const publishedStory = await payload.update({
      collection: 'student-stories',
      id: draftStory.id,
      data: {
        consentConfirmed: true,
        consentNote: 'Học viên xác nhận đồng ý qua tin nhắn Zalo ngày 07/12/2026.',
        _status: 'published',
      },
      user: editor,
      overrideAccess: false,
    })
    expect(publishedStory._status).toBe('published')
    expect(publishedStory.slugLocked).toBe(true)
    expect(publishedStory.publishedAt).toMatch(/Z$/)
    expect(publishedStory.meta?.title).toBe(
      'Anh Minh — từ người mới đến phi công sự kiện | BAY Academy',
    )

    // Guest now sees published story
    expect(
      (await payload.find({ collection: 'student-stories', overrideAccess: false })).totalDocs,
    ).toBe(1)

    // Slug locked permanently (even via draft or unpublish)
    await expect(
      payload.update({
        collection: 'student-stories',
        id: publishedStory.id,
        draft: true,
        data: { slug: 'story-bypass-draft' },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Cannot remove consent while remaining published
    await expectConsentRequiredError(
      payload.update({
        collection: 'student-stories',
        id: publishedStory.id,
        data: { consentConfirmed: false },
        user: admin,
        overrideAccess: false,
      }),
    )

    // Editor cannot delete published; admin can
    await expect(
      payload.delete({
        collection: 'student-stories',
        id: publishedStory.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    expect(
      (
        await payload.delete({
          collection: 'student-stories',
          id: publishedStory.id,
          user: admin,
          overrideAccess: false,
        })
      ).id,
    ).toBe(publishedStory.id)
  })
})
