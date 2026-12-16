import type { Payload } from 'payload'

import { hasAnyRole } from '@/access'
import {
  editorTreeToNavigationPayload,
  NAVIGATION_CONTENT_COLLECTIONS,
  type NavContentOption,
  type NavEditorTree,
  type NavigationContentCollection,
  navigationEditorTreeSchema,
  type NavigationFeatures,
  navigationGlobalToEditorTree,
  type NavPageOption,
  type NavTargetCatalog,
  type NavTermOption,
} from '@/domain/navigation'
import { getTermWithDescendantIds, type TaxonomyTermNode } from '@/domain/taxonomy'
import type { Navigation as NavigationGlobalDoc } from '@/payload-types'

export class NavigationEditorError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.name = 'NavigationEditorError'
    this.status = status
  }
}

export interface NavigationEditorViewData {
  tree: NavEditorTree
  features: NavigationFeatures
  catalog: NavTargetCatalog
  siteName: string
  updatedAt: string | null
}

/**
 * Matches `navigationGlobalAccess` (docs/05-roles-permissions.md):
 * Only active Admin and Editor may read or update `navigation`.
 */
export function canAccessNavigationEditor(user: unknown): boolean {
  return hasAnyRole(user, ['admin', 'editor'])
}

function assertNavigationEditorAccess(user: unknown): void {
  if (!canAccessNavigationEditor(user)) {
    throw new NavigationEditorError(
      'Bạn không có quyền truy cập hoặc chỉnh sửa Menu điều hướng.',
      403,
    )
  }
}

function resolveTermBasePath(appliesTo: readonly string[] | null | undefined): string {
  if (!appliesTo || appliesTo.length === 0) {
    return '/courses/'
  }
  if (appliesTo.includes('courses')) {
    return '/courses/'
  }
  if (appliesTo.includes('projects')) {
    return '/projects/'
  }
  if (appliesTo.includes('posts')) {
    return '/blog/'
  }
  if (appliesTo.includes('services')) {
    return '/service/'
  }
  return '/courses/'
}

