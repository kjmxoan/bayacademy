import { z } from 'zod'

import { buildContentPath, normalizePublicInternalHref } from '@/domain/redirects'
import {
  BAY_WORLD_DISTANCE_MAX_M,
  BAY_WORLD_DISTANCE_MIN_M,
  BAY_WORLD_HEADING_MAX_DEG,
  BAY_WORLD_HEADING_MIN_DEG,
  BAY_WORLD_HOME_LABEL_DEFAULT,
  BAY_WORLD_MAP_LABEL_SIDES,
  BAY_WORLD_ZONE_CODE_MAX_LENGTH,
  type BayWorldMapLabelSide,
  normalizeMapLabelSide,
  normalizeZoneCode,
} from '@/lib/bay-world'

import {
  isSafeNavigationUrl,
  type NavContentTarget,
  type NavigationFeatureFlag,
  type NavigationFeatures,
  type NavigationLinkType,
  type NavPageTarget,
  type NavTermTarget,
  type RawFooterColumn,
  type RawNavigationData,
  type RawNavigationItem,
} from './resolve'

export const NAVIGATION_CONTENT_COLLECTIONS = [
  'courses',
  'projects',
  'posts',
  'services',
  'people',
  'student-stories',
] as const

export type NavigationContentCollection = (typeof NAVIGATION_CONTENT_COLLECTIONS)[number]

export const NAVIGATION_CONTENT_COLLECTION_LABELS: Record<NavigationContentCollection, string> = {
  courses: 'Khóa học',
  projects: 'Dự án',
  posts: 'Bài viết',
  services: 'Dịch vụ',
  people: 'Đội ngũ',
  'student-stories': 'Câu chuyện',
}

export const NAVIGATION_FEATURE_FLAG_LABELS: Record<NavigationFeatureFlag, string> = {
  store: 'BAY Store',
  accounts: 'Tài khoản học viên',
  onlinePayment: 'Thanh toán trực tuyến',
}

export interface NavTermOption {
  id: number | string
  name: string
  slug: string
  visible: boolean
  vocabularyId: number | string | null
  vocabularyKey: string | null
  vocabularyName: string | null
  vocabularyVisible: boolean
  appliesTo: string[]
  basePath: string
  parentName?: string | null
  publishedCourseCount: number | null
}

export interface NavContentOption {
  relationTo: NavigationContentCollection
  id: number | string
  title: string
  slug: string
  status: 'draft' | 'published'
}

export interface NavPageOption {
  id: number | string
  title: string
  slug: string
  status: 'draft' | 'published'
}

export interface NavTargetCatalog {
  terms: NavTermOption[]
  contents: NavContentOption[]
  pages: NavPageOption[]
}

export interface NavEditorContentTargetRef {
  relationTo: NavigationContentCollection
  id: number | string
}

export interface NavEditorBayWorldSettings {
  enabled: boolean
  homeLabel: string
}

export interface NavEditorItemNode {
  clientId: string
  id?: string
  label: string
  linkType: NavigationLinkType
  termTargetId: number | string | null
  contentTarget: NavEditorContentTargetRef | null
  pageTargetId: number | string | null
  url: string
  openInNewTab: boolean
  visible: boolean
  featureFlag: NavigationFeatureFlag | null
  zoneCode?: string | null
  distanceM?: number | null
  headingDeg?: number | null
  mapLabelSide?: BayWorldMapLabelSide | null
  children: NavEditorItemNode[]
}

export interface NavEditorFooterColumn {
  clientId: string
  id?: string
  title: string
  visible: boolean
  featureFlag: NavigationFeatureFlag | null
  items: NavEditorItemNode[]
}

export interface NavEditorTree {
  bayWorld?: NavEditorBayWorldSettings
  header: NavEditorItemNode[]
  footer: NavEditorFooterColumn[]
}

export type NavTargetSelection =
  | {
      linkType: 'term'
      termTargetId: number | string
      defaultLabel: string
    }
  | {
      linkType: 'content'
      relationTo: NavigationContentCollection
      id: number | string
      defaultLabel: string
    }
  | {
      linkType: 'page'
      pageTargetId: number | string
      defaultLabel: string
    }
  | {
      linkType: 'url'
      url: string
      defaultLabel?: string
    }

export type NavHealthIssueCode =
  | 'missing_target'
  | 'deleted_target'
  | 'draft_target'
  | 'hidden_term'
  | 'empty_course_term'
  | 'invalid_url'

export interface NavItemHealthIssue {
  code: NavHealthIssueCode
  severity: 'warning'
  message: string
}

export interface NavItemStatusInfo {
  kind: 'visible' | 'hidden' | 'feature-disabled'
  label: string
}

export interface NavPayloadMenuItem {
  id?: string
  label: string
  linkType: NavigationLinkType
  termTarget: number | string | null
  contentTarget: { relationTo: NavigationContentCollection; value: number | string } | null
  pageTarget: number | string | null
  url: string | null
  openInNewTab: boolean
  visible: boolean
  featureFlag: NavigationFeatureFlag | null
  zoneCode?: string | null
  distanceM?: number | null
  headingDeg?: number | null
  mapLabelSide?: BayWorldMapLabelSide | null
  children?: NavPayloadMenuItem[]
}

export interface NavPayloadFooterColumn {
  id?: string
  title: string
  visible: boolean
  featureFlag: NavigationFeatureFlag | null
  items: NavPayloadMenuItem[]
}

export interface NavGlobalUpdatePayload {
  bayWorld?: NavEditorBayWorldSettings
  header: NavPayloadMenuItem[]
  footer: NavPayloadFooterColumn[]
}

export type NavHeaderDropPlacement =
  { type: 'before' | 'after' | 'inside'; targetClientId: string } | { type: 'root-end' }

