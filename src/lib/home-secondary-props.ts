import type { ResolvedPlacementItem } from '@/domain/placement'
import {
  buildInitials,
  extractMediaAsset,
  extractPrimaryVideo,
  type MediaAssetProps,
  type VideoFacadeData,
} from '@/lib/media-asset'
import { extractPlainTextFromLexical } from '@/lib/richtext'
import { formatVnDate, formatVnMonthYear } from '@/lib/time'

export interface SlotHeadingMeta {
  key: string
  title?: string | null
  subtitle?: string | null
  label?: string | null
  showBackdropMedia?: boolean | null
  heroSecondaryCta?: 'auto' | 'map' | 'showreel' | 'none' | null
}

export interface ProjectCardProps {
  id: string
  title: string
  slug: string
  href: string
  summary: string | null
  meta: string | null
  termLabels: string[]
  cover: MediaAssetProps | null
  video: VideoFacadeData | null
}

export interface ProjectFeatureGridBlockProps {
  slotKey: string
  eyebrow: string
  title: string
  subtitle: string | null
  featured: ProjectCardProps
  secondary: ProjectCardProps[]
}

export interface StudentStoryCardProps {
  id: string
  title: string
  studentName: string
  studentInitials: string
  studentSubtitle: string | null
  avatar: MediaAssetProps | null
  courseTitle: string
  courseHref: string | null
  outcomeHeadline: string
  summary: string | null
  video: VideoFacadeData | null
  fallbackImage: MediaAssetProps | null
}

export interface StudentStoriesBlockProps {
  slotKey: string
  eyebrow: string
  title: string
  subtitle: string | null
  stories: StudentStoryCardProps[]
}

export type WhyBayIconKey = 'flight' | 'instructor' | 'equipment' | 'legal'

export interface WhyBayCardProps {
  id: string
  indexLabel: string
  iconKey: WhyBayIconKey
  title: string
  subtitle: string | null
  description: string | null
  href: string | null
}

export interface WhyBayBlockProps {
  slotKey: string
  eyebrow: string
  title: string
  subtitle: string | null
  cards: WhyBayCardProps[]
}

export interface CommunityPostCardProps {
  kind: 'post'
  id: string
  typeLabel: string | null
  title: string
  href: string
  excerpt: string | null
  cover: MediaAssetProps | null
  authorName: string | null
  publishedLabel: string | null
}

export interface CommunityTestimonialCardProps {
  kind: 'testimonial'
  id: string
  typeLabel: string | null
  quote: string
  authorName: string
  authorInitials: string
  avatar: MediaAssetProps | null
  courseTitle: string | null
  courseHref: string | null
  rating: number | null
  video: VideoFacadeData | null
}

export type CommunityCardProps = CommunityPostCardProps | CommunityTestimonialCardProps

