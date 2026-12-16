'use client'

import React, { useEffect, useMemo, useState } from 'react'

import {
  NAVIGATION_CONTENT_COLLECTION_LABELS,
  type NavEditorFooterColumn,
  type NavEditorItemNode,
  type NavigationContentCollection,
  type NavTargetCatalog,
  type NavTargetSelection,
  resolveEditorItemPreviewHref,
} from '@/domain/navigation'

export interface NavigationQuickAddModalProps {
  mode: 'header' | 'footer'
  headerItems: readonly NavEditorItemNode[]
  footerColumns: readonly NavEditorFooterColumn[]
  defaultParentClientId: string | null
  defaultFooterColClientId: string | null
  catalog: NavTargetCatalog
  onClose: () => void
  onAddBatch: (params: { selections: NavTargetSelection[]; destinationId: string | null }) => void
}

type QuickAddFilter = 'all' | 'term' | NavigationContentCollection | 'page'

interface QuickAddCandidate {
  key: string
  filterGroup: Exclude<QuickAddFilter, 'all'>
  typeLabel: string
  title: string
  meta: string
  previewHref: string | null
  warningLabel?: string
  selection: NavTargetSelection
  searchText: string
}

export function NavigationQuickAddModal({
  mode,
  headerItems,
  footerColumns,
  defaultParentClientId,
  defaultFooterColClientId,
  catalog,
  onClose,
  onAddBatch,
}: NavigationQuickAddModalProps) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<QuickAddFilter>('all')
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [destinationId, setDestinationId] = useState<string>(
    mode === 'header'
      ? (defaultParentClientId ?? '')
      : (defaultFooterColClientId ?? footerColumns[0]?.clientId ?? ''),
  )

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const candidates = useMemo<QuickAddCandidate[]>(() => {
    const list: QuickAddCandidate[] = []

    for (const term of catalog.terms) {
      const dummyNode: NavEditorItemNode = {
        clientId: `qa-term-${term.id}`,
        label: term.name,
        linkType: 'term',
        termTargetId: term.id,
        contentTarget: null,
        pageTargetId: null,
        url: '',
        openInNewTab: false,
        visible: true,
        featureFlag: null,
        children: [],
      }
      const metaParts: string[] = []
      if (term.vocabularyName) metaParts.push(term.vocabularyName)
      if (term.parentName) metaParts.push(`Thuộc: ${term.parentName}`)
      if (typeof term.publishedCourseCount === 'number') {
        metaParts.push(`${term.publishedCourseCount} khóa học`)
      }

      let warningLabel: string | undefined
      if (!term.visible || !term.vocabularyVisible) {
        warningLabel = 'Đang ẩn'
      } else if (term.appliesTo.includes('courses') && term.publishedCourseCount === 0) {
        warningLabel = '0 khóa xuất bản'
      }

      list.push({
        key: `term:${term.id}`,
        filterGroup: 'term',
        typeLabel: 'Phân loại',
        title: term.name,
        meta: metaParts.join(' · '),
        previewHref: resolveEditorItemPreviewHref(dummyNode, catalog),
        warningLabel,
        selection: {
          linkType: 'term',
          termTargetId: term.id,
          defaultLabel: term.name,
        },
        searchText:
          `${term.name} ${term.slug} ${term.vocabularyName ?? ''} ${term.parentName ?? ''} phân loại`.toLowerCase(),
      })
    }

    for (const doc of catalog.contents) {
      const dummyNode: NavEditorItemNode = {
        clientId: `qa-content-${doc.relationTo}-${doc.id}`,
        label: doc.title,
        linkType: 'content',
        termTargetId: null,
        contentTarget: { relationTo: doc.relationTo, id: doc.id },
        pageTargetId: null,
        url: '',
        openInNewTab: false,
        visible: true,
        featureFlag: null,
        children: [],
      }
      const collLabel = NAVIGATION_CONTENT_COLLECTION_LABELS[doc.relationTo]
      list.push({
        key: `content:${doc.relationTo}:${doc.id}`,
        filterGroup: doc.relationTo,
        typeLabel: collLabel,
        title: doc.title,
        meta: doc.slug,
        previewHref: resolveEditorItemPreviewHref(dummyNode, catalog),
        warningLabel: doc.status !== 'published' ? 'Bản nháp' : undefined,
        selection: {
          linkType: 'content',
          relationTo: doc.relationTo,
          id: doc.id,
          defaultLabel: doc.title,
        },
        searchText: `${doc.title} ${doc.slug} ${collLabel}`.toLowerCase(),
      })
    }

    for (const page of catalog.pages) {
      const dummyNode: NavEditorItemNode = {
        clientId: `qa-page-${page.id}`,
        label: page.title,
        linkType: 'page',
        termTargetId: null,
        contentTarget: null,
        pageTargetId: page.id,
        url: '',
        openInNewTab: false,
        visible: true,
        featureFlag: null,
        children: [],
      }
      list.push({
        key: `page:${page.id}`,
        filterGroup: 'page',
        typeLabel: 'Trang tĩnh',
        title: page.title,
        meta: page.slug,
        previewHref: resolveEditorItemPreviewHref(dummyNode, catalog),
        warningLabel: page.status !== 'published' ? 'Bản nháp' : undefined,
        selection: {
          linkType: 'page',
          pageTargetId: page.id,
          defaultLabel: page.title,
        },
        searchText: `${page.title} ${page.slug} trang tĩnh`.toLowerCase(),
      })
    }

    return list
  }, [catalog])

  const filteredCandidates = useMemo(() => {
    const q = query.trim().toLowerCase()
    return candidates.filter((item) => {
      if (filter !== 'all' && item.filterGroup !== filter) {
        return false
      }
      if (!q) return true
      return item.searchText.includes(q)
    })
  }, [candidates, query, filter])

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  const handleSubmit = () => {
    if (selectedKeys.length === 0) return
    const byKey = new Map(candidates.map((c) => [c.key, c.selection]))
    const selections = selectedKeys
      .map((key) => byKey.get(key))
      .filter((sel): sel is NavTargetSelection => Boolean(sel))
    if (selections.length === 0) return
    onAddBatch({
      selections,
      destinationId: destinationId || null,
    })
  }

  return (
    <div
      className="bay-nav-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bay-nav-quick-add-title"
      data-testid="nav-quick-add-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="bay-nav-modal">
        <div className="bay-nav-modal-header">
          <div>
            <div className="bay-nav-inspector-eyebrow">THÊM NHANH NHIỀU MỤC</div>
            <h2 id="bay-nav-quick-add-title" className="bay-nav-inspector-title">
              Chọn nội dung để đưa vào {mode === 'header' ? 'Menu đầu trang' : 'Chân trang'}
            </h2>
          </div>
          <button
            type="button"
            className="bay-home-drawer-close"
            onClick={onClose}
            aria-label="Đóng hộp Thêm nhanh"
          >
            ×
          </button>
        </div>

        <div className="bay-nav-modal-controls">
          <label className="bay-nav-field">
            <span className="bay-nav-field-label">
              {mode === 'header' ? 'Thêm vào vị trí' : 'Thêm vào cột chân trang'}
            </span>
            <select
              className="bay-home-select"
              value={destinationId}
              data-testid="nav-quick-add-destination"
              onChange={(e) => setDestinationId(e.target.value)}
            >
              {mode === 'header' ? (
                <>
                  <option value="">Cấp 1 (thanh menu chính)</option>
                  {headerItems.map((item) => (
                    <option key={item.clientId} value={item.clientId}>
                      Mục con của: {item.label.trim() || 'Chưa đặt tên'}
                    </option>
                  ))}
                </>
              ) : (
                footerColumns.map((col) => (
                  <option key={col.clientId} value={col.clientId}>
                    Cột: {col.title.trim() || 'Chưa đặt tên'}
                  </option>
                ))
              )}
            </select>
          </label>

          <input
            type="search"
            className="bay-home-input"
            value={query}
            placeholder="Tìm theo tên (ví dụ: FPV, Flycam, Dự án, Chính sách bảo mật...)"
            data-testid="nav-quick-add-search"
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />

          <div className="bay-nav-picker-tabs" role="tablist" aria-label="Lọc nhanh theo loại">
            {(
              [
                ['all', 'Tất cả'],
                ['term', 'Phân loại'],
                ['courses', 'Khóa học'],
                ['projects', 'Dự án'],
                ['posts', 'Bài viết'],
                ['services', 'Dịch vụ'],
                ['page', 'Trang tĩnh'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                className={`bay-nav-picker-tab${filter === key ? ' bay-nav-picker-tab--active' : ''}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="bay-nav-quick-add-list" data-testid="nav-quick-add-list">
          {filteredCandidates.length === 0 ? (
            <div className="bay-nav-picker-empty">Không tìm thấy nội dung phù hợp.</div>
          ) : (
            filteredCandidates.map((item) => {
              const checked = selectedKeys.includes(item.key)
              return (
                <label
                  key={item.key}
                  className={`bay-nav-quick-add-row${checked ? ' bay-nav-quick-add-row--checked' : ''}`}
                  data-testid={`nav-quick-add-option-${item.key}`}
                >
                  <input type="checkbox" checked={checked} onChange={() => toggleKey(item.key)} />
                  <span className="bay-nav-quick-add-row-info">
                    <span className="bay-nav-quick-add-row-title">{item.title}</span>
                    <span className="bay-nav-quick-add-row-meta">
                      {item.previewHref ?? item.meta}
                    </span>
                  </span>
                  <span className="bay-nav-picker-option-badges">
                    <span className="bay-nav-type-chip">{item.typeLabel}</span>
                    {item.warningLabel ? (
                      <span className="bay-nav-mini-badge bay-nav-mini-badge--warning">
                        {item.warningLabel}
                      </span>
                    ) : null}
                  </span>
                </label>
              )
            })
          )}
        </div>

        <div className="bay-nav-modal-footer">
          <span className="bay-nav-quick-add-count">
            Đã chọn <strong>{selectedKeys.length}</strong> mục
          </span>
          <div className="bay-nav-modal-footer-actions">
            <button type="button" className="bay-nav-btn-secondary" onClick={onClose}>
              Hủy
            </button>
            <button
              type="button"
              className="bay-home-btn-orange"
              disabled={
                selectedKeys.length === 0 || (mode === 'footer' && footerColumns.length === 0)
              }
              data-testid="nav-quick-add-submit"
              onClick={handleSubmit}
            >
              Thêm {selectedKeys.length > 0 ? `${selectedKeys.length} mục` : 'mục đã chọn'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
