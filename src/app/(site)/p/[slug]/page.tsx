import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import React from 'react'

import { Button, Container, DraftPreviewBanner, RichText } from '@/components/ui'
import { loadStaticPageData } from '@/lib/content-pages-data'
import { resolveAuthorizedDraftContext } from '@/lib/preview-server'

export const revalidate = 300

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  await connection()
  const { slug } = await props.params
  const { isDraftPreview, user } = await resolveAuthorizedDraftContext()
  const data = await loadStaticPageData(slug, { draft: isDraftPreview, user })

  if (!data) {
    return {
      title: 'Không tìm thấy trang | BAY Academy',
      robots: { index: false, follow: false },
    }
  }

  return {
    title: data.seo.title,
    description: data.seo.description || undefined,
    alternates: {
      canonical: data.seo.canonical,
    },
    ...(data.page.isDraft ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title: data.seo.title,
      description: data.seo.description || undefined,
      url: data.seo.canonical,
      type: 'website',
      locale: 'vi_VN',
      ...(data.seo.ogImageUrl
        ? {
            images: [
              {
                url: data.seo.ogImageUrl,
                alt: data.seo.ogImageAlt || data.page.title,
              },
            ],
          }
        : {}),
    },
  }
}

export default async function StaticContentPage(props: { params: Promise<{ slug: string }> }) {
  await connection()
  const { slug } = await props.params
  const { isDraftPreview, user } = await resolveAuthorizedDraftContext()
  const data = await loadStaticPageData(slug, { draft: isDraftPreview, user })

  if (!data) {
    notFound()
  }

  const { page } = data

  return (
    <>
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
