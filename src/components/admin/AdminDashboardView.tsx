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
} from '@/collections/admin-groups'
import {
  buildQuickActionsForUser,
  loadAdminGettingStarted,
  loadAdminTodayTasks,
  UPCOMING_CLASSES_WINDOW_DAYS,
} from '@/lib/admin-dashboard'
import { getCrmDashboardAlerts } from '@/lib/crm-dashboard'
import { getTranslation } from '@payloadcms/translations'
import { Gutter } from '@payloadcms/ui'
import { EntityType, type EntityToGroup, groupNavItems } from '@payloadcms/ui/shared'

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

export async function AdminDashboardView(props: ServerProps) {
  const { i18n, payload, permissions, user, visibleEntities } = props

  if (!payload?.config || !user || user.active === false) {
    return null
  }

  const adminRoute = payload.config.routes.admin
  const isAdmin = isAdminUser(user)
  const isCrmRole = isAdmin || isConsultantUser(user)

  // 1. Load CRM alerts first (shared by "Việc cần làm hôm nay" AND CrmDashboardAlertsClient)
  const alertsData = isCrmRole ? await getCrmDashboardAlerts(payload, { user }) : null

  const visibleCollectionSlugs = (visibleEntities?.collections ?? []) as CollectionSlug[]
  const visibleGlobalSlugs = visibleEntities?.globals ?? []

  // 2. Load today's tasks, onboarding checklist (Admin), and live record counts in parallel
  const [todayTasks, gettingStarted, countEntries] = await Promise.all([
    loadAdminTodayTasks(payload, {
      user,
      overdueCount: alertsData?.totalAlerts ?? 0,
    }),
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

  if (isAdmin) {
    for (const customItem of ADMIN_CUSTOM_NAV_ITEMS) {
      const cards = cardsByGroup.get(customItem.group) ?? []
      cards.push({
        id: customItem.id,
        kind: 'custom',
        title: customItem.label,
        description: customItem.description,
        href: customItem.href,
        countLabel: 'Công cụ',
      })
      cardsByGroup.set(customItem.group, cards)
    }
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

  return (
    <Gutter className="dashboard bay-admin-dashboard">
      {/* 1. Top block: Việc cần làm hôm nay + Thao tác nhanh */}
      <section
        className="bay-dash-section bay-today-section"
        data-testid="dashboard-today-tasks"
        aria-label="Việc cần làm hôm nay"
      >
        <div className="bay-dash-header">
          <div className="bay-dash-header-left">
            <h1 className="bay-today-heading">Việc cần làm hôm nay</h1>
          </div>
          <span className="bay-today-subtitle">
            Cập nhật trực tiếp theo thời gian thực (giờ Việt Nam)
          </span>
        </div>

        <div className="bay-today-grid">
          {todayTasks.canViewRegistrations ? (
            <>
              <Link
                href="/admin/collections/registrations?status=NEW"
                className={`bay-today-card${todayTasks.newUncalledCount > 0 ? ' bay-today-card--highlight' : ''}`}
                data-testid="today-card-new-uncalled"
              >
                <span className="bay-today-card-label">Phiếu mới chưa gọi</span>
                <strong className="bay-today-card-value">{todayTasks.newUncalledCount}</strong>
                <span className="bay-today-card-hint">
                  {todayTasks.newUncalledCount > 0
                    ? 'Bấm để mở danh sách và gọi tư vấn ngay →'
                    : 'Tất cả phiếu mới đã được tiếp nhận'}
                </span>
              </Link>

              <Link
                href="/admin/collections/registrations"
                className={`bay-today-card${todayTasks.overdueCount > 0 ? ' bay-today-card--danger' : ''}`}
                data-testid="today-card-overdue"
              >
                <span className="bay-today-card-label">Phiếu quá hạn &amp; cần nhắc</span>
                <strong className="bay-today-card-value">{todayTasks.overdueCount}</strong>
                <span className="bay-today-card-hint">
                  {todayTasks.overdueCount > 0
                    ? 'Gồm phiếu quá hạn gọi, giữ chỗ lâu và đến hẹn gọi lại →'
                    : 'Không có phiếu quá hạn cần xử lý gấp'}
                </span>
              </Link>
            </>
          ) : null}

          <Link
            href="/admin/collections/classes?phase=upcoming"
            className="bay-today-card"
            data-testid="today-card-upcoming-classes"
          >
            <span className="bay-today-card-label">
              Lớp sắp khai giảng ({UPCOMING_CLASSES_WINDOW_DAYS} ngày tới)
            </span>
            <strong className="bay-today-card-value">{todayTasks.upcomingClassesCount}</strong>
            <span className="bay-today-card-hint">
              {todayTasks.upcomingClasses.length > 0
                ? todayTasks.upcomingClasses
                    .map((cls) => `${cls.name} (${cls.startDateLabel})`)
                    .join(' · ')
                : 'Chưa có lớp khai giảng trong 14 ngày tới'}
            </span>
          </Link>

          <Link
            href="/admin/collections/classes?phase=ongoing"
            className="bay-today-card"
            data-testid="today-card-ongoing-classes"
          >
            <span className="bay-today-card-label">Lớp đang đào tạo</span>
            <strong className="bay-today-card-value">{todayTasks.ongoingClassesCount}</strong>
            <span className="bay-today-card-hint">
              {todayTasks.ongoingClasses.length > 0
                ? todayTasks.ongoingClasses.map((cls) => cls.name).join(' · ')
                : 'Hiện chưa có lớp nào đang đào tạo'}
            </span>
          </Link>

          {todayTasks.canViewRegistrations ? (
            <Link
              href="/admin/collections/classes?phase=finished&uncompleted=1"
              className={`bay-today-card${todayTasks.uncompletedFinishedClassesCount > 0 ? ' bay-today-card--highlight' : ''}`}
              data-testid="today-card-uncompleted-classes"
            >
              <span className="bay-today-card-label">Lớp đã kết thúc chưa chốt</span>
              <strong className="bay-today-card-value">
                {todayTasks.uncompletedFinishedClassesCount}
              </strong>
              <span className="bay-today-card-hint">
                {todayTasks.uncompletedFinishedClassesCount > 0
                  ? 'Bấm để mở danh sách lớp cần chốt hoàn thành →'
                  : 'Tất cả lớp đã kết thúc đều đã chốt xong'}
              </span>
            </Link>
          ) : null}
        </div>

        {quickActions.length > 0 ? (
          <div className="bay-quick-actions" data-testid="dashboard-quick-actions">
            <span className="bay-quick-actions-label">Thao tác nhanh:</span>
            <div className="bay-quick-actions-row">
              {quickActions.map((action) => (
                <Link
                  key={action.id}
                  href={action.href}
                  className={`bay-reg-btn${action.primary ? ' bay-reg-btn--primary' : ''}`}
                  data-testid={`quick-action-${action.id}`}
                >
                  {action.label}
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* 2. Admin Onboarding: Bắt đầu sử dụng (ẩn được) */}
      {gettingStarted ? <DashboardGettingStartedClient data={gettingStarted} /> : null}

      {/* 3. Existing CRM Dashboard Blocks (Admin & Consultant only; strictly Alerts -> KPI -> Waitlist) */}
      {alertsData ? <CrmDashboardAlertsClient initialData={alertsData} /> : null}
      {isCrmRole ? <DashboardKpiCards {...props} /> : null}
      {isCrmRole ? <DashboardWaitlistGroups {...props} /> : null}

      {/* 4. Grouped Collections, Globals & Admin Tools with record counts + plain-Vietnamese descriptions */}
      <DashboardEntityGroupsClient groups={entityGroups} />
    </Gutter>
  )
}
