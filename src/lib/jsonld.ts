import {
  type ClassPublishStatus,
  computeClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
  isClassAcceptingRegistration,
  isClassPubliclyListed,
} from '@/domain/class'
import { extractMediaAsset, type PreferredMediaSize } from '@/lib/media-asset'
import { isValidVnd } from '@/lib/money'
import {
  buildCanonicalUrl,
  buildContentCanonicalUrl,
  getPublicSiteUrl,
  resolveSeoDescription,
  resolveSiteName,
  type SiteSeoSettings,
  toAbsoluteSiteUrl,
} from '@/lib/seo'
import { type DateInput, toDate, toUtcIso, toVnDateKey } from '@/lib/time'
import {
  buildVideoEmbedUrl,
  buildVideoWatchUrl,
  buildYouTubeThumbnailUrl,
  formatVideoIsoDuration,
  isVideoProvider,
  parseVideoUrl,
  type VideoProvider,
} from '@/lib/video'

export interface CourseJsonLdCourseInput {
  title: string
  slug: string
  summary?: string | null
  metaDescription?: string | null
  learningMode?: string | null
  imageUrl?: string | null
}

export interface CourseJsonLdClassInput {
  id: number | string
  name: string
  _status?: 'draft' | 'published' | null
  publishStatus?: ClassPublishStatus | null
  startDate: DateInput
  endDate?: DateInput | null
  registrationDeadline?: DateInput | null
  capacity: number
  priceVnd: number
  manuallyClosed?: boolean | null
  postponed?: boolean | null
  seatsTaken?: number
  locationName?: string | null
  locationCity?: string | null
  locationAddress?: string | null
}

export interface BreadcrumbJsonLdItem {
  name: string
  path?: string | null
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

/**
 * Safely serializes a JSON-LD object for embedding inside `<script type="application/ld+json">`.
 * Escapes `<`, `>`, `&`, and Unicode line separators (`\u2028`, `\u2029`) so malicious strings
 * such as `</script><script>alert(1)</script>` can never break out of the script element while
 * preserving 100% valid JSON.
 */
export function serializeJsonLd(
  data: Record<string, unknown> | ReadonlyArray<Record<string, unknown>>,
): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export function buildOrganizationJsonLd(params: {
  siteSeo: SiteSeoSettings
  siteUrl?: string | null
}): Record<string, unknown> {
  const siteName = resolveSiteName(params.siteSeo.siteName)
  const baseUrl = getPublicSiteUrl(params.siteUrl)
  const rootUrl = `${baseUrl}/`
  const logoUrl = toAbsoluteSiteUrl(params.siteSeo.logo?.url, baseUrl)
  const description = cleanString(params.siteSeo.defaultDescription)
  const hotline = cleanString(params.siteSeo.contact.hotline)
  const email = cleanString(params.siteSeo.contact.email)
  const address = cleanString(params.siteSeo.contact.address)
  const sameAs = params.siteSeo.contact.sameAs.filter((url) => url.trim().length > 0)

  return {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    '@id': `${baseUrl}/#organization`,
    name: siteName,
    url: rootUrl,
    ...(description ? { description } : {}),
    ...(logoUrl ? { logo: logoUrl } : {}),
    ...(hotline ? { telephone: hotline } : {}),
    ...(email ? { email } : {}),
    ...(address
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: address,
            addressCountry: 'VN',
          },
        }
      : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  }
}

function mapCourseModeToSchema(learningMode: string | null | undefined): string {
  switch (learningMode) {
    case 'online':
      return 'online'
    case 'hybrid':
      return 'blended'
    case 'offline':
    default:
      return 'onsite'
  }
}

/**
 * Builds Schema.org `Course` + `hasCourseInstance` (`CourseInstance` / Event subtype) JSON-LD
 * for a public course page (AC-SEO-01).
 *
 * Strictly:
 * - Includes ONLY published, upcoming, non-cancelled, non-hidden classes (`isClassPubliclyListed`).
 * - Formats `startDate` / `endDate` as Vietnam-timezone ISO calendar dates (`YYYY-MM-DD`).
 * - Maps availability strictly to `InStock` (open/almost_full) or `SoldOut` (full/closed/postponed).
 * - Never includes customer PII, `seatsTaken`, `seatsLeft`, `capacity`, or internal notes.
 */
