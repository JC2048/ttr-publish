export type PolygonShapeKind = 'tile' | 'beacon' | 'charm'

/**
 * SVG polygon points in viewBox="0 0 100 100".
 * Inset slightly from 0..100 so strokes rendered with vector-effect="non-scaling-stroke"
 * are never clipped at the SVG viewport edges.
 */
export const POLYGON_POINTS: Readonly<Record<PolygonShapeKind, string>> = {
  tile: '15,3 85,3 97,15 97,85 85,97 15,97 3,85 3,15',
  // Regular flat-top hexagon centered at (50, 50), radius 46 (all 6 sides = 46.00, 120° angles)
  beacon: '27,10.16 73,10.16 96,50 73,89.84 27,89.84 4,50',
  charm: '50,3 95,15 95,62 50,97 5,62 5,15'
} as const

export const BOARD_CELL_POLYGON_POINTS = '12,2 88,2 98,12 98,88 88,98 12,98 2,88 2,12'

const TOKEN_RE = /(?:^|\s)(bg|border)-([a-z]+(?:-[a-z]+)*)(?:-(\d+))?(?:\/(\d+))?(?=\s|$)/g

/**
 * Converts a Tailwind v4 color utility class (e.g. `bg-purple-950/85`, `border-sky-400/50`)
 * into a native CSS color referencing Tailwind v4's emitted `--color-*` variables.
 */
export function tailwindColorToCss(
  classStr: string,
  prefix: 'bg' | 'border',
  fallback: string
): string {
  if (!classStr) return fallback
  let matched: string | null = null
  TOKEN_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = TOKEN_RE.exec(classStr)) !== null) {
    if (m[1] !== prefix) continue
    const colorName = m[2]
    const shade = m[3]
    const opacity = m[4]
    if (colorName === 'transparent') {
      matched = 'transparent'
      continue
    }
    if (colorName === 'dashed' || colorName === 'solid' || colorName === 'dotted' || colorName === 'none') {
      continue
    }
    const baseVar = shade
      ? `var(--color-${colorName}-${shade})`
      : `var(--color-${colorName})`
    matched = opacity
      ? `color-mix(in srgb, ${baseVar} ${opacity}%, transparent)`
      : baseVar
  }
  return matched ?? fallback
}

export function isDashedBorder(borderClass: string): boolean {
  return /(?:^|\s)border-dashed(?=\s|$)/.test(borderClass)
}
