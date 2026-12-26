export type PolygonShapeKind = "tile" | "beacon" | "charm";

export type CharmShapeId =
  | "omamori"
  | "quatrefoil"
  | "crest"
  | "gem"
  | "seal"
  | "dial"
  | "tag"
  | "ingot"
  | "hourglass"
  | "cross"
  | "mask"
  | "die_cube"
  | "banner"
  | "battery"
  | "weight"
  | "pouch";

export interface CharmShapeDef {
  /** Closed outer SVG path in viewBox="0 0 100 100" (traced by fill, stroke, and drop-shadow glow) */
  path: string;
  /** Optional subtle inner decorative accent path (stroke-only, low opacity) */
  accentPath?: string;
  /** Optional stroke-only eyelet circle (e.g. Omamori top hanging hole) */
  eyelet?: { cx: number; cy: number; r: number };
  /** Optional Tailwind translate class to optically center the UIcon inside asymmetric shapes */
  iconOffsetClass?: string;
}

/**
 * 16 name-based Charm silhouettes in viewBox="0 0 100 100".
 * Every shape has a closed outer contour so CSS drop-shadow glows hug the exact silhouette.
 */
export const CHARM_SHAPE_DEFS: Readonly<Record<CharmShapeId, CharmShapeDef>> = {
  omamori: {
    path: "M 35 6 L 65 6 L 86 24 L 86 85 Q 86 94 77 94 L 23 94 Q 14 94 14 85 L 14 24 Z",
    eyelet: { cx: 50, cy: 17, r: 4.2 },
    iconOffsetClass: "translate-y-[5%]",
  },
  quatrefoil: {
    path: "M 50 4 Q 68 4 72 22 Q 96 26 96 50 Q 96 74 72 78 Q 68 96 50 96 Q 32 96 28 78 Q 4 74 4 50 Q 4 26 28 22 Q 32 4 50 4 Z",
  },
  crest: {
    path: "M 50 5 Q 72 5 90 15 L 90 46 Q 90 77 50 95 Q 10 77 10 46 L 10 15 Q 28 5 50 5 Z",
  },
  gem: {
    path: "M 50 4 L 84 26 L 76 70 L 50 96 L 24 70 L 16 26 Z",
    accentPath: "M 50 12 L 76 29 L 69 66 L 50 87 L 31 66 L 24 29 Z",
  },
  seal: {
    path: "M 50 4 L 61 11 L 74 10 L 81 21 L 92 28 L 91 41 L 96 52 L 89 63 L 90 76 L 79 83 L 72 93 L 59 92 L 50 96 L 41 92 L 28 93 L 21 83 L 10 76 L 11 63 L 4 52 L 9 41 L 8 28 L 19 21 L 26 10 L 39 11 Z",
  },
  dial: {
    path: "M 41 5 L 59 5 L 59 14 L 64 16 A 40 40 0 1 1 36 16 L 41 14 Z",
    accentPath: "M 50 21.5 A 32 32 0 1 1 49.99 21.5 Z",
    iconOffsetClass: "translate-y-[3.5%]",
  },
  tag: {
    path: "M 12 10 L 88 10 L 88 38 A 10 10 0 0 0 88 62 L 88 90 L 12 90 L 12 62 A 10 10 0 0 0 12 38 Z",
  },
  ingot: {
    path: "M 18 14 L 82 14 L 94 34 L 94 66 L 82 86 L 18 86 L 6 66 L 6 34 Z",
    accentPath:
      "M 24 22 L 76 22 L 85 37 L 85 63 L 76 78 L 24 78 L 15 63 L 15 37 Z",
  },
  hourglass: {
    path: "M 14 6 L 86 6 L 86 16 L 78 16 Q 78 36 66 50 Q 78 64 78 84 L 86 84 L 86 94 L 14 94 L 14 84 L 22 84 Q 22 64 34 50 Q 22 36 22 16 L 14 16 Z",
  },
  cross: {
    path: "M 34 6 L 66 6 L 66 34 L 94 34 L 94 66 L 66 66 L 66 94 L 34 94 L 34 66 L 6 66 L 6 34 L 34 34 Z",
  },
  mask: {
    path: "M 10 18 Q 30 6 50 18 Q 70 6 90 18 L 93 48 Q 90 78 50 95 Q 10 78 7 48 Z",
  },
  die_cube: {
    path: "M 50 5 L 91 28 L 91 72 L 50 95 L 9 72 L 9 28 Z",
    accentPath: "M 9 28 L 50 50 L 91 28 M 50 50 L 50 95",
  },
  banner: {
    path: "M 16 7 L 84 7 L 84 93 L 50 76 L 16 93 Z",
    iconOffsetClass: "-translate-y-[7%]",
  },
  battery: {
    path: "M 35 6 L 65 6 L 65 16 L 82 16 Q 86 16 86 22 L 86 88 Q 86 94 80 94 L 20 94 Q 14 94 14 88 L 14 22 Q 14 16 18 16 L 35 16 Z",
    iconOffsetClass: "translate-y-[5%]",
  },
  weight: {
    path: "M 40 7 L 60 7 L 60 18 L 70 22 L 90 86 Q 91 93 84 93 L 16 93 Q 9 93 10 86 L 30 22 L 40 18 Z",
    iconOffsetClass: "translate-y-[8%]",
  },
  pouch: {
    path: "M 32 8 L 44 14 L 50 8 L 56 14 L 68 8 L 62 24 C 82 34 91 52 91 68 C 91 85 75 94 50 94 C 25 94 9 85 9 68 C 9 52 18 34 38 24 Z",
    iconOffsetClass: "translate-y-[8%]",
  },
} as const;

