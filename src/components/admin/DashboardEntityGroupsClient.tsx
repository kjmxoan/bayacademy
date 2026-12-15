'use client'

import Link from 'next/link'
import React, { useState } from 'react'

export interface DashboardEntityCard {
  id: string
  kind: 'collection' | 'global' | 'custom'
  title: string
  description: string
  href: string
  createHref?: string
  countLabel: string | null
  testId?: string
}

export interface DashboardEntityGroup {
  label: string
  defaultCollapsed: boolean
  cards: DashboardEntityCard[]
}

export interface DashboardEntityGroupsClientProps {
  groups: DashboardEntityGroup[]
}

export function DashboardEntityGroupsClient({ groups }: DashboardEntityGroupsClientProps) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {}
    for (const group of groups) {
      initial[group.label] = !group.defaultCollapsed
    }
    return initial
  })

  function toggleGroup(label: string) {
    setOpenGroups((prev) => ({
      ...prev,
      [label]: !prev[label],
    }))
  }

  return (
    <div className="bay-entity-groups" data-testid="dashboard-entity-groups">
      {groups.map((group) => {
        const isOpen = openGroups[group.label] ?? !group.defaultCollapsed
        return (
          <section
            key={group.label}
            className={`bay-entity-group${isOpen ? '' : ' bay-entity-group--collapsed'}`}
            data-dashboard-group={group.label}
            data-testid={`dashboard-group-${group.label}`}
          >
            <div className="bay-entity-group-header">
              <div className="bay-entity-group-title-wrap">
                <h2 className="bay-entity-group-heading">{group.label}</h2>
                <span className="bay-entity-group-count">{group.cards.length} mục</span>
              </div>

              {group.defaultCollapsed ? (
                <button
                  type="button"
                  className="bay-entity-group-toggle"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(group.label)}
                  data-testid={`dashboard-group-toggle-${group.label}`}
                >
                  {isOpen ? 'Thu gọn ▴' : 'Mở rộng ▾'}
                </button>
              ) : null}
            </div>

            {isOpen ? (
              <div className="bay-entity-grid">
                {group.cards.map((card) => (
                  <div
                    key={card.id}
                    className="bay-entity-card"
                    data-testid={`dashboard-card-${card.id}`}
                  >
                    <div className="bay-entity-card-top">
                      <Link
                        href={card.href}
                        className="bay-entity-card-title"
                        data-testid={card.testId}
                      >
                        {card.title}
                      </Link>
                      <div className="bay-entity-card-actions">
                        {card.countLabel ? (
                          <span
                            className="bay-entity-count-pill"
                            data-testid={`dashboard-card-count-${card.id}`}
                          >
                            {card.countLabel}
                          </span>
                        ) : null}
                        {card.createHref ? (
                          <Link
                            href={card.createHref}
                            className="bay-entity-create-btn"
                            title={`Tạo mới ${card.title}`}
                            aria-label={`Tạo mới ${card.title}`}
                          >
                            +
                          </Link>
                        ) : null}
                      </div>
                    </div>
                    <p className="bay-entity-card-desc">{card.description}</p>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        )
      })}
    </div>
  )
}
