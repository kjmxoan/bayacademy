import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { DetailHero, type DetailHeroMetaItem } from '@/components/detail'
import { JsonLd } from '@/components/seo/JsonLd'
import { Button, Container, DraftPreviewBanner, RichText } from '@/components/ui'
import { loadStaticPageData } from '@/lib/content-pages-data'
import { buildBreadcrumbJsonLd } from '@/lib/jsonld'
import { extractLexicalTableOfContents } from '@/lib/policy-routes'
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
  const tocItems = extractLexicalTableOfContents(page.body)

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: page.title, path: `/p/${page.slug}/` },
  ])

  const metaItems: DetailHeroMetaItem[] = []
  if (page.updatedAtLabel) {
    metaItems.push({ label: 'Cập nhật lần cuối', value: page.updatedAtLabel })
  }

  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />
      {page.isDraft ? <DraftPreviewBanner exitRedirectPath={`/p/${page.slug}/`} /> : null}

      <DetailHero
        backHref="/"
        backLabel="← Khám phá BAY"
        eyebrow="BAY ACADEMY / THÔNG TIN"
        title={page.title}
        summary={page.summary}
        metaItems={metaItems}
        containerSize="detail"
      >
        {page.updatedAtLabel ? (
          <span className="sr-only" data-testid="static-page-updated-at">
            Cập nhật lần cuối: {page.updatedAtLabel}
          </span>
        ) : null}
      </DetailHero>

      <article className="bg-bg py-12 text-text sm:py-16">
        <Container size="detail" className="space-y-10">
          {tocItems.length >= 2 ? (
            <nav
              aria-label="Mục lục trang"
              data-testid="policy-toc"
              className="rounded-[2px] border border-border bg-surface p-5 sm:p-6"
            >
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-text">
                Mục lục
              </p>
              <ol className="mt-3 space-y-2 text-sm">
                {tocItems.map((item) => (
                  <li key={item.id} className={item.level === 3 ? 'pl-4' : undefined}>
                    <a
                      href={`#${item.id}`}
                      className="inline-flex min-h-[36px] items-center text-text underline-offset-2 transition-colors hover:underline sm:min-h-0"
                    >
                      {item.text}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}

          {page.body ? (
            <div data-testid="static-page-body">
              <RichText content={page.body} enableHeadingAnchors />
            </div>
          ) : null}

          {hasContactInfo ? (
            <aside
              data-testid="static-page-contact"
              className="rounded-[2px] border border-border bg-surface p-6 sm:p-7"
            >
              <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
                HỖ TRỢ TRỰC TIẾP
              </p>
              <h2 className="font-heading mt-1 text-xl font-bold tracking-tight text-text">
                Thông tin liên hệ hỗ trợ
              </h2>
              <ul className="mt-3 space-y-2 text-sm text-text">
                {contact.hotline && contact.hotlineHref ? (
                  <li>
                    <span className="text-muted">Hotline: </span>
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
                    <span className="text-muted">Email: </span>
                    <a
                      href={`mailto:${contact.email}`}
                      className="font-semibold text-accent-text underline-offset-2 hover:underline"
                    >
                      {contact.email}
                    </a>
                  </li>
                ) : null}
                {contact.address ? (
                  <li>
                    <span className="text-muted">Địa chỉ: </span>
                    <span>{contact.address}</span>
                  </li>
                ) : null}
              </ul>
              <div className="mt-4 pt-3 border-t border-border">
                <Link
                  href="/contact/"
                  className="font-mono text-xs font-semibold uppercase tracking-wider text-text underline underline-offset-4 hover:opacity-80"
                >
                  Gửi yêu cầu liên hệ / khiếu nại trực tuyến →
                </Link>
              </div>
            </aside>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
            <Button variant="secondary" size="sm" href="/">
              ← Về trang chủ
            </Button>
            <Button variant="primary" size="sm" href="/courses/">
              Xem chương trình đào tạo
            </Button>
          </div>
        </Container>
      </article>
    </>
  )
}
