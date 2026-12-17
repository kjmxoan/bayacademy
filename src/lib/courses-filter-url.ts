export const COURSE_SORT_VALUES = ['noi-bat', 'khai-giang', 'gia-tang', 'gia-giam'] as const
export type CourseSortKey = (typeof COURSE_SORT_VALUES)[number]

export const COURSE_SORT_OPTIONS: ReadonlyArray<{ value: CourseSortKey; label: string }> = [
  { value: 'noi-bat', label: 'Nổi bật' },
  { value: 'khai-giang', label: 'Khai giảng sớm nhất' },
  { value: 'gia-tang', label: 'Học phí tăng dần' },
  { value: 'gia-giam', label: 'Học phí giảm dần' },
]

export type CourseFilterLevelValue = 'beginner' | 'intermediate' | 'advanced'

const COURSE_FILTER_LEVEL_SET = new Set<string>(['beginner', 'intermediate', 'advanced'])

export interface CoursesCatalogLocationOption {
  id: string
  slug: string
  label: string
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function isCourseSortKey(value: string | null): value is CourseSortKey {
  return value !== null && (COURSE_SORT_VALUES as readonly string[]).includes(value)
}

/**
 * Builds a clean, canonical-friendly `/courses/` URL combining taxonomy, location, level, and sort,
 * omitting empty values and default `sap-xep=noi-bat`.
 * Kept free of server/validation dependencies so `CoursesFilterBar` stays tiny on the client.
 */
export function buildCoursesFilterHref(params: {
  vocabKey?: string | null
  termSlug?: string | null
  q?: string | null
  locationSlug?: string | null
  level?: CourseFilterLevelValue | null
  sort?: CourseSortKey | null
  page?: number | null
}): string {
  const query = new URLSearchParams()
  const vocabKey = cleanString(params.vocabKey)
  const termSlug = cleanString(params.termSlug)
  if (vocabKey && termSlug) {
    query.set(vocabKey, termSlug)
  }
  const q = cleanString(params.q)
  if (q) {
    query.set('q', q)
  }
  const locationSlug = cleanString(params.locationSlug)
  if (locationSlug) {
    query.set('dia-diem', locationSlug)
  }
  if (params.level && COURSE_FILTER_LEVEL_SET.has(params.level)) {
    query.set('trinh-do', params.level)
  }
  if (params.sort && params.sort !== 'noi-bat' && isCourseSortKey(params.sort)) {
    query.set('sap-xep', params.sort)
  }
  if (typeof params.page === 'number' && Number.isInteger(params.page) && params.page > 1) {
    query.set('page', String(params.page))
  }

  const qs = query.toString()
  return qs ? `/courses/?${qs}` : '/courses/'
}
