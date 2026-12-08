function collectLexicalText(node: unknown, chunks: string[]): void {
  if (!node || typeof node !== 'object') {
    return
  }
  const record = node as Record<string, unknown>
  if (typeof record.text === 'string' && record.text.trim().length > 0) {
    chunks.push(record.text.trim())
  }
  if (Array.isArray(record.children)) {
    for (const child of record.children) {
      collectLexicalText(child, chunks)
    }
  }
}

/**
 * Extracts clean plain text from a Payload Lexical JSON document for card excerpts.
 */
export function extractPlainTextFromLexical(value: unknown, maxLength = 160): string {
  if (!value || typeof value !== 'object') {
    return ''
  }
  const root = 'root' in value ? (value as { root?: unknown }).root : value
  const chunks: string[] = []
  collectLexicalText(root, chunks)
  const combined = chunks.join(' ').replace(/\s+/g, ' ').trim()
  if (!combined) {
    return ''
  }
  if (combined.length <= maxLength) {
    return combined
  }
  return `${combined.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`
}
