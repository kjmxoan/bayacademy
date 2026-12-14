import {
  DOMParser,
  type Element as XmlElement,
  MIME_TYPE,
  onWarningStopParsing,
} from '@xmldom/xmldom'

import { MAX_BRAND_LOGO_FILE_SIZE_BYTES } from '@/lib/branding'

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'
const MAX_SVG_DEPTH = 64
const MAX_SVG_NODES = 10_000

/**
 * Defense-in-depth HTTP response headers for served SVG files (Layer 2).
 * Applied at both Payload `Media.upload.modifyResponseHeaders` / Next.js and Caddy.
 */
export const SVG_RESPONSE_SECURITY_HEADERS = {
  'Content-Type': 'image/svg+xml',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  'Content-Disposition': 'inline',
} as const

export function applySvgSecurityHeaders(headers: Headers): Headers {
  const contentType = headers.get('content-type')?.toLowerCase() ?? ''
  if (contentType.startsWith('image/svg+xml')) {
    headers.set('Content-Type', SVG_RESPONSE_SECURITY_HEADERS['Content-Type'])
    headers.set('X-Content-Type-Options', SVG_RESPONSE_SECURITY_HEADERS['X-Content-Type-Options'])
    headers.set('Content-Security-Policy', SVG_RESPONSE_SECURITY_HEADERS['Content-Security-Policy'])
    headers.set('Content-Disposition', SVG_RESPONSE_SECURITY_HEADERS['Content-Disposition'])
  }
  return headers
}

const NODE_TYPE_ELEMENT = 1
const NODE_TYPE_TEXT = 3
const NODE_TYPE_CDATA_SECTION = 4
const NODE_TYPE_ENTITY_REFERENCE = 5
const NODE_TYPE_ENTITY = 6
const NODE_TYPE_PROCESSING_INSTRUCTION = 7
const NODE_TYPE_COMMENT = 8
const NODE_TYPE_DOCUMENT_TYPE = 10
const NODE_TYPE_NOTATION = 12

/**
 * Strict allowlist of basic vector drawing elements permitted inside brand SVG uploads.
 * Disallowed elements (`script`, `style`, `use`, `image`, `a`, `foreignObject`, `animate*`, `set`, etc.)
 * are rejected outright.
 */
export const ALLOWED_SVG_ELEMENTS: ReadonlySet<string> = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'defs',
  'linearGradient',
  'radialGradient',
  'stop',
  'clipPath',
  'mask',
  'title',
  'desc',
  'text',
  'tspan',
])

/**
 * Elements allowed to contain visible text nodes (all text is XML-escaped during re-serialization).
 */
const TEXT_CONTAINER_ELEMENTS: ReadonlySet<string> = new Set(['title', 'desc', 'text', 'tspan'])

/**
 * Strict allowlist of presentation and geometry attributes permitted on allowed SVG elements.
 * Unknown benign attributes (e.g. Figma/Illustrator metadata) are stripped during re-serialization;
 * active/dangerous attributes (`on*`, `style`, `href`, `xlink:href`, etc.) cause hard rejection.
 */
export const ALLOWED_SVG_ATTRIBUTES: ReadonlySet<string> = new Set([
  // Root & identification
  'xmlns',
  'id',
  'viewBox',
  'preserveAspectRatio',
  'width',
  'height',
  'x',
  'y',
  // Shapes & paths
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
  'pathLength',
  // Transforms
  'transform',
  'transform-origin',
  // Fill, stroke & presentation
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'opacity',
  'color',
  'display',
  'visibility',
  'paint-order',
  'shape-rendering',
  'vector-effect',
  // Gradients
  'gradientUnits',
  'gradientTransform',
  'spreadMethod',
  'fx',
  'fy',
  'fr',
  'offset',
  'stop-color',
  'stop-opacity',
  // Clipping & masking
  'clip-path',
  'clip-rule',
  'clipPathUnits',
  'mask',
  'maskUnits',
  'maskContentUnits',
  // Typography
  'dx',
  'dy',
  'rotate',
  'textLength',
  'lengthAdjust',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'font-stretch',
  'letter-spacing',
  'word-spacing',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'baseline-shift',
  'text-decoration',
  // Accessibility
  'role',
  'aria-label',
  'aria-hidden',
  'focusable',
])