export function buildCourseJsonLd(params: {
  course: CourseJsonLdCourseInput
  classes: readonly CourseJsonLdClassInput[]
  siteSeo: SiteSeoSettings
  siteUrl?: string | null
  now?: DateInput
  almostFullSeats?: number
}): Record<string, unknown> {
  const siteName = resolveSiteName(params.siteSeo.siteName)
  const baseUrl = getPublicSiteUrl(params.siteUrl)
  const courseUrl = buildContentCanonicalUrl('courses', params.course.slug, baseUrl)
  const description = resolveSeoDescription({
    metaDescription: params.course.metaDescription,
    summary: params.course.summary,
    fallbackDescription: params.siteSeo.defaultDescription,
  })
  const imageUrl =
    toAbsoluteSiteUrl(params.course.imageUrl, baseUrl) ??
    toAbsoluteSiteUrl(params.siteSeo.defaultOgImage?.url, baseUrl)
  const courseMode = mapCourseModeToSchema(params.course.learningMode)
  const now = params.now ?? new Date()
  const almostFullSeats = params.almostFullSeats ?? DEFAULT_ALMOST_FULL_SEATS

  const eligibleInstances: Array<{ sortTime: number; instance: Record<string, unknown> }> = []

  for (const cls of params.classes) {
    let startTime: number
    let startDateIso: string
    try {
      startTime = toDate(cls.startDate).getTime()
      startDateIso = toVnDateKey(cls.startDate)
    } catch {
      continue
    }

    const computed = computeClassStatus(
      {
        _status: cls._status ?? 'draft',
        publishStatus: cls.publishStatus ?? null,
        startDate: cls.startDate,
        endDate: cls.endDate ?? null,
        registrationDeadline: cls.registrationDeadline ?? null,
        capacity: cls.capacity,
        manuallyClosed: cls.manuallyClosed === true,
        postponed: cls.postponed === true,
      },
      {
        now,
        seatsTaken: cls.seatsTaken ?? 0,
        almostFullSeats,
      },
    )

    if (!isClassPubliclyListed(computed)) {
      continue
    }

    let endDateIso: string | null = null
    if (cls.endDate) {
      try {
        const candidateEnd = toVnDateKey(cls.endDate)
        if (candidateEnd >= startDateIso) {
          endDateIso = candidateEnd
        }
      } catch {
        endDateIso = null
      }
    }

    const locationName = cleanString(cls.locationName)
    const locationCity = cleanString(cls.locationCity)
    const locationAddress = cleanString(cls.locationAddress)
    const placeName = locationName || locationCity

    const location = placeName
      ? {
          '@type': 'Place',
          name: placeName,
          ...(locationAddress || locationCity
            ? {
                address: {
                  '@type': 'PostalAddress',
                  ...(locationAddress ? { streetAddress: locationAddress } : {}),
                  ...(locationCity ? { addressLocality: locationCity } : {}),
                  addressCountry: 'VN',
                },
              }
            : {}),
        }
      : undefined

    const priceVnd = isValidVnd(cls.priceVnd) ? cls.priceVnd : null
    const availability = isClassAcceptingRegistration(computed.enrollmentStatus)
      ? 'https://schema.org/InStock'
      : 'https://schema.org/SoldOut'

    const offers =
      priceVnd !== null
        ? {
            '@type': 'Offer',
            price: priceVnd,
            priceCurrency: 'VND',
            availability,
            url: courseUrl,
          }
        : undefined

    eligibleInstances.push({
      sortTime: startTime,
      instance: {
        '@type': 'CourseInstance',
        name: cleanString(cls.name) || params.course.title,
        courseMode,
        startDate: startDateIso,
        ...(endDateIso ? { endDate: endDateIso } : {}),
        eventStatus: computed.postponed
          ? 'https://schema.org/EventPostponed'
          : 'https://schema.org/EventScheduled',
        ...(location ? { location } : {}),
        ...(offers ? { offers } : {}),
      },
    })
  }

  const hasCourseInstance = eligibleInstances
    .sort((a, b) => a.sortTime - b.sortTime)
    .map((entry) => entry.instance)

  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: params.course.title.trim(),
    description,
    url: courseUrl,
    ...(imageUrl ? { image: imageUrl } : {}),
    provider: {
      '@type': 'EducationalOrganization',
      name: siteName,
      url: `${baseUrl}/`,
    },
    ...(hasCourseInstance.length > 0 ? { hasCourseInstance } : {}),
  }
}

export function buildBreadcrumbJsonLd(
  items: readonly BreadcrumbJsonLdItem[],
  siteUrl?: string | null,
): Record<string, unknown> {
  const baseUrl = getPublicSiteUrl(siteUrl)

  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name.trim(),
      ...(item.path ? { item: buildCanonicalUrl(item.path, baseUrl) } : {}),
    })),
  }
}

export interface VideoObjectJsonLdInput {
  provider?: VideoProvider | string | null
  videoId?: string | null
  url?: string | null
  title?: string | null
  description?: string | null
  posterUrl?: string | null
  fallbackThumbnailUrl?: string | null
  uploadDate?: DateInput | null
  durationSec?: number | null
}

const YOUTUBE_ID_CHECK = /^[A-Za-z0-9_-]{11}$/
const VIMEO_ID_CHECK = /^\d{6,12}$/

function resolveValidatedVideoIdentity(
  input: VideoObjectJsonLdInput,
): { provider: VideoProvider; videoId: string } | null {
  if (isVideoProvider(input.provider) && typeof input.videoId === 'string') {
    const cleanId = input.videoId.trim()
    const validId =
      input.provider === 'youtube' ? YOUTUBE_ID_CHECK.test(cleanId) : VIMEO_ID_CHECK.test(cleanId)
    if (validId) {
      return { provider: input.provider, videoId: cleanId }
    }
  }

  if (typeof input.url === 'string' && input.url.trim().length > 0) {
    const parsed = parseVideoUrl(input.url, input.provider ?? undefined)
    if (parsed.valid) {
      return { provider: parsed.provider, videoId: parsed.videoId }
    }
  }

  return null
}

