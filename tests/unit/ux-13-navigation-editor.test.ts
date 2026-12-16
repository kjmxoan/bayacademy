import { describe, expect, it } from 'vitest'

import { navigationGlobalAccess } from '@/access'
import {
  applyTargetSelectionToItem,
  countNavigationTreeChanges,
  editorTreeToNavigationPayload,
  editorTreeToRawNavigation,
  getNavigationItemStatus,
  getNavigationItemTypeLabel,
  inspectNavigationItemHealth,
  inspectNavigationTreeHealth,
  moveFooterItem,
  moveHeaderItem,
  type NavEditorItemNode,
  type NavEditorTree,
  navigationEditorTreeSchema,
  type NavigationFeatures,
  navigationGlobalToEditorTree,
  type NavTargetCatalog,
  quickAddTargetsToFooter,
  quickAddTargetsToHeader,
  reorderFooterColumnByDelta,
  reorderHeaderItemByDelta,
  resolveEditorItemPreviewHref,
  resolveNavigation,
  setHeaderItemVisibility,
} from '@/domain/navigation'
import { Navigation } from '@/globals/Navigation'
import { canAccessNavigationEditor } from '@/lib/navigation-editor'

const CATALOG: NavTargetCatalog = {
  terms: [
    {
      id: 10,
      name: 'Flycam',
      slug: 'flycam',
      visible: true,
      vocabularyId: 1,
      vocabularyKey: 'linh-vuc',
      vocabularyName: 'Lĩnh vực đào tạo',
      vocabularyVisible: true,
      appliesTo: ['courses'],
      basePath: '/courses/',
      publishedCourseCount: 2,
    },
    {
      id: 11,
      name: 'FPV',
      slug: 'fpv',
      visible: true,
      vocabularyId: 1,
      vocabularyKey: 'linh-vuc',
      vocabularyName: 'Lĩnh vực đào tạo',
      vocabularyVisible: true,
      appliesTo: ['courses'],
      basePath: '/courses/',
      publishedCourseCount: 2,
    },
    {
      id: 12,
      name: 'Khảo sát rỗng',
      slug: 'khao-sat-rong',
      visible: true,
      vocabularyId: 1,
      vocabularyKey: 'linh-vuc',
      vocabularyName: 'Lĩnh vực đào tạo',
      vocabularyVisible: true,
      appliesTo: ['courses'],
      basePath: '/courses/',
      publishedCourseCount: 0,
    },
    {
      id: 13,
      name: 'Nhóm đang ẩn',
      slug: 'nhom-dang-an',
      visible: false,
      vocabularyId: 1,
      vocabularyKey: 'linh-vuc',
      vocabularyName: 'Lĩnh vực đào tạo',
      vocabularyVisible: true,
      appliesTo: ['courses'],
      basePath: '/courses/',
      publishedCourseCount: 3,
    },
  ],
  contents: [
    {
      relationTo: 'courses',
      id: 101,
      title: 'Flycam Cinematic',
      slug: 'flycam-cinematic',
      status: 'published',
    },
    {
      relationTo: 'posts',
      id: 202,
      title: 'Bài viết nháp chưa xuất bản',
      slug: 'bai-viet-nhap',
      status: 'draft',
    },
  ],
  pages: [
    {
      id: 301,
      title: 'Chính sách bảo mật',
      slug: 'chinh-sach-bao-mat',
      status: 'published',
    },
    {
      id: 302,
      title: 'Trang nháp',
      slug: 'trang-nhap',
      status: 'draft',
    },
  ],
}

const DEFAULT_FEATURES: NavigationFeatures = {
  store: false,
  accounts: false,
  onlinePayment: false,
}

