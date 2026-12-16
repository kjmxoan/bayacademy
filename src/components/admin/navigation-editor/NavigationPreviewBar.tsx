'use client'

import React, { useMemo, useState } from 'react'

import {
  editorTreeToRawNavigation,
  type NavEditorTree,
  type NavigationFeatures,
  type NavTargetCatalog,
  resolveNavigation,
} from '@/domain/navigation'

export interface NavigationPreviewBarProps {
  mode: 'header' | 'footer'
  tree: NavEditorTree
  catalog: NavTargetCatalog
  features: NavigationFeatures
  siteName: string
  selectedItemClientId: string | null
  onSelectItem: (clientId: string) => void
}

/**
 * UX-13: Full-width live preview strip ("XEM TRƯỚC") driven by the exact
 * production `resolveNavigation()` resolver from the current in-memory draft tree.
 * Hidden items, disabled feature flags, and unpublished/broken links do not appear.
 */
export function NavigationPreviewBar({
  mode,
  tree,
  catalog,
  features,
  siteName,
  selectedItemClientId,
  onSelectItem,
}: NavigationPreviewBarProps) {
  const [expandedHeaderId, setExpandedHeaderId] = useState<string | null>(null)

  const resolved = useMemo(
    () => resolveNavigation(editorTreeToRawNavigation(tree, catalog), features),
    [tree, catalog, features],
  )

  // Auto-highlight whichever parent contains the currently selected item
  const activeParentId = useMemo(() => {
    if (!selectedItemClientId) return null
    for (const item of resolved.header) {
      if (item.id === selectedItemClientId) {
        return item.children.length > 0 ? item.id : null
      }
      if (item.children.some((c) => c.id === selectedItemClientId)) {
        return item.id ?? null
      }
    }
    return null
  }, [resolved.header, selectedItemClientId])

  const openParentId = expandedHeaderId ?? activeParentId
  const openParent = useMemo(
    () => resolved.header.find((item) => item.id && item.id === openParentId) ?? null,
    [resolved.header, openParentId],
  )

  if (mode === 'header') {
    return (
      <section
        className="bay-nav-preview-card"
        data-testid="nav-live-preview"
        aria-label="Xem trước menu đầu trang"
      >
        <div className="bay-nav-preview-head">
          <div className="bay-nav-preview-head-left">
            <span className="bay-nav-preview-badge">XEM TRƯỚC</span>
            <span className="bay-nav-preview-caption">
              Thanh menu đầu trang trên website · {resolved.header.length} mục đang hiển thị (mục ẩn
              và mục chưa hợp lệ tự động không hiện)
            </span>
          </div>
        </div>

        <div className="bay-nav-preview-header-surface" data-testid="nav-preview-header-bar">
          <div className="bay-nav-preview-brand">
            <span className="bay-nav-preview-brand-mark" aria-hidden="true">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 3l9 15h-6l-3-5-3 5H3l9-15z" />
              </svg>
            </span>
            <span className="bay-nav-preview-brand-name">{siteName}</span>
          </div>

          <div className="bay-nav-preview-links" role="list">
            {resolved.header.length === 0 ? (
              <span className="bay-nav-preview-empty">
                Chưa có mục menu hợp lệ nào đang hiển thị.
              </span>
            ) : (
              resolved.header.map((item) => {
                const hasChildren = item.children.length > 0
                const isSelected = Boolean(
                  item.id &&
                  (item.id === selectedItemClientId ||
                    item.children.some((c) => c.id === selectedItemClientId)),
                )
                const isOpen = Boolean(item.id && item.id === openParentId)

                return (
                  <button
                    key={item.id ?? `${item.label}-${item.href}`}
                    type="button"
                    role="listitem"
                    className={`bay-nav-preview-link${isSelected ? ' bay-nav-preview-link--active' : ''}`}
                    data-testid="nav-preview-header-item"
                    onClick={() => {
                      if (item.id) {
                        onSelectItem(item.id)
                        if (hasChildren) {
                          setExpandedHeaderId((prev) =>
                            prev === item.id ? null : (item.id ?? null),
                          )
                        } else {
                          setExpandedHeaderId(null)
                        }
                      }
                    }}
                    title={item.href}
                  >
                    <span>{item.label}</span>
                    {hasChildren ? (
                      <span
                        className={`bay-nav-preview-chevron${isOpen ? ' bay-nav-preview-chevron--open' : ''}`}
                        aria-hidden="true"
                      >
                        ▾
                      </span>
                    ) : null}
                  </button>
                )
              })
            )}
          </div>

          <span className="bay-nav-preview-cta-pill" aria-hidden="true">
            Đăng ký học
          </span>
        </div>

        {openParent && openParent.children.length > 0 ? (
          <div className="bay-nav-preview-subbar" data-testid="nav-preview-header-dropdown">
            <span className="bay-nav-preview-subbar-label">
              Menu con của <strong>{openParent.label}</strong>:
            </span>
            <div className="bay-nav-preview-subbar-list">
              {openParent.children.map((child) => (
                <button
                  key={child.id ?? `${child.label}-${child.href}`}
                  type="button"
                  className={`bay-nav-preview-subitem${
                    child.id === selectedItemClientId ? ' bay-nav-preview-subitem--active' : ''
                  }`}
                  data-testid="nav-preview-header-child"
                  onClick={() => {
                    if (child.id) onSelectItem(child.id)
                  }}
                  title={child.href}
                >
                  {child.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>
    )
  }

  return (
    <section
      className="bay-nav-preview-card"
      data-testid="nav-live-preview"
      aria-label="Xem trước menu chân trang"
    >
      <div className="bay-nav-preview-head">
        <div className="bay-nav-preview-head-left">
          <span className="bay-nav-preview-badge">XEM TRƯỚC</span>
          <span className="bay-nav-preview-caption">
            Các cột liên kết ở chân trang · {resolved.footer.length} cột đang hiển thị (cột ẩn hoặc
            không còn liên kết hợp lệ tự động không hiện)
          </span>
        </div>
      </div>

      <div className="bay-nav-preview-footer-surface" data-testid="nav-preview-footer-bar">
        {resolved.footer.length === 0 ? (
          <div className="bay-nav-preview-footer-empty">
            Chưa có cột chân trang hợp lệ nào đang hiển thị.
          </div>
        ) : (
          <div className="bay-nav-preview-footer-cols">
            {resolved.footer.map((col) => (
              <div
                key={col.id ?? col.title}
                className="bay-nav-preview-footer-col"
                data-testid="nav-preview-footer-col"
              >
                <div className="bay-nav-preview-footer-col-title">{col.title}</div>
                <ul className="bay-nav-preview-footer-list">
                  {col.items.map((item) => (
                    <li key={item.id ?? `${item.label}-${item.href}`}>
                      <button
                        type="button"
                        className={`bay-nav-preview-footer-link${
                          item.id === selectedItemClientId
                            ? ' bay-nav-preview-footer-link--active'
                            : ''
                        }`}
                        data-testid="nav-preview-footer-item"
                        onClick={() => {
                          if (item.id) onSelectItem(item.id)
                        }}
                        title={item.href}
                      >
                        {item.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
