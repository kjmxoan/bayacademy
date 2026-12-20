import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import React from 'react'

import { DetailHero, type DetailHeroMetaItem, RelatedItemsSection } from '@/components/detail'
import { JsonLd } from '@/components/seo/JsonLd'
import {
  Button,
  Container,
  DraftPreviewBanner,
  MediaPlaceholder,
  RichText,
  VideoFacade,
} from '@/components/ui'
import { buildBreadcrumbJsonLd } from '@/lib/jsonld'
import { resolveAuthorizedDraftContext } from '@/lib/preview-server'
import { buildPublicPageMetadata } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'
import { loadStudentStoryDetailData } from '@/lib/student-stories-data'

export const revalidate = 60

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  return []
}

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await props.params
  const { isDraftPreview, user } = await resolveAuthorizedDraftContext()
  const data = await loadStudentStoryDetailData(slug, { draft: isDraftPreview, user })

  if (!data) {
    const siteSeo = await loadSiteSeoSettings()
    return buildPublicPageMetadata({
      pageTitle: 'Không tìm thấy câu chuyện học viên',
      pathname: `/student-stories/${slug}/`,
      siteSeo,
      noindex: true,
      nofollow: true,
    })
  }

  const isPreviewOrDraft = data.story.isDraft || isDraftPreview

  return buildPublicPageMetadata({
    pageTitle: data.story.title,
    metaTitle: data.seoMeta.metaTitle,
    metaDescription: data.seoMeta.metaDescription,
    summary: data.story.summary || data.story.outcomeHeadline || undefined,
    pathname: `/student-stories/${data.story.slug}/`,
    siteSeo: data.siteSeo,
    ogType: 'article',
    metaImage: data.seoMeta.metaImage,
    coverImage: data.story.heroImage ?? data.story.avatar,
    noindex: isPreviewOrDraft,
    nofollow: isPreviewOrDraft,
  })
}

export default async function StudentStoryDetailPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const { isDraftPreview, user } = await resolveAuthorizedDraftContext()
  const data = await loadStudentStoryDetailData(slug, { draft: isDraftPreview, user })

  if (!data) {
    notFound()
  }

  const { story } = data
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Cộng đồng', path: '/community/?term=con-nguoi' },
    { name: story.title, path: `/student-stories/${story.slug}/` },
  ])

  const metaItems: DetailHeroMetaItem[] = [{ label: 'Học viên', value: story.studentName }]
  if (story.course) {
    metaItems.push({ label: 'Khóa học', value: story.course.title })
  }
  if (story.publishedLabel) {
    metaItems.push({ label: 'Đăng ngày', value: story.publishedLabel })
  }

  const heroMedia = story.primaryVideo ? (
    <VideoFacade video={story.primaryVideo} priority />
  ) : story.heroImage ? (
    <div className="relative aspect-[16/9] w-full">
      <Image
        src={story.heroImage.url}
        alt={story.heroImage.alt || story.title}
        fill
        loading="eager"
        fetchPriority="high"
        sizes="(max-width: 1024px) 100vw, 1000px"
        className="object-cover"
      />
    </div>
  ) : (
    <MediaPlaceholder alt={story.title} aspectClassName="aspect-[16/9] w-full" />
  )

  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />
      {data.videoJsonLdList.map((videoJsonLd, index) => (
        <JsonLd key={`story-video-jsonld-${index}`} data={videoJsonLd} />
      ))}
      {story.isDraft ? (
        <DraftPreviewBanner exitRedirectPath={`/student-stories/${story.slug}/`} />
      ) : null}

      <DetailHero
        backHref="/community/?term=con-nguoi"
        backLabel="← Khám phá BAY"
        eyebrow="BAY ACADEMY / CÂU CHUYỆN"
        title={story.title}
        summary={story.summary ?? story.outcomeHeadline}
        metaItems={metaItems}
        media={heroMedia}
        mediaLayout="stacked"
        containerSize="detail"
      />

      <article className="bg-bg py-12 text-text sm:py-16">
        <Container size="detail" className="space-y-10">
          {story.outcomeHeadline ? (
            <div className="bay-home-card p-6 sm:p-8">
              <p className="bay-mono-tag uppercase">Kết quả nổi bật</p>
              <p className="mt-2 font-heading text-xl font-bold leading-snug text-text sm:text-2xl">
                {story.outcomeHeadline}
              </p>
            </div>
          ) : null}

          {story.body ? (
            <div data-testid="student-story-body">
              <RichText content={story.body} />
            </div>
          ) : null}

          {story.extraVideos.length > 0 ? (
            <section
              data-testid="student-story-videos-section"
              className="bay-cv-auto-md space-y-5"
            >
              <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                Video sản phẩm & thực hành
              </h2>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {story.extraVideos.map((video) => (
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

          {story.gallery.length > 0 ? (
            <section className="bay-cv-auto-md space-y-5">
              <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                Hình ảnh thực tế
              </h2>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {story.gallery.map((item, idx) => (
                  <figure
                    key={`${item.image.url}-${idx}`}
                    className="bay-home-card overflow-hidden"
                  >
                    <div className="relative aspect-[4/3] w-full">
                      <Image
                        src={item.image.url}
                        alt={item.image.alt || item.caption || story.title}
                        fill
                        sizes="(max-width: 768px) 100vw, 33vw"
                        className="object-cover"
                      />
                    </div>
                    {item.caption ? (
                      <figcaption className="border-t border-border p-3 text-sm text-muted">
                        {item.caption}
                      </figcaption>
                    ) : null}
                  </figure>
                ))}
              </div>
            </section>
          ) : null}

          {story.course ? (
            <section className="bay-home-card bay-cv-auto-sm flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
              <div>
                <p className="bay-mono-tag uppercase">Khóa học đã tham gia</p>
                <p className="mt-1 font-heading text-xl font-bold text-text">
                  {story.course.title}
                </p>
              </div>
              <Button variant="primary" size="sm" href={story.course.href}>
                Xem khóa học
              </Button>
            </section>
          ) : null}
        </Container>
      </article>

      <RelatedItemsSection
        title="Bài liên quan"
        viewAllHref="/community/?term=con-nguoi"
        items={data.relatedItems}
      />
    </>
  )
}
