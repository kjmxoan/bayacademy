import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { DetailHero, type DetailHeroMetaItem, RelatedItemsSection } from '@/components/detail'
import { JsonLd } from '@/components/seo/JsonLd'
import {
  Button,
  Container,
  DraftPreviewBanner,
  MediaPlaceholder,
  Price,
  RichText,
  VideoFacade,
} from '@/components/ui'
import { buildBreadcrumbJsonLd } from '@/lib/jsonld'
import { resolveAuthorizedDraftContext } from '@/lib/preview-server'
import { loadProjectDetailData } from '@/lib/projects-data'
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
  const data = await loadProjectDetailData(slug, { draft: isDraftPreview, user })

  if (!data) {
    const siteSeo = await loadSiteSeoSettings()
    return buildPublicPageMetadata({
      pageTitle: 'Không tìm thấy dự án',
      pathname: `/projects/${slug}/`,
      siteSeo,
      noindex: true,
      nofollow: true,
    })
  }

  const isPreviewOrDraft = data.isDraft || isDraftPreview

  return buildPublicPageMetadata({
    pageTitle: data.project.title,
    metaTitle: data.seoMeta.metaTitle,
    metaDescription: data.seoMeta.metaDescription,
    summary: data.project.summary,
    pathname: `/projects/${data.project.slug}/`,
    siteSeo: data.siteSeo,
    ogType: 'article',
    metaImage: data.seoMeta.metaImage,
    coverImage: data.project.cover,
    noindex: isPreviewOrDraft,
    nofollow: isPreviewOrDraft,
  })
}

export default async function ProjectDetailPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const { isDraftPreview, user } = await resolveAuthorizedDraftContext()
  const data = await loadProjectDetailData(slug, { draft: isDraftPreview, user })

  if (!data) {
    notFound()
  }

  const { project } = data
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Dự án thực tế', path: '/projects/' },
    { name: project.title, path: `/projects/${project.slug}/` },
  ])

  const metaItems: DetailHeroMetaItem[] = []
  if (project.clientName) {
    metaItems.push({ label: 'Đối tác', value: project.clientName })
  }
  if (project.projectDateLabel) {
    metaItems.push({ label: 'Thời gian', value: project.projectDateLabel })
  }

  const heroMedia = project.primaryVideo ? (
    <VideoFacade video={project.primaryVideo} priority />
  ) : project.cover ? (
    <div className="relative aspect-video w-full">
      <Image
        src={project.cover.url}
        alt={project.cover.alt || project.title}
        fill
        loading="eager"
        fetchPriority="high"
        sizes="(max-width: 1024px) 100vw, 1000px"
        className="object-cover"
      />
    </div>
  ) : (
    <MediaPlaceholder alt={project.title} aspectClassName="aspect-video w-full" />
  )

  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />
      {data.videoJsonLdList.map((videoJsonLd, index) => (
        <JsonLd key={`project-video-jsonld-${index}`} data={videoJsonLd} />
      ))}
      {data.isDraft ? <DraftPreviewBanner exitRedirectPath={`/projects/${project.slug}/`} /> : null}

      <DetailHero
        backHref="/projects/"
        backLabel="← Khám phá BAY"
        eyebrow="BAY ACADEMY / DỰ ÁN"
        title={project.title}
        summary={project.summary}
        tags={project.terms.map((term) => ({
          id: term.id,
          label: term.name,
          href: term.href,
        }))}
        metaItems={metaItems}
        media={heroMedia}
        mediaLayout="stacked"
        containerSize="detail"
      />

      <article className="bg-bg py-12 text-text sm:py-16">
        <Container size="detail" className="space-y-12">
          {project.body ? (
            <section data-testid="project-detail-body" className="space-y-4">
              <p className="bay-mono-tag uppercase">Tổng quan triển khai</p>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                Chi tiết triển khai
              </h2>
              <RichText content={project.body} />
            </section>
          ) : null}

          {project.extraVideos.length > 0 ? (
            <section className="bay-cv-auto-md space-y-5">
              <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                Video hậu trường & sản phẩm khác
              </h2>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {project.extraVideos.map((video) => (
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

          {project.gallery.length > 0 ? (
            <section className="bay-cv-auto-md space-y-5">
              <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                Hình ảnh thực tế
              </h2>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {project.gallery.map((item, idx) => (
                  <figure
                    key={`${item.image.url}-${idx}`}
                    className="bay-home-card overflow-hidden"
                  >
                    <div className="relative aspect-[4/3] w-full">
                      <Image
                        src={item.image.url}
                        alt={item.image.alt || item.caption || project.title}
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

          {project.crew.length > 0 ? (
            <section className="bay-cv-auto-sm space-y-5">
              <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                Đội ngũ thực hiện
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {project.crew.map((member) => (
                  <div key={member.id} className="bay-home-card flex items-center gap-3 p-4">
                    {member.avatar ? (
                      <Image
                        src={member.avatar.url}
                        alt={member.avatar.alt || member.name}
                        width={48}
                        height={48}
                        className="h-12 w-12 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-text font-mono text-sm font-bold text-bg"
                      >
                        {member.initials}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-bold text-text">{member.name}</p>
                      {member.roleTitle ? (
                        <p className="truncate font-mono text-xs text-muted">{member.roleTitle}</p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {project.relatedCourses.length > 0 ? (
            <section className="bay-cv-auto-md space-y-5">
              <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                Khóa học liên quan
              </h2>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {project.relatedCourses.map((course) => (
                  <article
                    key={course.id}
                    className="bay-home-card flex flex-col justify-between gap-4 p-5"
                  >
                    <div>
                      <p className="bay-mono-tag uppercase">Khóa học</p>
                      <h3 className="mt-2 font-heading text-lg font-bold text-text">
                        <Link href={course.href} className="transition-colors hover:underline">
                          {course.title}
                        </Link>
                      </h3>
                      {course.summary ? (
                        <p className="mt-2 line-clamp-2 text-sm text-muted">{course.summary}</p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                      <Price
                        value={course.priceLabel}
                        className="font-mono text-sm font-bold text-text"
                      />
                      <Button variant="primary" size="sm" href={course.href}>
                        Đăng ký
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </Container>
      </article>

      <RelatedItemsSection
        title="Bài liên quan"
        viewAllHref="/projects/"
        items={data.relatedItems}
      />
    </>
  )
}
