'use client'

import React, { useMemo, useState } from 'react'

import {
  applyTargetSelectionToItem,
  findContentOption,
  findPageOption,
  findTermOption,
  getNavigationItemStatus,
  getNavigationItemTypeLabel,
  isSafeNavigationUrl,
  NAVIGATION_CONTENT_COLLECTION_LABELS,
  NAVIGATION_FEATURE_FLAG_LABELS,
  type NavEditorItemNode,
  type NavigationFeatureFlag,
  type NavigationFeatures,
  type NavItemHealthIssue,
  type NavTargetCatalog,
  type NavTargetSelection,
  resolveEditorItemPreviewHref,
} from '@/domain/navigation'
import {
  BAY_WORLD_DISTANCE_MAX_M,
  BAY_WORLD_DISTANCE_MIN_M,
  BAY_WORLD_DISTANCE_STEP_M,
  BAY_WORLD_HEADING_MAX_DEG,
  BAY_WORLD_HEADING_MIN_DEG,
  BAY_WORLD_ZONE_CODE_MAX_LENGTH,
  type BayWorldMapLabelSide,
  cardinal,
  formatDistance,
  normalizeMapLabelSide,
  normalizeZoneCode,
} from '@/lib/bay-world'

export interface NavigationItemInspectorProps {
  item: NavEditorItemNode
  locationLabel: string
  isHeaderLevel1: boolean
  isHeaderLevel2: boolean
  hasChildren: boolean
  headerParents: ReadonlyArray<{ clientId: string; label: string }>
  currentParentClientId: string | null
  catalog: NavTargetCatalog
  features: NavigationFeatures
  healthIssue: NavItemHealthIssue | null
  isDrawer?: boolean
  onCloseDrawer?: () => void
  onUpdateItem: (next: NavEditorItemNode) => void
  onRequestToggleVisible: (nextVisible: boolean) => void
  onRequestDelete: () => void
  onMoveToParent?: (targetParentClientId: string | null) => void
}

type TargetPickerFilter = 'all' | 'term' | 'content' | 'page' | 'url'

interface UnifiedSearchOption {
  key: string
  group: 'term' | 'content' | 'page'
  typeLabel: string
  title: string
  subtitle: string
  statusBadge?: { tone: 'warning' | 'muted'; text: string }
  selection: NavTargetSelection
  searchText: string
}

function looksLikeDirectUrl(value: string): boolean {
  const trimmed = value.trim()
  return trimmed.startsWith('/') || trimmed.startsWith('http://') || trimmed.startsWith('https://')
}

function getCurrentTargetSummary(item: NavEditorItemNode, catalog: NavTargetCatalog): string {
  switch (item.linkType) {
    case 'term': {
      const term = findTermOption(catalog, item.termTargetId)
      if (!term) return 'Chưa chọn phân loại đích'
      return term.vocabularyName ? `${term.name} (${term.vocabularyName})` : term.name
    }
    case 'content': {
      const doc = findContentOption(catalog, item.contentTarget)
      if (!doc) return 'Chưa chọn nội dung đích'
      return `${doc.title} (${NAVIGATION_CONTENT_COLLECTION_LABELS[doc.relationTo]})`
    }
    case 'page': {
      const page = findPageOption(catalog, item.pageTargetId)
      return page ? page.title : 'Chưa chọn trang tĩnh đích'
    }
    case 'url':
      return item.url.trim() || 'Chưa nhập đường dẫn'
  }
}

