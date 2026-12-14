export const MAX_BACKGROUND_VIDEO_FILE_SIZE_BYTES = 15 * 1024 * 1024 // 15 MB
export const MAX_BACKGROUND_VIDEO_DURATION_SECONDS = 35
export const ALLOWED_BACKGROUND_VIDEO_MIME_TYPES = ['video/mp4'] as const
export const ALLOWED_MP4_H264_CODECS: ReadonlySet<string> = new Set(['avc1', 'avc3'])

/**
 * ISO BMFF major/compatible brands accepted for MP4 uploads.
 */
const MP4_BRAND_ALLOWLIST: ReadonlySet<string> = new Set([
  'isom',
  'iso2',
  'iso3',
  'iso4',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'avc1',
  'M4V ',
  'm4v ',
  'dash',
  'msdh',
  'msix',
  'qt  ',
])

const MAX_BOX_COUNT = 10_000
const MAX_BOX_DEPTH = 16

export interface ParsedMp4Metadata {
  durationSeconds: number
  exactDurationSeconds: number
  width: number | null
  height: number | null
  videoCodec: string | null
  hasVideoTrack: boolean
}

export type ParseMp4MetadataResult =
  | { ok: true; metadata: ParsedMp4Metadata }
  | {
      ok: false
      code: 'NOT_MP4' | 'CORRUPT_MP4' | 'MISSING_DURATION' | 'UNSUPPORTED_CODEC'
      message: string
    }

interface Mp4Box {
  type: string
  start: number
  payloadStart: number
  end: number
}

function readBoxHeader(buf: Buffer, offset: number, limit: number): Mp4Box | null {
  if (offset < 0 || offset + 8 > limit) {
    return null
  }
  const size32 = buf.readUInt32BE(offset)
  const type = buf.toString('latin1', offset + 4, offset + 8)

  let headerSize = 8
  let boxSize: number
  if (size32 === 0) {
    boxSize = limit - offset
  } else if (size32 === 1) {
    if (offset + 16 > limit) {
      return null
    }
    const size64 = buf.readBigUInt64BE(offset + 8)
    if (size64 > BigInt(Number.MAX_SAFE_INTEGER)) {
      return null
    }
    boxSize = Number(size64)
    headerSize = 16
  } else {
    boxSize = size32
  }

  if (boxSize < headerSize || offset + boxSize > limit) {
    return null
  }

  return {
    type,
    start: offset,
    payloadStart: offset + headerSize,
    end: offset + boxSize,
  }
}

function iterChildBoxes(buf: Buffer, start: number, end: number): Mp4Box[] | null {
  const boxes: Mp4Box[] = []
  let pos = start
  let count = 0

  while (pos < end) {
    count += 1
    if (count > MAX_BOX_COUNT) {
      return null
    }
    const box = readBoxHeader(buf, pos, end)
    if (!box) {
      return null
    }
    boxes.push(box)
    pos = box.end
  }

  return pos === end ? boxes : null
}

function isValidFtypBox(buf: Buffer, box: Mp4Box): boolean {
  const payloadLen = box.end - box.payloadStart
  if (payloadLen < 8 || (payloadLen - 8) % 4 !== 0) {
    return false
  }
  const majorBrand = buf.toString('latin1', box.payloadStart, box.payloadStart + 4)
  if (MP4_BRAND_ALLOWLIST.has(majorBrand)) {
    return true
  }
  for (let p = box.payloadStart + 8; p + 4 <= box.end; p += 4) {
    const compat = buf.toString('latin1', p, p + 4)
    if (MP4_BRAND_ALLOWLIST.has(compat)) {
      return true
    }
  }
  return false
}

function parseMvhdDurationSeconds(buf: Buffer, box: Mp4Box): number | null {
  const payloadStart = box.payloadStart
  const payloadLen = box.end - payloadStart
  if (payloadLen < 20) {
    return null
  }

  const version = buf.readUInt8(payloadStart)
  let timescale: number
  let duration: number

  if (version === 0) {
    if (payloadLen < 20) {
      return null
    }
    timescale = buf.readUInt32BE(payloadStart + 12)
    const rawDuration = buf.readUInt32BE(payloadStart + 16)
    if (rawDuration === 0 || rawDuration === 0xffffffff) {
      return null
    }
    duration = rawDuration
  } else if (version === 1) {
    if (payloadLen < 32) {
      return null
    }
    timescale = buf.readUInt32BE(payloadStart + 20)
    const rawDuration = buf.readBigUInt64BE(payloadStart + 24)
    if (rawDuration === 0n || rawDuration === 0xffffffffffffffffn) {
      return null
    }
    if (rawDuration > BigInt(Number.MAX_SAFE_INTEGER)) {
      return null
    }
    duration = Number(rawDuration)
  } else {
    return null
  }

  if (timescale === 0 || !Number.isFinite(duration) || duration <= 0) {
    return null
  }

  const seconds = duration / timescale
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return null
  }
  return seconds
}

