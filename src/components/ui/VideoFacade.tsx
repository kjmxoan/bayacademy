'use client'

import Image from 'next/image'
import React, { useState } from 'react'

import { MediaPlaceholder } from '@/components/ui/MediaPlaceholder'
import type { VideoFacadeData } from '@/lib/media-asset'

export interface VideoFacadeProps {
  video: VideoFacadeData
  badgeLabel?: string | null
  aspectClassName?: string
  compact?: boolean
  priority?: boolean
  className?: string
}

/**
 * BR-VID-02 / AC-VID-03: Click-to-play video façade.
 * Renders poster + accessible play button on initial load with ZERO <iframe> in DOM;
 * mounts privacy-enhanced youtube-nocookie / Vimeo iframe only after user interaction.
 */
export function VideoFacade({
  video,
  badgeLabel,
  aspectClassName = 'aspect-video',
  compact = false,
  priority = false,
  className = '',
}: VideoFacadeProps) {
  const [isPlaying, setIsPlaying] = useState(false)

  const posterAlt = video.poster?.alt || video.title
  const playCircleSize = compact ? 'h-11 w-11' : 'h-16 w-16'
  const playIconSize = compact ? 16 : 22

  return (
    <div
      data-testid="video-facade"
      data-video-provider={video.provider}
      data-video-state={isPlaying ? 'playing' : 'poster'}
      className={`relative w-full overflow-hidden bg-surface ${aspectClassName} ${className}`.trim()}
    >
      {isPlaying ? (
        <iframe
          src={video.autoplayEmbedUrl}
          title={video.title}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 h-full w-full border-0"
        />
      ) : (
        <>
          {video.poster ? (
            <Image
              src={video.poster.url}
              alt={posterAlt}
              fill
              loading={priority ? 'eager' : undefined}
              fetchPriority={priority ? 'high' : undefined}
              sizes={
                compact ? '(max-width: 1024px) 100vw, 33vw' : '(max-width: 1024px) 100vw, 66vw'
              }
              className="object-cover"
            />
          ) : (
            <div className="pointer-events-none absolute inset-0 z-0">
              <MediaPlaceholder alt={posterAlt} compact={compact} aspectClassName="h-full w-full" />
            </div>
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-bg/75 via-bg/20 to-transparent"
          />

          {badgeLabel ? (
            <span className="pointer-events-none absolute left-3 top-3 z-20 inline-flex h-7 items-center rounded-chip border border-border bg-bg/85 px-3 text-xs font-bold text-text backdrop-blur-sm">
              {badgeLabel}
            </span>
          ) : null}

          {video.durationLabel ? (
            <span className="pointer-events-none absolute bottom-3 right-3 z-20 inline-flex items-center rounded-md bg-bg/85 px-2 py-0.5 text-xs font-semibold text-text backdrop-blur-sm">
              {video.durationLabel}
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => setIsPlaying(true)}
            aria-label={`Phát video: ${video.title}`}
            className="group absolute inset-0 z-20 flex h-full w-full items-center justify-center focus-visible:outline-none"
          >
            <span
              className={`grid place-items-center rounded-full bg-accent text-accent-on shadow-lg transition-transform group-hover:scale-105 group-focus-visible:ring-2 group-focus-visible:ring-accent-text group-focus-visible:ring-offset-2 ${playCircleSize}`}
            >
              <svg
                width={playIconSize}
                height={playIconSize}
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
          </button>
        </>
      )}
    </div>
  )
}
