import React from 'react'

import type { CourseFaqItemProps } from '@/lib/course-props'

export interface CourseFaqAccordionProps {
  items: readonly CourseFaqItemProps[]
}

/**
 * Accessible zero-JS FAQ accordion using native <details>/<summary> elements.
 */
export function CourseFaqAccordion({ items }: CourseFaqAccordionProps) {
  if (items.length === 0) {
    return null
  }

  return (
    <div
      data-testid="course-faq-accordion"
      className="divide-y divide-border overflow-hidden rounded-[2px] border border-border bg-bg"
    >
      {items.map((item) => (
        <details key={item.id} data-testid="course-faq-item" className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left font-heading text-base font-bold text-text transition-colors hover:bg-surface [&::-webkit-details-marker]:hidden">
            <span>{item.question}</span>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              className="h-5 w-5 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180"
            >
              <path
                d="M5 7.5L10 12.5L15 7.5"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </summary>
          <div className="border-t border-border bg-bg px-5 py-4 text-sm leading-relaxed text-muted sm:text-base">
            {item.answer}
          </div>
        </details>
      ))}
    </div>
  )
}