function extractNumericOrStringId(raw: unknown): number | string | null {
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

function getDocTitle(
  collection: NavigationContentCollection,
  doc: Record<string, unknown>,
): string {
  if (collection === 'people') {
    return typeof doc.name === 'string' && doc.name.trim() ? doc.name.trim() : `#${String(doc.id)}`
  }
  return typeof doc.title === 'string' && doc.title.trim() ? doc.title.trim() : `#${String(doc.id)}`
}

export async function loadNavigationEditorData(
  payload: Payload,
  user: unknown,
): Promise<NavigationEditorViewData> {
  assertNavigationEditorAccess(user)

  const typedUser = user as Parameters<Payload['findGlobal']>[0]['user']

  const [
    navDoc,
    siteSettingsDoc,
    vocabsRes,
    termsRes,
    coursesRes,
    projectsRes,
    postsRes,
    servicesRes,
    peopleRes,
    storiesRes,
    pagesRes,
  ] = await Promise.all([
    payload.findGlobal({
      slug: 'navigation',
      depth: 0,
      user: typedUser,
      overrideAccess: false,
    }),
    // SiteSettings is readable only by Admin/Consultant; read ONLY public siteName + feature flags
    // needed to mirror live public visibility in preview (never exposes bank/secret fields).
    payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'vocabularies',
      depth: 0,
      limit: 100,
      pagination: false,
      sort: 'name',
      user: typedUser,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'terms',
      depth: 0,
      limit: 500,
      pagination: false,
      sort: 'order',
      user: typedUser,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'courses',
      depth: 0,
      limit: 500,
      pagination: false,
      sort: 'title',
      user: typedUser,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'projects',
      depth: 0,
      limit: 300,
      pagination: false,
      sort: 'title',
      user: typedUser,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'posts',
      depth: 0,
      limit: 300,
      pagination: false,
      sort: 'title',
      user: typedUser,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'services',
      depth: 0,
      limit: 300,
      pagination: false,
      sort: 'title',
      user: typedUser,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'people',
      depth: 0,
      limit: 300,
      pagination: false,
      sort: 'name',
      user: typedUser,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'student-stories',
      depth: 0,
      limit: 300,
      pagination: false,
      sort: 'title',
      user: typedUser,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'pages',
      depth: 0,
      limit: 300,
      pagination: false,
      sort: 'title',
      user: typedUser,
      overrideAccess: false,
    }),
  ])

  const vocabById = new Map<
    string,
    { id: number | string; key: string; name: string; appliesTo: string[]; visible: boolean }
  >()
  for (const vocab of vocabsRes.docs) {
    vocabById.set(String(vocab.id), {
      id: vocab.id,
      key: typeof vocab.key === 'string' ? vocab.key : '',
      name: typeof vocab.name === 'string' ? vocab.name : '',
      appliesTo: Array.isArray(vocab.appliesTo) ? vocab.appliesTo.map(String) : [],
      visible: vocab.visible !== false,
    })
  }

  // Build taxonomy tree nodes so parent course terms include courses in child terms
  const termNameById = new Map<string, string>()
  const taxonomyNodes: TaxonomyTermNode[] = []
  for (const term of termsRes.docs) {
    const vocabId = extractNumericOrStringId(term.vocabulary)
    const parentId = extractNumericOrStringId(term.parent)
    termNameById.set(String(term.id), typeof term.name === 'string' ? term.name : String(term.id))
    taxonomyNodes.push({
      id: term.id,
      vocabularyId: vocabId ?? 0,
      parentId,
      slug: typeof term.slug === 'string' ? term.slug : '',
      visible: term.visible !== false,
    })
  }

  // Collect published course IDs attached to each term ID
  const publishedCoursesByTermId = new Map<string, Set<string>>()
  for (const course of coursesRes.docs) {
    if (course._status !== 'published') {
      continue
    }
    const attachedTerms = Array.isArray(course.terms) ? course.terms : []
    for (const rawTerm of attachedTerms) {
      const termId = extractNumericOrStringId(rawTerm)
      if (termId === null) continue
      const key = String(termId)
      const set = publishedCoursesByTermId.get(key) ?? new Set<string>()
      set.add(String(course.id))
      publishedCoursesByTermId.set(key, set)
    }
  }

  const terms: NavTermOption[] = termsRes.docs.map((term) => {
    const vocabId = extractNumericOrStringId(term.vocabulary)
    const vocab = vocabId !== null ? vocabById.get(String(vocabId)) : undefined
    const parentId = extractNumericOrStringId(term.parent)
    const appliesTo = vocab?.appliesTo ?? []

    let publishedCourseCount: number | null = null
    if (appliesTo.includes('courses')) {
      const descendantIds = getTermWithDescendantIds(taxonomyNodes, term.id, {
        onlyVisible: true,
      })
      const courseIds = new Set<string>()
      for (const id of descendantIds) {
        const set = publishedCoursesByTermId.get(String(id))
        if (set) {
          for (const courseId of set) {
            courseIds.add(courseId)
          }
        }
      }
      publishedCourseCount = courseIds.size
    }

    return {
      id: term.id,
      name: typeof term.name === 'string' ? term.name : String(term.id),
      slug: typeof term.slug === 'string' ? term.slug : '',
      visible: term.visible !== false,
      vocabularyId: vocabId,
      vocabularyKey: vocab?.key ?? null,
      vocabularyName: vocab?.name ?? null,
      vocabularyVisible: vocab ? vocab.visible : true,
      appliesTo,
      basePath: resolveTermBasePath(appliesTo),
      parentName: parentId !== null ? (termNameById.get(String(parentId)) ?? null) : null,
      publishedCourseCount,
    }
  })

  const contentCollectionsData: Record<
    NavigationContentCollection,
    readonly Record<string, unknown>[]
  > = {
    courses: coursesRes.docs as unknown as Record<string, unknown>[],
    projects: projectsRes.docs as unknown as Record<string, unknown>[],
    posts: postsRes.docs as unknown as Record<string, unknown>[],
    services: servicesRes.docs as unknown as Record<string, unknown>[],
    people: peopleRes.docs as unknown as Record<string, unknown>[],
    'student-stories': storiesRes.docs as unknown as Record<string, unknown>[],
  }

  const contents: NavContentOption[] = []
  for (const collection of NAVIGATION_CONTENT_COLLECTIONS) {
    for (const doc of contentCollectionsData[collection]) {
      const id = extractNumericOrStringId(doc.id)
      if (id === null) continue
      contents.push({
        relationTo: collection,
        id,
        title: getDocTitle(collection, doc),
        slug: typeof doc.slug === 'string' ? doc.slug : '',
        status: doc._status === 'published' ? 'published' : 'draft',
      })
    }
  }

  const pages: NavPageOption[] = pagesRes.docs.map((page) => ({
    id: page.id,
    title:
      typeof page.title === 'string' && page.title.trim() ? page.title.trim() : String(page.id),
    slug: typeof page.slug === 'string' ? page.slug : '',
    status: page._status === 'published' ? 'published' : 'draft',
  }))

  const features: NavigationFeatures = {
    store: siteSettingsDoc.features?.store === true,
    accounts: siteSettingsDoc.features?.accounts === true,
    onlinePayment: siteSettingsDoc.features?.onlinePayment === true,
  }

  const catalog: NavTargetCatalog = {
    terms,
    contents,
    pages,
  }

  return {
    tree: navigationGlobalToEditorTree(navDoc),
    features,
    catalog,
    siteName:
      typeof siteSettingsDoc.siteName === 'string' && siteSettingsDoc.siteName.trim().length > 0
        ? siteSettingsDoc.siteName.trim()
        : 'BAY Academy',
    updatedAt: typeof navDoc.updatedAt === 'string' ? navDoc.updatedAt : null,
  }
}

export async function saveNavigationEditorTree(
  payload: Payload,
  params: {
    user: unknown
    tree: NavEditorTree
  },
): Promise<NavigationEditorViewData> {
  assertNavigationEditorAccess(params.user)

  const parsed = navigationEditorTreeSchema.safeParse(params.tree)
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]
    throw new NavigationEditorError(
      firstIssue?.message || 'Dữ liệu menu không hợp lệ. Vui lòng kiểm tra lại.',
      400,
    )
  }

  const updatePayload = editorTreeToNavigationPayload(parsed.data as NavEditorTree)
  const typedUser = params.user as Parameters<Payload['updateGlobal']>[0]['user']

  await payload.updateGlobal({
    slug: 'navigation',
    data: updatePayload as unknown as Partial<NavigationGlobalDoc>,
    user: typedUser,
    overrideAccess: false,
  })

  return loadNavigationEditorData(payload, params.user)
}
