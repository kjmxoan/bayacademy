import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  output: 'standalone',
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

export default withPayload(nextConfig, { devBundleServerPackages: false })