const SAFE_ID_PATTERN = /^[A-Za-z_][A-Za-z0-9._-]*$/
const SAFE_INTERNAL_URL_CALL =
  /url\s*\(\s*(?:#[A-Za-z_][A-Za-z0-9._-]*|'#[A-Za-z_][A-Za-z0-9._-]*'|"#[A-Za-z_][A-Za-z0-9._-]*")\s*\)/gi
const ANY_URL_CALL = /url\s*\(/gi
function hasDisallowedControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f
    ) {
      return true
    }
  }
  return false
}

export type SvgSanitizeResult = { ok: true; svg: string } | { ok: false; reason: string }

interface CleanSvgElementNode {
  kind: 'element'
  tagName: string
  attributes: Array<{ name: string; value: string }>
  children: CleanSvgNode[]
}

interface CleanSvgTextNode {
  kind: 'text'
  text: string
}

type CleanSvgNode = CleanSvgElementNode | CleanSvgTextNode

function hasUtf16OrUtf32Bom(bytes: Uint8Array): boolean {
  if (bytes.byteLength >= 4) {
    // UTF-32 LE (FF FE 00 00) or UTF-32 BE (00 00 FE FF)
    if (
      (bytes[0] === 0xff && bytes[1] === 0xfe && bytes[2] === 0x00 && bytes[3] === 0x00) ||
      (bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0xfe && bytes[3] === 0xff)
    ) {
      return true
    }
  }
  if (bytes.byteLength >= 2) {
    // UTF-16 LE (FF FE) or UTF-16 BE (FE FF)
    if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
      return true
    }
  }
  return false
}

function decodeStrictUtf8Svg(
  raw: Buffer | Uint8Array | string,
): { ok: true; text: string } | { ok: false; reason: string } {
  if (typeof raw === 'string') {
    if (raw.length === 0) {
      return { ok: false, reason: 'Empty SVG content.' }
    }
    if (raw.charCodeAt(0) === 0xfffe || raw.includes('\u0000')) {
      return { ok: false, reason: 'SVG contains unsupported encoding marker or NUL bytes.' }
    }
    // Reject lone UTF-16 surrogates in JS strings
    for (let i = 0; i < raw.length; i += 1) {
      const code = raw.charCodeAt(i)
      if (code >= 0xd800 && code <= 0xdbff) {
        const next = i + 1 < raw.length ? raw.charCodeAt(i + 1) : 0
        if (next < 0xdc00 || next > 0xdfff) {
          return { ok: false, reason: 'SVG contains invalid UTF-8 surrogate sequence.' }
        }
        i += 1
      } else if (code >= 0xdc00 && code <= 0xdfff) {
        return { ok: false, reason: 'SVG contains invalid UTF-8 surrogate sequence.' }
      }
    }
    const encoded = Buffer.from(raw, 'utf8')
    if (encoded.byteLength === 0 || encoded.byteLength > MAX_BRAND_LOGO_FILE_SIZE_BYTES) {
      return { ok: false, reason: 'SVG size exceeds maximum allowed limit.' }
    }
    const withoutUtf8Bom = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
    return { ok: true, text: withoutUtf8Bom }
  }

  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw)
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BRAND_LOGO_FILE_SIZE_BYTES) {
    return { ok: false, reason: 'SVG size is empty or exceeds maximum allowed limit.' }
  }

  if (hasUtf16OrUtf32Bom(bytes)) {
    return { ok: false, reason: 'UTF-16/UTF-32 BOM is not permitted for SVG uploads.' }
  }

  for (let i = 0; i < bytes.byteLength; i += 1) {
    if (bytes[i] === 0x00) {
      return { ok: false, reason: 'NUL bytes are not permitted in UTF-8 SVG uploads.' }
    }
  }

  try {
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
    const text = decoder.decode(bytes)
    if (!text.trim()) {
      return { ok: false, reason: 'Empty SVG content.' }
    }
    return { ok: true, text }
  } catch {
    return { ok: false, reason: 'SVG file is not valid UTF-8.' }
  }
}

