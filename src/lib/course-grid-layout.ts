export type CourseGridColumns = 1 | 2 | 3

export interface CourseGridLayoutSpec {
  mobileCols: 1
  tabletCols: 1 | 2
  desktopCols: CourseGridColumns
  gridClassName: string
}

/**
 * Computes desktop (>= 1024px) column count for the homepage "Chương trình đào tạo" grid (FIX-05):
 * - 1 group -> 1 column (bounded by max-w so a single card never stretches full width)
 * - 2 groups -> 2 columns
 * - 3 groups -> 3 columns (avoids an orphan 3rd card on row 2)
 * - 4 groups -> 2x2 grid (2 columns)
 * - >= 5 groups -> 3 columns
 */
export function getCourseGridDesktopColumns(groupCount: number): CourseGridColumns {
  if (groupCount <= 1) {
    return 1
  }
  if (groupCount === 2 || groupCount === 4) {
    return 2
  }
  return 3
}

/**
 * Computes tablet (768-1023px) column count: 2 columns for multi-group grids, 1 for a single group.
 */
export function getCourseGridTabletColumns(groupCount: number): 1 | 2 {
  return groupCount <= 1 ? 1 : 2
}

/**
 * Returns the responsive column counts and Tailwind grid class string for `CourseGridBlock`.
 */
export function getCourseGridLayoutSpec(groupCount: number): CourseGridLayoutSpec {
  const desktopCols = getCourseGridDesktopColumns(groupCount)
  const tabletCols = getCourseGridTabletColumns(groupCount)

  if (desktopCols === 1) {
    return {
      mobileCols: 1,
      tabletCols: 1,
      desktopCols: 1,
      gridClassName: 'grid grid-cols-1 items-stretch gap-6 max-w-2xl',
    }
  }

  if (desktopCols === 2) {
    return {
      mobileCols: 1,
      tabletCols: 2,
      desktopCols: 2,
      gridClassName: 'grid grid-cols-1 items-stretch gap-6 md:grid-cols-2 lg:grid-cols-2',
    }
  }

  return {
    mobileCols: 1,
    tabletCols,
    desktopCols: 3,
    gridClassName: 'grid grid-cols-1 items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3',
  }
}
