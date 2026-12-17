import { normalizeVietnameseSearchText } from '@/lib/listing-query'
import { extractPlainTextFromLexical } from '@/lib/richtext'

interface LexicalNodeLike {
  type?: string
  text?: string
  tag?: string
  children?: LexicalNodeLike[]
}

export interface CurriculumModuleProps {
  id: string
  title: string
  content: { root: { type: 'root'; children: LexicalNodeLike[] } }
}

export interface CourseCertificateInfo {
  title: string
  description: string
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function getNodeText(node: LexicalNodeLike): string {
  return extractPlainTextFromLexical({ root: { type: 'root', children: [node] } }, 400).trim()
}

function deriveParagraphTitle(text: string, index: number): string {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned) {
    return `Phần ${index + 1}`
  }
  const colonIdx = cleaned.indexOf(':')
  if (colonIdx > 2 && colonIdx <= 60) {
    return cleaned.slice(0, colonIdx).trim()
  }
  if (cleaned.length <= 72) {
    return cleaned
  }
  return `${cleaned.slice(0, 69).trimEnd()}…`
}

/**
 * Pure Lexical parser splitting a course's `curriculum` rich text into keyboard-accessible
 * collapsible `<details>/<summary>` modules:
 * 1. Heading-delimited content -> one module per heading with its body nodes.
 * 2. Multiple top-level non-empty blocks -> one module per block.
 * 3. Single block -> one expanded module titled "Chi tiết nội dung chương trình".
 */
export function extractCurriculumModules(content: unknown): CurriculumModuleProps[] {
  if (!content || typeof content !== 'object') {
    return []
  }

  const root =
    'root' in content
      ? ((content as { root?: LexicalNodeLike }).root ?? null)
      : (content as LexicalNodeLike)

  if (!root || !Array.isArray(root.children) || root.children.length === 0) {
    return []
  }

  const nonEmptyChildren = root.children.filter((child) => {
    if (!child || typeof child !== 'object') {
      return false
    }
    if (child.type === 'upload') {
      return true
    }
    return getNodeText(child).length > 0
  })

  if (nonEmptyChildren.length === 0) {
    return []
  }

  const hasHeadings = nonEmptyChildren.some((node) => node.type === 'heading')

  if (hasHeadings) {
    const modules: CurriculumModuleProps[] = []
    let currentTitle: string | null = null
    let currentNodes: LexicalNodeLike[] = []

    const flush = () => {
      if (currentTitle && currentNodes.length > 0) {
        modules.push({
          id: `curriculum-module-${modules.length + 1}`,
          title: currentTitle,
          content: { root: { type: 'root', children: currentNodes } },
        })
      } else if (!currentTitle && currentNodes.length > 0) {
        modules.push({
          id: `curriculum-module-${modules.length + 1}`,
          title: 'Giới thiệu lộ trình học',
          content: { root: { type: 'root', children: currentNodes } },
        })
      }
      currentTitle = null
      currentNodes = []
    }

    for (const node of nonEmptyChildren) {
      if (node.type === 'heading') {
        flush()
        currentTitle = getNodeText(node) || `Phần ${modules.length + 1}`
      } else {
        currentNodes.push(node)
      }
    }
    flush()

    if (modules.length > 0) {
      return modules
    }
  }

  if (nonEmptyChildren.length > 1) {
    return nonEmptyChildren.map((node, index) => ({
      id: `curriculum-module-${index + 1}`,
      title: deriveParagraphTitle(getNodeText(node), index),
      content: { root: { type: 'root', children: [node] } },
    }))
  }

  return [
    {
      id: 'curriculum-module-1',
      title: 'Chi tiết nội dung chương trình',
      content: { root: { type: 'root', children: nonEmptyChildren } },
    },
  ]
}

/**
 * Extracts certificate information dynamically from CMS course data (never hard-coded):
 * - Checks optional `certificateNote` string field if present, OR
 * - Checks visible course `terms` whose name/description references "chứng chỉ" and has a description.
 * Returns `null` when no certificate data exists so the "Về chứng chỉ" section hides cleanly.
 */
export function extractCourseCertificateInfo(
  course: Record<string, unknown>,
): CourseCertificateInfo | null {
  const directNote = cleanString(course.certificateNote)
  if (directNote) {
    return {
      title: cleanString(course.title) || 'Chứng chỉ khóa học',
      description: directNote,
    }
  }

  if (Array.isArray(course.terms)) {
    for (const rawTerm of course.terms) {
      if (!rawTerm || typeof rawTerm !== 'object') {
        continue
      }
      const term = rawTerm as Record<string, unknown>
      if (term.visible === false) {
        continue
      }
      const name = cleanString(term.name)
      const description = cleanString(term.description)
      if (!name || !description) {
        continue
      }
      const normalized = normalizeVietnameseSearchText(`${name} ${description}`)
      if (normalized.includes('chung chi')) {
        return {
          title: name,
          description,
        }
      }
    }
  }

  return null
}