export function isNavigationContentCollection(
  value: unknown,
): value is NavigationContentCollection {
  return (
    typeof value === 'string' &&
    (NAVIGATION_CONTENT_COLLECTIONS as readonly string[]).includes(value)
  )
}

function isFeatureFlag(value: unknown): value is NavigationFeatureFlag {
  return value === 'store' || value === 'accounts' || value === 'onlinePayment'
}

function isLinkType(value: unknown): value is NavigationLinkType {
  return value === 'term' || value === 'content' || value === 'page' || value === 'url'
}

function extractId(raw: unknown): number | string | null {
  if (typeof raw === 'number' || typeof raw === 'string') {
    return raw
  }
  if (raw && typeof raw === 'object' && 'id' in raw) {
    const id = (raw as { id?: unknown }).id
    if (typeof id === 'number' || typeof id === 'string') {
      return id
    }
  }
  return null
}

function extractContentTargetRef(raw: unknown): NavEditorContentTargetRef | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const poly = raw as { relationTo?: unknown; value?: unknown }
  if (!isNavigationContentCollection(poly.relationTo)) {
    return null
  }
  const id = extractId(poly.value)
  if (id === null) {
    return null
  }
  return {
    relationTo: poly.relationTo,
    id,
  }
}

function normalizeIdKey(id: number | string | null | undefined): string {
  if (id === null || id === undefined) {
    return ''
  }
  return String(id)
}

function mapRawGlobalItemToNode(
  raw: unknown,
  fallbackClientId: string,
  allowChildren: boolean,
): NavEditorItemNode | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const item = raw as Record<string, unknown>
  const id = typeof item.id === 'string' && item.id.trim().length > 0 ? item.id : undefined
  const clientId = id ?? fallbackClientId
  const linkType: NavigationLinkType = isLinkType(item.linkType) ? item.linkType : 'url'
  const children =
    allowChildren && Array.isArray(item.children)
      ? item.children
          .map((child, idx) => mapRawGlobalItemToNode(child, `${clientId}-child-${idx}`, false))
          .filter((node): node is NavEditorItemNode => node !== null)
      : []

  const hasZoneFields =
    allowChildren &&
    ('zoneCode' in item || 'distanceM' in item || 'headingDeg' in item || 'mapLabelSide' in item)

  const node: NavEditorItemNode = {
    clientId,
    ...(id ? { id } : {}),
    label: typeof item.label === 'string' ? item.label : '',
    linkType,
    termTargetId: extractId(item.termTarget),
    contentTarget: extractContentTargetRef(item.contentTarget),
    pageTargetId: extractId(item.pageTarget),
    url: typeof item.url === 'string' ? item.url : '',
    openInNewTab: item.openInNewTab === true,
    visible: item.visible !== false,
    featureFlag: isFeatureFlag(item.featureFlag) ? item.featureFlag : null,
    children,
  }

  if (hasZoneFields) {
    node.zoneCode = normalizeZoneCode(item.zoneCode)
    node.distanceM =
      typeof item.distanceM === 'number' && Number.isFinite(item.distanceM) ? item.distanceM : null
    node.headingDeg =
      typeof item.headingDeg === 'number' && Number.isFinite(item.headingDeg)
        ? item.headingDeg
        : null
    node.mapLabelSide = normalizeMapLabelSide(item.mapLabelSide)
  }

  return node
}

/**
 * Converts a Payload `navigation` global document (depth 0, 1, or 2) into an editable tree
 * while preserving every existing field and array row ID 1-1.
 */
export function navigationGlobalToEditorTree(globalDoc: unknown): NavEditorTree {
  if (!globalDoc || typeof globalDoc !== 'object') {
    return { header: [], footer: [] }
  }
  const doc = globalDoc as {
    bayWorld?: unknown
    header?: unknown
    footer?: unknown
  }

  let bayWorld: NavEditorBayWorldSettings | undefined
  if ('bayWorld' in doc && doc.bayWorld && typeof doc.bayWorld === 'object') {
    const rawBw = doc.bayWorld as { enabled?: unknown; homeLabel?: unknown }
    const homeLabel =
      typeof rawBw.homeLabel === 'string' && rawBw.homeLabel.trim().length > 0
        ? rawBw.homeLabel.trim()
        : BAY_WORLD_HOME_LABEL_DEFAULT
    bayWorld = {
      enabled: rawBw.enabled === true,
      homeLabel,
    }
  }

  const header = Array.isArray(doc.header)
    ? doc.header
        .map((item, idx) => mapRawGlobalItemToNode(item, `header-${idx}`, true))
        .filter((node): node is NavEditorItemNode => node !== null)
    : []

  const footer: NavEditorFooterColumn[] = Array.isArray(doc.footer)
    ? doc.footer
        .map((rawCol, colIdx): NavEditorFooterColumn | null => {
          if (!rawCol || typeof rawCol !== 'object') {
            return null
          }
          const col = rawCol as Record<string, unknown>
          const id = typeof col.id === 'string' && col.id.trim().length > 0 ? col.id : undefined
          const clientId = id ?? `footer-col-${colIdx}`
          const items = Array.isArray(col.items)
            ? col.items
                .map((item, itemIdx) =>
                  mapRawGlobalItemToNode(item, `${clientId}-item-${itemIdx}`, false),
                )
                .filter((node): node is NavEditorItemNode => node !== null)
            : []

          return {
            clientId,
            ...(id ? { id } : {}),
            title: typeof col.title === 'string' ? col.title : '',
            visible: col.visible !== false,
            featureFlag: isFeatureFlag(col.featureFlag) ? col.featureFlag : null,
            items,
          }
        })
        .filter((col): col is NavEditorFooterColumn => col !== null)
    : []

  return {
    ...(bayWorld ? { bayWorld } : {}),
    header,
    footer,
  }
}

