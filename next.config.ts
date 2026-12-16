import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const customDistDir = process.env.NEXT_DIST_DIR?.trim()

const nextConfig: NextConfig = {
  output: 'standalone',
  ...(customDistDir ? { distDir: customDistDir } : {}),
  // Align native ISR `stale-while-revalidate` window with BR-PLC-04 (5 minutes = 300s):
  // with route `export const revalidate = 60`, Next.js emits `s-maxage=60, stale-while-revalidate=300`.
  expireTime: 360,
  // Required by Next.js 16 for selective trailing-slash canonicalization in `src/proxy.ts`:
  // - Without this flag (`trailingSlash: false`), Next.js strips `/` before Proxy runs (creating a
  //   redirect loop with our 308 rule) and `<Link>` strips `/` from internal public hrefs.
  // - Enabling global `trailingSlash: true` would force 308 redirects on Payload `/admin` and `/api/*`.
  // Keeping `skipTrailingSlashRedirect: true` disables global automatic redirects so `src/proxy.ts`
  // enforces single-hop 308 trailing-slash canonicalization strictly on public pages only.
  skipTrailingSlashRedirect: true,
  // Render dynamic generateMetadata tags directly into <head> on initial HTML
  // instead of streaming them into <body> on mobile/non-bot browsers.
  htmlLimitedBots: /.*/,
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

const payloadConfig = withPayload(nextConfig, { devBundleServerPackages: false })

const finalConfig: NextConfig = {
  ...payloadConfig,
  headers: async () => {
    const existing = payloadConfig.headers ? await payloadConfig.headers() : []
    const scoped = existing.map((rule) => {
      if (
        rule.source === '/:path*' &&
        rule.headers.some((header) => header.key.toLowerCase() === 'critical-ch')
      ) {
        return {
          ...rule,
          // Scope Payload's dark-mode Critical-CH client-hint handshake to /admin only so public
          // pages never suffer Chromium's synthetic 307 request restart (~600ms mobile LCP penalty).
          source: '/admin/:path*',
        }
      }
      return rule
    })

    // Defense-in-depth headers:
    // - Restrict iframe embeds (`frame-src`) to self, YouTube/Vimeo video facades, and Google Maps.
    // - Explicit no-store on any /preview/* path.
    // - Strict sandbox CSP on any static or media SVG response served by Next.js.
    return [
      ...scoped,
      {
        source: '/((?!.*\\.[sS][vV][gG]$).*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value:
              "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com https://www.google.com;",
          },
        ],
      },
      {
        source: '/preview/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, private',
          },
        ],
      },
      {
        source: '/:path(.*\\.[sS][vV][gG])',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Content-Security-Policy',
            value: "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          },
          {
            key: 'Content-Disposition',
            value: 'inline',
          },
        ],
      },
    ]
  },
}

export default finalConfig
