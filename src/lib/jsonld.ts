import {
  type ClassPublishStatus,
  computeClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
  isClassAcceptingRegistration,
  isClassPubliclyListed,
} from '@/domain/class'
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
import { type DateInput, toDate, toVnDateKey } from '@/lib/time'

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