function mapEditorNodeToPayloadItem(
  node: NavEditorItemNode,
  includeChildren: boolean,
): NavPayloadMenuItem {
  const base: NavPayloadMenuItem = {
    ...(node.id ? { id: node.id } : {}),
    label: node.label.trim(),
    linkType: node.linkType,
    termTarget: node.linkType === 'term' ? node.termTargetId : null,
    contentTarget:
      node.linkType === 'content' && node.contentTarget
        ? {
            relationTo: node.contentTarget.relationTo,
            value: node.contentTarget.id,
          }
        : null,
    pageTarget: node.linkType === 'page' ? node.pageTargetId : null,
    url: node.linkType === 'url' ? node.url.trim() : null,
    openInNewTab: node.openInNewTab === true,
    visible: node.visible !== false,
    featureFlag: node.featureFlag ?? null,
  }

  if (includeChildren) {
    const hasZoneFields =
      node.zoneCode !== undefined ||
      node.distanceM !== undefined ||
      node.headingDeg !== undefined ||
      node.mapLabelSide !== undefined
    if (hasZoneFields) {
      base.zoneCode = normalizeZoneCode(node.zoneCode)
      base.distanceM =
        typeof node.distanceM === 'number' && Number.isFinite(node.distanceM)
          ? node.distanceM
          : null
      base.headingDeg =
        typeof node.headingDeg === 'number' && Number.isFinite(node.headingDeg)
          ? node.headingDeg
          : null
      base.mapLabelSide = normalizeMapLabelSide(node.mapLabelSide)
    }
    base.children = (node.children ?? []).map((child) => mapEditorNodeToPayloadItem(child, false))
  }

  return base
}

/**
 * Maps the editable tree back 1-1 to Payload `navigation` global update data.
 * Enforces max 2 levels for header and flat items for footer without changing schema.
 */
export function editorTreeToNavigationPayload(tree: NavEditorTree): NavGlobalUpdatePayload {
  const bayWorldPayload: NavEditorBayWorldSettings | undefined = tree.bayWorld
    ? {
        enabled: tree.bayWorld.enabled === true,
        homeLabel: tree.bayWorld.homeLabel.trim() || BAY_WORLD_HOME_LABEL_DEFAULT,
      }
    : undefined

  return {
    ...(bayWorldPayload ? { bayWorld: bayWorldPayload } : {}),
    header: tree.header.map((item) => mapEditorNodeToPayloadItem(item, true)),
    footer: tree.footer.map((col) => ({
      ...(col.id ? { id: col.id } : {}),
      title: col.title.trim(),
      visible: col.visible !== false,
      featureFlag: col.featureFlag ?? null,
      items: col.items.map((item) => mapEditorNodeToPayloadItem(item, false)),
    })),
  }
}

export function findTermOption(
  catalog: NavTargetCatalog,
  termId: number | string | null | undefined,
): NavTermOption | null {
  const key = normalizeIdKey(termId)
  if (!key) return null
  return catalog.terms.find((t) => normalizeIdKey(t.id) === key) ?? null
}

export function findContentOption(
  catalog: NavTargetCatalog,
  ref: NavEditorContentTargetRef | null | undefined,
): NavContentOption | null {
  if (!ref) return null
  const key = normalizeIdKey(ref.id)
  if (!key) return null
  return (
    catalog.contents.find((c) => c.relationTo === ref.relationTo && normalizeIdKey(c.id) === key) ??
    null
  )
}

export function findPageOption(
  catalog: NavTargetCatalog,
  pageId: number | string | null | undefined,
): NavPageOption | null {
  const key = normalizeIdKey(pageId)
  if (!key) return null
  return catalog.pages.find((p) => normalizeIdKey(p.id) === key) ?? null
}

/**
 * Computes the public URL path that an editor item resolves to (for inspector preview),
 * even if the target is currently draft/hidden so editors can verify the exact destination.
 */
export function resolveEditorItemPreviewHref(
  item: NavEditorItemNode,
  catalog: NavTargetCatalog,
): string | null {
  switch (item.linkType) {
    case 'term': {
      const term = findTermOption(catalog, item.termTargetId)
      if (!term || !term.slug.trim() || !term.vocabularyKey?.trim()) {
        return null
      }
      const base = (term.basePath.trim() || '/courses/').replace(/\/?$/, '/')
      return `${base}?${encodeURIComponent(term.vocabularyKey.trim())}=${encodeURIComponent(term.slug.trim())}`
    }

    case 'content': {
      const doc = findContentOption(catalog, item.contentTarget)
      if (!doc || !doc.slug.trim()) {
        return null
      }
      return buildContentPath(doc.relationTo, doc.slug)
    }

    case 'page': {
      const page = findPageOption(catalog, item.pageTargetId)
      if (!page || !page.slug.trim()) {
        return null
      }
      return buildContentPath('pages', page.slug)
    }

    case 'url': {
      if (!isSafeNavigationUrl(item.url)) {
        return null
      }
      return normalizePublicInternalHref(item.url.trim())
    }

    default:
      return null
  }
}

