'use client'

import Link from 'next/link'
import React, { useSyncExternalStore } from 'react'

import type { GettingStartedData } from '@/lib/admin-dashboard'

const STORAGE_KEY = 'bay_admin_getting_started_hidden'
const TOGGLE_EVENT = 'bay:getting-started-toggle'

function subscribeHidden(callback: () => void): () => void {
  window.addEventListener('storage', callback)
  window.addEventListener(TOGGLE_EVENT, callback)
  return () => {
    window.removeEventListener('storage', callback)
    window.removeEventListener(TOGGLE_EVENT, callback)
  }
}

function getHiddenSnapshot(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function getServerSnapshot(): boolean {
  return false
}

export interface DashboardGettingStartedClientProps {
  data: GettingStartedData
}

export function DashboardGettingStartedClient({ data }: DashboardGettingStartedClientProps) {
  const hidden = useSyncExternalStore(subscribeHidden, getHiddenSnapshot, getServerSnapshot)

  function handleToggle(nextHidden: boolean) {
    try {
      if (nextHidden) {
        window.localStorage.setItem(STORAGE_KEY, '1')
      } else {
        window.localStorage.removeItem(STORAGE_KEY)
      }
      window.dispatchEvent(new Event(TOGGLE_EVENT))
    } catch {
      // Ignore storage errors
    }
  }

  if (hidden) {
    return (
      <div className="bay-onboarding-collapsed" data-testid="dashboard-getting-started-collapsed">
        <span>
          Hướng dẫn <strong>Bắt đầu sử dụng</strong> ({data.completedCount}/{data.totalCount} mục đã
          hoàn tất) đang ẩn.
        </span>
        <button
          type="button"
          className="bay-reg-btn bay-reg-btn--sm"
          onClick={() => handleToggle(false)}
          data-testid="getting-started-show-btn"
        >
          Hiện lại hướng dẫn
        </button>
      </div>
    )
  }

  const progressPercent =
    data.totalCount > 0 ? Math.round((data.completedCount / data.totalCount) * 100) : 100

  return (
    <section
      className="bay-dash-section bay-onboarding-card"
      data-testid="dashboard-getting-started"
      aria-label="Hướng dẫn bắt đầu sử dụng website"
    >
      <div className="bay-dash-header">
        <div className="bay-dash-header-left">
          <h2>Bắt đầu sử dụng</h2>
          <span className="bay-onboarding-progress-pill" data-testid="getting-started-progress">
            {data.completedCount}/{data.totalCount} mục đã xong ({progressPercent}%)
          </span>
        </div>

        <div className="bay-dash-header-right">
          <button
            type="button"
            className="bay-reg-btn bay-reg-btn--sm"
            onClick={() => handleToggle(true)}
            data-testid="getting-started-dismiss-btn"
          >
            Ẩn hướng dẫn
          </button>
        </div>
      </div>

      <p className="bay-onboarding-intro">
        Hoàn thành lần lượt các bước bên dưới để thay dữ liệu mẫu, cập nhật thương hiệu và sẵn sàng
        đón học viên.
      </p>

      <div className="bay-onboarding-progress-bar" aria-hidden="true">
        <div className="bay-onboarding-progress-fill" style={{ width: `${progressPercent}%` }} />
      </div>

      <ul className="bay-onboarding-list">
        {data.items.map((item) => (
          <li
            key={item.id}
            className={`bay-onboarding-item${item.done ? ' bay-onboarding-item--done' : ''}`}
            data-testid={`getting-started-item-${item.id}`}
          >
            <div className="bay-onboarding-item-main">
              <span
                className={`bay-onboarding-status-icon${item.done ? ' bay-onboarding-status-icon--done' : ''}`}
                aria-hidden="true"
              >
                {item.done ? '✓' : '•'}
              </span>
              <div className="bay-onboarding-item-copy">
                <div className="bay-onboarding-item-title">{item.title}</div>
                <div className="bay-onboarding-item-desc">{item.description}</div>
              </div>
            </div>
            <Link
              href={item.href}
              className={`bay-reg-btn bay-reg-btn--sm${item.done ? '' : ' bay-reg-btn--primary'}`}
            >
              {item.done ? 'Xem lại' : item.actionLabel}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
