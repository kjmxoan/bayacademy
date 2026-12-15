'use client'

import React, { useEffect, useState } from 'react'

import { Container } from '@/components/ui'

export interface CourseSectionTabItem {
  id: string
  label: string
}

export interface CourseSectionTabsProps {
  tabs: readonly CourseSectionTabItem[]
}

/**
 * UX-01 #2a: Sticky section navigation bar directly beneath the 72px sticky header.
 * - Highlights active section on scroll via IntersectionObserver.
 * - Smooth-scrolls to clicked section (respecting `prefers-reduced-motion`).
 * - Horizontally scrollable on mobile with >= 44px tap targets.
 * - Renders only tabs whose sections have content.
 */
export function CourseSectionTabs({ tabs }: CourseSectionTabsProps) {
  const [activeId, setActiveId] = useState<string>(tabs[0]?.id ?? '')

  useEffect(() => {
    if (
      tabs.length === 0 ||
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return
    }

    const elements = tabs
      .map((tab) => document.getElementById(tab.id))
      .filter((el): el is HTMLElement => el !== null)

    if (elements.length === 0) {
      return
    }

    const visibleMap = new Map<string, number>()

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            visibleMap.set(entry.target.id, entry.boundingClientRect.top)
          } else {
            visibleMap.delete(entry.target.id)
          }
        }

        if (visibleMap.size > 0) {
          let bestId = ''
          let bestDistance = Number.POSITIVE_INFINITY
          for (const [id, top] of visibleMap.entries()) {
            const dist = Math.abs(top - 140)
            if (dist < bestDistance) {
              bestDistance = dist
              bestId = id
            }
          }
          if (bestId) {
            setActiveId(bestId)
          }
        }
      },
      {
        rootMargin: '-128px 0px -55% 0px',
        threshold: [0, 0.25],
      },
    )

    for (const el of elements) {
      observer.observe(el)
    }

    return () => {
      observer.disconnect()
    }
  }, [tabs])

  if (tabs.length === 0) {
    return null
  }

  function handleTabClick(id: string) {
    setActiveId(id)
    const target = document.getElementById(id)
    if (!target) {
      return
    }
    const prefersReducedMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    })
  }

  return (
    <div
      data-testid="course-section-tabs"
      className="sticky top-[72px] z-20 border-b border-border bg-bg/95 backdrop-blur-sm"
    >
      <Container>
        <nav
          aria-label="Điều hướng nội dung khóa học"
          className="no-scrollbar -mx-4 flex items-center gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0"
        >
          {tabs.map((tab) => {
            const isActive = activeId === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`course-tab-${tab.id}`}
                aria-current={isActive ? 'location' : undefined}
                aria-label={`Đi tới mục ${tab.label}`}
                onClick={() => handleTabClick(tab.id)}
                className={`relative inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center whitespace-nowrap px-3.5 text-sm font-bold transition-colors ${
                  isActive ? 'text-accent-text' : 'text-muted hover:text-text'
                }`}
              >
                {tab.label}
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-accent-text"
                  />
                ) : null}
              </button>
            )
          })}
        </nav>
      </Container>
    </div>
  )
}
