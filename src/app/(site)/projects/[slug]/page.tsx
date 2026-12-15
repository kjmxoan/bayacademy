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

  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />
      {data.videoJsonLdList.map((videoJsonLd, index) => (
        <JsonLd key={`project-video-jsonld-${index}`} data={videoJsonLd} />
      ))}
      {data.isDraft ? <DraftPreviewBanner exitRedirectPath={`/projects/${project.slug}/`} /> : null}
      <section data-theme="dark" className="border-b border-border bg-bg py-12 text-text sm:py-16">
        <Container>
          <nav aria-label="Breadcrumb" className="mb-5 text-xs text-muted">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link
                  href="/"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center transition-colors hover:text-text sm:min-h-0 sm:min-w-0"
                >
                  Trang chủ
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link
                  href="/projects/"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center transition-colors hover:text-text sm:min-h-0 sm:min-w-0"
                >
                  Dự án thực tế
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li className="font-semibold text-text">{project.title}</li>
            </ol>
          </nav>

          {project.terms.length > 0 ? (
            <div className="mb-4 flex flex-wrap gap-2">
              {project.terms.map((term) => (
                <Link
                  key={term.id}
                  href={term.href}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center sm:min-h-0 sm:min-w-0"
                >
                  <span className="inline-flex h-7 items-center rounded-chip border border-border bg-surface px-3 text-xs font-bold text-text transition-colors hover:border-accent-text hover:text-accent-text">
                    {term.name}
                  </span>
                </Link>
              ))}
            </div>
          ) : null}

          <h1 className="max-w-4xl text-3xl font-extrabold tracking-tight text-text sm:text-4xl">
            {project.title}
          </h1>

          {project.summary ? (
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted sm:text-lg">
              {project.summary}
            </p>
          ) : null}

          {project.clientName || project.projectDateLabel ? (
            <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3 border-t border-border pt-5 text-sm">
              {project.clientName ? (
                <div>
                  <dt className="text-xs text-muted">Khách hàng / Đối tác</dt>
                  <dd className="font-bold text-text">{project.clientName}</dd>
                </div>
              ) : null}
              {project.projectDateLabel ? (
                <div>
                  <dt className="text-xs text-muted">Thời gian triển khai</dt>
                  <dd className="font-bold text-text">{project.projectDateLabel}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}

          <div className="mt-8 overflow-hidden rounded-card border border-border bg-surface">
            {project.primaryVideo ? (
              <VideoFacade video={project.primaryVideo} priority />
            ) : project.cover ? (
              <div className="relative aspect-video w-full">
                <Image
                  src={project.cover.url}
                  alt={project.cover.alt || project.title}
                  fill
                  loading="eager"
                  fetchPriority="high"
                  sizes="(max-width: 1200px) 100vw, 1200px"
                  className="object-cover"
                />
              </div>
            ) : (
              <MediaPlaceholder alt={project.title} aspectClassName="aspect-video w-full" />
            )}
          </div>
        </Container>
      </section>

      <section className="bg-bg py-12 sm:py-16">
        <Container className="space-y-12">
          {project.body ? (
            <div className="rounded-card border border-border bg-surface p-6 sm:p-8">
              <h2 className="mb-4 text-xl font-extrabold text-text">Chi tiết triển khai</h2>
              <RichText content={project.body} />
            </div>
          ) : null}

          {project.extraVideos.length > 0 ? (
            <div className="space-y-5">
              <h2 className="text-2xl font-extrabold text-text">
                Video hậu trường & sản phẩm khác
              </h2>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {project.extraVideos.map((video) => (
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
            </div>
          ) : null}

          {project.gallery.length > 0 ? (
            <div className="space-y-5">
              <h2 className="text-2xl font-extrabold text-text">Hình ảnh thực tế</h2>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {project.gallery.map((item, idx) => (
                  <figure
                    key={`${item.image.url}-${idx}`}
                    className="overflow-hidden rounded-card border border-border bg-surface"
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
                      <figcaption className="p-3 text-sm text-muted">{item.caption}</figcaption>
                    ) : null}
                  </figure>
                ))}
              </div>
            </div>
          ) : null}

          {project.crew.length > 0 ? (
            <div className="space-y-5">
              <h2 className="text-2xl font-extrabold text-text">Đội ngũ thực hiện</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {project.crew.map((member) => (
                  <div
                    key={member.id}
                    className="flex items-center gap-3 rounded-card border border-border bg-surface p-4"
                  >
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
                        className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-text text-sm font-extrabold text-bg"
                      >
                        {member.initials}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-bold text-text">{member.name}</p>
                      {member.roleTitle ? (
                        <p className="truncate text-sm text-muted">{member.roleTitle}</p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {project.relatedCourses.length > 0 ? (
            <div className="space-y-5">
              <h2 className="text-2xl font-extrabold text-text">Khóa học liên quan</h2>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {project.relatedCourses.map((course) => (
                  <article
                    key={course.id}
                    className="flex flex-col justify-between gap-4 rounded-card border border-border bg-surface p-5"
                  >
                    <div>
                      <h3 className="text-lg font-extrabold text-text">
                        <Link
                          href={course.href}
                          className="transition-colors hover:text-accent-text"
                        >
                          {course.title}
                        </Link>
                      </h3>
                      {course.summary ? (
                        <p className="mt-2 line-clamp-2 text-sm text-muted">{course.summary}</p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                      <Price value={course.priceLabel} className="text-sm font-bold text-text" />
                      <Button variant="primary" size="sm" href={course.href}>
                        Đăng ký
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ) : null}

          <div className="pt-2">
            <Button variant="secondary" size="sm" href="/projects/">
              ← Quay lại danh sách dự án
            </Button>
          </div>
        </Container>
      </section>
    </>
  )
}
