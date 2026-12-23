import {
  clampAngles,
  computeGridLineAlpha,
  computeVanishingPoint,
  FPV_CAMERA_HEIGHT,
  FPV_GRID_FAR_Z,
  FPV_GRID_RHYTHM_STEP,
  FPV_GRID_X_HALF_COUNT,
  FPV_GRID_X_SPACING,
  FPV_GRID_Z_SPACING,
  FPV_HORIZON_RATIO,
  FPV_MOUNTAIN_LAYERS,
  type FpvPose,
  type FpvViewport,
  generateMountainPoints,
  parseRgbChannels,
  projectGridPoint,
} from '@/lib/fpv-horizon'

const DEFAULT_ACCENT_RGB: readonly [number, number, number] = [255, 72, 0]
const DEFAULT_BG_RGB: readonly [number, number, number] = [0, 0, 0]
const RAY_FAR_Z = 180
const MOBILE_BREAKPOINT_PX = 700
const MOBILE_RAY_HALF_COUNT = 16

export interface HorizonGridReach {
  rayNearZ: number
  minRowZ: number
  rowSpacing: number
  rayHalfCount: number
  isPortrait: boolean
  lowPower: boolean
}

export interface BayWorldHorizonPalette {
  skyDeepAmber: string
  skyWarmAmber: string
  skyHorizonHot: string
  groundDeep: string
  groundWarmBand: string
  bgSolid: string
  bloomCore: string
  bloomMid: string
  bloomEdge: string
  zoneRightBloomCore: string
  zoneRightBloomMid: string
  horizonLineStr: string
  mountainStyles: ReadonlyArray<{ fill: string; rim: string }>
  innerGridTop: string
  innerGridMid: string
  innerGridBot: string
  zoneInnerGridTop: string
  zoneInnerGridMid: string
  zoneInnerGridBot: string
  outerGridTop: string
  outerGridMid: string
  outerGridBot: string
  rhythmGridTop: string
  rhythmGridMid: string
  rhythmGridBot: string
}

export interface DrawBayWorldHorizonParams {
  width: number
  height: number
  dpr: number
  headingDeg: number
  yawDeg?: number
  pitchDeg?: number
  rollDeg?: number
  forwardOffset?: number
  /** `'zone-hero'` lifts sky/horizon bloom & grid density on wide compact hero banners so flight arrival blends smoothly without darkening the scene. */
  sceneVariant?: 'flight' | 'zone-hero'
}

