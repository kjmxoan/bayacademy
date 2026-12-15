'use client'

import React from 'react'

export interface TabHintFieldProps {
  field?: {
    admin?: {
      custom?: {
        title?: string
        description?: string
      }
    }
  }
}

export function TabHintField({ field }: TabHintFieldProps) {
  const title = field?.admin?.custom?.title
  const description = field?.admin?.custom?.description

  if (!title && !description) {
    return null
  }

  return (
    <div className="bay-tab-hint">
      {title ? <div className="bay-tab-hint__title">{title}</div> : null}
      {description ? <p className="bay-tab-hint__desc">{description}</p> : null}
    </div>
  )
}
