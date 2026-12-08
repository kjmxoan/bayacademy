import { computeCourseDisplayPrice } from '@/lib/home-props'
import {
  buildInitials,
  extractMediaAsset,
  extractVideoFacadeItems,
  type MediaAssetProps,
  type VideoFacadeData,
} from '@/lib/media-asset'
import {
  buildContentCanonicalUrl,
  buildDefaultSeoDescription,
  buildDefaultSeoTitle,
  extractRelationId,
} from '@/lib/seo'
import { formatVnDate } from '@/lib/time'

export interface ProjectGalleryItemProps {
  image: MediaAssetProps
  caption: string | null
}

export interface ProjectCrewMemberProps {
  id: string
  name: string
  initials: string
  roleTitle: string | null
  avatar: MediaAssetProps | null
}

export interface ProjectRelatedCourseProps {
  id: string
  title: string
  href: string
  summary: string | null
  priceLabel: string
}

export interface ProjectTermPillProps {
  id: string
  name: string
  slug: string
  href: string
}

export interface ProjectDetailProps {
  id: string
  title: string
  slug: string
  summary: string | null
  clientName: string | null
  projectDateLabel: string | null
  cover: MediaAssetProps | null
  primaryVideo: VideoFacadeData | null
  extraVideos: VideoFacadeData[]
  gallery: ProjectGalleryItemProps[]
  body: unknown
  terms: ProjectTermPillProps[]
  crew: ProjectCrewMemberProps[]
  relatedCourses: ProjectRelatedCourseProps[]
}

export interface ProjectSeoMetadataResult {
  title: string
  description: string
  canonical: string
  ogImageUrl: string | null
  ogImageAlt: string | null
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function mapProjectDetailProps(params: {
  project: Record<string, unknown>
  classPricesByCourseId?: ReadonlyMap<number | string, readonly number[]>
  vocabularyKey?: string
}): ProjectDetailProps {
  const doc = params.project
  const vocabKey = params.vocabularyKey ?? 'loai-job'
  const cover = extractMediaAsset(doc.cover, 'hero')
  const videos = extractVideoFacadeItems(doc.videos, cover, 'hero')

  const gallery: ProjectGalleryItemProps[] = []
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

  const terms: ProjectTermPillProps[] = []
  if (Array.isArray(doc.terms)) {
    for (const rawTerm of doc.terms) {
      if (!rawTerm || typeof rawTerm !== 'object') {
        continue
      }
      const term = rawTerm as Record<string, unknown>
      if (term.visible === false) {
        continue
      }
      const name = cleanString(term.name)
      const slug = cleanString(term.slug)
      const id = extractRelationId(term)
      if (name && slug && id !== undefined) {
        terms.push({
          id: String(id),
          name,
          slug,
          href: `/projects/?${encodeURIComponent(vocabKey)}=${encodeURIComponent(slug)}`,
        })
      }
    }
  }

  const crew: ProjectCrewMemberProps[] = []
  if (Array.isArray(doc.crew)) {
    for (const rawPerson of doc.crew) {
      if (!rawPerson || typeof rawPerson !== 'object') {
        continue
      }
      const person = rawPerson as Record<string, unknown>
      if (person._status && person._status !== 'published') {
        continue
      }
      const name = cleanString(person.name)
      if (!name) {
        continue
      }
      crew.push({
        id: String(person.id ?? name),
        name,
        initials: buildInitials(name),
        roleTitle: cleanString(person.roleTitle),
        avatar: extractMediaAsset(person.avatar, 'thumbnail'),
      })
    }
  }

  const relatedCourses: ProjectRelatedCourseProps[] = []
  if (Array.isArray(doc.relatedCourses)) {
    for (const rawCourse of doc.relatedCourses) {
      if (!rawCourse || typeof rawCourse !== 'object') {
        continue
      }
      const course = rawCourse as Record<string, unknown>
      if (course._status && course._status !== 'published') {
        continue
      }
      const title = cleanString(course.title)
      const slug = cleanString(course.slug)
      const id = extractRelationId(course)
      if (!title || !slug || id === undefined) {
        continue
      }

      const classPrices =
        params.classPricesByCourseId?.get(id) ?? params.classPricesByCourseId?.get(String(id)) ?? []

      relatedCourses.push({
        id: String(id),
        title,
        href: `/courses/${slug}/`,
        summary: cleanString(course.summary),
        priceLabel: computeCourseDisplayPrice({
          classPrices,
          referencePriceVnd:
            typeof course.referencePriceVnd === 'number' ? course.referencePriceVnd : null,
        }),
      })
    }
  }

  let projectDateLabel: string | null = null
  const rawDate = cleanString(doc.projectDate)
  if (rawDate) {
    try {
      projectDateLabel = formatVnDate(rawDate)
    } catch {
      projectDateLabel = null
    }
  }

  return {
    id: String(doc.id ?? doc.slug ?? ''),
    title: cleanString(doc.title) || 'Dự án thực tế',
    slug: cleanString(doc.slug) || '',
    summary: cleanString(doc.summary),
    clientName: cleanString(doc.clientName),
    projectDateLabel,
    cover,
    primaryVideo: videos[0] ?? null,
    extraVideos: videos.slice(1),
    gallery,
    body: doc.body ?? null,
    terms,
    crew,
    relatedCourses,
  }
}

export function buildProjectSeoMetadata(params: {
  project: Record<string, unknown>
  siteUrl?: string
}): ProjectSeoMetadataResult {
  const doc = params.project
  const meta =
    doc.meta && typeof doc.meta === 'object' ? (doc.meta as Record<string, unknown>) : null
  const slug = cleanString(doc.slug) || ''
  const title = cleanString(meta?.title) || buildDefaultSeoTitle(cleanString(doc.title))
  const description =
    cleanString(meta?.description) || buildDefaultSeoDescription(cleanString(doc.summary))
  const canonical = buildContentCanonicalUrl('projects', slug, params.siteUrl)

  const ogMedia = extractMediaAsset(meta?.image, 'hero') ?? extractMediaAsset(doc.cover, 'hero')

  return {
    title,
    description,
    canonical,
    ogImageUrl: ogMedia?.url ?? null,
    ogImageAlt: ogMedia?.alt || cleanString(doc.title),
  }
}
