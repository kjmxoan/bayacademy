import {
  buildAutoplayEmbedUrl,
  buildVideoEmbedUrl,
  formatVideoDuration,
  isVideoProvider,
  parseVideoUrl,
  type VideoProvider,
} from '@/lib/video'

export type PreferredMediaSize = 'thumbnail' | 'card' | 'hero'

export interface MediaAssetProps {
  url: string
  alt: string
  width: number
  height: number
}

export interface VideoFacadeData {
  provider: VideoProvider
  videoId: string
  embedUrl: string
  autoplayEmbedUrl: string
  title: string
  poster: MediaAssetProps | null
  durationSec: number | null
  durationLabel: string | null
  caption: string | null
  featured: boolean
}

function readDimension(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : fallback
}

/**
 * Extracts a safe, serializable image asset from a populated Payload `media` relation.
 */
export function extractMediaAsset(
  raw: unknown,
  preferredSize: PreferredMediaSize = 'card',
): MediaAssetProps | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const media = raw as Record<string, unknown>
  const alt = typeof media.alt === 'string' && media.alt.trim().length > 0 ? media.alt.trim() : ''

  const sizes =
    media.sizes && typeof media.sizes === 'object'
      ? (media.sizes as Record<string, Record<string, unknown> | null | undefined>)
      : null

  const candidateSizes: PreferredMediaSize[] =
    preferredSize === 'hero'
      ? ['hero', 'card']
      : preferredSize === 'thumbnail'
        ? ['thumbnail', 'card']
        : ['card', 'hero', 'thumbnail']

  for (const sizeKey of candidateSizes) {
    const sized = sizes?.[sizeKey]
    if (sized && typeof sized.url === 'string' && sized.url.trim().length > 0) {
      return {
        url: sized.url.trim(),
        alt,
        width: readDimension(sized.width, readDimension(media.width, 800)),
        height: readDimension(sized.height, readDimension(media.height, 600)),
      }
    }
  }

  if (typeof media.url === 'string' && media.url.trim().length > 0) {
    return {
      url: media.url.trim(),
      alt,
      width: readDimension(media.width, 800),
      height: readDimension(media.height, 600),
    }
  }

  return null
}

/**
 * Extracts validated YouTube/Vimeo video façade items ordered with `featured` videos first.
 */
export function extractVideoFacadeItems(
  rawVideos: unknown,
  fallbackPoster: MediaAssetProps | null = null,
  preferredPosterSize: PreferredMediaSize = 'card',
): VideoFacadeData[] {
  if (!Array.isArray(rawVideos)) {
    return []
  }

  const parsed: VideoFacadeData[] = []

  for (const item of rawVideos) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const row = item as Record<string, unknown>
    let provider: VideoProvider | null = isVideoProvider(row.provider) ? row.provider : null
    let videoId =
      typeof row.videoId === 'string' && row.videoId.trim().length > 0 ? row.videoId.trim() : null

    if ((!provider || !videoId) && typeof row.url === 'string') {
      const check = parseVideoUrl(row.url, provider ?? undefined)
      if (check.valid) {
        provider = check.provider
        videoId = check.videoId
      }
    }

    if (!provider || !videoId) {
      continue
    }

    const title =
      typeof row.title === 'string' && row.title.trim().length > 0
        ? row.title.trim()
        : 'Video BAY Academy'
    const poster = extractMediaAsset(row.poster, preferredPosterSize) ?? fallbackPoster
    const durationSec =
      typeof row.durationSec === 'number' && Number.isFinite(row.durationSec) && row.durationSec > 0
        ? Math.floor(row.durationSec)
        : null
    const caption =
      typeof row.caption === 'string' && row.caption.trim().length > 0 ? row.caption.trim() : null

    parsed.push({
      provider,
      videoId,
      embedUrl: buildVideoEmbedUrl(provider, videoId),
      autoplayEmbedUrl: buildAutoplayEmbedUrl(provider, videoId),
      title,
      poster,
      durationSec,
      durationLabel: formatVideoDuration(durationSec),
      caption,
      featured: row.featured === true,
    })
  }

  return parsed.sort((a, b) => Number(b.featured) - Number(a.featured))
}

export function extractPrimaryVideo(
  rawVideos: unknown,
  fallbackPoster: MediaAssetProps | null = null,
  preferredPosterSize: PreferredMediaSize = 'card',
): VideoFacadeData | null {
  return extractVideoFacadeItems(rawVideos, fallbackPoster, preferredPosterSize)[0] ?? null
}

/**
 * Extracts 2-letter uppercase initials from a Vietnamese full name (e.g. "Nguyễn Đức Minh" -> "NM").
 */
export function buildInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0)
  if (parts.length === 0) {
    return 'BA'
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase()
  }
  const first = parts[0]![0] ?? ''
  const last = parts[parts.length - 1]![0] ?? ''
  return `${first}${last}`.toUpperCase()
}
