'use client'

import { useListQuery } from '@payloadcms/ui'
import type { Where } from 'payload'
import React from 'react'

import type { RegistrationQuickFilterKey } from '@/lib/registration-assignment'

export interface RegistrationQuickFilterCounts {
  all: number
  mine: number
  unassigned: number
  inactiveAssignee: number
}

export interface RegistrationListQuickFiltersClientProps {
  currentUserId: number | string
  isAdmin: boolean
  counts: RegistrationQuickFilterCounts
}

const barStyle: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '8px',
  marginBottom: '14px',
  padding: '10px 12px',
  borderRadius: '6px',
  border: '1px solid var(--theme-elevation-150)',
  background: 'var(--theme-elevation-50)',
}

const labelStyle: React.CSSProperties = {
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--theme-elevation-700)',
  marginRight: '4px',
}

const pillStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  borderRadius: '999px',
  border: '1px solid var(--theme-elevation-250)',
  background: 'var(--theme-elevation-0)',
  color: 'var(--theme-text)',
  padding: '5px 12px',
  fontSize: '12px',
  fontWeight: 600,
  cursor: 'pointer',
  lineHeight: 1.3,
}

const activePillStyle: React.CSSProperties = {
  ...pillStyle,
  background: 'var(--theme-elevation-850)',
  color: 'var(--theme-elevation-0)',
  borderColor: 'var(--theme-elevation-850)',
}

const alertPillStyle: React.CSSProperties = {
  ...pillStyle,
  borderColor: 'var(--theme-error-300)',
  color: 'var(--theme-error-700)',
}

function collectWhereConditions(where: Where | undefined): Array<Record<string, unknown>> {
  if (!where || typeof where !== 'object') {
    return []
  }
  const results: Array<Record<string, unknown>> = [where as Record<string, unknown>]
  const record = where as Record<string, unknown>
  if (Array.isArray(record.and)) {
    for (const child of record.and) {
      results.push(...collectWhereConditions(child as Where))
    }
  }
  if (Array.isArray(record.or)) {
    for (const child of record.or) {
      results.push(...collectWhereConditions(child as Where))
    }
  }
  return results
}

function detectActiveQuickFilter(
  where: Where | undefined,
  currentUserId: number | string,
  isAdmin: boolean,
): RegistrationQuickFilterKey {
  const nodes = collectWhereConditions(where)
  for (const node of nodes) {
    if (isAdmin && node['assignedTo.active'] && typeof node['assignedTo.active'] === 'object') {
      const activeClause = node['assignedTo.active'] as Record<string, unknown>
      if (String(activeClause.equals) === 'false') {
        return 'inactive_assignee'
      }
    }
    if (node.assignedTo && typeof node.assignedTo === 'object') {
      const assignedClause = node.assignedTo as Record<string, unknown>
      if (
        assignedClause.equals !== undefined &&
        String(assignedClause.equals) === String(currentUserId)
      ) {
        return 'mine'
      }
      if (assignedClause.exists !== undefined && String(assignedClause.exists) === 'false') {
        return 'unassigned'
      }
    }
  }
  return 'all'
}

export function RegistrationListQuickFiltersClient({
  currentUserId,
  isAdmin,
  counts,
}: RegistrationListQuickFiltersClientProps) {
  const { query, refineListData } = useListQuery()
  const activeFilter = detectActiveQuickFilter(query?.where, currentUserId, isAdmin)

  async function applyQuickFilter(key: RegistrationQuickFilterKey) {
    let nextWhere: Where = {}
    if (key === 'mine') {
      nextWhere = { assignedTo: { equals: currentUserId } }
    } else if (key === 'unassigned') {
      nextWhere = { assignedTo: { exists: false } }
    } else if (key === 'inactive_assignee' && isAdmin) {
      nextWhere = { 'assignedTo.active': { equals: false } }
    }

    await refineListData({
      page: 1,
      where: nextWhere,
    })
  }

  return (
    <div
      style={barStyle}
      data-testid="registration-quick-filters"
      role="region"
      aria-label="Bộ lọc nhanh phân công phiếu"
    >
      <span style={labelStyle}>Lọc nhanh:</span>

      <button
        type="button"
        style={activeFilter === 'all' ? activePillStyle : pillStyle}
        aria-pressed={activeFilter === 'all'}
        onClick={() => void applyQuickFilter('all')}
        data-testid="reg-filter-all"
      >
        <span>Tất cả</span>
        <span>({counts.all})</span>
      </button>

      <button
        type="button"
        style={activeFilter === 'mine' ? activePillStyle : pillStyle}
        aria-pressed={activeFilter === 'mine'}
        onClick={() => void applyQuickFilter('mine')}
        data-testid="reg-filter-mine"
      >
        <span>Phiếu của tôi</span>
        <span>({counts.mine})</span>
      </button>

      <button
        type="button"
        style={activeFilter === 'unassigned' ? activePillStyle : pillStyle}
        aria-pressed={activeFilter === 'unassigned'}
        onClick={() => void applyQuickFilter('unassigned')}
        data-testid="reg-filter-unassigned"
      >
        <span>Chưa ai nhận</span>
        <span>({counts.unassigned})</span>
      </button>

      {isAdmin ? (
        <button
          type="button"
          style={
            activeFilter === 'inactive_assignee'
              ? activePillStyle
              : counts.inactiveAssignee > 0
                ? alertPillStyle
                : pillStyle
          }
          aria-pressed={activeFilter === 'inactive_assignee'}
          onClick={() => void applyQuickFilter('inactive_assignee')}
          data-testid="reg-filter-inactive-assignee"
        >
          <span>Người phụ trách đã nghỉ</span>
          <span>({counts.inactiveAssignee})</span>
        </button>
      ) : null}
    </div>
  )
}
