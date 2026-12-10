import type { CourseContactConfig } from '@/lib/course-props'
import { extractMediaAsset } from '@/lib/media-asset'
import { extractPlainTextFromLexical } from '@/lib/richtext'
import {
  buildContentCanonicalUrl,
  buildDefaultSeoDescription,
  buildDefaultSeoTitle,
  extractRelationId,
} from '@/lib/seo'
import { formatVnDate } from '@/lib/time'

export interface StaticPageDetailProps {
  id: string
  title: string
  slug: string
  isDraft: boolean
  summary: string | null
  body: unknown
  updatedAtLabel: string | null
}

export interface ServiceTermPillProps {
  id: string
  name: string
  slug: string
}

export interface ServiceDetailProps {
  id: string
  title: string
  slug: string
  isDraft: boolean
  summary: string | null
  body: unknown
  priceNote: string | null
  ctaType: 'contact' | 'form'
  ctaLabel: string
  terms: ServiceTermPillProps[]
  contact: CourseContactConfig
}

export interface ContentSeoMetadataResult {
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

function hasLexicalContent(value: unknown): boolean {
  return extractPlainTextFromLexical(value, 24).length > 0
}

export function mapStaticPageDetailProps(doc: Record<string, unknown>): StaticPageDetailProps {
  let updatedAtLabel: string | null = null
  if (typeof doc.updatedAt === 'string' && doc.updatedAt.trim().length > 0) {
    try {
      updatedAtLabel = formatVnDate(doc.updatedAt)
    } catch {
      updatedAtLabel = null
    }
  }

  return {
    id: String(doc.id ?? doc.slug ?? ''),
    title: cleanString(doc.title) || 'Thông tin',
    slug: cleanString(doc.slug) || '',
    isDraft: doc._status !== 'published',
    summary: cleanString(doc.summary),
    body: hasLexicalContent(doc.body) ? doc.body : null,
    updatedAtLabel,
  }
}

export function buildStaticPageSeoMetadata(params: {
  page: Record<string, unknown>
  siteUrl?: string
}): ContentSeoMetadataResult {
  const doc = params.page
  const meta =
    doc.meta && typeof doc.meta === 'object' ? (doc.meta as Record<string, unknown>) : null
  const slug = cleanString(doc.slug) || ''
  const title = cleanString(meta?.title) || buildDefaultSeoTitle(cleanString(doc.title))
  const description =
    cleanString(meta?.description) ||
    buildDefaultSeoDescription(
      cleanString(doc.summary) || extractPlainTextFromLexical(doc.body, 160),
    )
  const canonical = buildContentCanonicalUrl('pages', slug, params.siteUrl)
  const ogMedia = extractMediaAsset(meta?.image, 'hero')

  return {
    title,
    description,
    canonical,
    ogImageUrl: ogMedia?.url ?? null,
    ogImageAlt: ogMedia?.alt || cleanString(doc.title),
  }
}

export function mapServiceDetailProps(params: {
  service: Record<string, unknown>
  contact: CourseContactConfig
}): ServiceDetailProps {
  const doc = params.service
  const ctaType: 'contact' | 'form' = doc.ctaType === 'form' ? 'form' : 'contact'
  const ctaLabel = ctaType === 'form' ? 'Gửi yêu cầu tư vấn' : 'Liên hệ tư vấn qua Zalo'

  const terms: ServiceTermPillProps[] = []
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
        terms.push({ id: String(id), name, slug })
      }
    }
  }

  return {
    id: String(doc.id ?? doc.slug ?? ''),
    title: cleanString(doc.title) || 'Dịch vụ',
    slug: cleanString(doc.slug) || '',
    isDraft: doc._status !== 'published',
    summary: cleanString(doc.summary),
    body: hasLexicalContent(doc.body) ? doc.body : null,
    priceNote: cleanString(doc.priceNote),
    ctaType,
    ctaLabel,
    terms,
    contact: params.contact,
  }
}

export function buildServiceSeoMetadata(params: {
  service: Record<string, unknown>
  siteUrl?: string
}): ContentSeoMetadataResult {
  const doc = params.service
  const meta =
    doc.meta && typeof doc.meta === 'object' ? (doc.meta as Record<string, unknown>) : null
  const slug = cleanString(doc.slug) || ''
  const title = cleanString(meta?.title) || buildDefaultSeoTitle(cleanString(doc.title))
  const description =
    cleanString(meta?.description) ||
    buildDefaultSeoDescription(
      cleanString(doc.summary) || extractPlainTextFromLexical(doc.body, 160),
    )
  const canonical = buildContentCanonicalUrl('services', slug, params.siteUrl)
  const ogMedia = extractMediaAsset(meta?.image, 'hero')

  return {
    title,
    description,
    canonical,
    ogImageUrl: ogMedia?.url ?? null,
    ogImageAlt: ogMedia?.alt || cleanString(doc.title),
  }
}
