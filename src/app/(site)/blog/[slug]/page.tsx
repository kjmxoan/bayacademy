import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import React from 'react'

import { DetailHero, type DetailHeroMetaItem, RelatedItemsSection } from '@/components/detail'
import { JsonLd } from '@/components/seo/JsonLd'
import {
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

  const metaItems: DetailHeroMetaItem[] = []
  if (post.author) {
    metaItems.push({
      label: 'Tác giả',
      value: post.author.roleTitle
        ? `${post.author.name} · ${post.author.roleTitle}`
        : post.author.name,
    })
  }
  if (post.publishedLabel) {
    metaItems.push({ label: 'Đăng ngày', value: post.publishedLabel })
  }

  const heroMedia = post.cover ? (
    <div className="relative aspect-[16/9] w-full">
      <Image
        src={post.cover.url}
        alt={post.cover.alt || post.title}
        fill
        loading="eager"
        fetchPriority="high"
        sizes="(max-width: 1024px) 100vw, 1000px"
        className="object-cover"
      />
    </div>
  ) : (
    <MediaPlaceholder alt={post.title} aspectClassName="aspect-[16/9] w-full" />
  )

  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />
      {data.videoJsonLdList.map((videoJsonLd, index) => (
        <JsonLd key={`blog-video-jsonld-${index}`} data={videoJsonLd} />
      ))}
      {post.isDraft ? <DraftPreviewBanner exitRedirectPath={`/blog/${post.slug}/`} /> : null}

      <DetailHero
        backHref="/blog/"
        backLabel="← Khám phá BAY"
        eyebrow="BAY ACADEMY / KIẾN THỨC"
        title={post.title}
        summary={post.excerpt}
        tags={post.terms.map((term) => ({ id: term.id, label: term.name }))}
        metaItems={metaItems}
        media={heroMedia}
        mediaLayout="stacked"
        containerSize="detail"
      />

      <article className="bg-bg py-12 text-text sm:py-16">
        <Container size="detail" className="space-y-10">
          {post.body ? (
            <div data-testid="blog-detail-body">
              <RichText content={post.body} />
            </div>
          ) : null}

          {post.videos.length > 0 ? (
            <section data-testid="blog-videos-section" className="bay-cv-auto-md space-y-5">
              <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                Video minh họa
              </h2>
              <div className="grid grid-cols-1 gap-6">
                {post.videos.map((video) => (
                  <div
                    key={`${video.provider}-${video.videoId}`}
                    className="bay-home-card overflow-hidden"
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
        </Container>
      </article>

      <RelatedItemsSection title="Bài liên quan" viewAllHref="/blog/" items={data.relatedItems} />
    </>
  )
}