export function NavigationItemInspector({
  item,
  locationLabel,
  isHeaderLevel1,
  isHeaderLevel2,
  hasChildren,
  headerParents,
  currentParentClientId,
  catalog,
  features,
  healthIssue,
  isDrawer = false,
  onCloseDrawer,
  onUpdateItem,
  onRequestToggleVisible,
  onRequestDelete,
  onMoveToParent,
}: NavigationItemInspectorProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [pickerFilter, setPickerFilter] = useState<TargetPickerFilter>(
    item.linkType === 'url' ? 'url' : 'all',
  )
  const [pickerOpen, setPickerOpen] = useState(false)

  const previewHref = useMemo(() => resolveEditorItemPreviewHref(item, catalog), [item, catalog])
  const statusInfo = useMemo(() => getNavigationItemStatus(item, features), [item, features])
  const typeLabel = getNavigationItemTypeLabel(item)
  const currentTargetSummary = useMemo(
    () => getCurrentTargetSummary(item, catalog),
    [item, catalog],
  )

  const unifiedOptions = useMemo<UnifiedSearchOption[]>(() => {
    const list: UnifiedSearchOption[] = []

    for (const term of catalog.terms) {
      const subtitleParts: string[] = []
      if (term.vocabularyName) subtitleParts.push(term.vocabularyName)
      if (term.parentName) subtitleParts.push(`Thuộc: ${term.parentName}`)
      if (typeof term.publishedCourseCount === 'number') {
        subtitleParts.push(`${term.publishedCourseCount} khóa học`)
      }

      let statusBadge: UnifiedSearchOption['statusBadge']
      if (!term.visible || !term.vocabularyVisible) {
        statusBadge = { tone: 'warning', text: 'Đang ẩn' }
      } else if (term.appliesTo.includes('courses') && term.publishedCourseCount === 0) {
        statusBadge = { tone: 'warning', text: '0 khóa xuất bản' }
      }

      list.push({
        key: `term:${term.id}`,
        group: 'term',
        typeLabel: 'Phân loại',
        title: term.name,
        subtitle: subtitleParts.join(' · ') || term.slug,
        statusBadge,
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
      const collLabel = NAVIGATION_CONTENT_COLLECTION_LABELS[doc.relationTo]
      list.push({
        key: `content:${doc.relationTo}:${doc.id}`,
        group: 'content',
        typeLabel: collLabel,
        title: doc.title,
        subtitle: `/${doc.slug}`,
        statusBadge: doc.status !== 'published' ? { tone: 'warning', text: 'Bản nháp' } : undefined,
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
      list.push({
        key: `page:${page.id}`,
        group: 'page',
        typeLabel: 'Trang tĩnh',
        title: page.title,
        subtitle: `/p/${page.slug}/`,
        statusBadge:
          page.status !== 'published' ? { tone: 'warning', text: 'Bản nháp' } : undefined,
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

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return unifiedOptions
      .filter((opt) => {
        if (pickerFilter !== 'all' && pickerFilter !== 'url' && opt.group !== pickerFilter) {
          return false
        }
        if (!q) return true
        return opt.searchText.includes(q)
      })
      .slice(0, 30)
  }, [unifiedOptions, searchQuery, pickerFilter])

  const isSelectedOption = (opt: UnifiedSearchOption): boolean => {
    if (opt.selection.linkType === 'term' && item.linkType === 'term') {
      return String(item.termTargetId) === String(opt.selection.termTargetId)
    }
    if (opt.selection.linkType === 'content' && item.linkType === 'content') {
      return (
        item.contentTarget?.relationTo === opt.selection.relationTo &&
        String(item.contentTarget?.id) === String(opt.selection.id)
      )
    }
    if (opt.selection.linkType === 'page' && item.linkType === 'page') {
      return String(item.pageTargetId) === String(opt.selection.pageTargetId)
    }
    return false
  }

  const handleSelectTarget = (selection: NavTargetSelection) => {
    const updated = applyTargetSelectionToItem(item, selection)
    onUpdateItem(updated)
    setPickerOpen(false)
    setSearchQuery('')
  }

  const canReparent = Boolean(
    onMoveToParent &&
    ((isHeaderLevel1 && !hasChildren && headerParents.length > 1) || isHeaderLevel2),
  )

  return (
    <div className="bay-nav-inspector" data-testid="nav-item-inspector">
      <div className="bay-nav-inspector-head">
        <div>
          <div className="bay-nav-inspector-eyebrow">{locationLabel}</div>
          <h2 className="bay-nav-inspector-title">
            {item.label.trim() || 'Mục menu chưa đặt tên'}
          </h2>
        </div>
        <div className="bay-nav-inspector-head-right">
          <span
            className={`bay-nav-status-chip bay-nav-status-chip--${statusInfo.kind}`}
            data-testid="nav-inspector-status"
          >
            {statusInfo.label}
          </span>
          {isDrawer && onCloseDrawer ? (
            <button
              type="button"
              className="bay-home-drawer-close"
              onClick={onCloseDrawer}
              aria-label="Đóng bảng sửa"
              data-testid="nav-inspector-close"
            >
              ×
            </button>
          ) : null}
        </div>
      </div>

      {healthIssue ? (
        <div className="bay-nav-warning-banner" role="alert" data-testid="nav-inspector-warning">
          <span className="bay-nav-warning-icon" aria-hidden="true">
            !
          </span>
          <div>
            <strong>Liên kết cần kiểm tra</strong>
            <p>{healthIssue.message}</p>
          </div>
        </div>
      ) : null}

      <div className="bay-nav-inspector-body">
        {/* 1. Label */}
        <label className="bay-nav-field">
          <span className="bay-nav-field-label">
            Nhãn hiển thị <span className="bay-nav-required">*</span>
          </span>
          <input
            type="text"
            className="bay-home-input"
            value={item.label}
            placeholder="Ví dụ: Khóa học, Flycam, Dự án thực tế..."
            data-testid="nav-inspector-label-input"
            onChange={(e) => onUpdateItem({ ...item, label: e.target.value })}
          />
          <span className="bay-nav-field-hint">
            Để trống rồi chọn đích bên dưới sẽ tự điền theo tên nội dung.
          </span>
        </label>

        {/* 2. Unified "Liên kết tới" Picker */}
        <div className="bay-nav-field">
          <div className="bay-nav-field-label-row">
            <span className="bay-nav-field-label">
              Liên kết tới <span className="bay-nav-required">*</span>
            </span>
            <span className="bay-nav-type-chip">{typeLabel}</span>
          </div>

          <div className="bay-nav-target-current">
            <span className="bay-nav-target-current-text" title={currentTargetSummary}>
              {currentTargetSummary}
            </span>
            <button
              type="button"
              className="bay-nav-btn-ghost-sm"
              data-testid="nav-inspector-toggle-picker"
              onClick={() => setPickerOpen((prev) => !prev)}
            >
              {pickerOpen ? 'Thu gọn' : 'Đổi đích'}
            </button>
          </div>

          <div className="bay-nav-target-picker" data-testid="nav-unified-target-picker">
            <div className="bay-nav-picker-tabs" role="tablist" aria-label="Lọc loại đích">
              {(
                [
                  ['all', 'Tất cả'],
                  ['term', 'Phân loại'],
                  ['content', 'Nội dung'],
                  ['page', 'Trang tĩnh'],
                  ['url', 'Dán URL'],
                ] as const
              ).map(([tabKey, tabLabel]) => (
                <button
                  key={tabKey}
                  type="button"
                  role="tab"
                  aria-selected={pickerFilter === tabKey}
                  className={`bay-nav-picker-tab${pickerFilter === tabKey ? ' bay-nav-picker-tab--active' : ''}`}
                  onClick={() => {
                    setPickerFilter(tabKey)
                    setPickerOpen(true)
                  }}
                >
                  {tabLabel}
                </button>
              ))}
            </div>

            {pickerFilter === 'url' ? (
              <div className="bay-nav-url-inline">
                <input
                  type="text"
                  className="bay-home-input"
                  value={item.linkType === 'url' ? item.url : ''}
                  placeholder="/courses/ hoặc https://..."
                  data-testid="nav-inspector-url-input"
                  onChange={(e) =>
                    onUpdateItem({
                      ...item,
                      linkType: 'url',
                      termTargetId: null,
                      contentTarget: null,
                      pageTargetId: null,
                      url: e.target.value,
                    })
                  }
                />
                <span className="bay-nav-field-hint">
                  Chấp nhận đường dẫn nội bộ bắt đầu bằng <code>/</code> hoặc liên kết ngoài{' '}
                  <code>https://</code>.
                </span>
              </div>
            ) : (
              <>
                <input
                  type="search"
                  className="bay-home-input"
                  value={searchQuery}
                  placeholder="Tìm phân loại, khóa học, dự án, bài viết, trang tĩnh hoặc dán URL..."
                  data-testid="nav-inspector-target-search"
                  onFocus={() => setPickerOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setPickerOpen(true)
                  }}
                />

                {looksLikeDirectUrl(searchQuery) ? (
                  <button
                    type="button"
                    className="bay-nav-url-quick-apply"
                    data-testid="nav-inspector-apply-pasted-url"
                    onClick={() => {
                      if (isSafeNavigationUrl(searchQuery.trim())) {
                        handleSelectTarget({
                          linkType: 'url',
                          url: searchQuery.trim(),
                        })
                      }
                    }}
                    disabled={!isSafeNavigationUrl(searchQuery.trim())}
                  >
                    Dùng đường dẫn tùy chỉnh: <code>{searchQuery.trim()}</code>
                  </button>
                ) : null}

                {pickerOpen || searchQuery.trim().length > 0 ? (
                  <div
                    className="bay-nav-picker-results"
                    role="listbox"
                    aria-label="Danh sách đích liên kết"
                    data-testid="nav-inspector-target-results"
                  >
                    {filteredOptions.length === 0 ? (
                      <div className="bay-nav-picker-empty">
                        Không tìm thấy nội dung phù hợp. Bạn có thể chuyển sang tab{' '}
                        <strong>Dán URL</strong> để nhập đường dẫn trực tiếp.
                      </div>
                    ) : (
                      filteredOptions.map((opt) => {
                        const selected = isSelectedOption(opt)
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            className={`bay-nav-picker-option${selected ? ' bay-nav-picker-option--selected' : ''}`}
                            data-testid={`nav-target-option-${opt.key}`}
                            onClick={() => handleSelectTarget(opt.selection)}
                          >
                            <div className="bay-nav-picker-option-main">
                              <span className="bay-nav-picker-option-title">{opt.title}</span>
                              <span className="bay-nav-picker-option-sub">{opt.subtitle}</span>
                            </div>
                            <div className="bay-nav-picker-option-badges">
                              <span className="bay-nav-type-chip">{opt.typeLabel}</span>
                              {opt.statusBadge ? (
                                <span
                                  className={`bay-nav-mini-badge bay-nav-mini-badge--${opt.statusBadge.tone}`}
                                >
                                  {opt.statusBadge.text}
                                </span>
                              ) : null}
                            </div>
                          </button>
                        )
                      })
                    )}
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>

        {/* 3. Resolved Real Public URL Preview */}
        <div className="bay-nav-resolved-url" data-testid="nav-inspector-resolved-url">
          <span className="bay-nav-resolved-url-label">Đường dẫn sẽ hiển thị trên web:</span>
          {previewHref ? (
            <code className="bay-nav-resolved-url-code">{previewHref}</code>
          ) : (
            <span className="bay-nav-resolved-url-missing">Chưa tạo được đường dẫn hợp lệ</span>
          )}
        </div>

        {/* 4. Reparent helper (keyboard/touch accessible level switch for Header items) */}
        {canReparent && onMoveToParent ? (
          <label className="bay-nav-field">
            <span className="bay-nav-field-label">Vị trí trong cây menu</span>
            <select
              className="bay-home-select"
              value={currentParentClientId ?? ''}
              data-testid="nav-inspector-parent-select"
              onChange={(e) => onMoveToParent(e.target.value ? e.target.value : null)}
            >
              <option value="">Cấp 1 (thanh menu chính)</option>
              {headerParents
                .filter((p) => p.clientId !== item.clientId)
                .map((parent) => (
                  <option key={parent.clientId} value={parent.clientId}>
                    Mục con của: {parent.label || 'Chưa đặt tên'}
                  </option>
                ))}
            </select>
          </label>
        ) : null}

        {/* 5. Checkboxes: Open in new tab & Visible */}
        <div className="bay-nav-checkbox-group">
          <label className="bay-home-checkbox-row">
            <input
              type="checkbox"
              checked={item.openInNewTab}
              data-testid="nav-inspector-newtab-checkbox"
              onChange={(e) => onUpdateItem({ ...item, openInNewTab: e.target.checked })}
            />
            <span>Mở trong tab mới</span>
          </label>

          <label className="bay-home-checkbox-row">
            <input
              type="checkbox"
              checked={item.visible}
              data-testid="nav-inspector-visible-checkbox"
              onChange={(e) => onRequestToggleVisible(e.target.checked)}
            />
            <span>Hiển thị mục này trên website</span>
          </label>
        </div>

        {/* 6. Feature flag dependency */}
        <label className="bay-nav-field">
          <span className="bay-nav-field-label">Phụ thuộc tính năng</span>
          <select
            className="bay-home-select"
            value={item.featureFlag ?? ''}
            data-testid="nav-inspector-feature-select"
            onChange={(e) =>
              onUpdateItem({
                ...item,
                featureFlag: e.target.value ? (e.target.value as NavigationFeatureFlag) : null,
              })
            }
          >
            <option value="">Luôn hiển thị (không phụ thuộc)</option>
            {(Object.keys(NAVIGATION_FEATURE_FLAG_LABELS) as NavigationFeatureFlag[]).map(
              (flag) => (
                <option key={flag} value={flag}>
                  {NAVIGATION_FEATURE_FLAG_LABELS[flag]}
                  {features[flag] ? ' (đang bật)' : ' (đang tắt)'}
                </option>
              ),
            )}
          </select>
          {item.featureFlag && !features[item.featureFlag] ? (
            <span className="bay-nav-field-hint bay-nav-field-hint--amber">
              Tính năng {NAVIGATION_FEATURE_FLAG_LABELS[item.featureFlag]} đang tắt trong Cài đặt hệ
              thống — mục này sẽ tự ẩn trên web cho đến khi bật tính năng.
            </span>
          ) : null}
        </label>

        {/* 7. BAY World Zone (Header Level 1 ONLY) */}
        {isHeaderLevel1 ? (
          <details
            className="bay-nav-zone-collapsible"
            data-testid="nav-inspector-bay-world-zone"
            open={Boolean(normalizeZoneCode(item.zoneCode))}
          >
            <summary className="bay-nav-zone-summary">
              <span>Khu vực BAY World</span>
              {normalizeZoneCode(item.zoneCode) ? (
                <span className="bay-nav-zone-chip">
                  {normalizeZoneCode(item.zoneCode)}
                  {typeof item.distanceM === 'number' && Number.isFinite(item.distanceM)
                    ? ` · ${formatDistance(item.distanceM)}`
                    : ''}
                </span>
              ) : (
                <span className="bay-nav-zone-summary-empty">Chưa gán</span>
              )}
            </summary>

            <div className="bay-nav-zone-body">
              <label className="bay-nav-field">
                <span className="bay-nav-field-label">Mã khu vực (IN HOA)</span>
                <input
                  type="text"
                  className="bay-home-input bay-nav-zone-code-input"
                  value={item.zoneCode ?? ''}
                  maxLength={BAY_WORLD_ZONE_CODE_MAX_LENGTH}
                  placeholder="Ví dụ: TRAINING ZONE"
                  data-testid="nav-inspector-zone-code"
                  onChange={(e) =>
                    onUpdateItem({
                      ...item,
                      zoneCode: e.target.value.toUpperCase(),
                    })
                  }
                />
                <span className="bay-nav-field-hint">
                  Tự chuyển IN HOA, tối đa 24 ký tự. Để trống = mục này không phải khu vực.
                </span>
              </label>

              <div className="bay-nav-zone-grid">
                <label className="bay-nav-field">
                  <span className="bay-nav-field-label">Khoảng cách D (m)</span>
                  <input
                    type="number"
                    className="bay-home-input"
                    min={BAY_WORLD_DISTANCE_MIN_M}
                    max={BAY_WORLD_DISTANCE_MAX_M}
                    step={BAY_WORLD_DISTANCE_STEP_M}
                    value={
                      typeof item.distanceM === 'number' && Number.isFinite(item.distanceM)
                        ? item.distanceM
                        : ''
                    }
                    placeholder="450"
                    data-testid="nav-inspector-zone-distance"
                    onChange={(e) => {
                      const raw = e.target.value.trim()
                      onUpdateItem({
                        ...item,
                        distanceM: raw === '' ? null : Number(raw),
                      })
                    }}
                  />
                  <span className="bay-nav-field-hint">50–5000 m (bước 50)</span>
                </label>

                <label className="bay-nav-field">
                  <span className="bay-nav-field-label">
                    Hướng (độ)
                    {typeof item.headingDeg === 'number' && Number.isFinite(item.headingDeg)
                      ? ` · ${cardinal(item.headingDeg)}`
                      : ''}
                  </span>
                  <input
                    type="number"
                    className="bay-home-input"
                    min={BAY_WORLD_HEADING_MIN_DEG}
                    max={BAY_WORLD_HEADING_MAX_DEG}
                    step={1}
                    value={
                      typeof item.headingDeg === 'number' && Number.isFinite(item.headingDeg)
                        ? item.headingDeg
                        : ''
                    }
                    placeholder="315"
                    data-testid="nav-inspector-zone-heading"
                    onChange={(e) => {
                      const raw = e.target.value.trim()
                      onUpdateItem({
                        ...item,
                        headingDeg: raw === '' ? null : Number(raw),
                      })
                    }}
                  />
                  <span className="bay-nav-field-hint">0–359° (0° = Bắc)</span>
                </label>
              </div>

              <label className="bay-nav-field">
                <span className="bay-nav-field-label">Vị trí nhãn trên bản đồ</span>
                <select
                  className="bay-home-select"
                  value={normalizeMapLabelSide(item.mapLabelSide)}
                  data-testid="nav-inspector-zone-side"
                  onChange={(e) =>
                    onUpdateItem({
                      ...item,
                      mapLabelSide: e.target.value as BayWorldMapLabelSide,
                    })
                  }
                >
                  <option value="right">Bên phải</option>
                  <option value="left">Bên trái</option>
                  <option value="below">Bên dưới</option>
                </select>
              </label>
            </div>
          </details>
        ) : null}
      </div>

      <div className="bay-nav-inspector-footer">
        <button
          type="button"
          className="bay-nav-btn-secondary"
          data-testid="nav-inspector-hide-btn"
          onClick={() => onRequestToggleVisible(!item.visible)}
        >
          {item.visible ? 'Ẩn mục' : 'Hiện lại mục'}
        </button>
        <button
          type="button"
          className="bay-home-btn-danger"
          data-testid="nav-inspector-delete-btn"
          onClick={onRequestDelete}
        >
          Xóa mục
        </button>
      </div>
    </div>
  )
}
