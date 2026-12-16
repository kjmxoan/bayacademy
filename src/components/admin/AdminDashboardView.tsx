import Link from 'next/link'
import type { CollectionSlug, ServerProps } from 'payload'
import { formatAdminURL } from 'payload/shared'
import React from 'react'

import { isAdminUser, isConsultantUser } from '@/access'
import {
  ADMIN_CUSTOM_NAV_ITEMS,
  ADMIN_ENTITY_DESCRIPTIONS,
  ADMIN_GROUP_LIST,
  type AdminGroup,
  DEFAULT_COLLAPSED_ADMIN_GROUPS,
  isCustomNavItemVisibleForUser,
} from '@/collections/admin-groups'
import {
  buildQuickActionsForUser,
  loadAdminGettingStarted,
  loadAdminTodayTasks,
  loadDashboardTodayTickets,
  UPCOMING_CLASSES_WINDOW_DAYS,
} from '@/lib/admin-dashboard'
import {
  buildDashboardSystemStatusSummary,
  buildSparklineSvgPaths,
  formatTodayTicketCountLabel,
} from '@/lib/admin-ui-helpers'
import { readBackupStatus } from '@/lib/backup-status'
import { getCrmDashboardAlerts } from '@/lib/crm-dashboard'
import { readSystemStatus } from '@/lib/system-status'
import { formatVnLongDate } from '@/lib/time'
import { getTranslation } from '@payloadcms/translations'
import { Gutter } from '@payloadcms/ui'
import { EntityType, type EntityToGroup, groupNavItems } from '@payloadcms/ui/shared'

import { AdminIcon } from './AdminNavIcons'
import { CrmDashboardAlertsClient } from './CrmDashboardAlertsClient'
import {
  type DashboardEntityCard,
  type DashboardEntityGroup,
  DashboardEntityGroupsClient,
} from './DashboardEntityGroupsClient'
import { DashboardGettingStartedClient } from './DashboardGettingStartedClient'
import { DashboardKpiCards } from './DashboardKpiCards'
import { DashboardWaitlistGroups } from './DashboardWaitlistGroups'

function formatRecordCountLabel(slug: string, count: number): string {
  const formatted = new Intl.NumberFormat('vi-VN').format(count)
  if (slug === 'registrations') return `${formatted} phiếu`
  if (slug === 'payments') return `${formatted} khoản`
  if (slug === 'courses') return `${formatted} khóa`
  if (slug === 'classes') return `${formatted} lớp`
  if (slug === 'posts') return `${formatted} bài`
  if (slug === 'users') return `${formatted} tài khoản`
  return `${formatted} mục`
}

function quickActionIconName(id: string): string {
  if (id === 'new_registrations') return 'registrations'
  if (id === 'create_course') return 'courses'
  if (id === 'create_class') return 'classes'
  if (id === 'create_post') return 'posts'
  if (id === 'edit_contact') return 'site-settings'
  return 'plus'
}

function SparklineSvg({ values, label }: { values: readonly number[]; label: string }) {
  const { linePath, areaPath } = buildSparklineSvgPaths(values, 64, 24)
  return (
    <svg viewBox="0 0 64 24" className="bay-sparkline" role="img" aria-label={label}>
      <title>{label}</title>
      <path d={areaPath} className="bay-sparkline-area" />
      <path d={linePath} className="bay-sparkline-line" />
    </svg>
  )
}