function mapEditorNodeToRawNavigationItem(
  node: NavEditorItemNode,
  catalog: NavTargetCatalog,
  includeChildren: boolean,
): RawNavigationItem {
  let termTarget: NavTermTarget | null = null
  if (node.linkType === 'term') {
    const term = findTermOption(catalog, node.termTargetId)
    if (term) {
      termTarget = {
        id: term.id,
        slug: term.slug,
        visible: term.visible,
        vocabularyKey: term.vocabularyKey,
        vocabularyVisible: term.vocabularyVisible,
        basePath: term.basePath,
      }
    }
  }

  let contentTarget: NavContentTarget | null = null
  if (node.linkType === 'content') {
    const doc = findContentOption(catalog, node.contentTarget)
    if (doc) {
      contentTarget = {
        relationTo: doc.relationTo,
        id: doc.id,
        slug: doc.slug,
        status: doc.status,
      }
    }
  }

  let pageTarget: NavPageTarget | null = null
  if (node.linkType === 'page') {
    const page = findPageOption(catalog, node.pageTargetId)
    if (page) {
      pageTarget = {
        id: page.id,
        slug: page.slug,
        status: page.status,
      }
    }
  }

  return {
    id: node.clientId,
    label: node.label,
    linkType: node.linkType,
    visible: node.visible,
    featureFlag: node.featureFlag,
    openInNewTab: node.openInNewTab,
    url: node.url,
    termTarget,
    contentTarget,
    pageTarget,
    children: includeChildren
      ? node.children.map((child) => mapEditorNodeToRawNavigationItem(child, catalog, false))
      : undefined,
  }
}

/**
 * Bridges live editor tree + target catalog into `RawNavigationData`
 * so the live preview strip reuses the exact `resolveNavigation()` production logic.
 */
export function editorTreeToRawNavigation(
  tree: NavEditorTree,
  catalog: NavTargetCatalog,
): RawNavigationData {
  const header: RawNavigationItem[] = tree.header.map((item) =>
    mapEditorNodeToRawNavigationItem(item, catalog, true),
  )

  const footer: RawFooterColumn[] = tree.footer.map((col) => ({
    id: col.clientId,
    title: col.title,
    visible: col.visible,
    featureFlag: col.featureFlag,
    items: col.items.map((item) => mapEditorNodeToRawNavigationItem(item, catalog, false)),
  }))

  return { header, footer }
}

/**
 * Returns the Vietnamese destination type chip label for a menu item row.
 */
export function getNavigationItemTypeLabel(item: NavEditorItemNode): string {
  switch (item.linkType) {
    case 'term':
      return 'Phân loại'
    case 'content':
      return item.contentTarget
        ? NAVIGATION_CONTENT_COLLECTION_LABELS[item.contentTarget.relationTo]
        : 'Nội dung'
    case 'page':
      return 'Trang tĩnh'
    case 'url':
      return 'Đường dẫn'
  }
}

/**
 * Computes the human-readable Vietnamese visibility status chip for a menu item or footer column.
 */
export function getNavigationItemStatus(
  item: Pick<NavEditorItemNode, 'visible' | 'featureFlag'>,
  features: NavigationFeatures,
): NavItemStatusInfo {
  if (!item.visible) {
    return { kind: 'hidden', label: 'Ẩn' }
  }
  if (item.featureFlag && features[item.featureFlag] !== true) {
    return {
      kind: 'feature-disabled',
      label: `Tự ẩn – chờ bật tính năng ${NAVIGATION_FEATURE_FLAG_LABELS[item.featureFlag]}`,
    }
  }
  return { kind: 'visible', label: 'Hiện' }
}

/**
 * Applies a unified target selection to an item; auto-fills `label` ONLY when currently blank.
 */
export function applyTargetSelectionToItem(
  item: NavEditorItemNode,
  selection: NavTargetSelection,
): NavEditorItemNode {
  const shouldAutoFill = item.label.trim().length === 0
  const nextLabel =
    shouldAutoFill && selection.defaultLabel?.trim() ? selection.defaultLabel.trim() : item.label

  switch (selection.linkType) {
    case 'term':
      return {
        ...item,
        label: nextLabel,
        linkType: 'term',
        termTargetId: selection.termTargetId,
        contentTarget: null,
        pageTargetId: null,
        url: '',
      }
    case 'content':
      return {
        ...item,
        label: nextLabel,
        linkType: 'content',
        termTargetId: null,
        contentTarget: {
          relationTo: selection.relationTo,
          id: selection.id,
        },
        pageTargetId: null,
        url: '',
      }
    case 'page':
      return {
        ...item,
        label: nextLabel,
        linkType: 'page',
        termTargetId: null,
        contentTarget: null,
        pageTargetId: selection.pageTargetId,
        url: '',
      }
    case 'url':
      return {
        ...item,
        label: nextLabel,
        linkType: 'url',
        termTargetId: null,
        contentTarget: null,
        pageTargetId: null,
        url: selection.url,
      }
  }
}

/**
 * Inspects a menu item for broken/deleted targets, draft/hidden targets,
 * course terms without any published courses, or invalid URLs.
 */