/**
 * SVG polygon points in viewBox="0 0 100 100".
 * Inset slightly from 0..100 so strokes rendered with vector-effect="non-scaling-stroke"
 * are never clipped at the SVG viewport edges.
 */
export const POLYGON_POINTS: Readonly<Record<PolygonShapeKind, string>> = {
  tile: "15,3 85,3 97,15 97,85 85,97 15,97 3,85 3,15",
  // Regular flat-top hexagon centered at (50, 50), radius 46 (all 6 sides = 46.00, 120° angles)
  beacon: "27,10.16 73,10.16 96,50 73,89.84 27,89.84 4,50",
  charm: "50,3 95,15 95,62 50,97 5,62 5,15",
} as const;

export const BOARD_CELL_POLYGON_POINTS =
  "12,2 88,2 98,12 98,88 88,98 12,98 2,88 2,12";

const TOKEN_RE =
  /(?:^|\s)(bg|border|text)-([a-z]+(?:-[a-z]+)*)(?:-(\d+))?(?:\/(\d+))?(?=\s|$)/g;

/**
 * Converts a Tailwind v4 color utility class (e.g. `bg-purple-950/85`, `border-sky-400/50`, `text-np-imayoh`)
 * into a native CSS color referencing Tailwind v4's emitted `--color-*` variables.
 */
export function tailwindColorToCss(
  classStr: string,
  prefix: "bg" | "border" | "text",
  fallback: string,
): string {
  if (!classStr) return fallback;
  let matched: string | null = null;
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(classStr)) !== null) {
    if (m[1] !== prefix) continue;
    const colorName = m[2];
    const shade = m[3];
    const opacity = m[4];
    if (colorName === "transparent") {
      matched = "transparent";
      continue;
    }
    if (
      colorName === "dashed" ||
      colorName === "solid" ||
      colorName === "dotted" ||
      colorName === "none"
    ) {
      continue;
    }
    const baseVar = shade
      ? `var(--color-${colorName}-${shade})`
      : `var(--color-${colorName})`;
    matched = opacity
      ? `color-mix(in srgb, ${baseVar} ${opacity}%, transparent)`
      : baseVar;
  }
  return matched ?? fallback;
}

export function isDashedBorder(borderClass: string): boolean {
  return /(?:^|\s)border-dashed(?=\s|$)/.test(borderClass);
}
