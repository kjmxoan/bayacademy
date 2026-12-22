'use client'

import { SetStepNav } from '@payloadcms/ui'
import Link from 'next/link'
import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'

import {
  countNavigationTreeChanges,
  getNavigationItemStatus,
  getNavigationItemTypeLabel,
  inspectNavigationTreeHealth,
  moveFooterItem,
  moveHeaderItem,
  type NavEditorFooterColumn,
  type NavEditorItemNode,
  type NavEditorTree,
  type NavHeaderDropPlacement,
  type NavTargetSelection,
  quickAddTargetsToFooter,
  quickAddTargetsToHeader,
  reorderFooterColumnByDelta,
  reorderFooterItemByDelta,
  reorderHeaderItemByDelta,
  setHeaderItemVisibility,
} from '@/domain/navigation'
import type { NavigationEditorViewData } from '@/lib/navigation-editor'
import { BAY_WORLD_HOME_LABEL_DEFAULT, formatDistance, normalizeZoneCode } from '@/lib/bay-world'

import { saveNavigationEditorAction } from './navigation-editor/actions'
import { NavigationItemInspector } from './navigation-editor/NavigationItemInspector'
import { NavigationPreviewBar } from './navigation-editor/NavigationPreviewBar'
import { NavigationQuickAddModal } from './navigation-editor/NavigationQuickAddModal'

export interface NavigationEditorClientProps {
  initialData: NavigationEditorViewData
  canAccessAdvancedMode?: boolean
}

interface SelectedItemLookup {
  scope: 'header' | 'footer'
  item: NavEditorItemNode
  parentClientId: string | null
  footerColClientId: string | null
  locationLabel: string
  isHeaderLevel1: boolean
  isHeaderLevel2: boolean
}

type DragPayload =
  | { kind: 'header'; clientId: string; hasChildren: boolean }
  | { kind: 'footer'; colClientId: string; clientId: string }

interface HeaderDropTarget {
  targetClientId: string
  type: 'before' | 'after' | 'inside'
}

interface FooterDropTarget {
  colClientId: string
  targetItemClientId: string | null
  position: 'before' | 'after' | 'end'
}

type PendingHideChildrenPrompt = {
  parentClientId: string
  parentLabel: string
  childCount: number
}

type PendingDeletePrompt =
  | { kind: 'header-item'; clientId: string; label: string; childCount: number }
  | { kind: 'footer-item'; colClientId: string; clientId: string; label: string }
  | { kind: 'footer-col'; colClientId: string; title: string; itemCount: number }

function cloneTree(tree: NavEditorTree): NavEditorTree {
  return {
    ...(tree.bayWorld
      ? {
          bayWorld: {
            enabled: tree.bayWorld.enabled === true,
            homeLabel: tree.bayWorld.homeLabel,
          },
        }
      : {
          bayWorld: {
            enabled: false,
            homeLabel: BAY_WORLD_HOME_LABEL_DEFAULT,
          },
        }),
    header: tree.header.map((item) => ({
      ...item,
      contentTarget: item.contentTarget ? { ...item.contentTarget } : null,
      children: item.children.map((child) => ({
        ...child,
        contentTarget: child.contentTarget ? { ...child.contentTarget } : null,
        children: [],
      })),
    })),
    footer: tree.footer.map((col) => ({
      ...col,
      items: col.items.map((item) => ({
        ...item,
        contentTarget: item.contentTarget ? { ...item.contentTarget } : null,
        children: [],
      })),
    })),
  }
}

function findSelectedItem(
  tree: NavEditorTree,
  selectedClientId: string | null,
): SelectedItemLookup | null {
  if (!selectedClientId) return null

  for (const item of tree.header) {
    if (item.clientId === selectedClientId) {
      return {
        scope: 'header',
        item,
        parentClientId: null,
        footerColClientId: null,
        locationLabel: 'Menu đầu trang · Cấp 1',
        isHeaderLevel1: true,
        isHeaderLevel2: false,
      }
    }
    for (const child of item.children) {
      if (child.clientId === selectedClientId) {
        return {
          scope: 'header',
          item: child,
          parentClientId: item.clientId,
          footerColClientId: null,
          locationLabel: `Menu đầu trang · Mục con của "${item.label.trim() || 'Chưa đặt tên'}"`,
          isHeaderLevel1: false,
          isHeaderLevel2: true,
        }
      }
    }
  }

  for (const col of tree.footer) {
    for (const item of col.items) {
      if (item.clientId === selectedClientId) {
        return {
          scope: 'footer',
          item,
          parentClientId: null,
          footerColClientId: col.clientId,
          locationLabel: `Chân trang · Cột "${col.title.trim() || 'Chưa đặt tên'}"`,
          isHeaderLevel1: false,
          isHeaderLevel2: false,
        }
      }
    }
  }

  return null
}

function getDefaultSelection(tree: NavEditorTree, mode: 'header' | 'footer'): string | null {
  if (mode === 'header') {
    return tree.header[0]?.clientId ?? null
  }
  for (const col of tree.footer) {
    if (col.items[0]) {
      return col.items[0].clientId
    }
  }
  return null
}

