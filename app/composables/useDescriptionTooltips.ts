import { getCharmDef, getPieceUpgrade, getTileDef } from '~/engine/factories'
import type { VisualToken } from '~/engine/types'
import type { KeywordId } from '~/data/keywords'
import type { DetailIconKind } from './useItemDisplay'
import { resolveKeywordTooltip } from './useTooltipKeywords'
import { parseSemanticTooltip } from './useTooltipFormatter'

export interface DescriptionHoverCard {
  title: string
  category: string
  description: string
  visual?: VisualToken
  iconKind?: DetailIconKind
}

export interface DescriptionHoverSpecBase {
  colorClass?: string
}

export interface CustomDescriptionTooltipSpec extends DescriptionHoverSpecBase, DescriptionHoverCard {}

export type DescriptionTooltipSpec =
  | KeywordId
  | (DescriptionHoverSpecBase & { keyword: KeywordId; title?: string; category?: string; description?: string })
  | (DescriptionHoverSpecBase & { charm: string })
  | (DescriptionHoverSpecBase & { tile: string })
  | (DescriptionHoverSpecBase & { upgrade: string })
  | CustomDescriptionTooltipSpec

export type DescriptionTooltipMap = Readonly<Record<string, DescriptionTooltipSpec>>

export interface DescriptionSegment {
  text: string
  colorClass?: string
  card?: DescriptionHoverCard
}

function getExplicitColorClass(spec: DescriptionTooltipSpec): string | undefined {
  return typeof spec === 'string' ? undefined : spec.colorClass
}

export function resolveDescriptionTooltip(
  spec: DescriptionTooltipSpec
): { card: DescriptionHoverCard; colorClass?: string } | null {
  if (typeof spec === 'string') {
    const kw = resolveKeywordTooltip(spec)
    if (!kw) return null
    return {
      card: {
        title: kw.title,
        category: kw.tag,
        description: kw.description
      },
      colorClass: kw.headerClass
    }
  }

  if ('keyword' in spec) {
    const kw = resolveKeywordTooltip(spec.keyword)
    if (!kw) return null
    return {
      card: {
        title: spec.title ?? kw.title,
        category: spec.category ?? kw.tag,
        description: spec.description ?? kw.description
      },
      colorClass: spec.colorClass ?? kw.headerClass
    }
  }

  if ('charm' in spec) {
    const def = getCharmDef(spec.charm)
    if (!def) return null
    return {
      card: {
        title: def.name,
        category: 'Charm',
        description: def.description,
        visual: def.visual,
        iconKind: 'charm'
      },
      colorClass: spec.colorClass ?? def.visual.iconColorClass
    }
  }

  if ('tile' in spec) {
    const def = getTileDef(spec.tile)
    if (!def) return null
    return {
      card: {
        title: def.name,
        category: def.category,
        description: def.description,
        visual: def.visual,
        iconKind: 'tile'
      },
      colorClass: spec.colorClass ?? def.visual.iconColorClass
    }
  }

  if ('upgrade' in spec) {
    const def = getPieceUpgrade(spec.upgrade)
    if (!def) return null
    return {
      card: {
        title: def.name,
        category: def.category,
        description: def.description,
        visual: def.visual,
        iconKind: 'piece'
      },
      colorClass: spec.colorClass ?? def.visual.iconColorClass
    }
  }

  return {
    card: {
      title: spec.title,
      category: spec.category,
      description: spec.description,
      ...(spec.visual ? { visual: spec.visual } : {}),
      ...(spec.iconKind ? { iconKind: spec.iconKind } : {})
    },
    colorClass: spec.colorClass
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Parses a description string using standard `{tone:text}` semantic tokens first
 * (never breaking tokens with inner regex matches), then optionally matches
 * plain-text keys from `tooltips` inside non-token segments only.
 *
 * - `{tone:text}` with NO matching `tooltips` entry -> colored only.
 * - `{tone:text}` WITH matching `tooltips[text]` or `tooltips[tone]` -> colored + hover card.
 * - Plain word matching `tooltips[word]` -> colored (using resolved `colorClass`) + hover card.
 */
export function parseDescriptionSegments(
  raw: string,
  tooltips?: DescriptionTooltipMap
): DescriptionSegment[] {
  const semanticSegments = parseSemanticTooltip(raw, true)
  const plainKeys = tooltips
    ? Object.keys(tooltips)
        .filter(k => k.length > 0)
        .sort((a, b) => b.length - a.length)
    : []
  const plainRe = plainKeys.length > 0
    ? new RegExp(`\\b(${plainKeys.map(escapeRegExp).join('|')})\\b`, 'g')
    : null

  const result: DescriptionSegment[] = []

  for (const seg of semanticSegments) {
    if (seg.tone !== 'plain') {
      const spec = tooltips?.[seg.text] ?? tooltips?.[seg.tone]
      if (spec) {
        const resolved = resolveDescriptionTooltip(spec)
        if (resolved) {
          result.push({
            text: seg.text,
            colorClass: getExplicitColorClass(spec) ?? seg.className ?? resolved.colorClass,
            card: resolved.card
          })
          continue
        }
      }
      result.push({
        text: seg.text,
        colorClass: seg.className
      })
      continue
    }

    if (!plainRe || !tooltips) {
      if (seg.text) result.push({ text: seg.text })
      continue
    }

    let lastIdx = 0
    plainRe.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = plainRe.exec(seg.text)) !== null) {
      if (match.index > lastIdx) {
        result.push({ text: seg.text.slice(lastIdx, match.index) })
      }
      const word = match[0]
      const spec = tooltips[word]
      const resolved = spec ? resolveDescriptionTooltip(spec) : null
      if (resolved) {
        result.push({
          text: word,
          colorClass: resolved.colorClass,
          card: resolved.card
        })
      } else {
        result.push({ text: word })
      }
      lastIdx = match.index + word.length
    }
    if (lastIdx < seg.text.length) {
      result.push({ text: seg.text.slice(lastIdx) })
    }
  }

  return result
}
