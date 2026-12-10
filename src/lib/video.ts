export const VIDEO_PROVIDERS = ['youtube', 'vimeo'] as const
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number]

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/
const VIMEO_ID_REGEX = /^\d{6,12}$/

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
])

const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'])

export type ParsedVideoResult =
  | {
      valid: true
      provider: VideoProvider
      videoId: string
      normalizedUrl: string
      embedUrl: string
    }
  | {
      valid: false
      message: string
    }

export function isVideoProvider(value: unknown): value is VideoProvider {
  return typeof value === 'string' && (VIDEO_PROVIDERS as readonly string[]).includes(value)
}

export function buildVideoEmbedUrl(provider: VideoProvider, videoId: string): string {
  if (provider === 'youtube') {
    return `https://www.youtube-nocookie.com/embed/${videoId}`
  }
  return `https://player.vimeo.com/video/${videoId}`
}

export function buildAutoplayEmbedUrl(provider: VideoProvider, videoId: string): string {
  const base = buildVideoEmbedUrl(provider, videoId)
  if (provider === 'youtube') {
    return `${base}?autoplay=1&rel=0`
  }
  return `${base}?autoplay=1`
}

export function formatVideoDuration(durationSec: number | null | undefined): string | null {
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0) {
    return null
  }
  const totalSeconds = Math.floor(durationSec)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const secStr = String(seconds).padStart(2, '0')
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${secStr}`
  }
  return `${minutes}:${secStr}`
}

export function buildVideoWatchUrl(provider: VideoProvider, videoId: string): string {
  if (provider === 'youtube') {
    return `https://www.youtube.com/watch?v=${videoId}`
  }
  return `https://vimeo.com/${videoId}`
}

export function buildYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
}

export function formatVideoIsoDuration(durationSec: number | null | undefined): string | null {
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0) {
    return null
  }
  const totalSeconds = Math.floor(durationSec)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const parts = ['PT']
  if (hours > 0) parts.push(`${hours}H`)
  if (minutes > 0) parts.push(`${minutes}M`)
  if (seconds > 0 || parts.length === 1) parts.push(`${seconds}S`)
  return parts.join('')
}

function buildNormalizedWatchUrl(provider: VideoProvider, videoId: string): string {
  return buildVideoWatchUrl(provider, videoId)
}

function extractYouTubeId(parsed: URL): string | undefined {
  const host = parsed.hostname.toLowerCase()
  const segments = parsed.pathname.split('/').filter(Boolean)

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const candidate = segments[0]
    return candidate && YOUTUBE_ID_REGEX.test(candidate) ? candidate : undefined
  }

  if (segments[0] === 'watch') {
    const candidate = parsed.searchParams.get('v')
    return candidate && YOUTUBE_ID_REGEX.test(candidate) ? candidate : undefined
  }

  if (
    segments.length >= 2 &&
    (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live')
  ) {
    const candidate = segments[1]
    return candidate && YOUTUBE_ID_REGEX.test(candidate) ? candidate : undefined
  }

  return undefined
}

function extractVimeoId(parsed: URL): string | undefined {
  const host = parsed.hostname.toLowerCase()
  const segments = parsed.pathname.split('/').filter(Boolean)

  if (host === 'player.vimeo.com') {
    if (segments[0] === 'video' && segments[1] && VIMEO_ID_REGEX.test(segments[1])) {
      return segments[1]
    }
    return undefined
  }

  if (segments.length === 1 && segments[0] && VIMEO_ID_REGEX.test(segments[0])) {
    return segments[0]
  }

  if (segments[0] === 'video' && segments[1] && VIMEO_ID_REGEX.test(segments[1])) {
    return segments[1]
  }

  if (segments[0] === 'channels' && segments[2] && VIMEO_ID_REGEX.test(segments[2])) {
    return segments[2]
  }

  if (
    segments[0] === 'groups' &&
    segments[2] === 'videos' &&
    segments[3] &&
    VIMEO_ID_REGEX.test(segments[3])
  ) {
    return segments[3]
  }

  return undefined
}

/**
 * BR-VID-01: Validates and normalizes a video URL strictly against YouTube and Vimeo.
 * Rejects unsupported hosts, non-HTTP(S) schemes, malformed IDs, and provider mismatches.
 */
export function parseVideoUrl(rawUrl: unknown, expectedProvider?: unknown): ParsedVideoResult {
  if (expectedProvider !== undefined && expectedProvider !== null && expectedProvider !== '') {
    if (!isVideoProvider(expectedProvider)) {
      return {
        valid: false,
        message: 'Chỉ hỗ trợ nền tảng video YouTube hoặc Vimeo (BR-VID-01).',
      }
    }
  }

  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return {
      valid: false,
      message: 'Vui lòng nhập đường dẫn video YouTube hoặc Vimeo hợp lệ.',
    }
  }

  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    return {
      valid: false,
      message: 'Đường dẫn video không đúng định dạng URL.',
    }
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      message: 'Đường dẫn video phải bắt đầu bằng https:// hoặc http://.',
    }
  }

  const host = parsed.hostname.toLowerCase()
  let detectedProvider: VideoProvider | undefined
  let videoId: string | undefined

  if (YOUTUBE_HOSTS.has(host)) {
    detectedProvider = 'youtube'
    videoId = extractYouTubeId(parsed)
  } else if (VIMEO_HOSTS.has(host)) {
    detectedProvider = 'vimeo'
    videoId = extractVimeoId(parsed)
  } else {
    return {
      valid: false,
      message: 'Chỉ chấp nhận đường dẫn video từ YouTube hoặc Vimeo (BR-VID-01).',
    }
  }

  if (!videoId) {
    return {
      valid: false,
      message:
        detectedProvider === 'youtube'
          ? 'Không trích xuất được mã video YouTube hợp lệ (11 ký tự).'
          : 'Không trích xuất được mã video Vimeo hợp lệ.',
    }
  }

  if (isVideoProvider(expectedProvider) && expectedProvider !== detectedProvider) {
    return {
      valid: false,
      message: `Đường dẫn thuộc ${detectedProvider} nhưng nền tảng đang chọn là ${expectedProvider}.`,
    }
  }

  return {
    valid: true,
    provider: detectedProvider,
    videoId,
    normalizedUrl: buildNormalizedWatchUrl(detectedProvider, videoId),
    embedUrl: buildVideoEmbedUrl(detectedProvider, videoId),
  }
}