export function inspectNavigationItemHealth(
  item: NavEditorItemNode,
  catalog: NavTargetCatalog,
): NavItemHealthIssue | null {
  switch (item.linkType) {
    case 'term': {
      if (
        item.termTargetId === null ||
        item.termTargetId === undefined ||
        item.termTargetId === ''
      ) {
        return {
          code: 'missing_target',
          severity: 'warning',
          message: 'Chưa chọn mục phân loại đích.',
        }
      }
      const term = findTermOption(catalog, item.termTargetId)
      if (!term) {
        return {
          code: 'deleted_target',
          severity: 'warning',
          message: 'Mục phân loại đích đã bị xóa hoặc không còn tồn tại.',
        }
      }
      if (!term.visible || !term.vocabularyVisible) {
        return {
          code: 'hidden_term',
          severity: 'warning',
          message: 'Phân loại đích đang bị ẩn — mục menu này sẽ không hiện trên website.',
        }
      }
      if (term.appliesTo.includes('courses') && term.publishedCourseCount === 0) {
        return {
          code: 'empty_course_term',
          severity: 'warning',
          message: 'Phân loại này chưa có khóa học nào đã xuất bản.',
        }
      }
      return null
    }

    case 'content': {
      if (!item.contentTarget) {
        return {
          code: 'missing_target',
          severity: 'warning',
          message: 'Chưa chọn nội dung đích.',
        }
      }
      const doc = findContentOption(catalog, item.contentTarget)
      if (!doc) {
        return {
          code: 'deleted_target',
          severity: 'warning',
          message: 'Nội dung đích đã bị xóa hoặc không còn tồn tại.',
        }
      }
      if (doc.status !== 'published') {
        return {
          code: 'draft_target',
          severity: 'warning',
          message: 'Nội dung đích đang là bản nháp — mục menu này sẽ tự ẩn trên website.',
        }
      }
      return null
    }

    case 'page': {
      if (
        item.pageTargetId === null ||
        item.pageTargetId === undefined ||
        item.pageTargetId === ''
      ) {
        return {
          code: 'missing_target',
          severity: 'warning',
          message: 'Chưa chọn trang tĩnh đích.',
        }
      }
      const page = findPageOption(catalog, item.pageTargetId)
      if (!page) {
        return {
          code: 'deleted_target',
          severity: 'warning',
          message: 'Trang tĩnh đích đã bị xóa hoặc không còn tồn tại.',
        }
      }
      if (page.status !== 'published') {
        return {
          code: 'draft_target',
          severity: 'warning',
          message: 'Trang tĩnh đích đang là bản nháp — mục menu này sẽ tự ẩn trên website.',
        }
      }
      return null
    }

    case 'url': {
      if (!isSafeNavigationUrl(item.url)) {
        return {
          code: 'invalid_url',
          severity: 'warning',
          message: 'Đường dẫn không hợp lệ (cần bắt đầu bằng "/" hoặc http(s)://).',
        }
      }
      return null
    }
  }
}

export interface NavigationHealthSummary {
  total: number
  header: number
  footer: number
  byClientId: Record<string, NavItemHealthIssue>
}

export function inspectNavigationTreeHealth(
  tree: NavEditorTree,
  catalog: NavTargetCatalog,
): NavigationHealthSummary {
  const byClientId: Record<string, NavItemHealthIssue> = {}
  let header = 0
  let footer = 0

  for (const item of tree.header) {
    const issue = inspectNavigationItemHealth(item, catalog)
    if (issue) {
      byClientId[item.clientId] = issue
      header += 1
    }
    for (const child of item.children) {
      const childIssue = inspectNavigationItemHealth(child, catalog)
      if (childIssue) {
        byClientId[child.clientId] = childIssue
        header += 1
      }
    }
  }

  for (const col of tree.footer) {
    for (const item of col.items) {
      const issue = inspectNavigationItemHealth(item, catalog)
      if (issue) {
        byClientId[item.clientId] = issue
        footer += 1
      }
    }
  }

  return {
    total: header + footer,
    header,
    footer,
    byClientId,
  }
}

function serializeComparableNode(node: NavEditorItemNode, includeZone = false): string {
  return JSON.stringify({
    label: node.label,
    linkType: node.linkType,
    termTargetId: node.linkType === 'term' ? normalizeIdKey(node.termTargetId) : null,
    contentTarget:
      node.linkType === 'content' && node.contentTarget
        ? `${node.contentTarget.relationTo}:${normalizeIdKey(node.contentTarget.id)}`
        : null,
    pageTargetId: node.linkType === 'page' ? normalizeIdKey(node.pageTargetId) : null,
    url: node.linkType === 'url' ? node.url : null,
    openInNewTab: node.openInNewTab,
    visible: node.visible,
    featureFlag: node.featureFlag,
    ...(includeZone
      ? {
          zoneCode: normalizeZoneCode(node.zoneCode),
          distanceM:
            typeof node.distanceM === 'number' && Number.isFinite(node.distanceM)
              ? node.distanceM
              : null,
          headingDeg:
            typeof node.headingDeg === 'number' && Number.isFinite(node.headingDeg)
              ? node.headingDeg
              : null,
          mapLabelSide: normalizeMapLabelSide(node.mapLabelSide),
        }
      : {}),
  })
}

function flattenTreeSignatures(tree: NavEditorTree): Map<string, string> {
  const map = new Map<string, string>()

  if (tree.bayWorld !== undefined) {
    map.set(
      'bayWorld',
      JSON.stringify({
        enabled: tree.bayWorld.enabled === true,
        homeLabel: tree.bayWorld.homeLabel.trim() || BAY_WORLD_HOME_LABEL_DEFAULT,
      }),
    )
  }

  tree.header.forEach((item, idx) => {
    map.set(`h:${item.clientId}`, `root:${idx}:${serializeComparableNode(item, true)}`)
    item.children.forEach((child, childIdx) => {
      map.set(
        `hc:${child.clientId}`,
        `${item.clientId}:${childIdx}:${serializeComparableNode(child, false)}`,
      )
    })
  })

  tree.footer.forEach((col, colIdx) => {
    map.set(
      `fc:${col.clientId}`,
      `col:${colIdx}:${JSON.stringify({
        title: col.title,
        visible: col.visible,
        featureFlag: col.featureFlag,
      })}`,
    )
    col.items.forEach((item, itemIdx) => {
      map.set(`fi:${item.clientId}`, `${col.clientId}:${itemIdx}:${serializeComparableNode(item)}`)
    })
  })

  return map
}

/**
 * Counts how many distinct nodes/columns differ between the saved baseline and draft tree.
 */
export function countNavigationTreeChanges(baseline: NavEditorTree, draft: NavEditorTree): number {
  const baseMap = flattenTreeSignatures(baseline)
  const draftMap = flattenTreeSignatures(draft)

  let changes = 0
  const allKeys = new Set([...baseMap.keys(), ...draftMap.keys()])
  for (const key of allKeys) {
    if (baseMap.get(key) !== draftMap.get(key)) {
      changes += 1
    }
  }
  return changes
}