export interface CommunityBlockProps {
  slotKey: string
  eyebrow: string
  title: string
  subtitle: string | null
  items: CommunityCardProps[]
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function extractVisibleTermLabels(rawTerms: unknown): string[] {
  if (!Array.isArray(rawTerms)) {
    return []
  }
  const labels: string[] = []
  for (const term of rawTerms) {
    if (!term || typeof term !== 'object') {
      continue
    }
    const record = term as Record<string, unknown>
    if (record.visible === false) {
      continue
    }
    const name = cleanString(record.name)
    if (name && !labels.includes(name)) {
      labels.push(name)
    }
  }
  return labels
}

export function mapProjectRecordToCard(
  doc: Record<string, unknown>,
  preferredSize: 'card' | 'hero' = 'card',
): ProjectCardProps | null {
  const title = cleanString(doc.title)
  const slug = cleanString(doc.slug)
  if (!title || !slug) {
    return null
  }

  const cover = extractMediaAsset(doc.cover, preferredSize)
  const video = extractPrimaryVideo(doc.videos, cover, preferredSize)
  const termLabels = extractVisibleTermLabels(doc.terms)

  const metaParts: string[] = []
  const clientName = cleanString(doc.clientName)
  if (clientName) {
    metaParts.push(`Khách hàng: ${clientName}`)
  }
  const projectDate = cleanString(doc.projectDate)
  if (projectDate) {
    try {
      metaParts.push(formatVnMonthYear(projectDate))
    } catch {
      // Ignore malformed date
    }
  }

  return {
    id: String(doc.id ?? slug),
    title,
    slug,
    href: `/projects/${slug}/`,
    summary: cleanString(doc.summary),
    meta: metaParts.length > 0 ? metaParts.join(' · ') : null,
    termLabels,
    cover,
    video,
  }
}

export function mapProjectFeatureGridProps(params: {
  slot: SlotHeadingMeta | null
  items: readonly ResolvedPlacementItem<Record<string, unknown>>[]
}): ProjectFeatureGridBlockProps | null {
  if (!params.slot || params.items.length === 0) {
    return null
  }

  const cards: ProjectCardProps[] = []
  for (let index = 0; index < params.items.length; index += 1) {
    const item = params.items[index]
    if (!item || item.contentType !== 'projects') {
      continue
    }
    const card = mapProjectRecordToCard(item.data, index === 0 ? 'hero' : 'card')
    if (card) {
      cards.push(card)
    }
  }

  const featured = cards[0]
  if (!featured) {
    return null
  }

  return {
    slotKey: params.slot.key,
    eyebrow: 'Dự án thực tế',
    title: cleanString(params.slot.title) || 'Dự án thực tế BAY đã triển khai',
    subtitle: cleanString(params.slot.subtitle),
    featured,
    secondary: cards.slice(1, 3),
  }
}

export function mapStudentStoriesBlockProps(params: {
  slot: SlotHeadingMeta | null
  items: readonly ResolvedPlacementItem<Record<string, unknown>>[]
}): StudentStoriesBlockProps | null {
  if (!params.slot || params.items.length === 0) {
    return null
  }

  const stories: StudentStoryCardProps[] = []

  for (const item of params.items) {
    if (item.contentType !== 'student-stories') {
      continue
    }
    const doc = item.data
    const title = cleanString(doc.title)
    const studentName = cleanString(doc.studentName)
    const outcomeHeadline = cleanString(doc.outcomeHeadline)
    if (!title || !studentName || !outcomeHeadline) {
      continue
    }

    const courseObj =
      doc.course && typeof doc.course === 'object' ? (doc.course as Record<string, unknown>) : null
    const courseTitle = cleanString(courseObj?.title) || 'Khóa học tại BAY Academy'
    const courseSlug = cleanString(courseObj?.slug)

    const studentObj =
      doc.student && typeof doc.student === 'object'
        ? (doc.student as Record<string, unknown>)
        : null
    const classObj =
      doc.class && typeof doc.class === 'object' ? (doc.class as Record<string, unknown>) : null
    const studentSubtitle = cleanString(studentObj?.roleTitle) || cleanString(classObj?.name)

    const avatar = extractMediaAsset(doc.avatar, 'thumbnail')
    const galleryFirst =
      Array.isArray(doc.gallery) && doc.gallery[0] && typeof doc.gallery[0] === 'object'
        ? extractMediaAsset((doc.gallery[0] as Record<string, unknown>).image, 'card')
        : null
    const fallbackPoster = galleryFirst ?? extractMediaAsset(doc.avatar, 'card')
    const video = extractPrimaryVideo(doc.videos, fallbackPoster, 'card')

    stories.push({
      id: String(item.contentId),
      title,
      studentName,
      studentInitials: buildInitials(studentName),
      studentSubtitle,
      avatar,
      courseTitle,
      courseHref: courseSlug ? `/courses/${courseSlug}/` : null,
      outcomeHeadline,
      summary: cleanString(doc.summary),
      video,
      fallbackImage: fallbackPoster,
    })
  }

  if (stories.length === 0) {
    return null
  }

  return {
    slotKey: params.slot.key,
    eyebrow: 'Học viên đi làm thật',
    title: cleanString(params.slot.title) || 'Câu chuyện học viên',
    subtitle: cleanString(params.slot.subtitle),
    stories,
  }
}

const WHY_BAY_ICON_ORDER: readonly WhyBayIconKey[] = ['flight', 'instructor', 'equipment', 'legal']

function resolveWhyBayIconKey(slugOrTitle: string | null, index: number): WhyBayIconKey {
  const normalized = (slugOrTitle ?? '').toLowerCase()
  if (
    normalized.includes('phap-ly') ||
    normalized.includes('viec-lam') ||
    normalized.includes('legal')
  ) {
    return 'legal'
  }
  if (normalized.includes('thiet-bi') || normalized.includes('equipment')) {
    return 'equipment'
  }
  if (
    normalized.includes('giang-vien') ||
    normalized.includes('hanh-nghe') ||
    normalized.includes('instructor')
  ) {
    return 'instructor'
  }
  if (normalized.includes('bay-that') || normalized.includes('flight')) {
    return 'flight'
  }
  return WHY_BAY_ICON_ORDER[index % WHY_BAY_ICON_ORDER.length] ?? 'flight'
}

export function mapWhyBayBlockProps(params: {
  slot: SlotHeadingMeta | null
  items: readonly ResolvedPlacementItem<Record<string, unknown>>[]
}): WhyBayBlockProps | null {
  if (!params.slot || params.items.length === 0) {
    return null
  }

  const cards: WhyBayCardProps[] = []

  for (const item of params.items) {
    const doc = item.data
    const idx = cards.length
    const indexLabel = String(idx + 1).padStart(2, '0')

    if (item.contentType === 'pages') {
      const title = cleanString(doc.title)
      const slug = cleanString(doc.slug)
      if (!title) {
        continue
      }
      cards.push({
        id: `pages-${String(item.contentId)}`,
        indexLabel,
        iconKey: resolveWhyBayIconKey(slug ?? title, idx),
        title,
        subtitle: null,
        description: cleanString(doc.summary) || extractPlainTextFromLexical(doc.body, 150) || null,
        href: slug ? `/p/${slug}/` : null,
      })
    } else if (item.contentType === 'services') {
      const title = cleanString(doc.title)
      const slug = cleanString(doc.slug)
      if (!title) {
        continue
      }
      cards.push({
        id: `services-${String(item.contentId)}`,
        indexLabel,
        iconKey: resolveWhyBayIconKey(slug ?? title, idx),
        title,
        subtitle: cleanString(doc.priceNote),
        description: cleanString(doc.summary) || extractPlainTextFromLexical(doc.body, 150) || null,
        href: slug ? `/service/${slug}/` : null,
      })
    } else if (item.contentType === 'people') {
      const name = cleanString(doc.name)
      if (!name) {
        continue
      }
      cards.push({
        id: `people-${String(item.contentId)}`,
        indexLabel,
        iconKey: resolveWhyBayIconKey('instructor', idx),
        title: name,
        subtitle: cleanString(doc.roleTitle),
        description: extractPlainTextFromLexical(doc.bio, 150) || null,
        href: null,
      })
    }
  }

  if (cards.length === 0) {
    return null
  }

  return {
    slotKey: params.slot.key,
    eyebrow: 'Vì sao chọn BAY?',
    title: cleanString(params.slot.title) || 'Vì sao chọn BAY Academy',
    subtitle: cleanString(params.slot.subtitle),
    cards,
  }
}

export function mapCommunityBlockProps(params: {
  slot: SlotHeadingMeta | null
  items: readonly ResolvedPlacementItem<Record<string, unknown>>[]
}): CommunityBlockProps | null {
  if (!params.slot || params.items.length === 0) {
    return null
  }

  const mapped: CommunityCardProps[] = []

  for (const item of params.items) {
    const doc = item.data
    if (item.contentType === 'posts') {
      const title = cleanString(doc.title)
      const slug = cleanString(doc.slug)
      if (!title || !slug) {
        continue
      }
      const authorObj =
        doc.author && typeof doc.author === 'object'
          ? (doc.author as Record<string, unknown>)
          : null
      let publishedLabel: string | null = null
      const publishedAt = cleanString(doc.publishedAt)
      if (publishedAt) {
        try {
          publishedLabel = formatVnDate(publishedAt)
        } catch {
          publishedLabel = null
        }
      }

      mapped.push({
        kind: 'post',
        id: `post-${String(item.contentId)}`,
        typeLabel: 'Bài viết',
        title,
        href: `/blog/${slug}/`,
        excerpt: cleanString(doc.excerpt),
        cover: extractMediaAsset(doc.cover, 'card'),
        authorName: cleanString(authorObj?.name),
        publishedLabel,
      })
    } else if (item.contentType === 'testimonials') {
      const quote = cleanString(doc.quote)
      const authorName = cleanString(doc.authorName)
      if (!quote || !authorName) {
        continue
      }
      const courseObj =
        doc.course && typeof doc.course === 'object'
          ? (doc.course as Record<string, unknown>)
          : null
      const courseSlug = cleanString(courseObj?.slug)
      const photo = extractMediaAsset(doc.photo, 'card')
      const rating =
        typeof doc.rating === 'number' &&
        Number.isInteger(doc.rating) &&
        doc.rating >= 1 &&
        doc.rating <= 5
          ? doc.rating
          : null

      mapped.push({
        kind: 'testimonial',
        id: `testimonial-${String(item.contentId)}`,
        typeLabel: 'Cảm nhận',
        quote,
        authorName,
        authorInitials: buildInitials(authorName),
        avatar: extractMediaAsset(doc.avatar, 'thumbnail'),
        courseTitle: cleanString(courseObj?.title),
        courseHref: courseSlug ? `/courses/${courseSlug}/` : null,
        rating,
        video: extractPrimaryVideo(doc.videos, photo, 'card'),
      })
    }
  }

  if (mapped.length === 0) {
    return null
  }

  return {
    slotKey: params.slot.key,
    eyebrow: 'Cộng đồng',
    title: cleanString(params.slot.title) || 'Cộng đồng BAY Academy',
    subtitle: cleanString(params.slot.subtitle),
    items: mapped,
  }
}
