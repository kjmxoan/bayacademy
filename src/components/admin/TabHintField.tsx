'use client'

import React from 'react'

export interface TabHintFieldProps {
  field?: {
    admin?: {
      custom?: {
        title?: string
        description?: string
        linkHref?: string
        linkLabel?: string
      }
    }
  }
}

export function TabHintField({ field }: TabHintFieldProps) {
  const title = field?.admin?.custom?.title
  const description = field?.admin?.custom?.description
  const linkHref = field?.admin?.custom?.linkHref
  const linkLabel = field?.admin?.custom?.linkLabel

  if (!title && !description && !linkHref) {
    return null
  }

  return (
    <div className={`bay-tab-hint${linkHref ? ' bay-tab-hint--with-link' : ''}`}>
      <div className="bay-tab-hint__content">
        {title ? <div className="bay-tab-hint__title">{title}</div> : null}
        {description ? <p className="bay-tab-hint__desc">{description}</p> : null}
      </div>
      {linkHref && linkLabel ? (
        <a
          href={linkHref}
          target="_blank"
          rel="noopener noreferrer"
          className="bay-btn-secondary bay-btn-sm bay-tab-hint__link"
          data-testid="tab-hint-preview-link"
        >
          <span>{linkLabel} ↗</span>
        </a>
      ) : null}
    </div>
  )
}
