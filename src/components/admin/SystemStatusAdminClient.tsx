'use client'

import Link from 'next/link'
import React, { useState } from 'react'

import type {
  IntegrationCardItem,
  StatusChipLevel,
  SystemStatusDashboardSnapshot,
} from '@/lib/system-status'

interface SystemStatusAdminClientProps {
  initialSnapshot: SystemStatusDashboardSnapshot
}

function StatusChip({ status, label }: { status: StatusChipLevel; label: string }) {
  return (
    <span className={`bay-sys-chip bay-sys-chip--${status}`} data-status={status}>
      <span className="bay-sys-chip-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}

function IntegrationIcon({ icon }: { icon: IntegrationCardItem['icon'] }) {
  switch (icon) {
    case 'telegram':
      return (
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21.5 3.5L2.8 10.7c-.9.35-.88 1.62.03 1.94l4.6 1.6 1.75 5.25c.28.84 1.35 1.07 1.95.42l2.6-2.82 4.75 3.45c.72.52 1.74.14 1.93-.73L22.9 4.8c.18-.85-.62-1.57-1.4-1.3z" />
          <path d="M7.5 14.2L19 6.5" />
        </svg>
      )
    case 'vietqr':
      return (
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h3v3h-3zM20 14v3M14 20h7" />
        </svg>
      )
    case 'contact':
      return (
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
        </svg>
      )
    case 'backup_r2':
      return (
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M17.5 19H7a5 5 0 0 1-.5-9.97A6.5 6.5 0 0 1 19 10.5a4.5 4.5 0 0 1-1.5 8.5z" />
          <path d="M12 12v5" />
          <path d="M9.5 14.5L12 12l2.5 2.5" />
        </svg>
      )
    case 'healthwatch':
      return (
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
        </svg>
      )
    case 'gsc':
      return (
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.35-4.35" />
          <path d="M8 11h6M11 8v6" />
        </svg>
      )
    case 'ga4':
      return (
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 20h16" />
          <rect x="6" y="12" width="3" height="8" rx="1" />
          <rect x="11" y="8" width="3" height="12" rx="1" />
          <rect x="16" y="4" width="3" height="16" rx="1" />
        </svg>
      )
    case 'zalo_oa':
      return (
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
        </svg>
      )
  }
}

export function SystemStatusAdminClient({ initialSnapshot }: SystemStatusAdminClientProps) {
  const [snapshot, setSnapshot] = useState<SystemStatusDashboardSnapshot>(initialSnapshot)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const [telegramTesting, setTelegramTesting] = useState(false)
  const [telegramFeedback, setTelegramFeedback] = useState<{
    kind: 'success' | 'error'
    text: string
  } | null>(null)

  async function handleRefresh() {
    if (isRefreshing) return
    setIsRefreshing(true)
    setRefreshError(null)
    try {
      const res = await fetch('/api/admin/system-status', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      })
      const data = (await res.json()) as SystemStatusDashboardSnapshot & { error?: string }
      if (!res.ok) {
        setRefreshError(data.error ?? 'Không thể làm mới tình trạng hệ thống.')
        return
      }
      setSnapshot(data)
    } catch {
      setRefreshError('Mất kết nối khi làm mới tình trạng hệ thống.')
    } finally {
      setIsRefreshing(false)
    }
  }

  async function handleTelegramTest() {
    if (telegramTesting) return
    setTelegramTesting(true)
    setTelegramFeedback(null)
    try {
      const res = await fetch('/api/admin/system-status/telegram-test', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      })
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string }
      if (!res.ok || !data.ok) {
        setTelegramFeedback({
          kind: 'error',
          text: data.error ?? 'Gửi tin thử Telegram không thành công.',
        })
      } else {
        setTelegramFeedback({
          kind: 'success',
          text: data.message ?? 'Đã gửi tin nhắn kiểm tra tới nhóm Telegram.',
        })
      }
      await handleRefresh()
    } catch {
      setTelegramFeedback({
        kind: 'error',
        text: 'Không thể kết nối máy chủ để gửi tin thử Telegram.',
      })
    } finally {
      setTelegramTesting(false)
    }
  }

  return (
    <div className="bay-sys-page" data-testid="system-status-page">
      <header className="bay-sys-header">
        <div className="bay-sys-header-text">
          <h1>Tích hợp &amp; Tình trạng hệ thống</h1>
          <p className="bay-sys-subtitle">
            Theo dõi sức khỏe website, sao lưu, máy chủ và các kênh kết nối vận hành · Cập nhật
            (VN): <strong>{snapshot.generatedAtVn}</strong>
          </p>
        </div>

        <div className="bay-sys-header-actions">
          <button
            type="button"
            className="bay-sys-btn bay-sys-btn--secondary"
            onClick={() => void handleRefresh()}
            disabled={isRefreshing}
            data-testid="system-status-refresh-btn"
          >
            {isRefreshing ? 'Đang kiểm tra…' : 'Làm mới trạng thái'}
          </button>
        </div>
      </header>

      {refreshError ? (
        <div className="bay-sys-banner bay-sys-banner--error" role="alert">
          <strong>Lỗi tải dữ liệu:</strong> {refreshError}
        </div>
      ) : null}

      {snapshot.banner ? (
        <section
          className={`bay-sys-banner bay-sys-banner--${snapshot.banner.level}`}
          role="alert"
          data-testid="system-status-banner"
        >
          <div className="bay-sys-banner-title">{snapshot.banner.title}</div>
          <ul className="bay-sys-banner-list">
            {snapshot.banner.items.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Tổng quan 4 thành phần cốt lõi" className="bay-sys-section">
        <div className="bay-sys-overview-grid" data-testid="system-status-overview-grid">
          {snapshot.overviewCards.map((card) => (
            <article
              key={card.id}
              className="bay-sys-overview-card"
              data-testid={`overview-card-${card.id}`}
            >
              <div className="bay-sys-card-top">
                <h2 className="bay-sys-card-title">{card.title}</h2>
                <StatusChip status={card.status} label={card.statusLabel} />
              </div>
              <div className="bay-sys-primary-metric">{card.primaryMetric}</div>
              <ul className="bay-sys-detail-list">
                {card.details.map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="launch-readiness-heading"
        className="bay-sys-launch"
        data-testid="launch-readiness-section"
      >
        <div className="bay-sys-launch-head">
          <div className="bay-sys-group-head">
            <h2 id="launch-readiness-heading">Sẵn sàng ra mắt</h2>
            <p>
              Tự kiểm tra cấu hình môi trường, dữ liệu mẫu, tài khoản quản trị, cài đặt, trang pháp
              lý và nhận diện thương hiệu trước ngày công bố chính thức.
            </p>
          </div>
          <StatusChip
            status={snapshot.launchReadiness.isReady ? 'ok' : 'warn'}
            label={`Đạt ${snapshot.launchReadiness.passedCount}/${snapshot.launchReadiness.totalCount} mục`}
          />
        </div>

        <div className="bay-sys-launch-grid">
          {snapshot.launchReadiness.items.map((item) => (
            <article
              key={item.id}
              className="bay-sys-launch-card"
              data-testid={`launch-check-${item.id}`}
            >
              <div className="bay-sys-card-top">
                <h3 className="bay-sys-integration-title">{item.title}</h3>
                <StatusChip status={item.status} label={item.statusLabel} />
              </div>
              <p className="bay-sys-launch-summary">{item.summary}</p>
              <p className="bay-sys-launch-guidance">{item.guidance}</p>
              {item.actionHref && item.actionLabel ? (
                <div className="bay-sys-card-footer">
                  <Link href={item.actionHref} className="bay-sys-btn bay-sys-btn--secondary">
                    {item.actionLabel} →
                  </Link>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </section>

      <div className="bay-sys-groups">
        {snapshot.integrationGroups.map((group) => (
          <section
            key={group.id}
            className="bay-sys-group"
            data-testid={`integration-group-${group.id}`}
            aria-labelledby={`group-title-${group.id}`}
          >
            <div className="bay-sys-group-head">
              <h2 id={`group-title-${group.id}`}>{group.title}</h2>
              <p>{group.description}</p>
            </div>

            <div className="bay-sys-integration-grid">
              {group.items.map((item) => (
                <article
                  key={item.id}
                  className="bay-sys-integration-card"
                  data-testid={`integration-card-${item.id}`}
                >
                  <div className="bay-sys-integration-top">
                    <div className="bay-sys-integration-title-wrap">
                      <span className="bay-sys-icon-box">
                        <IntegrationIcon icon={item.icon} />
                      </span>
                      <h3 className="bay-sys-integration-title">{item.title}</h3>
                    </div>
                    <StatusChip status={item.status} label={item.statusLabel} />
                  </div>

                  <p className="bay-sys-integration-desc">{item.description}</p>

                  <ul className="bay-sys-meta-list">
                    {item.metaLines.map((line, idx) => (
                      <li key={idx}>{line}</li>
                    ))}
                  </ul>

                  {item.id === 'telegram' && telegramFeedback ? (
                    <div
                      className={`bay-sys-inline-feedback bay-sys-inline-feedback--${telegramFeedback.kind}`}
                      role="status"
                      data-testid="telegram-test-feedback"
                    >
                      {telegramFeedback.text}
                    </div>
                  ) : null}

                  <div className="bay-sys-card-footer">
                    {item.actionKind === 'telegram_test' ? (
                      <button
                        type="button"
                        className="bay-sys-btn bay-sys-btn--primary"
                        disabled={Boolean(item.actionDisabled) || telegramTesting}
                        onClick={() => void handleTelegramTest()}
                        data-testid="telegram-test-button"
                      >
                        {telegramTesting ? 'Đang gửi…' : item.actionLabel}
                      </button>
                    ) : item.actionKind === 'link' && item.actionHref ? (
                      <Link href={item.actionHref} className="bay-sys-btn bay-sys-btn--secondary">
                        {item.actionLabel} →
                      </Link>
                    ) : item.actionKind === 'external_guide' && item.actionHref ? (
                      <a
                        href={item.actionHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bay-sys-btn bay-sys-btn--ghost"
                      >
                        {item.actionLabel} ↗
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="bay-sys-btn bay-sys-btn--secondary"
                        disabled={isRefreshing}
                        onClick={() => void handleRefresh()}
                      >
                        {isRefreshing ? 'Đang kiểm tra…' : item.actionLabel}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