function hasForbiddenXmlPrologueConstructs(xmlText: string): string | null {
  const lower = xmlText.toLowerCase()
  if (lower.includes('<!doctype')) {
    return 'DOCTYPE declarations are forbidden in SVG uploads.'
  }
  if (lower.includes('<!entity')) {
    return 'ENTITY declarations are forbidden in SVG uploads.'
  }
  if (lower.includes('<?xml-stylesheet')) {
    return 'xml-stylesheet processing instructions are forbidden in SVG uploads.'
  }
  if (lower.includes('<![cdata[')) {
    return 'CDATA sections are forbidden in SVG uploads.'
  }
  return null
}

function isForbiddenAttributeName(rawName: string, localName: string): boolean {
  const lowerRaw = rawName.toLowerCase()
  const lowerLocal = localName.toLowerCase()

  if (lowerRaw.startsWith('on') || lowerLocal.startsWith('on')) {
    return true
  }
  if (lowerRaw === 'style' || lowerLocal === 'style') {
    return true
  }
  if (lowerRaw === 'href' || lowerLocal === 'href' || lowerRaw === 'xlink:href') {
    return true
  }
  if (
    lowerRaw === 'src' ||
    lowerLocal === 'src' ||
    lowerRaw === 'action' ||
    lowerLocal === 'action' ||
    lowerRaw === 'formaction' ||
    lowerLocal === 'formaction' ||
    lowerRaw === 'xml:base' ||
    lowerLocal === 'base'
  ) {
    return true
  }
  return false
}

function validateAttributeValueSafety(attrName: string, rawValue: string): string | null {
  if (hasDisallowedControlChar(rawValue)) {
    return `Attribute "${attrName}" contains disallowed control characters.`
  }

  // Collapse whitespace so obfuscated schemes like "java\tscript:" are caught after XML entity decoding.
  const compactLower = rawValue.replace(/\s+/g, '').toLowerCase()
  if (
    compactLower.includes('javascript:') ||
    compactLower.includes('vbscript:') ||
    compactLower.includes('data:') ||
    compactLower.includes('@import') ||
    compactLower.includes('expression(')
  ) {
    return `Attribute "${attrName}" contains a forbidden URI scheme or CSS construct.`
  }

  // Validate every `url(...)` reference points strictly to an internal `#id` fragment.
  const allUrlCalls = rawValue.match(ANY_URL_CALL)
  if (allUrlCalls && allUrlCalls.length > 0) {
    const safeUrlCalls = rawValue.match(SAFE_INTERNAL_URL_CALL)
    if (!safeUrlCalls || safeUrlCalls.length !== allUrlCalls.length) {
      return `Attribute "${attrName}" contains a url(...) reference that does not target an internal #id.`
    }
  } else if (compactLower.includes('url(')) {
    return `Attribute "${attrName}" contains an obfuscated url(...) reference.`
  }

  if (attrName === 'id' && !SAFE_ID_PATTERN.test(rawValue.trim())) {
    return `Attribute "id" contains invalid characters.`
  }

  return null
}

function escapeXmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeXmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function serializeCleanNode(node: CleanSvgNode): string {
  if (node.kind === 'text') {
    return escapeXmlText(node.text)
  }

  const attrPart =
    node.attributes.length > 0
      ? ` ${node.attributes.map((attr) => `${attr.name}="${escapeXmlAttribute(attr.value)}"`).join(' ')}`
      : ''

  if (node.children.length === 0) {
    return `<${node.tagName}${attrPart}/>`
  }

  const inner = node.children.map((child) => serializeCleanNode(child)).join('')
  return `<${node.tagName}${attrPart}>${inner}</${node.tagName}>`
}

/**
 * Parses, strictly allowlist-validates, and re-serializes an uploaded SVG using `@xmldom/xmldom`.
 * Rejects invalid UTF-8 / UTF-16 BOM, DOCTYPE/ENTITY/xml-stylesheet, any non-allowlisted tag,
 * any active attribute (`on*`, `style`, `href`, `xlink:href`), and any external `url(...)`.
 * Strips unknown benign metadata attributes by re-serializing exclusively from the filtered tree.
 */
