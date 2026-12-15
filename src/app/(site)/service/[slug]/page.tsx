import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { JsonLd } from '@/components/seo/JsonLd'
import { Button, Container, DraftPreviewBanner, Price, RichText } from '@/components/ui'
import { loadServiceDetailData } from '@/lib/content-pages-data'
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
  const data = await loadServiceDetailData(slug, { draft: isDraftPreview, user })

  if (!data) {
    const siteSeo = await loadSiteSeoSettings()
    return buildPublicPageMetadata({
      pageTitle: 'Không tìm thấy dịch vụ',
      pathname: `/service/${slug}/`,
      siteSeo,
      noindex: true,
      nofollow: true,
    })
  }

  const isPreviewOrDraft = data.service.isDraft || isDraftPreview

  return buildPublicPageMetadata({
    pageTitle: data.service.title,
    metaTitle: data.seoMeta.metaTitle,
    metaDescription: data.seoMeta.metaDescription,
    summary: data.service.summary || data.seo.description,
    pathname: `/service/${data.service.slug}/`,
    siteSeo: data.siteSeo,
    ogType: 'website',
    metaImage: data.seoMeta.metaImage,
    noindex: isPreviewOrDraft,
    nofollow: isPreviewOrDraft,
  })
}

export default async function ServiceDetailPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const { isDraftPreview, user } = await resolveAuthorizedDraftContext()
  const data = await loadServiceDetailData(slug, { draft: isDraftPreview, user })

  if (!data) {
    notFound()
  }

  const { service } = data
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Dịch vụ' },
    { name: service.title, path: `/service/${service.slug}/` },
  ])
  const primaryHref = service.contact.zaloUrl || service.contact.hotlineHref || '/courses/'
  const isExternalPrimary = primaryHref.startsWith('http://') || primaryHref.startsWith('https://')
  const showSecondaryHotline = Boolean(service.contact.zaloUrl && service.contact.hotlineHref)

  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />
      {service.isDraft ? (
        <DraftPreviewBanner exitRedirectPath={`/service/${service.slug}/`} />
      ) : null}

      <section className="border-b border-border bg-bg py-10 text-text sm:py-14">
        <Container className="max-w-4xl space-y-5">
          <nav aria-label="Breadcrumb" className="text-xs text-muted">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link
                  href="/"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center transition-colors hover:text-accent-text sm:min-h-0 sm:min-w-0"
                >
                  Trang chủ
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li className="text-muted">Dịch vụ</li>
              <li aria-hidden="true">/</li>
              <li className="font-semibold text-text">{service.title}</li>
            </ol>
          </nav>

          {service.terms.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {service.terms.map((term) => (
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
            {service.title}
          </h1>

          {service.summary ? (
            <p className="text-base leading-relaxed text-muted sm:text-lg">{service.summary}</p>
          ) : null}

          {service.priceNote ? (
            <div className="inline-flex flex-col rounded-card border border-border bg-surface px-5 py-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Chi phí dự kiến
              </span>
              <Price
                value={service.priceNote}
                dataTestId="service-price-note"
                className="text-xl font-extrabold text-text sm:text-2xl"
              />
            </div>
          ) : null}

          <div data-testid="service-cta-actions" className="flex flex-wrap items-center gap-3 pt-1">
            <Button variant="primary" size="lg" href={primaryHref} external={isExternalPrimary}>
              {service.ctaLabel}
            </Button>
            {showSecondaryHotline && service.contact.hotlineHref ? (
              <Button variant="secondary" size="lg" href={service.contact.hotlineHref}>
                Gọi {service.contact.hotline}
              </Button>
            ) : null}
          </div>
        </Container>
      </section>

      <section className="bg-surface py-12 sm:py-16">
        <Container className="max-w-4xl space-y-8">
          {service.body ? (
            <article
              data-testid="service-detail-body"
              className="rounded-card border border-border bg-bg p-6 sm:p-8"
            >
              <RichText content={service.body} />
            </article>
          ) : null}

          <div>
            <Button variant="secondary" size="sm" href="/">
              ← Về trang chủ
            </Button>
          </div>
        </Container>
      </section>
    </>
  )
}
