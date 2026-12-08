import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { resolveSlotFromDb } from '@/lib/placement'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

describe('E4-05 & E4-06 — Integration: AC-STY-02 course.stories draft exclusion and Posts.videos validation', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('AC-STY-02: resolves published story for course A only, excluding draft story on course A and published story on course B', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    await payload.create({
      collection: 'slots',
      data: {
        key: 'course.stories',
        label: 'Câu chuyện học viên theo khóa',
        title: 'Học viên khóa này đang làm gì',
        enabled: true,
        mode: 'mixed',
        allowedTypes: ['student-stories'],
        limit: 4,
        emptyBehavior: 'hide',
        autoRule: {
          sourceType: 'student-stories',
          statusFilter: 'published',
          sortBy: 'newest',
        },
      },
      user: admin,
      overrideAccess: false,
    })

    const courseA = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa A — FPV',
        slug: 'khoa-a-fpv',
        acceptsWaitlist: true,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const courseB = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa B — Flycam',
        slug: 'khoa-b-flycam',
        acceptsWaitlist: true,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const courseEmpty = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa C — Không có câu chuyện',
        slug: 'khoa-c-empty',
        acceptsWaitlist: true,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const publishedStoryA = await payload.create({
      collection: 'student-stories',
      data: {
        title: 'Câu chuyện đã xuất bản khóa A',
        slug: 'story-a-published',
        studentName: 'Nguyễn Minh',
        course: courseA.id,
        outcomeHeadline: 'Nhận job quay FPV thương mại',
        consentConfirmed: true,
        consentNote: 'Đồng ý qua Zalo 08/12/2026',
        videos: [
          {
            provider: 'youtube',
            url: 'https://youtu.be/M7lc1UVf-VE',
            title: 'Video sản phẩm khóa A',
            featured: true,
          },
        ],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    await payload.create({
      collection: 'student-stories',
      data: {
        title: 'Câu chuyện bản nháp khóa A',
        slug: 'story-a-draft',
        studentName: 'Lê Nháp',
        course: courseA.id,
        outcomeHeadline: 'Đang biên tập',
        consentConfirmed: false,
        _status: 'draft',
      },
      draft: true,
      user: admin,
      overrideAccess: false,
    })

    await payload.create({
      collection: 'student-stories',
      data: {
        title: 'Câu chuyện đã xuất bản khóa B',
        slug: 'story-b-published',
        studentName: 'Trần Lan',
        course: courseB.id,
        outcomeHeadline: 'Quay series Flycam',
        consentConfirmed: true,
        consentNote: 'Đồng ý qua email 08/12/2026',
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const resolvedA = await resolveSlotFromDb(payload, 'course.stories', {
      courseId: courseA.id,
    })
    expect(resolvedA.items.map((item) => item.contentId)).toEqual([publishedStoryA.id])

    const resolvedEmpty = await resolveSlotFromDb(payload, 'course.stories', {
      courseId: courseEmpty.id,
    })
    expect(resolvedEmpty.items).toEqual([])
  })

  it('validates and normalizes YouTube video URLs on Posts while rejecting invalid protocols (BR-VID-01)', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    const createdPost = await payload.create({
      collection: 'posts',
      data: {
        title: 'Bài viết có video nhúng hợp lệ',
        slug: 'bai-viet-video-hop-le',
        excerpt: 'Kiểm tra trích xuất videoId trên Posts.',
        videos: [
          {
            provider: 'youtube',
            url: 'https://youtu.be/dQw4w9WgXcQ',
            title: 'Video hướng dẫn an toàn bay',
            featured: true,
          },
        ],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    expect(createdPost.videos).toHaveLength(1)
    expect(createdPost.videos?.[0]?.videoId).toBe('dQw4w9WgXcQ')

    await expect(
      payload.create({
        collection: 'posts',
        data: {
          title: 'Bài viết có video không hợp lệ',
          slug: 'bai-viet-video-loi',
          videos: [
            {
              provider: 'youtube',
              url: 'javascript:alert(1)',
              title: 'Link độc hại',
            },
          ],
          _status: 'draft',
        },
        draft: true,
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })
})
