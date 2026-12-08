import { parseValidPageParam, serializeFilterQuery } from '@/lib/list-query'
import {
  buildInitials,
  extractMediaAsset,
  extractVideoFacadeItems,
  type MediaAssetProps,
  type VideoFacadeData,
} from '@/lib/media-asset'
import { extractPlainTextFromLexical } from '@/lib/richtext'
import {
  buildContentCanonicalUrl,
  buildDefaultSeoDescription,
  buildDefaultSeoTitle,
  extractRelationId,
} from '@/lib/seo'
import { formatVnDate } from '@/lib/time'

export const BLOG_PAGE_SIZE = 6

export interface BlogTermPillProps {
  id: string
  name: string
  slug: string
}

export interface BlogAuthorProps {
  id: string
  name: string
  initials: string
  roleTitle: string | null
  avatar: MediaAssetProps | null
}

export interface BlogCardProps {
  id: string
  title: string
  slug: string
  href: string
  excerpt: string | null
  cover: MediaAssetProps | null
  authorName: string | null
  publishedLabel: string | null
  terms: BlogTermPillProps[]
  hasVideo: boolean
}

export interface BlogDetailProps {
  id: string
  title: string
  slug: string
  isDraft: boolean
  excerpt: string | null
  cover: MediaAssetProps | null
  body: unknown
  author: BlogAuthorProps | null
  publishedLabel: string | null
  terms: BlogTermPillProps[]
  videos: VideoFacadeData[]
}

export interface BlogPaginationLink {
  page: number
  href: string
  active: boolean
}

export interface BlogPaginationProps {
  currentPage: number
  totalPages: number
  prevHref: string | null
  nextHref: string | null
  pages: BlogPaginationLink[]
}

export interface BlogPostSeoMetadataResult {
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

function extractPublishedLabel(raw: unknown): string | null {
  const value = cleanString(raw)
  if (!value) {
    return null
  }
  try {
    return formatVnDate(value)
  } catch {
    return null
  }
}

function extractVisibleTerms(rawTerms: unknown): BlogTermPillProps[] {
  if (!Array.isArray(rawTerms)) {
    return []
  }
  const result: BlogTermPillProps[] = []
  for (const rawTerm of rawTerms) {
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
      result.push({ id: String(id), name, slug })
    }
  }
  return result
}

export function parseBlogPageParam(raw: string | string[] | undefined): number {
  return parseValidPageParam(raw) ?? 1
}

export function serializeBlogListCacheKey(
  searchParams: Record<string, string | string[] | undefined>,
): string {
  return serializeFilterQuery({
    searchParams,
    allowedVocabularyKeys: [],
    allowPage: true,
  })
}

function buildBlogPageHref(page: number): string {
  return page <= 1 ? '/blog/' : `/blog/?page=${page}`
}

export function buildBlogPagination(params: {
  currentPage: number
  totalPages: number
}): BlogPaginationProps {
  const safeTotal = Math.max(1, Math.trunc(params.totalPages))
  const safeCurrent = Math.min(Math.max(1, Math.trunc(params.currentPage)), safeTotal)

  const pages: BlogPaginationLink[] = []
  for (let page = 1; page <= safeTotal; page += 1) {
    pages.push({
      page,
      href: buildBlogPageHref(page),
      active: page === safeCurrent,
    })
  }

  return {
    currentPage: safeCurrent,
    totalPages: safeTotal,
    prevHref: safeCurrent > 1 ? buildBlogPageHref(safeCurrent - 1) : null,
    nextHref: safeCurrent < safeTotal ? buildBlogPageHref(safeCurrent + 1) : null,
    pages,
  }
}

export function mapBlogCardProps(doc: Record<string, unknown>): BlogCardProps | null {
  const title = cleanString(doc.title)
  const slug = cleanString(doc.slug)
  if (!title || !slug) {
    return null
  }

  const authorObj =
    doc.author && typeof doc.author === 'object' ? (doc.author as Record<string, unknown>) : null
  const cover = extractMediaAsset(doc.cover, 'card')
  const videos = extractVideoFacadeItems(doc.videos, cover, 'card')

  return {
    id: String(doc.id ?? slug),
    title,
    slug,
    href: `/blog/${slug}/`,
    excerpt: cleanString(doc.excerpt) || extractPlainTextFromLexical(doc.body, 160) || null,
    cover,
    authorName: cleanString(authorObj?.name),
    publishedLabel: extractPublishedLabel(doc.publishedAt),
    terms: extractVisibleTerms(doc.terms),
    hasVideo: videos.length > 0,
  }
}

export function mapBlogDetailProps(doc: Record<string, unknown>): BlogDetailProps {
  const cover = extractMediaAsset(doc.cover, 'hero')
  const videos = extractVideoFacadeItems(doc.videos, cover, 'hero')

  const authorObj =
    doc.author && typeof doc.author === 'object' ? (doc.author as Record<string, unknown>) : null
  const authorName = cleanString(authorObj?.name)
  const author: BlogAuthorProps | null = authorName
    ? {
        id: String(authorObj?.id ?? authorName),
        name: authorName,
        initials: buildInitials(authorName),
        roleTitle: cleanString(authorObj?.roleTitle),
        avatar: extractMediaAsset(authorObj?.avatar, 'thumbnail'),
      }
    : null

  return {
    id: String(doc.id ?? doc.slug ?? ''),
    title: cleanString(doc.title) || 'Bài viết',
    slug: cleanString(doc.slug) || '',
    isDraft: doc._status !== 'published',
    excerpt: cleanString(doc.excerpt),
    cover,
    body: hasLexicalContent(doc.body) ? doc.body : null,
    author,
    publishedLabel: extractPublishedLabel(doc.publishedAt),
    terms: extractVisibleTerms(doc.terms),
    videos,
  }
}

export function buildBlogPostSeoMetadata(params: {
  post: Record<string, unknown>
  siteUrl?: string
}): BlogPostSeoMetadataResult {
  const doc = params.post
  const meta =
    doc.meta && typeof doc.meta === 'object' ? (doc.meta as Record<string, unknown>) : null
  const slug = cleanString(doc.slug) || ''
  const title = cleanString(meta?.title) || buildDefaultSeoTitle(cleanString(doc.title))
  const description =
    cleanString(meta?.description) ||
    buildDefaultSeoDescription(
      cleanString(doc.excerpt) || extractPlainTextFromLexical(doc.body, 160),
    )
  const canonical = buildContentCanonicalUrl('posts', slug, params.siteUrl)
  const ogMedia = extractMediaAsset(meta?.image, 'hero') ?? extractMediaAsset(doc.cover, 'hero')

  return {
    title,
    description,
    canonical,
    ogImageUrl: ogMedia?.url ?? null,
    ogImageAlt: ogMedia?.alt || cleanString(doc.title),
  }
}