function rgba(rgb: readonly [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`
}

function mixRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ]
}

/**
 * Computes near-plane Z bounds and transverse spacing so the 3D orange ground grid always extends
 * cleanly past the bottom edge of any viewport — including tall portrait phones (390×844, 360×740)
 * and compact zone hero banners (1440×440, 390×340) even under ±5° bank roll.
 */
export function computeHorizonGridReach(viewport: FpvViewport): HorizonGridReach {
  const safeW = Math.max(1, viewport.width)
  const safeH = Math.max(1, viewport.height)
  const focal = Math.max(260, Math.min(safeW, safeH) * 0.92)
  const horizonY = safeH * FPV_HORIZON_RATIO
  // Project past 118% of height so ±5° roll overscan never reveals an empty black bottom wedge
  const bottomSpan = Math.max(120, safeH * 1.18 - horizonY)
  const requiredNearZ = (FPV_CAMERA_HEIGHT * focal) / bottomSpan

  const isPortrait = safeH > safeW
  const lowPower = safeW < MOBILE_BREAKPOINT_PX
  const isWideBanner = safeW / safeH > 2.2

  const rayNearZ = Math.max(0.32, Math.min(0.85, requiredNearZ * 0.72))
  const minRowZ = Math.max(0.38, Math.min(0.95, requiredNearZ * 0.85))
  const rowSpacing = isPortrait ? 1.15 : lowPower ? 1.45 : isWideBanner ? 1.35 : FPV_GRID_Z_SPACING
  const rayHalfCount = lowPower ? MOBILE_RAY_HALF_COUNT : FPV_GRID_X_HALF_COUNT

  return {
    rayNearZ,
    minRowZ,
    rowSpacing,
    rayHalfCount,
    isPortrait,
    lowPower,
  }
}

/**
 * Builds pre-computed RGBA palette strings derived strictly from CSS design tokens (`--accent-rgb`, `--bg-rgb`).
 * Shared between `BayWorldFlightOverlay` (NAV-03) and `BayWorldZoneHero` (NAV-04) so flight arrival
 * blends seamlessly into the destination Zone Hero with zero color/layout jump.
 */
export function buildBayWorldHorizonPalette(hostElement: Element): BayWorldHorizonPalette {
  const computed = window.getComputedStyle(hostElement)
  const accentRgb = parseRgbChannels(computed.getPropertyValue('--accent-rgb'), DEFAULT_ACCENT_RGB)
  const bgRgb = parseRgbChannels(computed.getPropertyValue('--bg-rgb'), DEFAULT_BG_RGB)

  const mountainUmber = mixRgb(accentRgb, [145, 76, 42], 0.52)
  const rimHighlight = mixRgb(accentRgb, [255, 138, 64], 0.42)
  const gridColor = mixRgb(accentRgb, [255, 96, 28], 0.3)
  const gridRhythmColor = mixRgb(accentRgb, [255, 162, 84], 0.48)

  const botStandardAlpha = Math.max(0.18, computeGridLineAlpha(0.92, 1, false))
  const botOuterAlpha = Math.max(0.11, computeGridLineAlpha(0.92, 0.62, false))
  const botRhythmAlpha = Math.max(0.28, computeGridLineAlpha(0.92, 1, true))

  return {
    skyDeepAmber: rgba(mixRgb(bgRgb, accentRgb, 0.14), 1),
    skyWarmAmber: rgba(mixRgb(bgRgb, accentRgb, 0.34), 1),
    skyHorizonHot: rgba(mixRgb(accentRgb, [255, 118, 36], 0.3), 1),
    groundDeep: rgba(mixRgb(bgRgb, accentRgb, 0.08), 1),
    groundWarmBand: rgba(mixRgb(accentRgb, [255, 108, 28], 0.28), 0.38),
    bgSolid: rgba(bgRgb, 1),
    bloomCore: rgba(mixRgb(accentRgb, [255, 110, 32], 0.32), 0.52),
    bloomMid: rgba(mixRgb(accentRgb, [199, 58, 8], 0.4), 0.24),
    bloomEdge: rgba(bgRgb, 0),
    zoneRightBloomCore: rgba(mixRgb(accentRgb, [255, 128, 44], 0.36), 0.64),
    zoneRightBloomMid: rgba(mixRgb(accentRgb, [224, 72, 14], 0.34), 0.32),
    horizonLineStr: rgba(mixRgb(accentRgb, [255, 124, 42], 0.34), 0.68),
    mountainStyles: FPV_MOUNTAIN_LAYERS.map((layer) => ({
      fill: rgba(mixRgb(bgRgb, mountainUmber, layer.shadeMix), layer.fillAlpha),
      rim: rgba(rimHighlight, layer.rimAlpha),
    })),
    innerGridTop: rgba(gridColor, computeGridLineAlpha(0.02, 1, false)),
    innerGridMid: rgba(gridColor, computeGridLineAlpha(0.45, 1, false)),
    innerGridBot: rgba(gridColor, botStandardAlpha),
    zoneInnerGridTop: rgba(
      gridRhythmColor,
      Math.min(0.92, computeGridLineAlpha(0.02, 1, false) * 1.38),
    ),
    zoneInnerGridMid: rgba(gridColor, Math.min(0.65, computeGridLineAlpha(0.45, 1, false) * 1.45)),
    zoneInnerGridBot: rgba(gridColor, Math.min(0.36, botStandardAlpha * 1.4)),
    outerGridTop: rgba(gridColor, computeGridLineAlpha(0.02, 0.62, false)),
    outerGridMid: rgba(gridColor, computeGridLineAlpha(0.45, 0.62, false)),
    outerGridBot: rgba(gridColor, botOuterAlpha),
    rhythmGridTop: rgba(gridRhythmColor, computeGridLineAlpha(0.02, 1, true)),
    rhythmGridMid: rgba(gridRhythmColor, computeGridLineAlpha(0.45, 1, true)),
    rhythmGridBot: rgba(gridRhythmColor, botRhythmAlpha),
  }
}

/**
 * Renders one cohesive BAY World FPV Horizon frame (sky, atmospheric horizon bloom, 3 parallax
 * mountain layers, luminous horizon rim, and full-bleed 3D orange perspective grid) using the
 * existing projection & mountain math in `src/lib/fpv-horizon.ts`.
 */
export function drawBayWorldHorizonFrame(
  ctx: CanvasRenderingContext2D,
  palette: BayWorldHorizonPalette,
  params: DrawBayWorldHorizonParams,
): void {
  const {
    width,
    height,
    dpr,
    headingDeg,
    yawDeg = 0,
    pitchDeg = 0,
    rollDeg = 0,
    forwardOffset = 0,
    sceneVariant = 'flight',
  } = params
  const isZoneHero = sceneVariant === 'zone-hero'

  const viewport: FpvViewport = { width, height }
  const reach = computeHorizonGridReach(viewport)
  const scenePose: FpvPose = clampAngles({
    yaw: yawDeg,
    pitch: pitchDeg,
    roll: 0,
  })

  const vp = computeVanishingPoint(scenePose, viewport)
  const rollRad = (rollDeg * Math.PI) / 180
  const horizonY = vp.y

  ctx.save()
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)

  if (rollRad !== 0) {
    ctx.translate(width * 0.5, horizonY)
    ctx.rotate(rollRad)
    ctx.translate(-width * 0.5, -horizonY)
  }

  const overscan = rollRad !== 0 ? Math.ceil(Math.max(width, height) * 0.24) : 16
  const skyTop = -overscan
  const skyBottom = height + overscan
  const totalSpan = skyBottom - skyTop
  const horizonStop = Math.max(0.15, Math.min(0.85, (horizonY - skyTop) / totalSpan))

  // 1. Sky + Horizon + Ground atmospheric gradient
  const skyGrad = ctx.createLinearGradient(0, skyTop, 0, skyBottom)
  if (isZoneHero) {
    // NAV-05 Fix 4a: richer sky + horizon band on compact 440px hero so arrival blends smoothly
    skyGrad.addColorStop(0, palette.skyDeepAmber)
    skyGrad.addColorStop(Math.max(0, horizonStop - 0.18), palette.skyWarmAmber)
    skyGrad.addColorStop(horizonStop, palette.skyHorizonHot)
    skyGrad.addColorStop(Math.min(1, horizonStop + 0.14), palette.groundDeep)
    skyGrad.addColorStop(Math.min(1, horizonStop + 0.42), palette.bgSolid)
    skyGrad.addColorStop(1, palette.bgSolid)
  } else {
    skyGrad.addColorStop(0, palette.bgSolid)
    skyGrad.addColorStop(Math.max(0, horizonStop - 0.22), palette.skyDeepAmber)
    skyGrad.addColorStop(Math.max(0, horizonStop - 0.08), palette.skyWarmAmber)
    skyGrad.addColorStop(horizonStop, palette.skyHorizonHot)
    skyGrad.addColorStop(Math.min(1, horizonStop + 0.06), palette.groundDeep)
    skyGrad.addColorStop(Math.min(1, horizonStop + 0.28), palette.bgSolid)
    skyGrad.addColorStop(1, palette.bgSolid)
  }
  ctx.fillStyle = skyGrad
  ctx.fillRect(-overscan, skyTop, width + overscan * 2, totalSpan)

  // Horizon atmospheric bloom centered at vanishing point
  const bloomRadius = Math.max(width, height) * 0.44
  const bloomGrad = ctx.createRadialGradient(vp.x, horizonY, 4, vp.x, horizonY, bloomRadius)
  bloomGrad.addColorStop(0, palette.bloomCore)
  bloomGrad.addColorStop(0.42, palette.bloomMid)
  bloomGrad.addColorStop(1, palette.bloomEdge)
  ctx.fillStyle = bloomGrad
  ctx.fillRect(-overscan, skyTop, width + overscan * 2, totalSpan)

  // NAV-05 Fix 4a: brighten right-half sky & horizon band (no-text zone) to match flight arrival
  if (isZoneHero) {
    const rightBloomX = width * 0.68
    const rightBloomR = Math.max(width, height) * 0.5
    const rightBloom = ctx.createRadialGradient(
      rightBloomX,
      horizonY,
      6,
      rightBloomX,
      horizonY,
      rightBloomR,
    )
    rightBloom.addColorStop(0, palette.zoneRightBloomCore)
    rightBloom.addColorStop(0.42, palette.zoneRightBloomMid)
    rightBloom.addColorStop(1, palette.bloomEdge)
    ctx.fillStyle = rightBloom
    ctx.fillRect(-overscan, skyTop, width + overscan * 2, totalSpan)
  }

  // 2. Three parallax mountain silhouette bands via `generateMountainPoints`
  const normalizedHeading = ((headingDeg % 360) + 360) % 360
  const headingPanPx = -(normalizedHeading / 360) * Math.max(480, width * 1.15)
  const parallaxShiftX = headingPanPx + (scenePose.yaw / 8) * Math.min(84, width * 0.065)
  const parallaxShiftY = (scenePose.pitch / 8) * Math.min(34, height * 0.045)
  const segmentCount = reach.lowPower ? 20 : 38
  const mountainFloorY = horizonY + 4

  for (let layerIdx = 0; layerIdx < FPV_MOUNTAIN_LAYERS.length; layerIdx += 1) {
    const style = palette.mountainStyles[layerIdx]!
    const pts = generateMountainPoints(
      width,
      horizonY,
      layerIdx,
      parallaxShiftX,
      parallaxShiftY,
      segmentCount,
    )
    if (pts.length < 2) {
      continue
    }

    ctx.beginPath()
    ctx.moveTo(pts[0]!.x, mountainFloorY)
    ctx.lineTo(pts[0]!.x, Math.min(mountainFloorY, pts[0]!.y))
    if (reach.lowPower) {
      for (let i = 1; i < pts.length; i += 1) {
        ctx.lineTo(pts[i]!.x, Math.min(mountainFloorY, pts[i]!.y))
      }
    } else {
      for (let i = 1; i < pts.length; i += 1) {
        const prev = pts[i - 1]!
        const curr = pts[i]!
        const prevY = Math.min(mountainFloorY, prev.y)
        const currY = Math.min(mountainFloorY, curr.y)
        ctx.quadraticCurveTo(prev.x, prevY, (prev.x + curr.x) * 0.5, (prevY + currY) * 0.5)
      }
    }
    const lastPt = pts[pts.length - 1]!
    ctx.lineTo(lastPt.x, Math.min(mountainFloorY, lastPt.y))
    ctx.lineTo(lastPt.x, mountainFloorY)
    ctx.closePath()
    ctx.fillStyle = style.fill
    ctx.fill()

    if (!reach.lowPower || layerIdx < 2) {
      ctx.beginPath()
      ctx.moveTo(pts[0]!.x, Math.min(mountainFloorY, pts[0]!.y))
      if (reach.lowPower) {
        for (let i = 1; i < pts.length; i += 1) {
          ctx.lineTo(pts[i]!.x, Math.min(mountainFloorY, pts[i]!.y))
        }
      } else {
        for (let i = 1; i < pts.length; i += 1) {
          const prev = pts[i - 1]!
          const curr = pts[i]!
          const prevY = Math.min(mountainFloorY, prev.y)
          const currY = Math.min(mountainFloorY, curr.y)
          ctx.quadraticCurveTo(prev.x, prevY, (prev.x + curr.x) * 0.5, (prevY + currY) * 0.5)
        }
      }
      ctx.strokeStyle = style.rim
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }

  // Luminous horizon rim stroke separating mountain foothills from the 3D ground grid
  ctx.beginPath()
  ctx.moveTo(-overscan, horizonY)
  ctx.lineTo(width + overscan, horizonY)
  ctx.strokeStyle = palette.horizonLineStr
  ctx.lineWidth = isZoneHero ? 1.5 : 1
  ctx.stroke()

  // Warm orange ground-horizon bounce beneath the horizon line on Zone Hero so ground grid matches flight arrival
  if (isZoneHero) {
    const floorGlowH = Math.max(80, (height - horizonY) * 0.55)
    const floorGlow = ctx.createLinearGradient(0, horizonY, 0, horizonY + floorGlowH)
    floorGlow.addColorStop(0, palette.groundWarmBand)
    floorGlow.addColorStop(1, palette.bloomEdge)
    ctx.fillStyle = floorGlow
    ctx.fillRect(-overscan, horizonY, width + overscan * 2, floorGlowH)
  }

  // 3. Full-bleed batched 1px 3D perspective orange grid (reaches past bottom edge on portrait & landscape)
  ctx.lineWidth = 1
  const gridGradBottom = Math.max(horizonY + 80, height + overscan * 0.5)

  const innerGrad = ctx.createLinearGradient(0, horizonY, 0, gridGradBottom)
  innerGrad.addColorStop(0, isZoneHero ? palette.zoneInnerGridTop : palette.innerGridTop)
  innerGrad.addColorStop(0.45, isZoneHero ? palette.zoneInnerGridMid : palette.innerGridMid)
  innerGrad.addColorStop(1, isZoneHero ? palette.zoneInnerGridBot : palette.innerGridBot)

  const rhythmGrad = ctx.createLinearGradient(0, horizonY, 0, gridGradBottom)
  rhythmGrad.addColorStop(0, palette.rhythmGridTop)
  rhythmGrad.addColorStop(0.45, palette.rhythmGridMid)
  rhythmGrad.addColorStop(1, palette.rhythmGridBot)

  const innerLimit = Math.min(14, reach.rayHalfCount)
  const baseRowIndex = Math.floor(forwardOffset / reach.rowSpacing)
  const zShift = forwardOffset - baseRowIndex * reach.rowSpacing
  const xDrift = (scenePose.yaw / 8) * 1.15

  ctx.beginPath()
  for (let gx = -innerLimit; gx <= innerLimit; gx += 1) {
    const worldX = gx * FPV_GRID_X_SPACING - xDrift
    const pNear = projectGridPoint(worldX, reach.rayNearZ, scenePose, viewport)
    const pFar = projectGridPoint(worldX, RAY_FAR_Z, scenePose, viewport)
    if (!pNear || !pFar) {
      continue
    }
    ctx.moveTo(pNear.x, pNear.y)
    ctx.lineTo(pFar.x, pFar.y)
  }
  ctx.strokeStyle = innerGrad
  ctx.stroke()

  if (reach.rayHalfCount > innerLimit) {
    const outerGrad = ctx.createLinearGradient(0, horizonY, 0, gridGradBottom)
    outerGrad.addColorStop(0, palette.outerGridTop)
    outerGrad.addColorStop(0.45, palette.outerGridMid)
    outerGrad.addColorStop(1, palette.outerGridBot)
    ctx.beginPath()
    for (let gx = -reach.rayHalfCount; gx <= reach.rayHalfCount; gx += 1) {
      if (Math.abs(gx) <= innerLimit) {
        continue
      }
      const worldX = gx * FPV_GRID_X_SPACING - xDrift
      const pNear = projectGridPoint(worldX, reach.rayNearZ, scenePose, viewport)
      const pFar = projectGridPoint(worldX, RAY_FAR_Z, scenePose, viewport)
      if (!pNear || !pFar) {
        continue
      }
      ctx.moveTo(pNear.x, pNear.y)
      ctx.lineTo(pFar.x, pFar.y)
    }
    ctx.strokeStyle = outerGrad
    ctx.stroke()
  }

  const maxSpanX = (reach.rayHalfCount + 2) * FPV_GRID_X_SPACING
  const totalRows = Math.ceil((FPV_GRID_FAR_Z - reach.minRowZ) / reach.rowSpacing)
  const standardSegments: Array<readonly [number, number, number, number]> = []
  const rhythmSegments: Array<readonly [number, number, number, number]> = []

  for (let k = totalRows; k >= -1; k -= 1) {
    const worldZ = reach.minRowZ + k * reach.rowSpacing - zShift
    if (worldZ < reach.rayNearZ) {
      continue
    }
    const leftPt = projectGridPoint(-maxSpanX - xDrift, worldZ, scenePose, viewport)
    const rightPt = projectGridPoint(maxSpanX - xDrift, worldZ, scenePose, viewport)
    if (!leftPt || !rightPt) {
      continue
    }
    const absoluteRowIndex = baseRowIndex + k
    const isRhythmLine =
      ((absoluteRowIndex % FPV_GRID_RHYTHM_STEP) + FPV_GRID_RHYTHM_STEP) % FPV_GRID_RHYTHM_STEP ===
      0
    const seg = [leftPt.x, leftPt.y, rightPt.x, rightPt.y] as const
    if (isRhythmLine) {
      rhythmSegments.push(seg)
    } else {
      standardSegments.push(seg)
    }
  }

  if (standardSegments.length > 0) {
    ctx.beginPath()
    for (let i = 0; i < standardSegments.length; i += 1) {
      const seg = standardSegments[i]!
      ctx.moveTo(seg[0], seg[1])
      ctx.lineTo(seg[2], seg[3])
    }
    ctx.strokeStyle = innerGrad
    ctx.stroke()
  }

  if (rhythmSegments.length > 0) {
    ctx.beginPath()
    for (let i = 0; i < rhythmSegments.length; i += 1) {
      const seg = rhythmSegments[i]!
      ctx.moveTo(seg[0], seg[1])
      ctx.lineTo(seg[2], seg[3])
    }
    ctx.strokeStyle = rhythmGrad
    ctx.stroke()
  }

  ctx.restore()
}