export async function AdminDashboardView(props: ServerProps) {
  const { i18n, payload, permissions, user, visibleEntities } = props

  if (!payload?.config || !user || user.active === false) {
    return null
  }

  const now = new Date()
  const adminRoute = payload.config.routes.admin
  const isAdmin = isAdminUser(user)
  const isCrmRole = isAdmin || isConsultantUser(user)

  const displayName =
    typeof user.name === 'string' && user.name.trim()
      ? user.name.trim()
      : typeof user.email === 'string' && user.email.trim()
        ? user.email.split('@')[0]!
        : 'bạn'
  const vnLongDate = formatVnLongDate(now)

  const systemStatusSummary = isAdmin
    ? buildDashboardSystemStatusSummary({
        systemSnapshot: readSystemStatus({ now }),
        backupSnapshot: readBackupStatus({ now }),
      })
    : null

  // 1. Load CRM alerts first (shared by overdue count, today tickets thresholds, and Alerts block)
  const alertsData = isCrmRole ? await getCrmDashboardAlerts(payload, { user, now }) : null

  const visibleCollectionSlugs = (visibleEntities?.collections ?? []) as CollectionSlug[]
  const visibleGlobalSlugs = visibleEntities?.globals ?? []

  // 2. Load today's tasks, today's actionable tickets, onboarding checklist (Admin), and live record counts
  const [todayTasks, todayTickets, gettingStarted, countEntries] = await Promise.all([
    loadAdminTodayTasks(payload, {
      user,
      overdueCount: alertsData?.totalAlerts ?? 0,
      now,
    }),
    isCrmRole
      ? loadDashboardTodayTickets(payload, {
          user,
          thresholds: alertsData?.thresholds,
          now,
          limit: 5,
        })
      : Promise.resolve(null),
    loadAdminGettingStarted(payload, user),
    Promise.all(
      visibleCollectionSlugs.map(async (slug) => {
        try {
          const res = await payload.count({
            collection: slug,
            user: user as never,
            overrideAccess: false,
          })
          return [slug, res.totalDocs] as const
        } catch {
          return [slug, null] as const
        }
      }),
    ),
  ])

  const countsBySlug = new Map<string, number | null>(countEntries)
  const quickActions = buildQuickActionsForUser(user)

  // 3. Build grouped entity cards in exact ADMIN_GROUP_LIST order
  const entitiesToGroup: EntityToGroup[] = [
    ...payload.config.collections
      .filter(({ slug }) => visibleCollectionSlugs.includes(slug as CollectionSlug))
      .map((collection): EntityToGroup => ({
        type: EntityType.collection,
        entity: collection,
      })),
    ...payload.config.globals
      .filter(({ slug }) => visibleGlobalSlugs.includes(slug))
      .map((global): EntityToGroup => ({
        type: EntityType.global,
        entity: global,
      })),
  ]
  const rawGroups = groupNavItems(entitiesToGroup, permissions!, i18n)

  const cardsByGroup = new Map<string, DashboardEntityCard[]>()

  for (const rawGroup of rawGroups) {
    const cards = cardsByGroup.get(rawGroup.label) ?? []
    for (const entity of rawGroup.entities) {
      const title = getTranslation(entity.label, i18n)
      if (entity.type === EntityType.collection) {
        const count = countsBySlug.get(entity.slug) ?? null
        const canCreate = Boolean(permissions?.collections?.[entity.slug]?.create)
        cards.push({
          id: entity.slug,
          kind: 'collection',
          title,
          description:
            ADMIN_ENTITY_DESCRIPTIONS[entity.slug] ?? `Quản lý danh sách ${title.toLowerCase()}.`,
          href: formatAdminURL({ adminRoute, path: `/collections/${entity.slug}` }),
          createHref: canCreate
            ? formatAdminURL({ adminRoute, path: `/collections/${entity.slug}/create` })
            : undefined,
          countLabel: count !== null ? formatRecordCountLabel(entity.slug, count) : null,
        })
      } else {
        cards.push({
          id: entity.slug,
          kind: 'global',
          title,
          description:
            ADMIN_ENTITY_DESCRIPTIONS[entity.slug] ?? `Thiết lập cấu hình ${title.toLowerCase()}.`,
          href: formatAdminURL({ adminRoute, path: `/globals/${entity.slug}` }),
          countLabel: 'Cài đặt',
        })
      }
    }
    cardsByGroup.set(rawGroup.label, cards)
  }

  for (const customItem of ADMIN_CUSTOM_NAV_ITEMS) {
    if (!isCustomNavItemVisibleForUser(customItem, user)) {
      continue
    }
    const cards = cardsByGroup.get(customItem.group) ?? []
    const card: DashboardEntityCard = {
      id: customItem.id,
      kind: 'custom',
      title: customItem.label,
      description: customItem.description,
      href: customItem.href,
      countLabel: customItem.id === 'admin-homepage-editor' ? 'Trực quan' : 'Công cụ',
    }
    if (customItem.position === 'start') {
      cards.unshift(card)
    } else {
      cards.push(card)
    }
    cardsByGroup.set(customItem.group, cards)
  }

  const orderedGroupLabels: string[] = [
    ...ADMIN_GROUP_LIST.filter((label) => (cardsByGroup.get(label)?.length ?? 0) > 0),
    ...Array.from(cardsByGroup.keys()).filter(
      (label) =>
        !(ADMIN_GROUP_LIST as readonly string[]).includes(label) &&
        (cardsByGroup.get(label)?.length ?? 0) > 0,
    ),
  ]

  const entityGroups: DashboardEntityGroup[] = orderedGroupLabels.map((label) => ({
    label,
    defaultCollapsed: DEFAULT_COLLAPSED_ADMIN_GROUPS.has(label as AdminGroup),
    cards: cardsByGroup.get(label) ?? [],
  }))

  const upcomingDateSummary =
    todayTasks.upcomingClasses.length > 0
      ? todayTasks.upcomingClasses
          .slice(0, 2)
          .map((cls) => cls.startDateLabel)
          .join(' – ')
      : 'Chưa có lớp trong 14 ngày tới'

  return (
    <Gutter className="dashboard bay-admin-dashboard">
      {/* 1. Greeting + Admin-only live system status line */}
      <header className="bay-dash-greeting-bar" data-testid="dashboard-greeting">
        <div className="bay-dash-greeting-main">
          <h1 className="bay-dash-greeting-title">
            Chào {displayName} · <span className="bay-dash-greeting-date">{vnLongDate}</span>
          </h1>
          {systemStatusSummary ? (
            <Link
              href="/admin/tinh-trang-he-thong"
              className={`bay-dash-sys-status bay-dash-sys-status--${systemStatusSummary.tone}`}
              data-testid="dashboard-system-status-link"
            >
              <span className="bay-dash-sys-dot" aria-hidden="true" />
              <span>
                Hệ thống: <strong>{systemStatusSummary.statusLabel}</strong>
                {systemStatusSummary.backupTimeLabel
                  ? ` · Sao lưu ${systemStatusSummary.backupTimeLabel}`
                  : ' · Xem tình trạng sao lưu'}
              </span>
            </Link>
          ) : null}
        </div>
      </header>

      {/* 2. Admin Onboarding: Bắt đầu sử dụng (compact 2-col, hideable, zero duplicate corner buttons) */}
      {gettingStarted ? <DashboardGettingStartedClient data={gettingStarted} /> : null}

      {/* 3. Five "Việc cần làm" KPI cards (tinted background ONLY when count > 0) */}
      <section
        className={`bay-today-cards-grid${todayTasks.canViewRegistrations ? ' bay-today-cards-grid--5' : ' bay-today-cards-grid--2'}`}
        data-testid="dashboard-today-tasks"
        aria-label="Việc cần làm hôm nay"
      >
        {todayTasks.canViewRegistrations ? (
          <>
            <Link
              href="/admin/collections/registrations?status=NEW"
              className={`bay-today-card${todayTasks.newUncalledCount > 0 ? ' bay-today-card--orange' : ''}`}
              data-testid="today-card-new-uncalled"
            >
              <div className="bay-today-card-top">
                <div className="bay-today-card-heading">
                  <span className="bay-today-card-label">Phiếu mới chưa gọi</span>
                  {todayTasks.newUncalledCount > 0 ? (
                    <span className="bay-today-micro-pill bay-today-micro-pill--orange">Mới</span>
                  ) : null}
                </div>
                <span className="bay-today-icon-box bay-today-icon-box--orange">
                  <AdminIcon name="phone" size={16} />
                </span>
              </div>

              <div className="bay-today-card-bottom">
                <div className="bay-today-card-metric">
                  <strong className="bay-today-card-value">{todayTasks.newUncalledCount}</strong>
                  <span className="bay-today-card-hint">
                    {todayTasks.newUncalledCount > 0 ? 'Gọi tư vấn ngay →' : 'Đã tiếp nhận toàn bộ'}
                  </span>
                </div>
                <SparklineSvg
                  values={todayTasks.newRegistrationsSparkline}
                  label={`Xu hướng 7 ngày phiếu mới: ${todayTasks.newRegistrationsSparkline.join(', ')}`}
                />
              </div>
            </Link>

            <Link
              href="/admin/collections/registrations"
              className={`bay-today-card${todayTasks.overdueCount > 0 ? ' bay-today-card--red' : ''}`}
              data-testid="today-card-overdue"
            >
              <div className="bay-today-card-top">
                <div className="bay-today-card-heading">
                  <span className="bay-today-card-label">Phiếu quá hạn</span>
                </div>
                <span className="bay-today-icon-box bay-today-icon-box--red">
                  <AdminIcon name="clock" size={16} />
                </span>
              </div>

              <div className="bay-today-card-bottom">
                <div className="bay-today-card-metric">
                  <strong className="bay-today-card-value">{todayTasks.overdueCount}</strong>
                  <span className="bay-today-card-hint">
                    {todayTasks.overdueCount > 0 ? 'Cần gọi & xử lý gấp →' : 'Không có phiếu gấp'}
                  </span>
                </div>
              </div>
            </Link>
          </>
        ) : null}

        <Link
          href="/admin/collections/classes?phase=upcoming"
          className={`bay-today-card${todayTasks.upcomingClassesCount > 0 ? ' bay-today-card--blue' : ''}`}
          data-testid="today-card-upcoming-classes"
        >
          <div className="bay-today-card-top">
            <div className="bay-today-card-heading">
              <span className="bay-today-card-label">Sắp khai giảng</span>
              <span className="bay-today-card-sub">({UPCOMING_CLASSES_WINDOW_DAYS} ngày)</span>
            </div>
            <span className="bay-today-icon-box bay-today-icon-box--blue">
              <AdminIcon name="calendar" size={16} />
            </span>
          </div>

          <div className="bay-today-card-bottom">
            <div className="bay-today-card-metric">
              <strong className="bay-today-card-value">{todayTasks.upcomingClassesCount}</strong>
              <span className="bay-today-card-hint">{upcomingDateSummary}</span>
            </div>
            <SparklineSvg
              values={todayTasks.upcomingClassesSparkline}
              label={`Xu hướng 7 ngày lớp sắp khai giảng: ${todayTasks.upcomingClassesSparkline.join(', ')}`}
            />
          </div>
        </Link>

        <Link
          href="/admin/collections/classes?phase=ongoing"
          className={`bay-today-card${todayTasks.ongoingClassesCount > 0 ? ' bay-today-card--green' : ''}`}
          data-testid="today-card-ongoing-classes"
        >
          <div className="bay-today-card-top">
            <div className="bay-today-card-heading">
              <span className="bay-today-card-label">Lớp đang đào tạo</span>
            </div>
            <span className="bay-today-icon-box bay-today-icon-box--green">
              <AdminIcon name="academic" size={16} />
            </span>
          </div>

          <div className="bay-today-card-bottom">
            <div className="bay-today-card-metric">
              <strong className="bay-today-card-value">{todayTasks.ongoingClassesCount}</strong>
              <span className="bay-today-card-hint">
                {todayTasks.ongoingClasses.length > 0
                  ? todayTasks.ongoingClasses.map((cls) => cls.name).join(' · ')
                  : 'Chưa có lớp'}
              </span>
            </div>
          </div>
        </Link>

        {todayTasks.canViewRegistrations ? (
          <Link
            href="/admin/collections/classes?phase=finished&uncompleted=1"
            className={`bay-today-card${todayTasks.uncompletedFinishedClassesCount > 0 ? ' bay-today-card--purple' : ''}`}
            data-testid="today-card-uncompleted-classes"
          >
            <div className="bay-today-card-top">
              <div className="bay-today-card-heading">
                <span className="bay-today-card-label">Lớp đã kết thúc chưa chốt</span>
              </div>
              <span className="bay-today-icon-box bay-today-icon-box--purple">
                <AdminIcon name="check-circle" size={16} />
              </span>
            </div>

            <div className="bay-today-card-bottom">
              <div className="bay-today-card-metric">
                <strong className="bay-today-card-value">
                  {todayTasks.uncompletedFinishedClassesCount}
                </strong>
                <span className="bay-today-card-hint">
                  {todayTasks.uncompletedFinishedClassesCount > 0
                    ? 'Mở danh sách chốt lớp →'
                    : 'Đã chốt hết'}
                </span>
              </div>
            </div>
          </Link>
        ) : null}
      </section>

      {/* 4. 30-day Overview KPIs + weekly SVG chart (Admin & Consultant only) */}
      {isCrmRole ? <DashboardKpiCards {...props} /> : null}

      {/* 5. Bottom 2/3 + 1/3 row: "Phiếu cần xử lý hôm nay" + "Thao tác nhanh" */}
      <div
        className={`bay-dash-split-row${todayTickets ? ' bay-dash-split-row--2-1' : ' bay-dash-split-row--single'}`}
      >
        {todayTickets ? (
          <section
            className="bay-card bay-today-tickets-card"
            data-testid="dashboard-today-tickets"
            aria-label="Phiếu cần xử lý hôm nay"
          >
            <div className="bay-card-header">
              <div>
                <h2 className="bay-card-title">Phiếu cần xử lý hôm nay</h2>
                <span className="bay-card-sub" data-testid="today-tickets-count">
                  {formatTodayTicketCountLabel(todayTickets.totalCount)}
                </span>
              </div>
              <Link
                href="/admin/collections/registrations"
                className="bay-text-link"
                data-testid="today-tickets-view-all"
              >
                Xem tất cả →
              </Link>
            </div>

            {todayTickets.items.length === 0 ? (
              <div className="bay-today-tickets-empty" data-testid="today-tickets-empty">
                Không có phiếu mới hoặc quá hạn cần xử lý hôm nay.
              </div>
            ) : (
              <div className="bay-today-tickets-table-wrap">
                <table className="bay-today-tickets-table">
                  <thead>
                    <tr>
                      <th>Mã phiếu</th>
                      <th>Học viên</th>
                      <th>Trạng thái</th>
                      <th>Ngày tạo</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {todayTickets.items.map((ticket) => (
                      <tr key={ticket.id} data-testid={`today-ticket-row-${ticket.code}`}>
                        <td>
                          <Link href={ticket.href} className="bay-ticket-code-link">
                            {ticket.code}
                          </Link>
                        </td>
                        <td className="bay-ticket-name-cell">{ticket.fullName}</td>
                        <td>
                          <span className={`bay-status-pill bay-status-pill--${ticket.tone}`}>
                            <span className="bay-status-pill-dot" aria-hidden="true" />
                            <span>{ticket.statusLabel}</span>
                          </span>
                        </td>
                        <td className="bay-ticket-date-cell">{ticket.createdAtLabel}</td>
                        <td className="bay-ticket-action-cell">
                          {ticket.callHref ? (
                            <a
                              href={ticket.callHref}
                              className="bay-ticket-call-link"
                              data-testid={`today-ticket-call-${ticket.code}`}
                            >
                              Gọi ngay
                            </a>
                          ) : (
                            <Link href={ticket.href} className="bay-ticket-call-link">
                              Mở phiếu
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : null}

        {quickActions.length > 0 ? (
          <section
            className="bay-card bay-quick-actions-card"
            data-testid="dashboard-quick-actions"
            aria-label="Thao tác nhanh"
          >
            <div className="bay-card-header">
              <h2 className="bay-card-title">Thao tác nhanh</h2>
            </div>

            <div className="bay-quick-actions-grid">
              {quickActions.map((action, index) => {
                const isLastOdd = quickActions.length % 2 === 1 && index === quickActions.length - 1
                return (
                  <Link
                    key={action.id}
                    href={action.href}
                    className={`bay-quick-tile${action.primary ? ' bay-quick-tile--primary' : ''}${isLastOdd ? ' bay-quick-tile--full' : ''}`}
                    data-testid={`quick-action-${action.id}`}
                  >
                    <span className="bay-quick-tile-icon">
                      <AdminIcon name={quickActionIconName(action.id)} size={18} />
                    </span>
                    <span className="bay-quick-tile-label">{action.label}</span>
                  </Link>
                )
              })}
            </div>
          </section>
        ) : null}
      </div>

      {/* 6. Existing CRM Alerts, Waitlist Ready Groups, and Entity Catalog below */}
      {alertsData ? <CrmDashboardAlertsClient initialData={alertsData} /> : null}
      {isCrmRole ? <DashboardWaitlistGroups {...props} /> : null}
      <DashboardEntityGroupsClient groups={entityGroups} />
    </Gutter>
  )
}
