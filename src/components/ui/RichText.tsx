import Image from 'next/image'
import React from 'react'

import { isSafeNavigationUrl } from '@/domain/navigation/resolve'
import { normalizePublicInternalHref } from '@/domain/redirects'
import { extractMediaAsset } from '@/lib/media-asset'
import { createHeadingIdAllocator, extractNodePlainText } from '@/lib/policy-routes'

export interface RichTextProps {
  content: unknown
  className?: string
  /** Assign deterministic anchor IDs + scroll margin to h2/h3 headings for in-page ToC links. */
  enableHeadingAnchors?: boolean
}

interface LexicalNode {
  type?: string
  text?: string
  format?: number | string
  tag?: string
  listType?: string
  url?: string
  value?: unknown
  fields?: {
    url?: string
    newTab?: boolean
    caption?: string
  }
  children?: LexicalNode[]
}

function renderFormattedText(text: string, format: number | string | undefined): React.ReactNode {
  if (typeof format !== 'number' || format === 0) {
    return text
  }
  let node: React.ReactNode = text
  if (format & 16) {
    node = <code className="rounded bg-surface px-1.5 py-0.5 text-sm">{node}</code>
  }
  if (format & 1) {
    node = <strong className="font-bold text-text">{node}</strong>
  }
  if (format & 2) {
    node = <em>{node}</em>
  }
  if (format & 8) {
    node = <u>{node}</u>
  }
  return node
}

function renderNodes(
  nodes: readonly LexicalNode[],
  keyPrefix: string,
  allocateHeadingId?: (rawText: string) => string,
): React.ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`

    if (node.type === 'text') {
      return (
        <React.Fragment key={key}>
          {renderFormattedText(node.text ?? '', node.format)}
        </React.Fragment>
      )
    }

    if (node.type === 'linebreak') {
      return <br key={key} />
    }

    const children = Array.isArray(node.children)
      ? renderNodes(node.children, key, allocateHeadingId)
      : null

    if (node.type === 'paragraph') {
      return (
        <p key={key} className="text-base leading-relaxed text-text">
          {children}
        </p>
      )
    }

    if (node.type === 'heading') {
      const tag = node.tag
      const headingText = extractNodePlainText(node).replace(/\s+/g, ' ').trim()
      const anchorId =
        allocateHeadingId && (tag === 'h2' || tag === 'h3') && headingText
          ? allocateHeadingId(headingText)
          : undefined

      if (tag === 'h2') {
        return (
          <h2
            key={key}
            id={anchorId}
            className="font-heading scroll-mt-24 pt-2 text-2xl font-bold tracking-tight text-text"
          >
            {children}
          </h2>
        )
      }
      if (tag === 'h3') {
        return (
          <h3
            key={key}
            id={anchorId}
            className="font-heading scroll-mt-24 pt-2 text-xl font-bold text-text"
          >
            {children}
          </h3>
        )
      }
      return (
        <h4 key={key} className="font-heading pt-1 text-lg font-bold text-text">
          {children}
        </h4>
      )
    }

    if (node.type === 'list') {
      if (node.listType === 'number') {
        return (
          <ol key={key} className="list-decimal space-y-1.5 pl-6 text-base text-text">
            {children}
          </ol>
        )
      }
      return (
        <ul key={key} className="list-disc space-y-1.5 pl-6 text-base text-text">
          {children}
        </ul>
      )
    }

    if (node.type === 'listitem') {
      return <li key={key}>{children}</li>
    }

    if (node.type === 'quote') {
      return (
        <blockquote
          key={key}
          className="border-l-4 border-accent bg-surface px-4 py-3 text-base italic text-muted"
        >
          {children}
        </blockquote>
      )
    }

    if (node.type === 'upload') {
      const asset = extractMediaAsset(node.value, 'hero')
      if (!asset) {
        return null
      }
      const caption =
        typeof node.fields?.caption === 'string' && node.fields.caption.trim().length > 0
          ? node.fields.caption.trim()
          : null
      return (
        <figure key={key} className="overflow-hidden rounded-[2px] border border-border bg-surface">
          <Image
            src={asset.url}
            alt={asset.alt || caption || 'Hình ảnh minh họa'}
            width={asset.width}
            height={asset.height}
            sizes="(max-width: 1024px) 100vw, 936px"
            className="h-auto w-full object-cover"
          />
          {caption ? (
            <figcaption className="border-t border-border px-4 py-2.5 text-sm text-muted">
              {caption}
            </figcaption>
          ) : null}
        </figure>
      )
    }

    if (node.type === 'link') {
      const rawHref = node.fields?.url ?? node.url ?? ''
      if (isSafeNavigationUrl(rawHref)) {
        const href = normalizePublicInternalHref(rawHref)
        const isExternal = href.startsWith('http://') || href.startsWith('https://')
        return (
          <a
            key={key}
            href={href}
            className="font-semibold text-accent-text underline hover:opacity-85"
            {...(isExternal || node.fields?.newTab
              ? { target: '_blank', rel: 'noopener noreferrer' }
              : {})}
          >
            {children}
          </a>
        )
      }
      return <span key={key}>{children}</span>
    }

    return children ? <React.Fragment key={key}>{children}</React.Fragment> : null
  })
}

/**
 * Renders Payload Lexical JSON rich text safely without innerHTML injection.
 */
export function RichText({ content, className = '', enableHeadingAnchors = false }: RichTextProps) {
  if (!content || typeof content !== 'object') {
    return null
  }
  const root =
    'root' in content
      ? ((content as { root?: LexicalNode }).root ?? null)
      : (content as LexicalNode)
  if (!root || !Array.isArray(root.children) || root.children.length === 0) {
    return null
  }

  const allocateHeadingId = enableHeadingAnchors ? createHeadingIdAllocator() : undefined

  return (
    <div className={`bay-article-prose space-y-4 ${className}`.trim()}>
      {renderNodes(root.children, 'rt', allocateHeadingId)}
    </div>
  )
}
