import Image from 'next/image'
import React from 'react'

import { SectionHeader } from '@/components/ui'
import type { CourseTestimonialsSectionProps } from '@/lib/course-props'

export interface CourseTestimonialsSectionComponentProps {
  section: CourseTestimonialsSectionProps | null
}

/**
 * Slot-backed testimonials section (`course.testimonials`) for course detail pages.
 * Hides cleanly when the slot is disabled or has zero eligible published testimonials (BR-PLC-03).
 */
export function CourseTestimonialsSection({ section }: CourseTestimonialsSectionComponentProps) {
  if (!section || section.items.length === 0) {
    return null
  }

  return (
    <section data-slot-key={section.slotKey} className="space-y-6">
      <SectionHeader
        eyebrow="Cảm nhận học viên"
        title={section.title}
        subtitle={section.subtitle ?? undefined}
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {section.items.map((item) => (
          <article
            key={item.id}
            data-testid="course-testimonial-card"
            className="flex flex-col justify-between gap-4 rounded-card border border-border bg-surface p-6"
          >
            <div className="space-y-3">
              {item.rating !== null ? (
                <div
                  aria-label={`Đánh giá ${item.rating} trên 5 sao`}
                  className="flex items-center gap-0.5 text-sm font-bold text-warning"
                >
                  {'★'.repeat(item.rating)}
                  <span className="text-border">{'★'.repeat(5 - item.rating)}</span>
                </div>
              ) : null}

              <blockquote className="text-base leading-relaxed text-text">
                “{item.quote}”
              </blockquote>

              {item.photo ? (
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-btn border border-border bg-bg">
                  <Image
                    src={item.photo.url}
                    alt={item.photo.alt || `Ảnh học viên ${item.authorName}`}
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                    className="object-cover"
                  />
                </div>
              ) : null}
            </div>

            <div className="flex items-center gap-3 border-t border-border pt-4">
              {item.avatar ? (
                <Image
                  src={item.avatar.url}
                  alt={item.avatar.alt || item.authorName}
                  width={40}
                  height={40}
                  className="h-10 w-10 shrink-0 rounded-full object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-text text-xs font-extrabold text-bg"
                >
                  {item.authorInitials}
                </span>
              )}
              <p className="text-sm font-bold text-text">{item.authorName}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
