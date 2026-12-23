'use client'

import React from 'react'

import { useBayWorld } from '@/components/layout/BayWorldContext'
import { Button } from '@/components/ui/Button'

export interface HeroMapTriggerProps {
  label?: string
}

/**
 * HOME-02: Secondary Hero CTA opening the full-screen BAY World map dialog.
 * Styled identically to the ghost/secondary "Xem showreel" trigger (white border,
 * transparent surface on dark Hero) and passes its button element to `openBayWorldMap`
 * so keyboard focus returns cleanly to this button when closing the map dialog.
 */
export function HeroMapTrigger({ label = 'Mở bản đồ BAY World' }: HeroMapTriggerProps) {
  const { isMapOpen, openBayWorldMap } = useBayWorld()

  return (
    <Button
      variant="secondary"
      size="md"
      onClick={(event) => openBayWorldMap(event.currentTarget)}
      ariaHasPopup="dialog"
      ariaExpanded={isMapOpen}
      ariaControls="bay-world-map-dialog"
      dataTestId="hero-map-cta"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
        <line x1="9" y1="3" x2="9" y2="18" />
        <line x1="15" y1="6" x2="15" y2="21" />
      </svg>
      <span>{label}</span>
    </Button>
  )
}
