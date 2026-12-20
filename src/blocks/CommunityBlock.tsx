import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { Container, MediaPlaceholder, SectionHeader, VideoFacade } from '@/components/ui'
import type { CommunityBlockProps } from '@/lib/home-props'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'

export interface CommunityBlockComponentProps extends CommunityBlockProps {
  surfaceTone?: HomepageSurfaceTone
  deferOffscreen?: boolean
}

/**
 * E3-03 / UI-02 Community block: polymorphic grid supporting published `posts` and `testimonials`
 * in the BAY Return Home card language.
 */
export function CommunityBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  items,
  surfaceTone = 'dark',
  deferOffscreen = true,
}: CommunityBlockComponentProps) {
  if (items.length === 0) {
    return null
  }

  return (
    <section
      id="community"
      {...getHomepageSectionThemeProps(surfaceTone)}
      data-slot-key={slotKey}
      className={`${getHomepageSectionSurfaceClass(surfaceTone)}${deferOffscreen ? ' bay-cv-auto-lg' : ''} py-16 text-text sm:py-20`}
    >
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          action={{ label: 'Xem tất cả →', href: '/blog/' }}
          className="mb-8"
        />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const badgeText = item.typeLabel?.trim() || null

            if (item.kind === 'post') {
              return (
                <article
                  key={item.id}
                  data-testid="community-post-card"
                  className="bay-home-card flex flex-col overflow-hidden"
                >
                  <Link href={item.href} className="group flex h-full flex-col">
                    <div className="relative h-[184px] w-full overflow-hidden bg-surface">
                      {item.cover ? (
                        <Image
                          src={item.cover.url}
                          alt={item.cover.alt || item.title}
                          fill
                          sizes="(max-width: 768px) 100vw, 33vw"
                          className="object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <MediaPlaceholder alt={item.title} compact />
                      )}
                      {badgeText ? (
                        <span
                          data-testid="card-type-badge"
                          className="bay-card-type-badge absolute left-3 top-3 z-10 inline-flex h-7 items-center rounded-btn px-2.5"
                        >
                          {badgeText}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-1 flex-col gap-2.5 p-5">
                      <h3 className="line-clamp-2 font-heading text-lg font-bold leading-snug text-text transition-colors group-hover:text-accent-text">
                        {item.title}
                      </h3>

                      {item.excerpt ? (
                        <p className="line-clamp-3 text-sm text-muted">{item.excerpt}</p>
                      ) : null}

                      {item.authorName || item.publishedLabel ? (
                        <p className="mt-auto pt-2 font-mono text-xs text-muted">
                          {[item.authorName, item.publishedLabel].filter(Boolean).join(' · ')}
                        </p>
                      ) : null}
                    </div>
                  </Link>
                </article>
              )
            }

            return (
              <article
                key={item.id}
                data-testid="community-testimonial-card"
                className="bay-home-card flex flex-col overflow-hidden"
              >
                {item.video ? (
                  <VideoFacade video={item.video} badgeLabel={badgeText} compact />
                ) : null}

                <div className="flex flex-1 flex-col gap-3 p-5">
                  <div className="flex items-center justify-between gap-2">
                    {!item.video && badgeText ? (
                      <span
                        data-testid="card-type-badge"
                        className="bay-card-type-badge inline-flex h-7 items-center rounded-btn px-2.5"
                      >
                        {badgeText}
                      </span>
                    ) : null}

                    {item.rating ? (
                      <p
                        className="font-mono text-xs font-bold text-accent-text"
                        aria-label={`Đánh giá ${item.rating} trên 5 sao`}
                      >
                        {'★'.repeat(item.rating)}
                        {'☆'.repeat(5 - item.rating)}
                      </p>
                    ) : null}
                  </div>

                  <blockquote className="text-sm leading-relaxed text-text">
                    “{item.quote}”
                  </blockquote>

                  <div className="mt-auto flex items-center gap-3 pt-2">
                    {item.avatar ? (
                      <Image
                        src={item.avatar.url}
                        alt={item.avatar.alt || item.authorName}
                        width={36}
                        height={36}
                        className="h-9 w-9 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-text font-mono text-xs font-bold text-bg"
                      >
                        {item.authorInitials}
                      </span>
                    )}

                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-text">{item.authorName}</p>
                      {item.courseTitle ? (
                        item.courseHref ? (
                          <Link
                            href={item.courseHref}
                            className="inline-flex min-h-[44px] items-center truncate font-mono text-xs font-medium text-accent-text hover:underline sm:block sm:min-h-0"
                          >
                            {item.courseTitle}
                          </Link>
                        ) : (
                          <p className="truncate text-xs text-muted">{item.courseTitle}</p>
                        )
                      ) : null}
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </Container>
    </section>
  )
}
