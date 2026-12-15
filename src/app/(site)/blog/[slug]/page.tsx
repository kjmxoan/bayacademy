import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { JsonLd } from '@/components/seo/JsonLd'
import {
  Button,
  Container,
  DraftPreviewBanner,
  MediaPlaceholder,
  RichText,
  VideoFacade,
} from '@/components/ui'
import { loadBlogDetailData } from '@/lib/blog-data'
import { buildBreadcrumbJsonLd } from '@/lib/jsonld'
import { resolveAuthorizedDraftContext } from '@/lib/preview-server'
import { buildPublicPageMetadata } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'

export const revalidate = 60

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  return []
}

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await props.params
  const { isDraftPreview, user } = await resolveAuthorizedDraftContext()
  const data = await loadBlogDetailData(slug, { draft: isDraftPreview, user })

  if (!data) {
    const siteSeo = await loadSiteSeoSettings()
    return buildPublicPageMetadata({
      pageTitle: 'Không tìm thấy bài viết',
      pathname: `/blog/${slug}/`,
      siteSeo,
      noindex: true,
      nofollow: true,
    })
  }

  const isPreviewOrDraft = data.post.isDraft || isDraftPreview

  return buildPublicPageMetadata({
    pageTitle: data.post.title,
    metaTitle: data.seoMeta.metaTitle,
    metaDescription: data.seoMeta.metaDescription,
    summary: data.post.excerpt || data.seo.description,
    pathname: `/blog/${data.post.slug}/`,
    siteSeo: data.siteSeo,
    ogType: 'article',
    metaImage: data.seoMeta.metaImage,
    coverImage: data.post.cover,
    noindex: isPreviewOrDraft,
    nofollow: isPreviewOrDraft,
  })
}

export default async function BlogDetailPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const { isDraftPreview, user } = await resolveAuthorizedDraftContext()
  const data = await loadBlogDetailData(slug, { draft: isDraftPreview, user })

  if (!data) {
    notFound()
  }

  const { post } = data
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Bài viết', path: '/blog/' },
    { name: post.title, path: `/blog/${post.slug}/` },
  ])

  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />
      {data.videoJsonLdList.map((videoJsonLd, index) => (
        <JsonLd key={`blog-video-jsonld-${index}`} data={videoJsonLd} />
      ))}
      {post.isDraft ? <DraftPreviewBanner exitRedirectPath={`/blog/${post.slug}/`} /> : null}

      <article className="bg-bg py-10 text-text sm:py-14">
        <Container className="max-w-4xl space-y-8">
          <header className="space-y-4">
            <nav aria-label="Breadcrumb" className="text-xs text-muted">
              <ol className="flex flex-wrap items-center gap-2">
                <li>
                  <Link href="/" className="transition-colors hover:text-accent-text">
                    Trang chủ
                  </Link>
                </li>
                <li aria-hidden="true">/</li>
                <li>
                  <Link href="/blog/" className="transition-colors hover:text-accent-text">
                    Bài viết
                  </Link>
                </li>
                <li aria-hidden="true">/</li>
                <li className="font-semibold text-text">{post.title}</li>
              </ol>
            </nav>

            {post.terms.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {post.terms.map((term) => (
                  <span
                    key={term.id}
                    className="inline-flex h-7 items-center rounded-chip border border-border bg-surface px-3 text-xs font-bold text-text"
                  >
                    {term.name}
                  </span>
                ))}
              </div>
            ) : null}

            <h1 className="text-3xl font-extrabold tracking-tight text-text sm:text-4xl">
              {post.title}
            </h1>

            {post.excerpt ? (
              <p className="text-base leading-relaxed text-muted sm:text-lg">{post.excerpt}</p>
            ) : null}

            {post.author || post.publishedLabel ? (
              <div className="flex flex-wrap items-center gap-4 border-y border-border py-4">
                {post.author ? (
                  <div className="flex items-center gap-3">
                    {post.author.avatar ? (
                      <Image
                        src={post.author.avatar.url}
                        alt={post.author.avatar.alt || post.author.name}
                        width={40}
                        height={40}
                        className="h-10 w-10 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-text text-xs font-extrabold text-bg"
                      >
                        {post.author.initials}
                      </span>
                    )}
                    <div>
                      <p className="text-sm font-bold text-text">{post.author.name}</p>
                      {post.author.roleTitle ? (
                        <p className="text-xs text-muted">{post.author.roleTitle}</p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {post.publishedLabel ? (
                  <time className="text-sm text-muted">Đăng ngày {post.publishedLabel}</time>
                ) : null}
              </div>
            ) : null}
          </header>

          <div className="overflow-hidden rounded-card border border-border bg-surface">
            {post.cover ? (
              <div className="relative aspect-[16/9] w-full">
                <Image
                  src={post.cover.url}
                  alt={post.cover.alt || post.title}
                  fill
                  loading="eager"
                  fetchPriority="high"
                  sizes="(max-width: 1024px) 100vw, 896px"
                  className="object-cover"
                />
              </div>
            ) : (
              <MediaPlaceholder alt={post.title} aspectClassName="aspect-[16/9] w-full" />
            )}
          </div>

          {post.body ? (
            <div
              data-testid="blog-detail-body"
              className="rounded-card border border-border bg-surface p-6 sm:p-8"
            >
              <RichText content={post.body} />
            </div>
          ) : null}

          {post.videos.length > 0 ? (
            <section data-testid="blog-videos-section" className="space-y-5">
              <h2 className="text-2xl font-extrabold tracking-tight text-text">Video minh họa</h2>
              <div className="grid grid-cols-1 gap-6">
                {post.videos.map((video) => (
                  <div
                    key={`${video.provider}-${video.videoId}`}
                    className="overflow-hidden rounded-card border border-border bg-surface"
                  >
                    <VideoFacade video={video} />
                    <div className="p-4">
                      <p className="font-bold text-text">{video.title}</p>
                      {video.caption ? (
                        <p className="mt-1 text-sm text-muted">{video.caption}</p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
            <Button variant="secondary" size="sm" href="/blog/">
              ← Quay lại danh sách bài viết
            </Button>
            <Button variant="primary" size="sm" href="/courses/">
              Khám phá khóa học
            </Button>
          </div>
        </Container>
      </article>
    </>
  )
}
