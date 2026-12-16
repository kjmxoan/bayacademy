'use client'

import Link from 'next/link'
import React, { useEffect, useRef, useState } from 'react'

import type { AdminHeaderCreateItem } from '@/lib/admin-ui-helpers'

import { AdminIcon } from './AdminNavIcons'

export interface AdminHeaderCreateMenuClientProps {
  items: AdminHeaderCreateItem[]
}

export function AdminHeaderCreateMenuClient({ items }: AdminHeaderCreateMenuClientProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div className="bay-header-create" ref={containerRef}>
      <button
        type="button"
        className="bay-btn-navy bay-header-create-btn"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
        data-testid="header-create-new-btn"
      >
        <AdminIcon name="plus" size={15} />
        <span>Thêm mới</span>
        <AdminIcon name="chevron-down" size={14} className="bay-header-create-caret" />
      </button>

      {open ? (
        <div
          className="bay-header-create-menu"
          role="menu"
          aria-label="Tạo mới nhanh"
          data-testid="header-create-new-menu"
        >
          {items.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              role="menuitem"
              className="bay-header-create-item"
              onClick={() => setOpen(false)}
              data-testid={`header-create-item-${item.id}`}
            >
              <AdminIcon
                name={
                  item.id === 'course'
                    ? 'courses'
                    : item.id === 'class'
                      ? 'classes'
                      : item.id === 'post'
                        ? 'posts'
                        : 'registrations'
                }
                size={15}
                className="bay-header-create-item-icon"
              />
              <span>{item.label}</span>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  )
}
