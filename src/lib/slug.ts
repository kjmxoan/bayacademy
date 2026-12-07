export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function slugifyVi(input: string): string {
  return input
    .trim()
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function isValidSlug(slug: string): boolean {
  return SLUG_REGEX.test(slug)
}

export type SlugChangeCheck = { allowed: true } | { allowed: false; message: string }

export function canChangeSlug(params: {
  isPublished: boolean
  currentSlug: string | null | undefined
  nextSlug: string | null | undefined
}): SlugChangeCheck {
  const { isPublished, currentSlug, nextSlug } = params
  if (!isPublished || !currentSlug || nextSlug === undefined || nextSlug === null) {
    return { allowed: true }
  }
  if (nextSlug !== currentSlug) {
    return {
      allowed: false,
      message: 'Không được thay đổi slug sau khi nội dung đã xuất bản.',
    }
  }
  return { allowed: true }
}
