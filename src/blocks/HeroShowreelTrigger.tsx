'use client'

import React, { useEffect, useState } from 'react'

import { Button } from '@/components/ui/Button'
import { VideoFacade } from '@/components/ui/VideoFacade'
import type { VideoFacadeData } from '@/lib/media-asset'

export interface HeroShowreelTriggerProps {
  video: VideoFacadeData
  label?: string
}

/**
 * Secondary Hero CTA opening an accessible modal containing `VideoFacade`.
 * Kept in its own lightweight client module so pages with a static hero poster
 * do not hydrate `HeroShowreelBackground` or `HeroAviationFallback`.
 * Keeps ZERO <iframe> in the initial DOM (BR-VID-02 / AC-VID-03).
 */
export function HeroShowreelTrigger({ video, label = 'Xem showreel' }: HeroShowreelTriggerProps) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  return (
    <>
      <Button
        variant="secondary"
        size="md"
        onClick={() => setOpen(true)}
        ariaLabel={`${label}: ${video.title}`}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
        <span>{label}</span>
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={video.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-bg/90 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-4xl overflow-hidden rounded-card border border-border bg-surface p-4 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-4">
              <p className="text-base font-bold text-text">{video.title}</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng showreel"
                className="inline-flex h-11 w-11 items-center justify-center rounded-btn border border-border bg-bg text-text transition-colors hover:border-accent-text hover:text-accent-text"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <VideoFacade video={video} />
          </div>
        </div>
      ) : null}
    </>
  )
}