/**
 * Pure immutable reorder helper for keyboard ↑ / ↓ inside the header tree.
 */
export function reorderHeaderItemByDelta(
  header: readonly NavEditorItemNode[],
  clientId: string,
  delta: -1 | 1,
): NavEditorItemNode[] {
  const rootIdx = header.findIndex((item) => item.clientId === clientId)
  if (rootIdx !== -1) {
    const nextIdx = rootIdx + delta
    if (nextIdx < 0 || nextIdx >= header.length) {
      return [...header]
    }
    const next = [...header]
    const [moved] = next.splice(rootIdx, 1)
    next.splice(nextIdx, 0, moved!)
    return next
  }

  return header.map((parent) => {
    const childIdx = parent.children.findIndex((c) => c.clientId === clientId)
    if (childIdx === -1) {
      return parent
    }
    const nextIdx = childIdx + delta
    if (nextIdx < 0 || nextIdx >= parent.children.length) {
      return parent
    }
    const nextChildren = [...parent.children]
    const [moved] = nextChildren.splice(childIdx, 1)
    nextChildren.splice(nextIdx, 0, moved!)
    return {
      ...parent,
      children: nextChildren,
    }
  })
}

function findAndRemoveHeaderNode(
  header: readonly NavEditorItemNode[],
  clientId: string,
): { removed: NavEditorItemNode | null; remaining: NavEditorItemNode[] } {
  let removed: NavEditorItemNode | null = null
  const remaining: NavEditorItemNode[] = []

  for (const item of header) {
    if (item.clientId === clientId) {
      removed = item
      continue
    }
    const childIdx = item.children.findIndex((c) => c.clientId === clientId)
    if (childIdx !== -1) {
      removed = item.children[childIdx]!
      remaining.push({
        ...item,
        children: item.children.filter((c) => c.clientId !== clientId),
      })
    } else {
      remaining.push(item)
    }
  }

  return { removed, remaining }
}

/**
 * Moves a header item (drag & drop or reparent) while strictly enforcing max 2 levels:
 * - A level-1 item that already has children cannot be moved inside another parent.
 * - Dropping `before`/`after` a child places the moved item inside that child's parent (if it has no children).
 * - Dropping `inside` a level-1 item nests the moved item at the end of that parent's children (if it has no children).
 */
export function moveHeaderItem(
  header: readonly NavEditorItemNode[],
  sourceClientId: string,
  placement: NavHeaderDropPlacement,
): NavEditorItemNode[] {
  if (placement.type !== 'root-end' && placement.targetClientId === sourceClientId) {
    return [...header]
  }

  const { removed, remaining } = findAndRemoveHeaderNode(header, sourceClientId)
  if (!removed) {
    return [...header]
  }

  const hasOwnChildren = removed.children.length > 0

  if (placement.type === 'root-end') {
    return [...remaining, removed]
  }

  // Check if target is a root item
  const targetRootIdx = remaining.findIndex((item) => item.clientId === placement.targetClientId)
  if (targetRootIdx !== -1) {
    if (placement.type === 'inside') {
      if (hasOwnChildren) {
        // Cannot exceed max 2 levels
        return [...header]
      }
      return remaining.map((item, idx) =>
        idx === targetRootIdx
          ? {
              ...item,
              children: [...item.children, { ...removed, children: [] }],
            }
          : item,
      )
    }

    const insertIdx = placement.type === 'before' ? targetRootIdx : targetRootIdx + 1
    const next = [...remaining]
    next.splice(insertIdx, 0, removed)
    return next
  }

  // Otherwise target is a level-2 child inside some root parent
  if (hasOwnChildren) {
    // Cannot nest a parent that already owns children under another parent (max 2 levels)
    return [...header]
  }

  let inserted = false
  const next = remaining.map((parent) => {
    const targetChildIdx = parent.children.findIndex(
      (child) => child.clientId === placement.targetClientId,
    )
    if (targetChildIdx === -1) {
      return parent
    }
    inserted = true
    const insertIdx = placement.type === 'before' ? targetChildIdx : targetChildIdx + 1
    const nextChildren = [...parent.children]
    nextChildren.splice(insertIdx, 0, { ...removed, children: [] })
    return {
      ...parent,
      children: nextChildren,
    }
  })

  return inserted ? next : [...header]
}

export function setHeaderItemVisibility(
  header: readonly NavEditorItemNode[],
  clientId: string,
  visible: boolean,
  cascadeChildren: boolean,
): NavEditorItemNode[] {
  return header.map((item) => {
    if (item.clientId === clientId) {
      return {
        ...item,
        visible,
        children:
          !visible && cascadeChildren
            ? item.children.map((child) => ({ ...child, visible: false }))
            : item.children,
      }
    }
    return {
      ...item,
      children: item.children.map((child) =>
        child.clientId === clientId ? { ...child, visible } : child,
      ),
    }
  })
}

export function reorderFooterColumnByDelta(
  footer: readonly NavEditorFooterColumn[],
  colClientId: string,
  delta: -1 | 1,
): NavEditorFooterColumn[] {
  const idx = footer.findIndex((c) => c.clientId === colClientId)
  if (idx === -1) return [...footer]
  const nextIdx = idx + delta
  if (nextIdx < 0 || nextIdx >= footer.length) return [...footer]
  const next = [...footer]
  const [moved] = next.splice(idx, 1)
  next.splice(nextIdx, 0, moved!)
  return next
}

