import { notFound } from 'next/navigation'

/**
 * Catch-all route inside the `(site)` root layout group so unmatched public URLs
 * (in this multi-root-layout Payload + Next.js app) render `src/app/(site)/not-found.tsx`
 * with shared Header/Footer, HTTP 404, and `noindex` rather than Next.js's bare default 404.
 * Specific literal routes (`/admin`, `/api`, `/courses`, `/projects`, etc.) always take precedence.
 */
export default function CatchAllNotFoundPage(): never {
  notFound()
}