export function sanitizeSvgContent(
  raw: Buffer | Uint8Array | string | null | undefined,
): SvgSanitizeResult {
  if (raw === null || raw === undefined) {
    return { ok: false, reason: 'Missing SVG content.' }
  }

  const decoded = decodeStrictUtf8Svg(raw)
  if (!decoded.ok) {
    return decoded
  }

  const xmlText = decoded.text.trim()
  const prologueError = hasForbiddenXmlPrologueConstructs(xmlText)
  if (prologueError) {
    return { ok: false, reason: prologueError }
  }

  let doc: ReturnType<DOMParser['parseFromString']>
  try {
    const parser = new DOMParser({
      onError: onWarningStopParsing,
    })
    doc = parser.parseFromString(xmlText, MIME_TYPE.XML_SVG_IMAGE)
  } catch {
    return { ok: false, reason: 'Malformed XML in SVG file.' }
  }

  if (doc.doctype !== null) {
    return { ok: false, reason: 'DOCTYPE declarations are forbidden in SVG uploads.' }
  }

  // Inspect top-level document children: only allow optional UTF-8 XML declaration PI, comments, whitespace, and a single <svg> root.
  let rootElement: XmlElement | null = null
  const topNodes = doc.childNodes
  for (let i = 0; i < topNodes.length; i += 1) {
    const child = topNodes.item(i)
    if (!child) continue
    const nodeType = child.nodeType

    if (
      nodeType === NODE_TYPE_DOCUMENT_TYPE ||
      nodeType === NODE_TYPE_ENTITY ||
      nodeType === NODE_TYPE_NOTATION
    ) {
      return { ok: false, reason: 'Forbidden XML declaration node in SVG document.' }
    }
    if (nodeType === NODE_TYPE_PROCESSING_INSTRUCTION) {
      const target = (child.nodeName ?? '').toLowerCase()
      if (target !== 'xml') {
        return { ok: false, reason: `Processing instruction "<?${child.nodeName}?>" is forbidden.` }
      }
      const piData = child.nodeValue ?? ''
      const encodingMatch = /encoding\s*=\s*["']([^"']+)["']/i.exec(piData)
      if (encodingMatch?.[1] && encodingMatch[1].trim().toLowerCase() !== 'utf-8') {
        return {
          ok: false,
          reason: `Unsupported XML encoding "${encodingMatch[1]}". Only UTF-8 is allowed.`,
        }
      }
      continue
    }
    if (nodeType === NODE_TYPE_COMMENT) {
      continue
    }
    if (nodeType === NODE_TYPE_TEXT) {
      if ((child.nodeValue ?? '').trim().length > 0) {
        return { ok: false, reason: 'Unexpected text outside root <svg> element.' }
      }
      continue
    }
    if (nodeType === NODE_TYPE_ELEMENT) {
      if (rootElement !== null) {
        return { ok: false, reason: 'SVG document must contain exactly one root element.' }
      }
      rootElement = child as unknown as XmlElement
      continue
    }
    return { ok: false, reason: 'Unsupported XML node type at SVG document root.' }
  }

  if (!rootElement) {
    return { ok: false, reason: 'SVG document is missing a root <svg> element.' }
  }

  let visitedNodes = 0

  function walkElement(
    el: XmlElement,
    depth: number,
    isRoot: boolean,
  ): { ok: true; node: CleanSvgElementNode } | { ok: false; reason: string } {
    if (depth > MAX_SVG_DEPTH) {
      return { ok: false, reason: 'SVG nesting depth exceeds safety limit.' }
    }
    visitedNodes += 1
    if (visitedNodes > MAX_SVG_NODES) {
      return { ok: false, reason: 'SVG node count exceeds safety limit.' }
    }

    if (el.prefix) {
      return { ok: false, reason: `Namespaced element "${el.tagName}" is not permitted.` }
    }

    const tagName = el.localName || el.tagName
    if (isRoot && tagName !== 'svg') {
      return { ok: false, reason: `Root element must be <svg>, got <${tagName}>.` }
    }
    if (!ALLOWED_SVG_ELEMENTS.has(tagName)) {
      return { ok: false, reason: `Element <${tagName}> is not allowed in SVG uploads.` }
    }

    const ns = el.namespaceURI
    if (ns && ns !== SVG_NAMESPACE) {
      return { ok: false, reason: `Element <${tagName}> uses disallowed namespace "${ns}".` }
    }

    const cleanAttributes: Array<{ name: string; value: string }> = []
    if (isRoot) {
      cleanAttributes.push({ name: 'xmlns', value: SVG_NAMESPACE })
    }

    const seenAttrNames = new Set<string>(isRoot ? ['xmlns'] : [])
    const attrs = el.attributes
    for (let i = 0; i < attrs.length; i += 1) {
      const attr = attrs.item(i)
      if (!attr) continue

      const rawName = attr.name
      const localName = attr.localName || rawName
      const value = attr.value ?? ''

      if (isForbiddenAttributeName(rawName, localName)) {
        return { ok: false, reason: `Attribute "${rawName}" is forbidden in SVG uploads.` }
      }

      // Root default xmlns must be SVG namespace (never XHTML/etc.).
      if (rawName === 'xmlns') {
        if (!isRoot || value.trim() !== SVG_NAMESPACE) {
          return { ok: false, reason: `Disallowed xmlns value "${value}" on <${tagName}>.` }
        }
        continue
      }

      // Drop secondary namespace bindings (e.g. unused xmlns:xlink / xmlns:inkscape) after checking values.
      if (rawName.toLowerCase().startsWith('xmlns:')) {
        const valueError = validateAttributeValueSafety(rawName, value)
        if (valueError) {
          return { ok: false, reason: valueError }
        }
        continue
      }

      // Inspect value safety on EVERY attribute (including unknown ones) to block entity-encoded attacks.
      const valueError = validateAttributeValueSafety(rawName, value)
      if (valueError) {
        return { ok: false, reason: valueError }
      }

      // Strip any non-allowlisted or prefixed benign attributes (e.g. data-name, class, inkscape:*).
      if (attr.prefix || !ALLOWED_SVG_ATTRIBUTES.has(rawName)) {
        continue
      }

      if (seenAttrNames.has(rawName)) {
        continue
      }
      seenAttrNames.add(rawName)
      cleanAttributes.push({ name: rawName, value: rawName === 'id' ? value.trim() : value })
    }

    const cleanChildren: CleanSvgNode[] = []
    const childNodes = el.childNodes
    for (let i = 0; i < childNodes.length; i += 1) {
      const child = childNodes.item(i)
      if (!child) continue
      const nodeType = child.nodeType

      if (nodeType === NODE_TYPE_ELEMENT) {
        const childResult = walkElement(child as unknown as XmlElement, depth + 1, false)
        if (!childResult.ok) {
          return childResult
        }
        cleanChildren.push(childResult.node)
        continue
      }

      if (nodeType === NODE_TYPE_TEXT) {
        const textValue = child.nodeValue ?? ''
        if (TEXT_CONTAINER_ELEMENTS.has(tagName)) {
          if (hasDisallowedControlChar(textValue)) {
            return {
              ok: false,
              reason: `Text inside <${tagName}> contains disallowed control characters.`,
            }
          }
          if (textValue.length > 0) {
            cleanChildren.push({ kind: 'text', text: textValue })
          }
        } else if (textValue.trim().length > 0) {
          return { ok: false, reason: `Unexpected text content inside <${tagName}>.` }
        }
        continue
      }

      if (nodeType === NODE_TYPE_COMMENT) {
        // Comments are stripped during re-serialization.
        continue
      }

      if (
        nodeType === NODE_TYPE_CDATA_SECTION ||
        nodeType === NODE_TYPE_ENTITY_REFERENCE ||
        nodeType === NODE_TYPE_ENTITY ||
        nodeType === NODE_TYPE_PROCESSING_INSTRUCTION ||
        nodeType === NODE_TYPE_DOCUMENT_TYPE ||
        nodeType === NODE_TYPE_NOTATION
      ) {
        return { ok: false, reason: `Disallowed XML node inside <${tagName}>.` }
      }

      return { ok: false, reason: `Unsupported XML node type inside <${tagName}>.` }
    }

    return {
      ok: true,
      node: {
        kind: 'element',
        tagName,
        attributes: cleanAttributes,
        children: cleanChildren,
      },
    }
  }

  const walked = walkElement(rootElement, 0, true)
  if (!walked.ok) {
    return walked
  }

  const serialized = serializeCleanNode(walked.node)
  if (Buffer.byteLength(serialized, 'utf8') > MAX_BRAND_LOGO_FILE_SIZE_BYTES) {
    return { ok: false, reason: 'Serialized SVG exceeds maximum allowed size.' }
  }

  return { ok: true, svg: serialized }
}

export function isSafeSvgContent(raw: Buffer | Uint8Array | string | null | undefined): boolean {
  return sanitizeSvgContent(raw).ok
}