function parseTkhdDimensions(buf: Buffer, box: Mp4Box): { width: number; height: number } | null {
  const payloadStart = box.payloadStart
  const payloadLen = box.end - payloadStart
  if (payloadLen < 84) {
    return null
  }

  const version = buf.readUInt8(payloadStart)
  let widthOffset: number
  let heightOffset: number
  if (version === 0) {
    if (payloadLen < 84) {
      return null
    }
    widthOffset = payloadStart + 76
    heightOffset = payloadStart + 80
  } else if (version === 1) {
    if (payloadLen < 96) {
      return null
    }
    widthOffset = payloadStart + 88
    heightOffset = payloadStart + 92
  } else {
    return null
  }

  const widthFixed = buf.readUInt32BE(widthOffset)
  const heightFixed = buf.readUInt32BE(heightOffset)
  const width = Math.round(widthFixed / 65536)
  const height = Math.round(heightFixed / 65536)

  if (width > 0 && height > 0) {
    return { width, height }
  }
  return null
}

function parseHdlrType(buf: Buffer, box: Mp4Box): string | null {
  const payloadLen = box.end - box.payloadStart
  if (payloadLen < 12) {
    return null
  }
  return buf.toString('latin1', box.payloadStart + 8, box.payloadStart + 12)
}

function parseVideoStsd(
  buf: Buffer,
  box: Mp4Box,
): { codec: string | null; width: number | null; height: number | null } {
  const payloadStart = box.payloadStart
  const payloadLen = box.end - payloadStart
  // FullBox (4B version+flags) + entry_count (4B)
  if (payloadLen < 16) {
    return { codec: null, width: null, height: null }
  }
  const entryCount = buf.readUInt32BE(payloadStart + 4)
  if (entryCount < 1) {
    return { codec: null, width: null, height: null }
  }

  const firstEntry = readBoxHeader(buf, payloadStart + 8, box.end)
  if (!firstEntry) {
    return { codec: null, width: null, height: null }
  }

  let width: number | null = null
  let height: number | null = null
  const entryPayloadLen = firstEntry.end - firstEntry.payloadStart
  // VisualSampleEntry: 6B reserved + 2B data_ref_idx + 16B predefined/reserved + 2B width + 2B height
  if (entryPayloadLen >= 28) {
    const w = buf.readUInt16BE(firstEntry.payloadStart + 24)
    const h = buf.readUInt16BE(firstEntry.payloadStart + 26)
    if (w > 0 && h > 0) {
      width = w
      height = h
    }
  }

  return { codec: firstEntry.type, width, height }
}

function findNestedBox(
  buf: Buffer,
  parent: Mp4Box,
  pathTypes: readonly string[],
  depth = 0,
): Mp4Box | null {
  if (depth > MAX_BOX_DEPTH || pathTypes.length === 0) {
    return null
  }
  const children = iterChildBoxes(buf, parent.payloadStart, parent.end)
  if (!children) {
    return null
  }
  const [target, ...rest] = pathTypes
  const found = children.find((child) => child.type === target)
  if (!found) {
    return null
  }
  if (rest.length === 0) {
    return found
  }
  return findNestedBox(buf, found, rest, depth + 1)
}

/**
 * Pure TypeScript ISO BMFF / MP4 parser (zero ffmpeg dependency).
 * Extracts duration from `moov -> mvhd`, plus dimensions and codec from video `trak` (`tkhd`/`stsd`).
 */