export function reorderFooterItemByDelta(
  footer: readonly NavEditorFooterColumn[],
  colClientId: string,
  itemClientId: string,
  delta: -1 | 1,
): NavEditorFooterColumn[] {
  return footer.map((col) => {
    if (col.clientId !== colClientId) return col
    const idx = col.items.findIndex((item) => item.clientId === itemClientId)
    if (idx === -1) return col
    const nextIdx = idx + delta
    if (nextIdx < 0 || nextIdx >= col.items.length) return col
    const nextItems = [...col.items]
    const [moved] = nextItems.splice(idx, 1)
    nextItems.splice(nextIdx, 0, moved!)
    return {
      ...col,
      items: nextItems,
    }
  })
}

export function moveFooterItem(
  footer: readonly NavEditorFooterColumn[],
  sourceItemClientId: string,
  targetColClientId: string,
  targetItemClientId: string | null,
  position: 'before' | 'after' | 'end',
): NavEditorFooterColumn[] {
  if (targetItemClientId && sourceItemClientId === targetItemClientId) {
    return [...footer]
  }

  let removed: NavEditorItemNode | null = null
  const stripped = footer.map((col) => {
    const idx = col.items.findIndex((item) => item.clientId === sourceItemClientId)
    if (idx === -1) return col
    removed = col.items[idx]!
    return {
      ...col,
      items: col.items.filter((item) => item.clientId !== sourceItemClientId),
    }
  })

  if (!removed) return [...footer]
  const movedNode: NavEditorItemNode = { ...(removed as NavEditorItemNode), children: [] }

  let inserted = false
  const next = stripped.map((col) => {
    if (col.clientId !== targetColClientId) return col
    inserted = true
    const nextItems = [...col.items]
    if (position === 'end' || !targetItemClientId) {
      nextItems.push(movedNode)
    } else {
      const targetIdx = nextItems.findIndex((i) => i.clientId === targetItemClientId)
      if (targetIdx === -1) {
        nextItems.push(movedNode)
      } else {
        const insertIdx = position === 'before' ? targetIdx : targetIdx + 1
        nextItems.splice(insertIdx, 0, movedNode)
      }
    }
    return {
      ...col,
      items: nextItems,
    }
  })

  return inserted ? next : [...footer]
}

export function createNodeFromTargetSelection(
  selection: NavTargetSelection,
  clientId: string,
): NavEditorItemNode {
  const empty: NavEditorItemNode = {
    clientId,
    label: '',
    linkType: 'url',
    termTargetId: null,
    contentTarget: null,
    pageTargetId: null,
    url: '',
    openInNewTab: false,
    visible: true,
    featureFlag: null,
    children: [],
  }
  return applyTargetSelectionToItem(empty, selection)
}

export function quickAddTargetsToHeader(
  header: readonly NavEditorItemNode[],
  selections: readonly NavTargetSelection[],
  parentClientId: string | null,
  createClientId: () => string,
): { header: NavEditorItemNode[]; addedClientIds: string[] } {
  const newNodes = selections.map((sel) => createNodeFromTargetSelection(sel, createClientId()))
  const addedClientIds = newNodes.map((n) => n.clientId)

  if (!parentClientId) {
    return {
      header: [...header, ...newNodes],
      addedClientIds,
    }
  }

  let foundParent = false
  const next = header.map((item) => {
    if (item.clientId !== parentClientId) return item
    foundParent = true
    return {
      ...item,
      children: [...item.children, ...newNodes],
    }
  })

  return {
    header: foundParent ? next : [...header, ...newNodes],
    addedClientIds,
  }
}

export function quickAddTargetsToFooter(
  footer: readonly NavEditorFooterColumn[],
  selections: readonly NavTargetSelection[],
  columnClientId: string,
  createClientId: () => string,
): { footer: NavEditorFooterColumn[]; addedClientIds: string[] } {
  const newNodes = selections.map((sel) => createNodeFromTargetSelection(sel, createClientId()))
  const addedClientIds = newNodes.map((n) => n.clientId)

  const next = footer.map((col) =>
    col.clientId === columnClientId
      ? {
          ...col,
          items: [...col.items, ...newNodes],
        }
      : col,
  )

  return { footer: next, addedClientIds }
}

const idSchema = z.union([z.number().int().positive(), z.string().trim().min(1)])

const featureFlagSchema = z.enum(['store', 'accounts', 'onlinePayment']).nullable().optional()

const contentTargetRefSchema = z
  .object({
    relationTo: z.enum(NAVIGATION_CONTENT_COLLECTIONS),
    id: idSchema,
  })
  .nullable()
  .optional()

function validateNavItemTarget(
  item: {
    label: string
    linkType: NavigationLinkType
    termTargetId?: number | string | null
    contentTarget?: { relationTo: NavigationContentCollection; id: number | string } | null
    pageTargetId?: number | string | null
    url?: string
  },
  ctx: z.RefinementCtx,
): void {
  if (!item.label.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['label'],
      message: 'Nhãn hiển thị không được để trống.',
    })
  }
  if (item.linkType === 'term' && (item.termTargetId === null || item.termTargetId === undefined)) {
    ctx.addIssue({
      code: 'custom',
      path: ['termTargetId'],
      message: `Mục "${item.label || 'Chưa đặt tên'}": vui lòng chọn mục phân loại đích.`,
    })
  } else if (item.linkType === 'content' && !item.contentTarget) {
    ctx.addIssue({
      code: 'custom',
      path: ['contentTarget'],
      message: `Mục "${item.label || 'Chưa đặt tên'}": vui lòng chọn nội dung đích.`,
    })
  } else if (
    item.linkType === 'page' &&
    (item.pageTargetId === null || item.pageTargetId === undefined)
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['pageTargetId'],
      message: `Mục "${item.label || 'Chưa đặt tên'}": vui lòng chọn trang tĩnh đích.`,
    })
  } else if (item.linkType === 'url' && !isSafeNavigationUrl(item.url)) {
    ctx.addIssue({
      code: 'custom',
      path: ['url'],
      message: `Mục "${item.label || 'Chưa đặt tên'}": đường dẫn không hợp lệ (chỉ nhận "/" hoặc http(s)://).`,
    })
  }
}

