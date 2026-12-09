import React from 'react'

import { serializeJsonLd } from '@/lib/jsonld'

export interface JsonLdProps {
  data: Record<string, unknown> | ReadonlyArray<Record<string, unknown>>
}

/**
 * Server Component emitting safely escaped JSON-LD (`<script type="application/ld+json">`).
 */
export function JsonLd({ data }: JsonLdProps) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  )
}