export function parseMp4Metadata(
  raw: Buffer | Uint8Array | null | undefined,
): ParseMp4MetadataResult {
  if (!raw || raw.byteLength < 24) {
    return {
      ok: false,
      code: 'NOT_MP4',
      message: 'Tệp không phải định dạng video MP4 hợp lệ (quá nhỏ hoặc bị cắt cụt).',
    }
  }

  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength)

  const topBoxes = iterChildBoxes(buf, 0, buf.byteLength)
  if (!topBoxes || topBoxes.length === 0) {
    return {
      ok: false,
      code: 'NOT_MP4',
      message: 'Tệp không phải video MP4 hợp lệ hoặc cấu trúc tệp bị hỏng.',
    }
  }

  const ftypBox = topBoxes.find((box) => box.type === 'ftyp')
  if (!ftypBox || !isValidFtypBox(buf, ftypBox)) {
    return {
      ok: false,
      code: 'NOT_MP4',
      message: 'Chỉ chấp nhận tệp video MP4 (H.264) hợp lệ (thiếu hoặc sai đầu tệp ftyp).',
    }
  }

  const moovBox = topBoxes.find((box) => box.type === 'moov')
  if (!moovBox) {
    return {
      ok: false,
      code: 'MISSING_DURATION',
      message:
        'Không đọc được thời lượng video (thiếu hộp moov). Vui lòng xuất lại MP4 H.264 bật "Web Optimized" (faststart).',
    }
  }

  const moovChildren = iterChildBoxes(buf, moovBox.payloadStart, moovBox.end)
  if (!moovChildren) {
    return {
      ok: false,
      code: 'CORRUPT_MP4',
      message: 'Cấu trúc hộp moov của video MP4 bị hỏng, không thể đọc thời lượng.',
    }
  }

  const mvhdBox = moovChildren.find((box) => box.type === 'mvhd')
  if (!mvhdBox) {
    return {
      ok: false,
      code: 'MISSING_DURATION',
      message: 'Không đọc được thời lượng video (thiếu hộp mvhd trong tệp MP4).',
    }
  }

  const durationSeconds = parseMvhdDurationSeconds(buf, mvhdBox)
  if (durationSeconds === null) {
    return {
      ok: false,
      code: 'MISSING_DURATION',
      message: 'Không đọc được thời lượng hợp lệ từ hộp mvhd của tệp MP4.',
    }
  }

  let width: number | null = null
  let height: number | null = null
  let videoCodec: string | null = null
  let hasVideoTrack = false
  const trakBoxes = moovChildren.filter((box) => box.type === 'trak')

  for (const trak of trakBoxes) {
    const trakChildren = iterChildBoxes(buf, trak.payloadStart, trak.end)
    if (!trakChildren) {
      continue
    }
    const hdlrBox = findNestedBox(buf, trak, ['mdia', 'hdlr'])
    const handlerType = hdlrBox ? parseHdlrType(buf, hdlrBox) : null
    const tkhdBox = trakChildren.find((child) => child.type === 'tkhd')
    const tkhdDims = tkhdBox ? parseTkhdDimensions(buf, tkhdBox) : null

    const isVideoTrack = handlerType === 'vide' || (handlerType === null && tkhdDims !== null)
    if (!isVideoTrack) {
      continue
    }

    hasVideoTrack = true
    const stsdBox = findNestedBox(buf, trak, ['mdia', 'minf', 'stbl', 'stsd'])
    const stsdInfo = stsdBox
      ? parseVideoStsd(buf, stsdBox)
      : { codec: null, width: null, height: null }

    if (stsdInfo.codec && videoCodec === null) {
      videoCodec = stsdInfo.codec
    }
    if (width === null || height === null) {
      if (tkhdDims) {
        width = tkhdDims.width
        height = tkhdDims.height
      } else if (stsdInfo.width && stsdInfo.height) {
        width = stsdInfo.width
        height = stsdInfo.height
      }
    }
  }

  if (trakBoxes.length > 0 && !hasVideoTrack) {
    return {
      ok: false,
      code: 'UNSUPPORTED_CODEC',
      message: 'Tệp MP4 không chứa luồng hình ảnh (video track).',
    }
  }

  if (videoCodec !== null && !ALLOWED_MP4_H264_CODECS.has(videoCodec)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_CODEC',
      message: `Video sử dụng mã hóa "${videoCodec}" chưa hỗ trợ. Vui lòng xuất MP4 chuẩn H.264 (avc1).`,
    }
  }

  return {
    ok: true,
    metadata: {
      durationSeconds: Math.round(durationSeconds * 100) / 100,
      exactDurationSeconds: durationSeconds,
      width,
      height,
      videoCodec,
      hasVideoTrack,
    },
  }
}

export type ValidateBackgroundVideoResult =
  { ok: true; metadata: ParsedMp4Metadata } | { ok: false; message: string }

/**
 * Full server-side validation for `background-videos` uploads:
 * MP4 (H.264), <= 15 MB, <= 35s duration parsed from `mvhd`.
 */
export function validateBackgroundVideoUpload(params: {
  mimeType: string
  sizeBytes: number
  data: Buffer | Uint8Array | null | undefined
}): ValidateBackgroundVideoResult {
  const mime = params.mimeType.trim().toLowerCase()
  if (!(ALLOWED_BACKGROUND_VIDEO_MIME_TYPES as readonly string[]).includes(mime)) {
    return {
      ok: false,
      message: 'Chỉ chấp nhận tệp video định dạng MP4 (video/mp4, chuẩn H.264).',
    }
  }

  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return {
      ok: false,
      message: 'Tệp video rỗng hoặc dung lượng không hợp lệ.',
    }
  }

  if (params.sizeBytes > MAX_BACKGROUND_VIDEO_FILE_SIZE_BYTES) {
    return {
      ok: false,
      message:
        'Dung lượng video nền tối đa là 15 MB. Vui lòng nén lại video theo hướng dẫn HandBrake.',
    }
  }

  const parsed = parseMp4Metadata(params.data)
  if (!parsed.ok) {
    return { ok: false, message: parsed.message }
  }

  if (parsed.metadata.exactDurationSeconds > MAX_BACKGROUND_VIDEO_DURATION_SECONDS) {
    return {
      ok: false,
      message: `Thời lượng video nền tối đa là ${MAX_BACKGROUND_VIDEO_DURATION_SECONDS} giây (tệp tải lên dài ${parsed.metadata.durationSeconds} giây).`,
    }
  }

  return { ok: true, metadata: parsed.metadata }
}