describe('UX-13 — Tree Navigation Editor pure domain logic', () => {
  it('round-trips Payload navigation global <-> editor tree 1-1 without losing any field or ID', () => {
    const rawGlobal = {
      header: [
        {
          id: 'h-1',
          label: 'Khóa học',
          linkType: 'url',
          url: '/courses/',
          openInNewTab: false,
          visible: true,
          featureFlag: null,
          children: [
            {
              id: 'h-1-c-1',
              label: 'Flycam',
              linkType: 'term',
              termTarget: { id: 10, slug: 'flycam' },
              openInNewTab: false,
              visible: true,
              featureFlag: null,
            },
            {
              id: 'h-1-c-2',
              label: 'Khóa đặc biệt',
              linkType: 'content',
              contentTarget: {
                relationTo: 'courses',
                value: { id: 101, slug: 'flycam-cinematic' },
              },
              openInNewTab: true,
              visible: false,
              featureFlag: 'accounts',
            },
          ],
        },
        {
          id: 'h-2',
          label: 'BAY Store',
          linkType: 'url',
          url: '/store/',
          openInNewTab: true,
          visible: true,
          featureFlag: 'store',
          children: [],
        },
      ],
      footer: [
        {
          id: 'f-col-1',
          title: 'Thông tin',
          visible: true,
          featureFlag: null,
          items: [
            {
              id: 'f-1-1',
              label: 'Chính sách bảo mật',
              linkType: 'page',
              pageTarget: 301,
              openInNewTab: false,
              visible: true,
              featureFlag: null,
            },
          ],
        },
      ],
    }

    const tree = navigationGlobalToEditorTree(rawGlobal)
    const backToPayload = editorTreeToNavigationPayload(tree)

    expect(backToPayload).toEqual({
      header: [
        {
          id: 'h-1',
          label: 'Khóa học',
          linkType: 'url',
          termTarget: null,
          contentTarget: null,
          pageTarget: null,
          url: '/courses/',
          openInNewTab: false,
          visible: true,
          featureFlag: null,
          children: [
            {
              id: 'h-1-c-1',
              label: 'Flycam',
              linkType: 'term',
              termTarget: 10,
              contentTarget: null,
              pageTarget: null,
              url: null,
              openInNewTab: false,
              visible: true,
              featureFlag: null,
            },
            {
              id: 'h-1-c-2',
              label: 'Khóa đặc biệt',
              linkType: 'content',
              termTarget: null,
              contentTarget: { relationTo: 'courses', value: 101 },
              pageTarget: null,
              url: null,
              openInNewTab: true,
              visible: false,
              featureFlag: 'accounts',
            },
          ],
        },
        {
          id: 'h-2',
          label: 'BAY Store',
          linkType: 'url',
          termTarget: null,
          contentTarget: null,
          pageTarget: null,
          url: '/store/',
          openInNewTab: true,
          visible: true,
          featureFlag: 'store',
          children: [],
        },
      ],
      footer: [
        {
          id: 'f-col-1',
          title: 'Thông tin',
          visible: true,
          featureFlag: null,
          items: [
            {
              id: 'f-1-1',
              label: 'Chính sách bảo mật',
              linkType: 'page',
              termTarget: null,
              contentTarget: null,
              pageTarget: 301,
              url: null,
              openInNewTab: false,
              visible: true,
              featureFlag: null,
            },
          ],
        },
      ],
    })

    // Second round-trip from depth-0 payload stays identical
    const secondTree = navigationGlobalToEditorTree(backToPayload)
    expect(countNavigationTreeChanges(tree, secondTree)).toBe(0)
  })

  it('auto-fills label from target title ONLY when label is empty', () => {
    const emptyNode: NavEditorItemNode = {
      clientId: 'n-1',
      label: '   ',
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

    const filled = applyTargetSelectionToItem(emptyNode, {
      linkType: 'term',
      termTargetId: 11,
      defaultLabel: 'FPV',
    })
    expect(filled.label).toBe('FPV')
    expect(filled.linkType).toBe('term')
    expect(filled.termTargetId).toBe(11)
    expect(resolveEditorItemPreviewHref(filled, CATALOG)).toBe('/courses/?linh-vuc=fpv')

    const customLabelNode: NavEditorItemNode = {
      ...filled,
      label: 'Đào tạo FPV nâng cao',
    }
    const afterSwitch = applyTargetSelectionToItem(customLabelNode, {
      linkType: 'content',
      relationTo: 'courses',
      id: 101,
      defaultLabel: 'Flycam Cinematic',
    })
    expect(afterSwitch.label).toBe('Đào tạo FPV nâng cao')
    expect(resolveEditorItemPreviewHref(afterSwitch, CATALOG)).toBe('/courses/flycam-cinematic/')
    expect(getNavigationItemTypeLabel(afterSwitch)).toBe('Khóa học')
  })

  it('detects broken, deleted, draft, hidden, empty-course-term, and invalid-URL links', () => {
    const base: NavEditorItemNode = {
      clientId: 'base',
      label: 'Mục',
      linkType: 'url',
      termTargetId: null,
      contentTarget: null,
      pageTargetId: null,
      url: '/courses/',
      openInNewTab: false,
      visible: true,
      featureFlag: null,
      children: [],
    }

    expect(inspectNavigationItemHealth(base, CATALOG)).toBeNull()
    expect(
      inspectNavigationItemHealth({ ...base, linkType: 'term', termTargetId: 10 }, CATALOG),
    ).toBeNull()

    // Deleted term
    expect(
      inspectNavigationItemHealth({ ...base, linkType: 'term', termTargetId: 9999 }, CATALOG)?.code,
    ).toBe('deleted_target')

    // Hidden term
    expect(
      inspectNavigationItemHealth({ ...base, linkType: 'term', termTargetId: 13 }, CATALOG)?.code,
    ).toBe('hidden_term')

    // Course term with 0 published courses
    expect(
      inspectNavigationItemHealth({ ...base, linkType: 'term', termTargetId: 12 }, CATALOG)?.code,
    ).toBe('empty_course_term')

    // Draft content
    expect(
      inspectNavigationItemHealth(
        {
          ...base,
          linkType: 'content',
          contentTarget: { relationTo: 'posts', id: 202 },
        },
        CATALOG,
      )?.code,
    ).toBe('draft_target')

    // Deleted page
    expect(
      inspectNavigationItemHealth({ ...base, linkType: 'page', pageTargetId: 999 }, CATALOG)?.code,
    ).toBe('deleted_target')

    // Draft page
    expect(
      inspectNavigationItemHealth({ ...base, linkType: 'page', pageTargetId: 302 }, CATALOG)?.code,
    ).toBe('draft_target')

    // Invalid URL
    expect(
      inspectNavigationItemHealth({ ...base, linkType: 'url', url: 'javascript:alert(1)' }, CATALOG)
        ?.code,
    ).toBe('invalid_url')

    const summary = inspectNavigationTreeHealth(
      {
        header: [
          { ...base, clientId: 'ok-1' },
          { ...base, clientId: 'bad-term', linkType: 'term', termTargetId: 12 },
        ],
        footer: [
          {
            clientId: 'fc-1',
            title: 'Cột 1',
            visible: true,
            featureFlag: null,
            items: [{ ...base, clientId: 'bad-page', linkType: 'page', pageTargetId: 302 }],
          },
        ],
      },
      CATALOG,
    )
    expect(summary.total).toBe(2)
    expect(summary.header).toBe(1)
    expect(summary.footer).toBe(1)
  })

  it('computes feature-flag auto-hidden status and feeds live preview via resolveNavigation', () => {
    const storeItem: NavEditorItemNode = {
      clientId: 'store-1',
      label: 'BAY Store',
      linkType: 'url',
      termTargetId: null,
      contentTarget: null,
      pageTargetId: null,
      url: '/store/',
      openInNewTab: false,
      visible: true,
      featureFlag: 'store',
      children: [],
    }

    expect(getNavigationItemStatus(storeItem, DEFAULT_FEATURES)).toEqual({
      kind: 'feature-disabled',
      label: 'Tự ẩn – chờ bật tính năng BAY Store',
    })
    expect(getNavigationItemStatus(storeItem, { ...DEFAULT_FEATURES, store: true })).toEqual({
      kind: 'visible',
      label: 'Hiện',
    })
    expect(getNavigationItemStatus({ ...storeItem, visible: false }, DEFAULT_FEATURES)).toEqual({
      kind: 'hidden',
      label: 'Ẩn',
    })

    const tree: NavEditorTree = {
      header: [
        {
          ...storeItem,
          clientId: 'courses-1',
          label: 'Khóa học',
          url: '/courses/',
          featureFlag: null,
        },
        storeItem,
      ],
      footer: [],
    }

    const previewOff = resolveNavigation(editorTreeToRawNavigation(tree, CATALOG), DEFAULT_FEATURES)
    expect(previewOff.header.map((i) => i.label)).toEqual(['Khóa học'])

    const previewOn = resolveNavigation(editorTreeToRawNavigation(tree, CATALOG), {
      ...DEFAULT_FEATURES,
      store: true,
    })
    expect(previewOn.header.map((i) => i.label)).toEqual(['Khóa học', 'BAY Store'])
  })

  it('supports drag/drop reparenting (max 2 levels), keyboard reorder, batch quick-add, and cascade hide', () => {
    let seq = 1
    const mkId = () => `new-${seq++}`

    const initialTree: NavEditorTree = {
      header: [
        {
          clientId: 'p1',
          label: 'Khóa học',
          linkType: 'url',
          termTargetId: null,
          contentTarget: null,
          pageTargetId: null,
          url: '/courses/',
          openInNewTab: false,
          visible: true,
          featureFlag: null,
          children: [
            {
              clientId: 'c1',
              label: 'Flycam',
              linkType: 'term',
              termTargetId: 10,
              contentTarget: null,
              pageTargetId: null,
              url: '',
              openInNewTab: false,
              visible: true,
              featureFlag: null,
              children: [],
            },
          ],
        },
        {
          clientId: 'p2',
          label: 'Dự án',
          linkType: 'url',
          termTargetId: null,
          contentTarget: null,
          pageTargetId: null,
          url: '/projects/',
          openInNewTab: false,
          visible: true,
          featureFlag: null,
          children: [],
        },
      ],
      footer: [
        {
          clientId: 'col1',
          title: 'Khóa học',
          visible: true,
          featureFlag: null,
          items: [],
        },
        {
          clientId: 'col2',
          title: 'Thông tin',
          visible: true,
          featureFlag: null,
          items: [],
        },
      ],
    }

    // Batch quick-add FPV under "Khóa học"
    const qaHeader = quickAddTargetsToHeader(
      initialTree.header,
      [{ linkType: 'term', termTargetId: 11, defaultLabel: 'FPV' }],
      'p1',
      mkId,
    )
    expect(qaHeader.header[0]!.children.map((c) => c.label)).toEqual(['Flycam', 'FPV'])

    // Drag FPV before Flycam
    const fpvId = qaHeader.addedClientIds[0]!
    const reordered = moveHeaderItem(qaHeader.header, fpvId, {
      type: 'before',
      targetClientId: 'c1',
    })
    expect(reordered[0]!.children.map((c) => c.label)).toEqual(['FPV', 'Flycam'])

    // Max 2 levels: p1 (has children) CANNOT be nested inside p2
    const blocked = moveHeaderItem(reordered, 'p1', { type: 'inside', targetClientId: 'p2' })
    expect(blocked.map((i) => i.clientId)).toEqual(['p1', 'p2'])

    // Move child FPV to another parent p2
    const movedParent = moveHeaderItem(reordered, fpvId, { type: 'inside', targetClientId: 'p2' })
    expect(movedParent[0]!.children.map((c) => c.label)).toEqual(['Flycam'])
    expect(movedParent[1]!.children.map((c) => c.label)).toEqual(['FPV'])

    // Keyboard reorder root items
    const swappedRoot = reorderHeaderItemByDelta(movedParent, 'p2', -1)
    expect(swappedRoot.map((i) => i.clientId)).toEqual(['p2', 'p1'])

    // Cascade hide parent + children
    const hiddenCascade = setHeaderItemVisibility(reordered, 'p1', false, true)
    expect(hiddenCascade[0]!.visible).toBe(false)
    expect(hiddenCascade[0]!.children.every((c) => c.visible === false)).toBe(true)

    const hiddenParentOnly = setHeaderItemVisibility(reordered, 'p1', false, false)
    expect(hiddenParentOnly[0]!.visible).toBe(false)
    expect(hiddenParentOnly[0]!.children.every((c) => c.visible === true)).toBe(true)

    // Footer batch quick-add, move across columns, reorder columns
    const qaFooter = quickAddTargetsToFooter(
      initialTree.footer,
      [{ linkType: 'page', pageTargetId: 301, defaultLabel: 'Chính sách bảo mật' }],
      'col1',
      mkId,
    )
    const movedFooter = moveFooterItem(
      qaFooter.footer,
      qaFooter.addedClientIds[0]!,
      'col2',
      null,
      'end',
    )
    expect(movedFooter[0]!.items).toHaveLength(0)
    expect(movedFooter[1]!.items.map((i) => i.label)).toEqual(['Chính sách bảo mật'])

    const swappedCols = reorderFooterColumnByDelta(movedFooter, 'col2', -1)
    expect(swappedCols.map((c) => c.clientId)).toEqual(['col2', 'col1'])

    // Zod validation rejects unsafe URLs and accepts valid tree
    const validResult = navigationEditorTreeSchema.safeParse({
      header: reordered,
      footer: swappedCols,
    })
    expect(validResult.success).toBe(true)

    const invalidResult = navigationEditorTreeSchema.safeParse({
      header: [{ ...reordered[1]!, url: 'javascript:alert(1)' }],
      footer: [],
    })
    expect(invalidResult.success).toBe(false)
  })

  it('wires custom tree editor + advanced form view on Navigation global while preserving RBAC', () => {
    const editViews = Navigation.admin?.components?.views?.edit as
      Record<string, { Component?: unknown; path?: string }> | undefined
    expect(editViews?.default?.Component).toBe(
      './components/admin/NavigationEditorView#NavigationEditorView',
    )
    expect(editViews?.advanced?.Component).toBe(
      './components/admin/NavigationAdvancedFormView#NavigationAdvancedFormView',
    )
    expect(editViews?.advanced?.path).toBe('/form')

    const adminUser = { id: 1, roles: ['admin'], active: true }
    const editorUser = { id: 2, roles: ['editor'], active: true }
    const consultantUser = { id: 3, roles: ['consultant'], active: true }

    expect(canAccessNavigationEditor(adminUser)).toBe(true)
    expect(canAccessNavigationEditor(editorUser)).toBe(true)
    expect(canAccessNavigationEditor(consultantUser)).toBe(false)
    expect(canAccessNavigationEditor(null)).toBe(false)

    // Matches navigationGlobalAccess
    expect(navigationGlobalAccess.update({ req: { user: adminUser } } as never)).toBe(true)
    expect(navigationGlobalAccess.update({ req: { user: editorUser } } as never)).toBe(true)
    expect(navigationGlobalAccess.read({ req: { user: consultantUser } } as never)).toBe(false)
  })
})
