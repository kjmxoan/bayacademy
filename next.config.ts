import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  output: 'standalone',
  // Preserve trailing slashes on canonical public URLs (/courses/, /courses/{slug}/, /projects/{slug}/...)
  // so sitemap, canonical, and 301 redirects share one URL format with zero 308 redirect chains,
  // while leaving Payload /api/* and /admin routes untouched.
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