/**
 * E7-05 (AC-SEO-04): Builds a valid Schema.org `VideoObject` JSON-LD document.
 * Strictly omits (returns `null`) any video missing required fields (`name`, `description`,
 * `thumbnailUrl`, `embedUrl`, `contentUrl`) or containing an invalid YouTube/Vimeo identifier.
 */
export function buildVideoObjectJsonLd(
  input: VideoObjectJsonLdInput,
  options?: {
    siteUrl?: string | null
    fallbackName?: string | null
    fallbackDescription?: string | null
  },
): Record<string, unknown> | null {
  const identity = resolveValidatedVideoIdentity(input)
  if (!identity) {
    return null
  }

  const name = cleanString(input.title) ?? cleanString(options?.fallbackName)
  const description = cleanString(input.description) ?? cleanString(options?.fallbackDescription)
  if (!name || !description) {
    return null
  }

  const baseUrl = getPublicSiteUrl(options?.siteUrl)
  const thumbnailUrl =
    toAbsoluteSiteUrl(input.posterUrl, baseUrl) ??
    toAbsoluteSiteUrl(input.fallbackThumbnailUrl, baseUrl) ??
    (identity.provider === 'youtube' ? buildYouTubeThumbnailUrl(identity.videoId) : null)

  if (!thumbnailUrl) {
    return null
  }

  const embedUrl = buildVideoEmbedUrl(identity.provider, identity.videoId)
  const contentUrl = buildVideoWatchUrl(identity.provider, identity.videoId)

  let uploadDateIso: string | null = null
  if (input.uploadDate !== undefined && input.uploadDate !== null && input.uploadDate !== '') {
    try {
      uploadDateIso = toUtcIso(input.uploadDate)
    } catch {
      uploadDateIso = null
    }
  }

  const duration = formatVideoIsoDuration(input.durationSec)

  return {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name,
    description,
    thumbnailUrl,
    embedUrl,
    contentUrl,
    ...(uploadDateIso ? { uploadDate: uploadDateIso } : {}),
    ...(duration ? { duration } : {}),
  }
}

/**
 * Builds a deduplicated array of valid `VideoObject` JSON-LD entries from raw CMS videos,
 * silently dropping incomplete or malformed entries so invalid structured data is never emitted.
 */
export function buildVideoObjectJsonLdList(
  videos: readonly VideoObjectJsonLdInput[],
  options?: {
    siteUrl?: string | null
    fallbackName?: string | null
    fallbackDescription?: string | null
  },
): Array<Record<string, unknown>> {
  const results: Array<Record<string, unknown>> = []
  const seenEmbedUrls = new Set<string>()

  for (const video of videos) {
    const built = buildVideoObjectJsonLd(video, options)
    if (!built) {
      continue
    }
    const embedUrl = typeof built.embedUrl === 'string' ? built.embedUrl : ''
    if (!embedUrl || seenEmbedUrls.has(embedUrl)) {
      continue
    }
    seenEmbedUrls.add(embedUrl)
    results.push(built)
  }

  return results
}

/**
 * Extracts raw CMS `videos[]` array items into `VideoObjectJsonLdInput[]` (featured first)
 * without fabricating default titles so missing required metadata is strictly omitted.
 */
export function extractCmsVideoJsonLdInputs(params: {
  rawVideos: unknown
  fallbackDescription?: string | null
  fallbackThumbnailUrl?: string | null
  uploadDate?: DateInput | null
  preferredPosterSize?: PreferredMediaSize
}): VideoObjectJsonLdInput[] {
  if (!Array.isArray(params.rawVideos)) {
    return []
  }

  const preferredSize = params.preferredPosterSize ?? 'hero'
  const fallbackDesc = cleanString(params.fallbackDescription)
  const items: Array<{ featured: boolean; input: VideoObjectJsonLdInput }> = []

  for (const rawItem of params.rawVideos) {
    if (!rawItem || typeof rawItem !== 'object') {
      continue
    }
    const row = rawItem as Record<string, unknown>
    const poster = extractMediaAsset(row.poster, preferredSize)
    items.push({
      featured: row.featured === true,
      input: {
        provider: typeof row.provider === 'string' ? row.provider : null,
        videoId: typeof row.videoId === 'string' ? row.videoId : null,
        url: typeof row.url === 'string' ? row.url : null,
        title: cleanString(row.title),
        description: cleanString(row.caption) ?? fallbackDesc,
        posterUrl: poster?.url ?? null,
        fallbackThumbnailUrl: params.fallbackThumbnailUrl ?? null,
        uploadDate: params.uploadDate ?? null,
        durationSec:
          typeof row.durationSec === 'number' && Number.isFinite(row.durationSec)
            ? row.durationSec
            : null,
      },
    })
  }

  return items.sort((a, b) => Number(b.featured) - Number(a.featured)).map((item) => item.input)
}