const leafItemSchema = z
  .object({
    clientId: z.string().min(1),
    id: z.string().min(1).optional(),
    label: z.string().max(120),
    linkType: z.enum(['term', 'content', 'page', 'url']),
    termTargetId: idSchema.nullable().optional().default(null),
    contentTarget: contentTargetRefSchema.default(null),
    pageTargetId: idSchema.nullable().optional().default(null),
    url: z.string().max(500).optional().default(''),
    openInNewTab: z.boolean().optional().default(false),
    visible: z.boolean().optional().default(true),
    featureFlag: featureFlagSchema.default(null),
    children: z.array(z.never()).max(0).optional().default([]),
  })
  .superRefine(validateNavItemTarget)

const mapLabelSideSchema = z.enum(BAY_WORLD_MAP_LABEL_SIDES).nullable().optional()

const bayWorldSettingsSchema = z
  .object({
    enabled: z.boolean().optional().default(false),
    homeLabel: z.string().max(40).optional().default(BAY_WORLD_HOME_LABEL_DEFAULT),
  })
  .optional()

const headerRootItemSchema = z
  .object({
    clientId: z.string().min(1),
    id: z.string().min(1).optional(),
    label: z.string().max(120),
    linkType: z.enum(['term', 'content', 'page', 'url']),
    termTargetId: idSchema.nullable().optional().default(null),
    contentTarget: contentTargetRefSchema.default(null),
    pageTargetId: idSchema.nullable().optional().default(null),
    url: z.string().max(500).optional().default(''),
    openInNewTab: z.boolean().optional().default(false),
    visible: z.boolean().optional().default(true),
    featureFlag: featureFlagSchema.default(null),
    zoneCode: z.string().nullable().optional(),
    distanceM: z.number().nullable().optional(),
    headingDeg: z.number().nullable().optional(),
    mapLabelSide: mapLabelSideSchema,
    children: z.array(leafItemSchema).max(30).optional().default([]),
  })
  .superRefine((item, ctx) => {
    validateNavItemTarget(item, ctx)
    const normalizedZone = normalizeZoneCode(item.zoneCode)
    if (normalizedZone) {
      if (normalizedZone.length > BAY_WORLD_ZONE_CODE_MAX_LENGTH) {
        ctx.addIssue({
          code: 'custom',
          path: ['zoneCode'],
          message: `Mục "${item.label || 'Chưa đặt tên'}": mã khu vực BAY World tối đa ${BAY_WORLD_ZONE_CODE_MAX_LENGTH} ký tự.`,
        })
      }
      if (typeof item.distanceM !== 'number' || !Number.isFinite(item.distanceM)) {
        ctx.addIssue({
          code: 'custom',
          path: ['distanceM'],
          message: `Mục "${item.label || 'Chưa đặt tên'}": vui lòng nhập khoảng cách D (${BAY_WORLD_DISTANCE_MIN_M}–${BAY_WORLD_DISTANCE_MAX_M} m).`,
        })
      }
      if (typeof item.headingDeg !== 'number' || !Number.isFinite(item.headingDeg)) {
        ctx.addIssue({
          code: 'custom',
          path: ['headingDeg'],
          message: `Mục "${item.label || 'Chưa đặt tên'}": vui lòng nhập hướng (${BAY_WORLD_HEADING_MIN_DEG}–${BAY_WORLD_HEADING_MAX_DEG}°).`,
        })
      }
    }
    if (typeof item.distanceM === 'number') {
      if (
        !Number.isFinite(item.distanceM) ||
        item.distanceM < BAY_WORLD_DISTANCE_MIN_M ||
        item.distanceM > BAY_WORLD_DISTANCE_MAX_M
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['distanceM'],
          message: `Mục "${item.label || 'Chưa đặt tên'}": khoảng cách D phải từ ${BAY_WORLD_DISTANCE_MIN_M} đến ${BAY_WORLD_DISTANCE_MAX_M} m.`,
        })
      }
    }
    if (typeof item.headingDeg === 'number') {
      if (
        !Number.isFinite(item.headingDeg) ||
        item.headingDeg < BAY_WORLD_HEADING_MIN_DEG ||
        item.headingDeg > BAY_WORLD_HEADING_MAX_DEG
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['headingDeg'],
          message: `Mục "${item.label || 'Chưa đặt tên'}": hướng phải từ ${BAY_WORLD_HEADING_MIN_DEG} đến ${BAY_WORLD_HEADING_MAX_DEG}°.`,
        })
      }
    }
  })

const footerColumnSchema = z
  .object({
    clientId: z.string().min(1),
    id: z.string().min(1).optional(),
    title: z.string().max(120),
    visible: z.boolean().optional().default(true),
    featureFlag: featureFlagSchema.default(null),
    items: z.array(leafItemSchema).max(30).optional().default([]),
  })
  .superRefine((col, ctx) => {
    if (!col.title.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['title'],
        message: 'Tiêu đề cột chân trang không được để trống.',
      })
    }
  })

export const navigationEditorTreeSchema = z
  .object({
    bayWorld: bayWorldSettingsSchema,
    header: z.array(headerRootItemSchema).max(20),
    footer: z.array(footerColumnSchema).max(10),
  })
  .superRefine((tree, ctx) => {
    const seen = new Set<string>()
    tree.header.forEach((item, index) => {
      const code = normalizeZoneCode(item.zoneCode)
      if (!code) return
      if (seen.has(code)) {
        ctx.addIssue({
          code: 'custom',
          path: ['header', index, 'zoneCode'],
          message: `Mã khu vực "${code}" bị trùng với mục menu khác.`,
        })
      } else {
        seen.add(code)
      }
    })
  })
