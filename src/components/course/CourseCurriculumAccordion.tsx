import React from 'react'

import { RichText } from '@/components/ui'
import { extractCurriculumModules } from '@/lib/course-detail-helpers'

export interface CourseCurriculumAccordionProps {
  content: unknown
}

/**
 * Keyboard-accessible collapsible course curriculum using native `<details>/<summary>` (UI-04).
 * Supports Enter & Space toggling without JS; first module opens by default for immediate scanning.
 */
export function CourseCurriculumAccordion({ content }: CourseCurriculumAccordionProps) {
  const modules = extractCurriculumModules(content)
  if (modules.length === 0) {
    return null
  }

  return (
    <div
      data-testid="course-curriculum-accordion"
      className="divide-y divide-border overflow-hidden rounded-[2px] border border-border bg-bg"
    >
      {modules.map((mod, index) => (
        <details
          key={mod.id}
          open={index === 0}
          data-testid="course-curriculum-item"
          className="group"
        >
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-surface [&::-webkit-details-marker]:hidden">
            <span className="flex items-baseline gap-3">
              <span className="bay-mono-tag shrink-0">{String(index + 1).padStart(2, '0')}</span>
              <span className="font-heading text-base font-bold text-text sm:text-lg">
                {mod.title}
              </span>
            </span>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              className="h-5 w-5 shrink-0 text-text transition-transform duration-200 group-open:rotate-180"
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

          <div className="border-t border-border bg-bg px-5 py-5 text-sm leading-relaxed text-text sm:px-6">
            <RichText content={mod.content} />
          </div>
        </details>
      ))}
    </div>
  )
}
