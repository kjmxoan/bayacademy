import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { JsonLd } from '@/components/seo/JsonLd'
import { Button, Container, DraftPreviewBanner, RichText } from '@/components/ui'
import { loadStaticPageData } from '@/lib/content-pages-data'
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
  const data = await loadStaticPageData(slug, { draft: isDraftPreview, user })

  if (!data) {
    const siteSeo = await loadSiteSeoSettings()
    return buildPublicPageMetadata({
      pageTitle: 'Không tìm thấy trang',
      pathname: `/p/${slug}/`,
      siteSeo,
      noindex: true,
      nofollow: true,
    })
  }

  const isPreviewOrDraft = data.page.isDraft || isDraftPreview

  return buildPublicPageMetadata({
    pageTitle: data.page.title,
    metaTitle: data.seoMeta.metaTitle,
    metaDescription: data.seoMeta.metaDescription,
    summary: data.page.summary || data.seo.description,
    pathname: `/p/${data.page.slug}/`,
    siteSeo: data.siteSeo,
    ogType: 'website',
    metaImage: data.seoMeta.metaImage,
    noindex: isPreviewOrDraft,
    nofollow: isPreviewOrDraft,
  })
}

export default async function StaticContentPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const { isDraftPreview, user } = await resolveAuthorizedDraftContext()
  const data = await loadStaticPageData(slug, { draft: isDraftPreview, user })

  if (!data) {
    notFound()
  }

  const { page, contact } = data
  const hasContactInfo = Boolean(contact.hotline || contact.email || contact.address)
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: page.title, path: `/p/${page.slug}/` },
  ])

  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />
      {page.isDraft ? <DraftPreviewBanner exitRedirectPath={`/p/${page.slug}/`} /> : null}

      <section className="border-b border-border bg-bg py-10 text-text sm:py-14">
        <Container className="max-w-4xl">
          <nav aria-label="Breadcrumb" className="mb-4 text-xs text-muted">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link href="/" className="transition-colors hover:text-accent-text">
                  Trang chủ
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li className="font-semibold text-text">{page.title}</li>
            </ol>
          </nav>

          <h1 className="text-3xl font-extrabold tracking-tight text-text sm:text-4xl">
            {page.title}
          </h1>

          {page.summary ? (
            <p className="mt-4 text-base leading-relaxed text-muted sm:text-lg">{page.summary}</p>
          ) : null}

          {page.updatedAtLabel ? (
            <p className="mt-3 text-xs font-medium text-muted" data-testid="static-page-updated-at">
              Cập nhật lần cuối: {page.updatedAtLabel}
            </p>
          ) : null}
        </Container>
      </section>

      <section className="bg-surface py-12 sm:py-16">
        <Container className="max-w-4xl space-y-8">
          {page.body ? (
            <article
              data-testid="static-page-body"
              className="rounded-card border border-border bg-bg p-6 sm:p-8"
            >
              <RichText content={page.body} />
            </article>
          ) : null}

          {hasContactInfo ? (
            <aside
              data-testid="static-page-contact"
              className="rounded-card border border-border bg-bg p-6 sm:p-7"
            >
              <h2 className="text-lg font-extrabold tracking-tight text-text">
                Thông tin liên hệ hỗ trợ
              </h2>
              <ul className="mt-3 space-y-2 text-sm text-muted">
                {contact.hotline && contact.hotlineHref ? (
                  <li>
                    Hotline:{' '}
                    <a
                      href={contact.hotlineHref}
                      className="font-semibold text-accent-text underline-offset-2 hover:underline"
                    >
                      {contact.hotline}
                    </a>
                  </li>
                ) : null}
                {contact.email ? (
                  <li>
                    Email:{' '}
                    <a
                      href={`mailto:${contact.email}`}
                      className="font-semibold text-accent-text underline-offset-2 hover:underline"
                    >
                      {contact.email}
                    </a>
                  </li>
                ) : null}
                {contact.address ? <li>Địa chỉ: {contact.address}</li> : null}
              </ul>
            </aside>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <Button variant="secondary" size="sm" href="/">
              ← Về trang chủ
            </Button>
            <Button variant="primary" size="sm" href="/courses/">
              Xem chương trình đào tạo
            </Button>
          </div>
        </Container>
      </section>
    </>
  )
}
