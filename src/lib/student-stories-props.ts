import type { ListingCardItem } from '@/components/listing'
import {
  extractMediaAsset,
  extractVideoFacadeItems,
  type MediaAssetProps,
  type VideoFacadeData,
} from '@/lib/media-asset'
import { extractPlainTextFromLexical } from '@/lib/richtext'
import { extractRelationId } from '@/lib/seo'
import { formatVnDate } from '@/lib/time'

export interface StudentStoryGalleryItemProps {
  image: MediaAssetProps
  caption: string | null
}

export interface StudentStoryCourseRefProps {
  id: string
  title: string
  slug: string
  href: string
}

export interface StudentStoryDetailProps {
  id: string
  title: string
  slug: string
  isDraft: boolean
  studentName: string
  outcomeHeadline: string | null
  summary: string | null
  body: unknown
  publishedLabel: string | null
  avatar: MediaAssetProps | null
  heroImage: MediaAssetProps | null
  primaryVideo: VideoFacadeData | null
  extraVideos: VideoFacadeData[]
  gallery: StudentStoryGalleryItemProps[]
  course: StudentStoryCourseRefProps | null
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function hasLexicalContent(value: unknown): boolean {
  return extractPlainTextFromLexical(value, 24).length > 0
}

function extractPublishedLabel(candidates: readonly unknown[]): string | null {
  for (const raw of candidates) {
    const str = cleanString(raw)
    if (!str) {
      continue
    }
    try {
      return formatVnDate(str)
    } catch {
      // Try next timestamp candidate
    }
  }
  return null
}

function extractStoryCourseRef(rawCourse: unknown): StudentStoryCourseRefProps | null {
  if (!rawCourse || typeof rawCourse !== 'object') {
    return null
  }
  const course = rawCourse as Record<string, unknown>
  if (course._status && course._status !== 'published') {
    return null
  }
  const title = cleanString(course.title)
  const slug = cleanString(course.slug)
  const id = extractRelationId(course)
  if (!title || !slug || id === undefined) {
    return null
  }
  return {
    id: String(id),
    title,
    slug,
    href: `/courses/${slug}/`,
  }
}

function extractStoryHeroImage(doc: Record<string, unknown>): MediaAssetProps | null {
  if (Array.isArray(doc.gallery)) {
    for (const entry of doc.gallery) {
      if (entry && typeof entry === 'object') {
        const media = extractMediaAsset((entry as Record<string, unknown>).image, 'hero')
        if (media) {
          return media
        }
      }
    }
  }
  return extractMediaAsset(doc.avatar, 'hero')
}

function extractStoryCardImage(doc: Record<string, unknown>): MediaAssetProps | null {
  if (Array.isArray(doc.gallery)) {
    for (const entry of doc.gallery) {
      if (entry && typeof entry === 'object') {
        const media = extractMediaAsset((entry as Record<string, unknown>).image, 'card')
        if (media) {
          return media
        }
      }
    }
  }
  const avatar = extractMediaAsset(doc.avatar, 'card')
  if (avatar) {
    return avatar
  }
  const videos = extractVideoFacadeItems(doc.videos, null, 'card')
  return videos[0]?.poster ?? null
}

/**
 * Pure mapper for `/student-stories/[slug]/` detail page (UI-04).
 * Strictly enforces `_status === 'published'` and `consentConfirmed === true` for public reads
 * and NEVER reads or exposes `studentPhone` or `consentNote`.
 */
export function mapStudentStoryDetailProps(
  doc: Record<string, unknown>,
  options?: { allowDraft?: boolean },
): StudentStoryDetailProps | null {
  const isDraft = doc._status !== 'published'
  if (!options?.allowDraft && (isDraft || doc.consentConfirmed !== true)) {
    return null
  }

  const title = cleanString(doc.title)
  const slug = cleanString(doc.slug)
  const studentName = cleanString(doc.studentName)
  if (!title || !slug || !studentName) {
    return null
  }

  const avatar = extractMediaAsset(doc.avatar, 'thumbnail')
  const heroImage = extractStoryHeroImage(doc)
  const videos = extractVideoFacadeItems(doc.videos, heroImage, 'hero')

  const gallery: StudentStoryGalleryItemProps[] = []
  if (Array.isArray(doc.gallery)) {
    for (const entry of doc.gallery) {
      if (!entry || typeof entry !== 'object') {
        continue
      }
      const row = entry as Record<string, unknown>
      const image = extractMediaAsset(row.image, 'card')
      if (image) {
        gallery.push({
          image,
          caption: cleanString(row.caption),
        })
      }
    }
  }

  return {
    id: String(doc.id ?? slug),
    title,
    slug,
    isDraft,
    studentName,
    outcomeHeadline: cleanString(doc.outcomeHeadline),
    summary: cleanString(doc.summary),
    body: hasLexicalContent(doc.body) ? doc.body : null,
    publishedLabel: extractPublishedLabel([doc.publishedAt, doc.updatedAt, doc.createdAt]),
    avatar,
    heroImage,
    primaryVideo: videos[0] ?? null,
    extraVideos: videos.slice(1),
    gallery,
    course: extractStoryCourseRef(doc.course),
  }
}

/**
 * Maps a published, consent-confirmed student story into a `<ListingCard>` item linking directly
 * to `/student-stories/{slug}/` for "Bài liên quan" on story detail pages.
 */
export function mapRelatedStoryToListingCard(doc: Record<string, unknown>): ListingCardItem | null {
  if (doc._status !== 'published' || doc.consentConfirmed !== true) {
    return null
  }
  const title = cleanString(doc.title)
  const slug = cleanString(doc.slug)
  if (!title || !slug) {
    return null
  }

  const studentName = cleanString(doc.studentName)
  const outcomeHeadline = cleanString(doc.outcomeHeadline)
  const summary =
    cleanString(doc.summary) ||
    outcomeHeadline ||
    extractPlainTextFromLexical(doc.body, 160) ||
    null
  const subMetaParts = [
    studentName,
    outcomeHeadline && outcomeHeadline !== summary ? outcomeHeadline : null,
  ].filter(Boolean)

  return {
    id: `story-${String(doc.id ?? slug)}`,
    title,
    href: `/student-stories/${slug}/`,
    categoryLabel: 'Câu chuyện',
    summary,
    meta: extractPublishedLabel([doc.publishedAt, doc.updatedAt, doc.createdAt]),
    subMeta: subMetaParts.length > 0 ? subMetaParts.join(' · ') : null,
    image: extractStoryCardImage(doc),
    ctaLabel: 'Đọc câu chuyện →',
  }
}
