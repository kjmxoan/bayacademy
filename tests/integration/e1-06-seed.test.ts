import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { computeClassStatus } from '@/domain/class'
import { isBeforeVnDay } from '@/lib/time'
import { seedSampleData } from '@/seed/seed'

import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const createdMediaIds = new Set<number>()

async function cleanupCreatedMedia(): Promise<void> {
  for (const id of Array.from(createdMediaIds)) {
    await payload
      .delete({
        collection: 'media',
        id,
        overrideAccess: true,
      })
      .catch(() => {})
    createdMediaIds.delete(id)
  }
}

describe('E1-06 — idempotent sample data seed integration tests', () => {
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

  it('seeds complete sample academy structure and stays idempotent when run twice', async () => {
    const referenceNow = new Date('2026-12-07T03:00:00.000Z')

    const firstRun = await seedSampleData(payload, { now: referenceNow })
    for (const id of firstRun.media.ids) {
      createdMediaIds.add(id)
    }

    // 1. Locations: 3 cities (Hà Nội, TP.HCM, Đà Nẵng)
    const locations = await payload.find({
      collection: 'locations',
      limit: 50,
      overrideAccess: true,
    })
    expect(locations.totalDocs).toBe(3)
    const cities = locations.docs.map((doc) => doc.city).sort()
    expect(cities).toEqual(['Hà Nội', 'TP.HCM', 'Đà Nẵng'].sort())
    for (const loc of locations.docs) {
      expect(loc.name).toContain('[Mẫu]')
      expect(loc.active).toBe(true)
    }

    // 2. People: several published instructors
    const people = await payload.find({
      collection: 'people',
      limit: 50,
      overrideAccess: true,
    })
    expect(people.totalDocs).toBeGreaterThanOrEqual(4)
    for (const person of people.docs) {
      expect(person._status).toBe('published')
      expect(person.name).toContain('[Mẫu]')
      expect(person.kind).toContain('instructor')
    }

    // 3. Courses: 8 courses matching current academy structure
    const courses = await payload.find({
      collection: 'courses',
      limit: 50,
      overrideAccess: true,
    })
    expect(courses.totalDocs).toBe(8)
    const courseSlugs = courses.docs.map((doc) => doc.slug).sort()
    expect(courseSlugs).toEqual(
      [
        'chung-chi-uav-hang-a',
        'chung-chi-uav-hang-b',
        'flycam-ready-to-fly',
        'flycam-cinematic',
        'fpv-ready-to-fly',
        'fpv-cinematic',
        'du-luon-khong-dong-co',
        'du-luon-paramotor',
      ].sort(),
    )
    for (const course of courses.docs) {
      expect(course._status).toBe('published')
      expect(course.title).toContain('[Mẫu]')
    }

    // 4. Classes: covers open, almost_full, full/closed, past registrationDeadline, postponed
    const classes = await payload.find({
      collection: 'classes',
      limit: 50,
      overrideAccess: true,
    })
    expect(classes.totalDocs).toBeGreaterThanOrEqual(4)

    const statuses = classes.docs.map((cls) => ({
      cls,
      computed: computeClassStatus(
        {
          _status: cls._status,
          startDate: cls.startDate,
          endDate: cls.endDate,
          registrationDeadline: cls.registrationDeadline,
          capacity: cls.capacity,
          manuallyClosed: cls.manuallyClosed,
          postponed: cls.postponed,
        },
        { now: referenceNow, seatsTaken: 0 },
      ),
    }))

    // Open class (còn chỗ)
    expect(
      statuses.some(
        ({ computed }) =>
          computed.progressStatus === 'upcoming' && computed.enrollmentStatus === 'open',
      ),
    ).toBe(true)

    // Almost full class (sắp đủ)
    expect(
      statuses.some(
        ({ computed }) =>
          computed.progressStatus === 'upcoming' && computed.enrollmentStatus === 'almost_full',
      ),
    ).toBe(true)

    // Full / manually closed sample class (mô phỏng lớp đầy cho đến E5)
    const fullSampleClass = statuses.find(({ cls }) => cls.manuallyClosed === true)
    expect(fullSampleClass).toBeDefined()
    expect(fullSampleClass?.computed.enrollmentStatus).toBe('closed')
    if (fullSampleClass) {
      const simulatedFull = computeClassStatus(
        {
          _status: fullSampleClass.cls._status,
          startDate: fullSampleClass.cls.startDate,
          endDate: fullSampleClass.cls.endDate,
          registrationDeadline: fullSampleClass.cls.registrationDeadline,
          capacity: fullSampleClass.cls.capacity,
          manuallyClosed: false,
          postponed: false,
        },
        { now: referenceNow, seatsTaken: fullSampleClass.cls.capacity },
      )
      expect(simulatedFull.enrollmentStatus).toBe('full')
    }

    // Past deadline class (quá hạn đăng ký)
    const pastDeadlineClass = statuses.find(
      ({ cls, computed }) =>
        cls.manuallyClosed !== true &&
        cls.postponed !== true &&
        cls.registrationDeadline != null &&
        isBeforeVnDay(cls.registrationDeadline, referenceNow) &&
        computed.progressStatus === 'upcoming' &&
        computed.enrollmentStatus === 'closed',
    )
    expect(pastDeadlineClass).toBeDefined()

    // 5. Projects: 3 published projects with valid videos[] (1 featured + 2 secondary grid)
    const projects = await payload.find({
      collection: 'projects',
      limit: 50,
      overrideAccess: true,
    })
    expect(projects.totalDocs).toBe(3)
    for (const project of projects.docs) {
      expect(project._status).toBe('published')
      expect(project.title).toContain('[Mẫu]')
      expect(project.videos?.length).toBeGreaterThanOrEqual(1)
      expect(project.videos?.[0]?.videoId).toBeTruthy()
    }

    // 6. Student stories: 2 published stories with consent confirmed + note + valid videos[]
    const stories = await payload.find({
      collection: 'student-stories',
      limit: 50,
      overrideAccess: true,
    })
    expect(stories.totalDocs).toBe(2)
    for (const story of stories.docs) {
      expect(story._status).toBe('published')
      expect(story.title).toContain('[Mẫu]')
      expect(story.consentConfirmed).toBe(true)
      expect(story.consentNote?.trim().length).toBeGreaterThan(0)
      expect(story.videos?.length).toBeGreaterThanOrEqual(1)
      expect(story.videos?.[0]?.videoId).toBeTruthy()
    }

    // 7. Posts: 3 published posts
    const posts = await payload.find({
      collection: 'posts',
      limit: 50,
      overrideAccess: true,
    })
    expect(posts.totalDocs).toBe(3)
    for (const post of posts.docs) {
      expect(post._status).toBe('published')
      expect(post.title).toContain('[Mẫu]')
    }

    // Snapshot counts before 2nd run
    const countsBeforeSecondRun = {
      media: (await payload.count({ collection: 'media', overrideAccess: true })).totalDocs,
      vocabularies: (await payload.count({ collection: 'vocabularies', overrideAccess: true }))
        .totalDocs,
      terms: (await payload.count({ collection: 'terms', overrideAccess: true })).totalDocs,
      slots: (await payload.count({ collection: 'slots', overrideAccess: true })).totalDocs,
      locations: locations.totalDocs,
      people: people.totalDocs,
      courses: courses.totalDocs,
      classes: classes.totalDocs,
      projects: projects.totalDocs,
      studentStories: stories.totalDocs,
      posts: posts.totalDocs,
    }

    // Run seed a SECOND time -> must be strictly idempotent (zero duplicates, zero new records)
    const secondRun = await seedSampleData(payload, { now: referenceNow })
    for (const id of secondRun.media.ids) {
      createdMediaIds.add(id)
    }

    expect(secondRun.media.created).toBe(0)
    expect(secondRun.vocabularies.created).toBe(0)
    expect(secondRun.terms.created).toBe(0)
    expect(secondRun.slots.created).toBe(0)
    expect(secondRun.locations.created).toBe(0)
    expect(secondRun.people.created).toBe(0)
    expect(secondRun.courses.created).toBe(0)
    expect(secondRun.classes.created).toBe(0)
    expect(secondRun.projects.created).toBe(0)
    expect(secondRun.studentStories.created).toBe(0)
    expect(secondRun.posts.created).toBe(0)

    expect(secondRun.media.reused).toBe(countsBeforeSecondRun.media)
    expect(secondRun.vocabularies.reused).toBe(countsBeforeSecondRun.vocabularies)
    expect(secondRun.terms.reused).toBe(countsBeforeSecondRun.terms)
    expect(secondRun.slots.reused).toBe(countsBeforeSecondRun.slots)
    expect(secondRun.locations.reused).toBe(countsBeforeSecondRun.locations)
    expect(secondRun.people.reused).toBe(countsBeforeSecondRun.people)
    expect(secondRun.courses.reused).toBe(countsBeforeSecondRun.courses)
    expect(secondRun.classes.reused).toBe(countsBeforeSecondRun.classes)
    expect(secondRun.projects.reused).toBe(countsBeforeSecondRun.projects)
    expect(secondRun.studentStories.reused).toBe(countsBeforeSecondRun.studentStories)
    expect(secondRun.posts.reused).toBe(countsBeforeSecondRun.posts)

    const countsAfterSecondRun = {
      media: (await payload.count({ collection: 'media', overrideAccess: true })).totalDocs,
      vocabularies: (await payload.count({ collection: 'vocabularies', overrideAccess: true }))
        .totalDocs,
      terms: (await payload.count({ collection: 'terms', overrideAccess: true })).totalDocs,
      slots: (await payload.count({ collection: 'slots', overrideAccess: true })).totalDocs,
      locations: (await payload.count({ collection: 'locations', overrideAccess: true })).totalDocs,
      people: (await payload.count({ collection: 'people', overrideAccess: true })).totalDocs,
      courses: (await payload.count({ collection: 'courses', overrideAccess: true })).totalDocs,
      classes: (await payload.count({ collection: 'classes', overrideAccess: true })).totalDocs,
      projects: (await payload.count({ collection: 'projects', overrideAccess: true })).totalDocs,
      studentStories: (await payload.count({ collection: 'student-stories', overrideAccess: true }))
        .totalDocs,
      posts: (await payload.count({ collection: 'posts', overrideAccess: true })).totalDocs,
    }

    expect(countsAfterSecondRun).toEqual(countsBeforeSecondRun)
  })
})