export function NavigationEditorClient({
  initialData,
  canAccessAdvancedMode = false,
}: NavigationEditorClientProps) {
  const [data, setData] = useState<NavigationEditorViewData>(initialData)
  const [baseline, setBaseline] = useState<NavEditorTree>(() => cloneTree(initialData.tree))
  const [draft, setDraft] = useState<NavEditorTree>(() => cloneTree(initialData.tree))

  const [mode, setMode] = useState<'header' | 'footer'>('header')
  const [selectedClientId, setSelectedClientId] = useState<string | null>(() =>
    getDefaultSelection(initialData.tree, 'header'),
  )
  const [isCompactViewport, setIsCompactViewport] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const [quickAddState, setQuickAddState] = useState<{
    open: boolean
    defaultParentClientId: string | null
    defaultFooterColClientId: string | null
  }>({ open: false, defaultParentClientId: null, defaultFooterColClientId: null })

  const [pendingHideChildren, setPendingHideChildren] = useState<PendingHideChildrenPrompt | null>(
    null,
  )
  const [pendingDelete, setPendingDelete] = useState<PendingDeletePrompt | null>(null)

  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null)
  const [headerDropTarget, setHeaderDropTarget] = useState<HeaderDropTarget | null>(null)
  const [footerDropTarget, setFooterDropTarget] = useState<FooterDropTarget | null>(null)

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [isPending, startTransition] = useTransition()

  const nextIdCounterRef = useRef(1)
  const createClientId = useCallback((prefix = 'nav-new') => {
    const seq = nextIdCounterRef.current
    nextIdCounterRef.current += 1
    return `${prefix}-${Date.now()}-${seq}`
  }, [])

  // Track tablet/mobile viewport (< 1024px) so inspector turns into a clean slide-over drawer at 768px
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(max-width: 1023px)')
    const sync = () => setIsCompactViewport(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (!drawerOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawerOpen])

  const changeCount = useMemo(() => countNavigationTreeChanges(baseline, draft), [baseline, draft])
  const health = useMemo(
    () => inspectNavigationTreeHealth(draft, data.catalog),
    [draft, data.catalog],
  )

  const selectedLookup = useMemo(
    () => findSelectedItem(draft, selectedClientId),
    [draft, selectedClientId],
  )

  const headerParents = useMemo(
    () => draft.header.map((item) => ({ clientId: item.clientId, label: item.label })),
    [draft.header],
  )

  const selectItem = useCallback(
    (clientId: string, openDrawerIfCompact = true) => {
      setSelectedClientId(clientId)
      if (isCompactViewport && openDrawerIfCompact) {
        setDrawerOpen(true)
      }
    },
    [isCompactViewport],
  )

  const handleModeSwitch = (nextMode: 'header' | 'footer') => {
    setMode(nextMode)
    setDrawerOpen(false)
    const current = findSelectedItem(draft, selectedClientId)
    if (!current || current.scope !== nextMode) {
      setSelectedClientId(getDefaultSelection(draft, nextMode))
    }
  }

  const handleJumpToNextWarning = () => {
    const issueIds = Object.keys(health.byClientId)
    if (issueIds.length === 0) return
    const currentIdx = selectedClientId ? issueIds.indexOf(selectedClientId) : -1
    const targetId = issueIds[(currentIdx + 1) % issueIds.length]!
    const lookup = findSelectedItem(draft, targetId)
    if (lookup) {
      setMode(lookup.scope)
      selectItem(targetId, true)
    }
  }

  const handleUndo = () => {
    const reverted = cloneTree(baseline)
    setDraft(reverted)
    setFeedback(null)
    if (!findSelectedItem(reverted, selectedClientId)) {
      setSelectedClientId(getDefaultSelection(reverted, mode))
      setDrawerOpen(false)
    }
  }

  const handleSave = () => {
    setFeedback(null)
    startTransition(async () => {
      const res = await saveNavigationEditorAction({ tree: draft })
      if (!res.ok) {
        setFeedback({ tone: 'error', text: res.error })
        return
      }
      setData(res.data)
      setBaseline(cloneTree(res.data.tree))
      setDraft(cloneTree(res.data.tree))
      if (!findSelectedItem(res.data.tree, selectedClientId)) {
        setSelectedClientId(getDefaultSelection(res.data.tree, mode))
      }
      setFeedback({
        tone: 'success',
        text: res.message ?? 'Đã lưu Menu điều hướng và cập nhật website.',
      })
    })
  }

  // ---- Item updates ----
  const updateItemById = useCallback(
    (clientId: string, updater: (node: NavEditorItemNode) => NavEditorItemNode) => {
      setDraft((prev) => ({
        header: prev.header.map((item) => {
          if (item.clientId === clientId) {
            return updater(item)
          }
          if (item.children.some((c) => c.clientId === clientId)) {
            return {
              ...item,
              children: item.children.map((c) => (c.clientId === clientId ? updater(c) : c)),
            }
          }
          return item
        }),
        footer: prev.footer.map((col) => ({
          ...col,
          items: col.items.map((item) => (item.clientId === clientId ? updater(item) : item)),
        })),
      }))
    },
    [],
  )

  const handleRequestToggleItemVisible = (lookup: SelectedItemLookup, nextVisible: boolean) => {
    if (lookup.isHeaderLevel1 && !nextVisible && lookup.item.children.length > 0) {
      setPendingHideChildren({
        parentClientId: lookup.item.clientId,
        parentLabel: lookup.item.label.trim() || 'Chưa đặt tên',
        childCount: lookup.item.children.length,
      })
      return
    }
    if (lookup.scope === 'header') {
      setDraft((prev) => ({
        ...prev,
        header: setHeaderItemVisibility(prev.header, lookup.item.clientId, nextVisible, false),
      }))
    } else {
      updateItemById(lookup.item.clientId, (node) => ({ ...node, visible: nextVisible }))
    }
  }

  const confirmHideChildren = (cascadeChildren: boolean) => {
    if (!pendingHideChildren) return
    const { parentClientId } = pendingHideChildren
    setDraft((prev) => ({
      ...prev,
      header: setHeaderItemVisibility(prev.header, parentClientId, false, cascadeChildren),
    }))
    setPendingHideChildren(null)
  }

  // ---- Add items / columns ----
  const handleAddHeaderItem = (parentClientId: string | null) => {
    const newId = createClientId('nav-header')
    const newNode: NavEditorItemNode = {
      clientId: newId,
      label: '',
      linkType: 'url',
      termTargetId: null,
      contentTarget: null,
      pageTargetId: null,
      url: '/',
      openInNewTab: false,
      visible: true,
      featureFlag: null,
      children: [],
    }
    setDraft((prev) => {
      if (!parentClientId) {
        return {
          ...prev,
          header: [...prev.header, newNode],
        }
      }
      return {
        ...prev,
        header: prev.header.map((item) =>
          item.clientId === parentClientId
            ? { ...item, children: [...item.children, newNode] }
            : item,
        ),
      }
    })
    selectItem(newId, true)
  }

  const handleAddFooterColumn = () => {
    const colId = createClientId('nav-fcol')
    const newCol: NavEditorFooterColumn = {
      clientId: colId,
      title: `Cột mới ${draft.footer.length + 1}`,
      visible: true,
      featureFlag: null,
      items: [],
    }
    setDraft((prev) => ({
      ...prev,
      footer: [...prev.footer, newCol],
    }))
  }

  const handleAddFooterItem = (colClientId: string) => {
    const newId = createClientId('nav-footer')
    const newNode: NavEditorItemNode = {
      clientId: newId,
      label: '',
      linkType: 'url',
      termTargetId: null,
      contentTarget: null,
      pageTargetId: null,
      url: '/',
      openInNewTab: false,
      visible: true,
      featureFlag: null,
      children: [],
    }
    setDraft((prev) => ({
      ...prev,
      footer: prev.footer.map((col) =>
        col.clientId === colClientId ? { ...col, items: [...col.items, newNode] } : col,
      ),
    }))
    selectItem(newId, true)
  }

  const handleQuickAddBatch = ({
    selections,
    destinationId,
  }: {
    selections: NavTargetSelection[]
    destinationId: string | null
  }) => {
    let firstAddedId: string | null = null
    setDraft((prev) => {
      if (mode === 'header') {
        const result = quickAddTargetsToHeader(prev.header, selections, destinationId, () =>
          createClientId('nav-qa'),
        )
        firstAddedId = result.addedClientIds[0] ?? null
        return { ...prev, header: result.header }
      }
      const targetColId = destinationId ?? prev.footer[0]?.clientId
      if (!targetColId) return prev
      const result = quickAddTargetsToFooter(prev.footer, selections, targetColId, () =>
        createClientId('nav-qa'),
      )
      firstAddedId = result.addedClientIds[0] ?? null
      return { ...prev, footer: result.footer }
    })

    setQuickAddState({ open: false, defaultParentClientId: null, defaultFooterColClientId: null })
    if (firstAddedId) {
      selectItem(firstAddedId, false)
    }
  }

  // ---- Confirm Delete ----
  const executePendingDelete = () => {
    if (!pendingDelete) return
    if (pendingDelete.kind === 'header-item') {
      const targetId = pendingDelete.clientId
      setDraft((prev) => ({
        ...prev,
        header: prev.header
          .filter((item) => item.clientId !== targetId)
          .map((item) => ({
            ...item,
            children: item.children.filter((c) => c.clientId !== targetId),
          })),
      }))
      if (selectedClientId === targetId) {
        setSelectedClientId(null)
        setDrawerOpen(false)
      }
    } else if (pendingDelete.kind === 'footer-item') {
      const { colClientId, clientId } = pendingDelete
      setDraft((prev) => ({
        ...prev,
        footer: prev.footer.map((col) =>
          col.clientId === colClientId
            ? { ...col, items: col.items.filter((i) => i.clientId !== clientId) }
            : col,
        ),
      }))
      if (selectedClientId === clientId) {
        setSelectedClientId(null)
        setDrawerOpen(false)
      }
    } else if (pendingDelete.kind === 'footer-col') {
      const { colClientId } = pendingDelete
      const deletedCol = draft.footer.find((c) => c.clientId === colClientId)
      const deletedItemIds = new Set((deletedCol?.items ?? []).map((i) => i.clientId))
      setDraft((prev) => ({
        ...prev,
        footer: prev.footer.filter((c) => c.clientId !== colClientId),
      }))
      if (selectedClientId && deletedItemIds.has(selectedClientId)) {
        setSelectedClientId(null)
        setDrawerOpen(false)
      }
    }
    setPendingDelete(null)
  }

  // ---- Header Drag & Drop ----
  const handleHeaderDragStart = (e: React.DragEvent, clientId: string, hasChildren: boolean) => {
    e.stopPropagation()
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', clientId)
    setDragPayload({ kind: 'header', clientId, hasChildren })
  }

  const handleHeaderDragOver = (
    e: React.DragEvent<HTMLDivElement>,
    targetClientId: string,
    isTargetLevel1: boolean,
  ) => {
    if (!dragPayload || dragPayload.kind !== 'header') return
    if (dragPayload.clientId === targetClientId) return
    e.preventDefault()
    e.stopPropagation()

    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5

    let dropType: 'before' | 'after' | 'inside'
    if (isTargetLevel1 && !dragPayload.hasChildren && ratio > 0.28 && ratio < 0.72) {
      dropType = 'inside'
    } else if (ratio < 0.5) {
      dropType = 'before'
    } else {
      dropType = 'after'
    }

    setHeaderDropTarget((prev) =>
      prev && prev.targetClientId === targetClientId && prev.type === dropType
        ? prev
        : { targetClientId, type: dropType },
    )
  }

  const handleHeaderDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!dragPayload || dragPayload.kind !== 'header' || !headerDropTarget) {
      setDragPayload(null)
      setHeaderDropTarget(null)
      return
    }
    const placement: NavHeaderDropPlacement = {
      type: headerDropTarget.type,
      targetClientId: headerDropTarget.targetClientId,
    }
    setDraft((prev) => ({
      ...prev,
      header: moveHeaderItem(prev.header, dragPayload.clientId, placement),
    }))
    setDragPayload(null)
    setHeaderDropTarget(null)
  }

  // ---- Footer Drag & Drop ----
  const handleFooterDragStart = (e: React.DragEvent, colClientId: string, clientId: string) => {
    e.stopPropagation()
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', clientId)
    setDragPayload({ kind: 'footer', colClientId, clientId })
  }

  const handleFooterItemDragOver = (
    e: React.DragEvent<HTMLDivElement>,
    colClientId: string,
    targetItemClientId: string,
  ) => {
    if (!dragPayload || dragPayload.kind !== 'footer') return
    if (dragPayload.clientId === targetItemClientId) return
    e.preventDefault()
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5
    const position: 'before' | 'after' = ratio < 0.5 ? 'before' : 'after'
    setFooterDropTarget((prev) =>
      prev &&
      prev.colClientId === colClientId &&
      prev.targetItemClientId === targetItemClientId &&
      prev.position === position
        ? prev
        : { colClientId, targetItemClientId, position },
    )
  }

  const handleFooterColumnDragOver = (e: React.DragEvent, colClientId: string) => {
    if (!dragPayload || dragPayload.kind !== 'footer') return
    e.preventDefault()
    setFooterDropTarget((prev) =>
      prev && prev.colClientId === colClientId && prev.position === 'end'
        ? prev
        : { colClientId, targetItemClientId: null, position: 'end' },
    )
  }

  const handleFooterDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!dragPayload || dragPayload.kind !== 'footer' || !footerDropTarget) {
      setDragPayload(null)
      setFooterDropTarget(null)
      return
    }
    setDraft((prev) => ({
      ...prev,
      footer: moveFooterItem(
        prev.footer,
        dragPayload.clientId,
        footerDropTarget.colClientId,
        footerDropTarget.targetItemClientId,
        footerDropTarget.position,
      ),
    }))
    setDragPayload(null)
    setFooterDropTarget(null)
  }

  const clearDragState = () => {
    setDragPayload(null)
    setHeaderDropTarget(null)
    setFooterDropTarget(null)
  }

  const handleMoveItemToParent = (clientId: string, targetParentClientId: string | null) => {
    setDraft((prev) => {
      const placement: NavHeaderDropPlacement = targetParentClientId
        ? { type: 'inside', targetClientId: targetParentClientId }
        : { type: 'root-end' }
      return {
        ...prev,
        header: moveHeaderItem(prev.header, clientId, placement),
      }
    })
  }

  const renderInspectorPanel = (inDrawer: boolean) => {
    if (!selectedLookup) {
      return (
        <div className="bay-nav-inspector-empty" data-testid="nav-inspector-empty">
          <div className="bay-nav-inspector-empty-title">Chọn một mục để chỉnh sửa</div>
          <p>
            Bấm vào bất kỳ mục nào trong cây menu bên trái để sửa nhãn, đường dẫn, hiển thị hoặc
            xóa.
          </p>
        </div>
      )
    }

    const issue = health.byClientId[selectedLookup.item.clientId] ?? null

    return (
      <NavigationItemInspector
        key={selectedLookup.item.clientId}
        item={selectedLookup.item}
        locationLabel={selectedLookup.locationLabel}
        isHeaderLevel1={selectedLookup.isHeaderLevel1}
        isHeaderLevel2={selectedLookup.isHeaderLevel2}
        hasChildren={selectedLookup.item.children.length > 0}
        headerParents={headerParents}
        currentParentClientId={selectedLookup.parentClientId}
        catalog={data.catalog}
        features={data.features}
        healthIssue={issue}
        isDrawer={inDrawer}
        onCloseDrawer={() => setDrawerOpen(false)}
        onUpdateItem={(next) => updateItemById(selectedLookup.item.clientId, () => next)}
        onRequestToggleVisible={(nextVisible) =>
          handleRequestToggleItemVisible(selectedLookup, nextVisible)
        }
        onRequestDelete={() => {
          if (selectedLookup.scope === 'header') {
            setPendingDelete({
              kind: 'header-item',
              clientId: selectedLookup.item.clientId,
              label: selectedLookup.item.label.trim() || 'Chưa đặt tên',
              childCount: selectedLookup.item.children.length,
            })
          } else if (selectedLookup.footerColClientId) {
            setPendingDelete({
              kind: 'footer-item',
              colClientId: selectedLookup.footerColClientId,
              clientId: selectedLookup.item.clientId,
              label: selectedLookup.item.label.trim() || 'Chưa đặt tên',
            })
          }
        }}
        onMoveToParent={
          selectedLookup.scope === 'header'
            ? (targetParentId) =>
                handleMoveItemToParent(selectedLookup.item.clientId, targetParentId)
            : undefined
        }
      />
    )
  }

  return (
    <div className="bay-nav-editor" data-testid="navigation-editor-page">
      <SetStepNav nav={[{ label: 'Menu điều hướng' }]} />

      {/* Sticky Top Header Bar */}
      <header className="bay-nav-sticky-header" data-testid="nav-sticky-header">
        <div className="bay-nav-header-main">
          <div className="bay-nav-header-title-row">
            <h1 className="bay-nav-editor-title">Menu điều hướng</h1>
            {health.total > 0 ? (
              <button
                type="button"
                className="bay-nav-health-pill"
                data-testid="nav-health-summary-pill"
                onClick={handleJumpToNextWarning}
                title="Bấm để nhảy tới mục có liên kết cần kiểm tra"
              >
                <span aria-hidden="true">!</span>
                <span>{health.total} liên kết cần kiểm tra</span>
              </button>
            ) : null}
          </div>
          <div className="bay-nav-header-sub-row">
            <p className="bay-nav-editor-subtitle">
              Sắp xếp trực quan thanh menu đầu trang (tối đa 2 cấp) và các cột liên kết ở chân
              trang.
            </p>
            {canAccessAdvancedMode ? (
              <Link
                href="/admin/globals/navigation/form"
                className="bay-nav-advanced-link"
                data-testid="nav-advanced-mode-link"
                prefetch={false}
              >
                Chế độ nâng cao
              </Link>
            ) : null}
          </div>
        </div>

        <div className="bay-nav-header-actions">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="bay-nav-btn-secondary"
            data-testid="nav-preview-web-link"
          >
            Xem trên web ↗
          </a>

          {changeCount > 0 ? (
            <div className="bay-nav-unsaved-cluster" data-testid="nav-unsaved-cluster">
              <span className="bay-nav-unsaved-badge" data-testid="nav-unsaved-badge">
                {changeCount} thay đổi chưa lưu
              </span>
              <button
                type="button"
                className="bay-nav-btn-ghost"
                data-testid="nav-undo-btn"
                disabled={isPending}
                onClick={handleUndo}
              >
                Hoàn tác
              </button>
            </div>
          ) : null}

          <button
            type="button"
            className="bay-home-btn-orange"
            data-testid="nav-save-btn"
            disabled={changeCount === 0 || isPending}
            onClick={handleSave}
          >
            {isPending ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
        </div>
      </header>

      {feedback ? (
        <div
          className={`bay-nav-toast bay-nav-toast--${feedback.tone}`}
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          data-testid="nav-editor-feedback"
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            className="bay-nav-toast-close"
            onClick={() => setFeedback(null)}
            aria-label="Đóng thông báo"
          >
            ×
          </button>
        </div>
      ) : null}

      {/* Mode Switch Tabs: Menu đầu trang | Chân trang (N cột) */}
      <div className="bay-nav-mode-bar" role="tablist" aria-label="Khu vực menu">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'header'}
          className={`bay-nav-mode-tab${mode === 'header' ? ' bay-nav-mode-tab--active' : ''}`}
          data-testid="nav-tab-header"
          onClick={() => handleModeSwitch('header')}
        >
          Menu đầu trang
          <span className="bay-nav-mode-count">{draft.header.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode === 'footer'}
          className={`bay-nav-mode-tab${mode === 'footer' ? ' bay-nav-mode-tab--active' : ''}`}
          data-testid="nav-tab-footer"
          onClick={() => handleModeSwitch('footer')}
        >
          Chân trang ({draft.footer.length} cột)
        </button>
      </div>

      {/* Global BAY World settings bar (applies to header navigation) */}
      {mode === 'header' ? (
        <section
          className="bay-nav-bayworld-card"
          data-testid="nav-bay-world-settings"
          aria-label="Cấu hình BAY World"
        >
          <div className="bay-nav-bayworld-head">
            <div>
              <h2 className="bay-nav-bayworld-title">BAY World</h2>
              <p className="bay-nav-bayworld-desc">
                Hiển thị chip khoảng cách D cạnh logo và nhãn khoảng cách khi rê vào từng mục menu
                khu vực.
              </p>
            </div>
            <label className="bay-home-checkbox-row bay-nav-bayworld-toggle">
              <input
                type="checkbox"
                checked={draft.bayWorld?.enabled === true}
                data-testid="nav-bay-world-enabled-checkbox"
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    bayWorld: {
                      enabled: e.target.checked,
                      homeLabel: prev.bayWorld?.homeLabel ?? BAY_WORLD_HOME_LABEL_DEFAULT,
                    },
                  }))
                }
              />
              <span>Bật lớp điều hướng BAY World trên web</span>
            </label>
          </div>
          <label className="bay-nav-bayworld-home-field">
            <span className="bay-nav-field-label">Nhãn điểm xuất phát (Homepoint)</span>
            <input
              type="text"
              className="bay-home-input"
              value={draft.bayWorld?.homeLabel ?? BAY_WORLD_HOME_LABEL_DEFAULT}
              placeholder="HOMEPOINT"
              maxLength={40}
              data-testid="nav-bay-world-home-label-input"
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  bayWorld: {
                    enabled: prev.bayWorld?.enabled === true,
                    homeLabel: e.target.value,
                  },
                }))
              }
            />
          </label>
        </section>
      ) : null}

      {/* Full-width Live Preview Bar */}
      <NavigationPreviewBar
        mode={mode}
        tree={draft}
        catalog={data.catalog}
        features={data.features}
        siteName={data.siteName}
        selectedItemClientId={selectedClientId}
        onSelectItem={(id) => selectItem(id, true)}
      />

      {/* Main Split Workspace: Left Tree + Right Sticky Inspector (or Drawer on < 1024px) */}
      <div className="bay-nav-workspace">
        {/* Left Column: Tree */}
        <section className="bay-nav-tree-card" aria-label="Cây menu điều hướng">
          <div className="bay-nav-tree-toolbar">
            <div className="bay-nav-tree-toolbar-left">
              <h2 className="bay-nav-tree-heading">
                {mode === 'header' ? 'Cấu trúc menu đầu trang' : 'Các cột menu chân trang'}
              </h2>
              <span className="bay-nav-tree-tip">Kéo ⠿ để đổi thứ tự hoặc dùng nút ↑ ↓</span>
            </div>

            <div className="bay-nav-tree-toolbar-actions">
              <button
                type="button"
                className="bay-nav-btn-navy"
                data-testid="nav-quick-add-btn"
                disabled={mode === 'footer' && draft.footer.length === 0}
                onClick={() =>
                  setQuickAddState({
                    open: true,
                    defaultParentClientId:
                      selectedLookup?.scope === 'header'
                        ? (selectedLookup.parentClientId ?? selectedLookup.item.clientId)
                        : null,
                    defaultFooterColClientId:
                      selectedLookup?.footerColClientId ?? draft.footer[0]?.clientId ?? null,
                  })
                }
              >
                ＋ Thêm nhanh
              </button>

              {mode === 'header' ? (
                <button
                  type="button"
                  className="bay-nav-btn-secondary"
                  data-testid="nav-add-header-item-btn"
                  onClick={() => handleAddHeaderItem(null)}
                >
                  ＋ Thêm mục
                </button>
              ) : (
                <button
                  type="button"
                  className="bay-nav-btn-secondary"
                  data-testid="nav-add-footer-col-btn"
                  onClick={handleAddFooterColumn}
                >
                  ＋ Thêm cột
                </button>
              )}
            </div>
          </div>

          {mode === 'header' ? (
            <div className="bay-nav-tree-list" data-testid="nav-header-tree">
              {draft.header.length === 0 ? (
                <div className="bay-nav-empty-state">
                  <p>Chưa có mục nào trong menu đầu trang.</p>
                  <button
                    type="button"
                    className="bay-home-btn-orange"
                    onClick={() => handleAddHeaderItem(null)}
                  >
                    ＋ Thêm mục đầu tiên
                  </button>
                </div>
              ) : (
                draft.header.map((item, idx) => {
                  const statusInfo = getNavigationItemStatus(item, data.features)
                  const issue = health.byClientId[item.clientId]
                  const isSelected = selectedClientId === item.clientId
                  const dropClass =
                    headerDropTarget?.targetClientId === item.clientId
                      ? ` bay-nav-row--drop-${headerDropTarget.type}`
                      : ''

                  return (
                    <div
                      key={item.clientId}
                      className="bay-nav-branch"
                      data-testid="nav-header-branch"
                      data-item-id={item.clientId}
                    >
                      <div
                        className={`bay-nav-row bay-nav-row--level1${
                          isSelected ? ' bay-nav-row--selected' : ''
                        }${!item.visible ? ' bay-nav-row--muted' : ''}${dropClass}`}
                        data-testid="nav-header-row-level1"
                        data-item-label={item.label}
                        draggable
                        onDragStart={(e) =>
                          handleHeaderDragStart(e, item.clientId, item.children.length > 0)
                        }
                        onDragOver={(e) => handleHeaderDragOver(e, item.clientId, true)}
                        onDrop={handleHeaderDrop}
                        onDragEnd={clearDragState}
                        onClick={() => selectItem(item.clientId, true)}
                      >
                        <span
                          className="bay-nav-drag-handle"
                          aria-hidden="true"
                          title="Kéo để sắp xếp"
                        >
                          ⠿
                        </span>

                        <div className="bay-nav-row-content">
                          <div className="bay-nav-row-title-line">
                            <span className="bay-nav-row-label">
                              {item.label.trim() || 'Chưa đặt tên'}
                            </span>
                            {issue ? (
                              <span
                                className="bay-nav-warning-chip"
                                title={issue.message}
                                data-testid="nav-row-warning"
                              >
                                ! Cần kiểm tra
                              </span>
                            ) : null}
                          </div>

                          <div className="bay-nav-row-chips">
                            <span className="bay-nav-type-chip">
                              {getNavigationItemTypeLabel(item)}
                            </span>
                            <span
                              className={`bay-nav-status-chip bay-nav-status-chip--${statusInfo.kind}`}
                              data-testid="nav-row-status"
                            >
                              {statusInfo.label}
                            </span>
                            {normalizeZoneCode(item.zoneCode) ? (
                              <span
                                className="bay-nav-zone-chip"
                                data-testid="nav-row-zone-chip"
                                title="Khu vực BAY World"
                              >
                                {normalizeZoneCode(item.zoneCode)}
                                {typeof item.distanceM === 'number' &&
                                Number.isFinite(item.distanceM)
                                  ? ` · ${formatDistance(item.distanceM)}`
                                  : ''}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div className="bay-nav-row-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="bay-nav-move-btn"
                            aria-label={`Di chuyển ${item.label || 'mục'} lên trên`}
                            title="Di chuyển lên"
                            disabled={idx === 0}
                            data-testid="nav-move-up-btn"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                header: reorderHeaderItemByDelta(prev.header, item.clientId, -1),
                              }))
                            }
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="bay-nav-move-btn"
                            aria-label={`Di chuyển ${item.label || 'mục'} xuống dưới`}
                            title="Di chuyển xuống"
                            disabled={idx === draft.header.length - 1}
                            data-testid="nav-move-down-btn"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                header: reorderHeaderItemByDelta(prev.header, item.clientId, 1),
                              }))
                            }
                          >
                            ↓
                          </button>
                        </div>
                      </div>

                      {/* Level 2 Children (indented) */}
                      <div className="bay-nav-children-wrap">
                        {item.children.map((child, childIdx) => {
                          const childStatus = getNavigationItemStatus(child, data.features)
                          const childIssue = health.byClientId[child.clientId]
                          const isChildSelected = selectedClientId === child.clientId
                          const childDropClass =
                            headerDropTarget?.targetClientId === child.clientId
                              ? ` bay-nav-row--drop-${headerDropTarget.type}`
                              : ''

                          return (
                            <div
                              key={child.clientId}
                              className={`bay-nav-row bay-nav-row--level2${
                                isChildSelected ? ' bay-nav-row--selected' : ''
                              }${!child.visible ? ' bay-nav-row--muted' : ''}${childDropClass}`}
                              data-testid="nav-header-row-level2"
                              data-item-id={child.clientId}
                              data-item-label={child.label}
                              draggable
                              onDragStart={(e) => handleHeaderDragStart(e, child.clientId, false)}
                              onDragOver={(e) => handleHeaderDragOver(e, child.clientId, false)}
                              onDrop={handleHeaderDrop}
                              onDragEnd={clearDragState}
                              onClick={() => selectItem(child.clientId, true)}
                            >
                              <span
                                className="bay-nav-drag-handle"
                                aria-hidden="true"
                                title="Kéo để sắp xếp hoặc chuyển sang mục cha khác"
                              >
                                ⠿
                              </span>

                              <div className="bay-nav-row-content">
                                <div className="bay-nav-row-title-line">
                                  <span className="bay-nav-row-label">
                                    {child.label.trim() || 'Chưa đặt tên'}
                                  </span>
                                  {childIssue ? (
                                    <span
                                      className="bay-nav-warning-chip"
                                      title={childIssue.message}
                                      data-testid="nav-row-warning"
                                    >
                                      ! Cần kiểm tra
                                    </span>
                                  ) : null}
                                </div>
                                <div className="bay-nav-row-chips">
                                  <span className="bay-nav-type-chip">
                                    {getNavigationItemTypeLabel(child)}
                                  </span>
                                  <span
                                    className={`bay-nav-status-chip bay-nav-status-chip--${childStatus.kind}`}
                                    data-testid="nav-row-status"
                                  >
                                    {childStatus.label}
                                  </span>
                                </div>
                              </div>

                              <div
                                className="bay-nav-row-actions"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className="bay-nav-move-btn"
                                  aria-label={`Di chuyển ${child.label || 'mục con'} lên trên`}
                                  title="Di chuyển lên"
                                  disabled={childIdx === 0}
                                  data-testid="nav-move-up-btn"
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      header: reorderHeaderItemByDelta(
                                        prev.header,
                                        child.clientId,
                                        -1,
                                      ),
                                    }))
                                  }
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  className="bay-nav-move-btn"
                                  aria-label={`Di chuyển ${child.label || 'mục con'} xuống dưới`}
                                  title="Di chuyển xuống"
                                  disabled={childIdx === item.children.length - 1}
                                  data-testid="nav-move-down-btn"
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      header: reorderHeaderItemByDelta(
                                        prev.header,
                                        child.clientId,
                                        1,
                                      ),
                                    }))
                                  }
                                >
                                  ↓
                                </button>
                              </div>
                            </div>
                          )
                        })}

                        <button
                          type="button"
                          className="bay-nav-add-child-btn"
                          data-testid="nav-add-child-btn"
                          onClick={() => handleAddHeaderItem(item.clientId)}
                        >
                          ＋ Thêm mục con
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          ) : (
            /* Footer Columns Tree */
            <div className="bay-nav-footer-tree" data-testid="nav-footer-tree">
              {draft.footer.length === 0 ? (
                <div className="bay-nav-empty-state">
                  <p>Chưa có cột menu nào ở chân trang.</p>
                  <button
                    type="button"
                    className="bay-home-btn-orange"
                    onClick={handleAddFooterColumn}
                  >
                    ＋ Thêm cột đầu tiên
                  </button>
                </div>
              ) : (
                draft.footer.map((col, colIdx) => {
                  const colStatus = getNavigationItemStatus(col, data.features)
                  const isColDropEnd =
                    footerDropTarget?.colClientId === col.clientId &&
                    footerDropTarget.position === 'end'

                  return (
                    <div
                      key={col.clientId}
                      className={`bay-nav-footer-col-card${
                        isColDropEnd ? ' bay-nav-footer-col-card--drop-end' : ''
                      }`}
                      data-testid="nav-footer-col-card"
                      data-col-id={col.clientId}
                      onDragOver={(e) => handleFooterColumnDragOver(e, col.clientId)}
                      onDrop={handleFooterDrop}
                    >
                      <div className="bay-nav-footer-col-head">
                        <div className="bay-nav-footer-col-title-wrap">
                          <input
                            type="text"
                            className="bay-nav-footer-col-input"
                            value={col.title}
                            aria-label="Tên cột chân trang"
                            placeholder="Nhập tiêu đề cột..."
                            data-testid="nav-footer-col-title-input"
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                footer: prev.footer.map((c) =>
                                  c.clientId === col.clientId ? { ...c, title: e.target.value } : c,
                                ),
                              }))
                            }
                          />
                          <button
                            type="button"
                            className={`bay-nav-status-chip bay-nav-status-chip--${colStatus.kind} bay-nav-status-chip--btn`}
                            title="Bấm để bật hoặc ẩn cả cột này"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                footer: prev.footer.map((c) =>
                                  c.clientId === col.clientId ? { ...c, visible: !c.visible } : c,
                                ),
                              }))
                            }
                          >
                            {colStatus.label}
                          </button>
                        </div>

                        <div className="bay-nav-footer-col-controls">
                          <button
                            type="button"
                            className="bay-nav-move-btn"
                            aria-label={`Di chuyển cột ${col.title || ''} lên trên`}
                            title="Di chuyển cột lên"
                            disabled={colIdx === 0}
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                footer: reorderFooterColumnByDelta(prev.footer, col.clientId, -1),
                              }))
                            }
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="bay-nav-move-btn"
                            aria-label={`Di chuyển cột ${col.title || ''} xuống dưới`}
                            title="Di chuyển cột xuống"
                            disabled={colIdx === draft.footer.length - 1}
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                footer: reorderFooterColumnByDelta(prev.footer, col.clientId, 1),
                              }))
                            }
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="bay-nav-btn-ghost-danger"
                            data-testid="nav-delete-footer-col-btn"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'footer-col',
                                colClientId: col.clientId,
                                title: col.title.trim() || 'Chưa đặt tên',
                                itemCount: col.items.length,
                              })
                            }
                          >
                            Xóa cột
                          </button>
                        </div>
                      </div>

                      <div className="bay-nav-footer-col-items">
                        {col.items.length === 0 ? (
                          <div className="bay-nav-col-empty">
                            Cột chưa có mục liên kết nào (sẽ tự ẩn trên website cho đến khi thêm
                            mục).
                          </div>
                        ) : (
                          col.items.map((item, itemIdx) => {
                            const statusInfo = getNavigationItemStatus(item, data.features)
                            const issue = health.byClientId[item.clientId]
                            const isSelected = selectedClientId === item.clientId
                            const itemDropClass =
                              footerDropTarget?.colClientId === col.clientId &&
                              footerDropTarget.targetItemClientId === item.clientId
                                ? ` bay-nav-row--drop-${footerDropTarget.position}`
                                : ''

                            return (
                              <div
                                key={item.clientId}
                                className={`bay-nav-row bay-nav-row--footer${
                                  isSelected ? ' bay-nav-row--selected' : ''
                                }${!item.visible ? ' bay-nav-row--muted' : ''}${itemDropClass}`}
                                data-testid="nav-footer-row"
                                data-item-id={item.clientId}
                                data-item-label={item.label}
                                draggable
                                onDragStart={(e) =>
                                  handleFooterDragStart(e, col.clientId, item.clientId)
                                }
                                onDragOver={(e) =>
                                  handleFooterItemDragOver(e, col.clientId, item.clientId)
                                }
                                onDrop={handleFooterDrop}
                                onDragEnd={clearDragState}
                                onClick={() => selectItem(item.clientId, true)}
                              >
                                <span
                                  className="bay-nav-drag-handle"
                                  aria-hidden="true"
                                  title="Kéo để sắp xếp hoặc chuyển sang cột khác"
                                >
                                  ⠿
                                </span>

                                <div className="bay-nav-row-content">
                                  <div className="bay-nav-row-title-line">
                                    <span className="bay-nav-row-label">
                                      {item.label.trim() || 'Chưa đặt tên'}
                                    </span>
                                    {issue ? (
                                      <span
                                        className="bay-nav-warning-chip"
                                        title={issue.message}
                                        data-testid="nav-row-warning"
                                      >
                                        ! Cần kiểm tra
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="bay-nav-row-chips">
                                    <span className="bay-nav-type-chip">
                                      {getNavigationItemTypeLabel(item)}
                                    </span>
                                    <span
                                      className={`bay-nav-status-chip bay-nav-status-chip--${statusInfo.kind}`}
                                      data-testid="nav-row-status"
                                    >
                                      {statusInfo.label}
                                    </span>
                                  </div>
                                </div>

                                <div
                                  className="bay-nav-row-actions"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    className="bay-nav-move-btn"
                                    aria-label={`Di chuyển ${item.label || 'mục'} lên trên`}
                                    title="Di chuyển lên"
                                    disabled={itemIdx === 0}
                                    data-testid="nav-move-up-btn"
                                    onClick={() =>
                                      setDraft((prev) => ({
                                        ...prev,
                                        footer: reorderFooterItemByDelta(
                                          prev.footer,
                                          col.clientId,
                                          item.clientId,
                                          -1,
                                        ),
                                      }))
                                    }
                                  >
                                    ↑
                                  </button>
                                  <button
                                    type="button"
                                    className="bay-nav-move-btn"
                                    aria-label={`Di chuyển ${item.label || 'mục'} xuống dưới`}
                                    title="Di chuyển xuống"
                                    disabled={itemIdx === col.items.length - 1}
                                    data-testid="nav-move-down-btn"
                                    onClick={() =>
                                      setDraft((prev) => ({
                                        ...prev,
                                        footer: reorderFooterItemByDelta(
                                          prev.footer,
                                          col.clientId,
                                          item.clientId,
                                          1,
                                        ),
                                      }))
                                    }
                                  >
                                    ↓
                                  </button>
                                </div>
                              </div>
                            )
                          })
                        )}

                        <button
                          type="button"
                          className="bay-nav-add-child-btn"
                          data-testid="nav-add-footer-item-btn"
                          onClick={() => handleAddFooterItem(col.clientId)}
                        >
                          ＋ Thêm mục vào cột này
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}
        </section>

        {/* Right Column (Desktop >= 1024px) */}
        {!isCompactViewport ? (
          <aside className="bay-nav-inspector-col" aria-label="Bảng chỉnh sửa mục menu">
            {renderInspectorPanel(false)}
          </aside>
        ) : null}
      </div>

      {/* Tablet / Mobile Drawer (< 1024px, including 768px) */}
      {isCompactViewport && drawerOpen && selectedLookup ? (
        <div
          className="bay-home-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Chỉnh sửa mục menu"
          data-testid="nav-inspector-drawer"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false)
          }}
        >
          <div className="bay-home-drawer bay-nav-drawer">{renderInspectorPanel(true)}</div>
        </div>
      ) : null}

      {/* Quick Add Modal (Mẫu 3) */}
      {quickAddState.open ? (
        <NavigationQuickAddModal
          mode={mode}
          headerItems={draft.header}
          footerColumns={draft.footer}
          defaultParentClientId={quickAddState.defaultParentClientId}
          defaultFooterColClientId={quickAddState.defaultFooterColClientId}
          catalog={data.catalog}
          onClose={() =>
            setQuickAddState({
              open: false,
              defaultParentClientId: null,
              defaultFooterColClientId: null,
            })
          }
          onAddBatch={handleQuickAddBatch}
        />
      ) : null}

      {/* Hide Parent With Children Confirmation Modal */}
      {pendingHideChildren ? (
        <div
          className="bay-nav-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bay-nav-hide-children-title"
          data-testid="nav-hide-children-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingHideChildren(null)
          }}
        >
          <div className="bay-nav-confirm-modal">
            <h2 id="bay-nav-hide-children-title" className="bay-nav-confirm-title">
              Ẩn cả {pendingHideChildren.childCount} mục con?
            </h2>
            <p className="bay-nav-confirm-desc">
              Mục <strong>{pendingHideChildren.parentLabel}</strong> đang có{' '}
              <strong>{pendingHideChildren.childCount}</strong> mục con. Khi ẩn mục cha, toàn bộ mục
              con sẽ không hiển thị trên thanh menu. Bạn có muốn chuyển trạng thái của cả{' '}
              {pendingHideChildren.childCount} mục con sang Ẩn luôn không?
            </p>
            <div className="bay-nav-confirm-actions">
              <button
                type="button"
                className="bay-nav-btn-secondary"
                onClick={() => setPendingHideChildren(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="bay-nav-btn-secondary"
                data-testid="nav-hide-children-parent-only"
                onClick={() => confirmHideChildren(false)}
              >
                Chỉ ẩn mục cha
              </button>
              <button
                type="button"
                className="bay-home-btn-orange"
                data-testid="nav-hide-children-yes"
                onClick={() => confirmHideChildren(true)}
              >
                Ẩn cả {pendingHideChildren.childCount} mục con
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Delete Confirmation Modal */}
      {pendingDelete ? (
        <div
          className="bay-nav-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bay-nav-delete-title"
          data-testid="nav-delete-confirm-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingDelete(null)
          }}
        >
          <div className="bay-nav-confirm-modal">
            <h2 id="bay-nav-delete-title" className="bay-nav-confirm-title">
              {pendingDelete.kind === 'footer-col'
                ? `Xóa cột "${pendingDelete.title}"?`
                : `Xóa mục "${pendingDelete.label}"?`}
            </h2>
            <p className="bay-nav-confirm-desc">
              {pendingDelete.kind === 'footer-col'
                ? pendingDelete.itemCount > 0
                  ? `Cột này có ${pendingDelete.itemCount} liên kết bên trong. Tất cả liên kết trong cột sẽ bị gỡ khỏi bản nháp.`
                  : 'Cột này sẽ bị gỡ khỏi danh sách cột chân trang.'
                : pendingDelete.kind === 'header-item' && pendingDelete.childCount > 0
                  ? `Mục này có ${pendingDelete.childCount} mục con bên dưới. Toàn bộ mục con cũng sẽ bị xóa.`
                  : 'Mục này sẽ bị xóa khỏi menu sau khi bạn bấm "Lưu thay đổi".'}
            </p>
            <div className="bay-nav-confirm-actions">
              <button
                type="button"
                className="bay-nav-btn-secondary"
                onClick={() => setPendingDelete(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="bay-home-btn-danger"
                data-testid="nav-delete-confirm-btn"
                onClick={executePendingDelete}
              >
                Xóa
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
