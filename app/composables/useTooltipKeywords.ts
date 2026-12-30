import {
  KEYWORD_DEFINITIONS,
  type CoreKeywordId,
  type KeywordId,
} from '~/data/keywords'
import { getPieceUpgrade, getTileDef } from '~/engine/factories'
import type { BeaconTag, CharmTag, FormationId } from '~/engine/types'
import { useMetaStore } from '~/stores/useMetaStore'

export interface KeywordTooltipCard {
  key: string
  title: string
  tag: string
  headerClass: string
  description: string
  formationId?: FormationId
  basic?: boolean
}

export interface ResolveKeywordTooltipOptions {
  hideBasicTooltips?: boolean
}

function getActiveHideBasicTooltips(): boolean {
  try {
    return useMetaStore().meta.hideBasicTooltips
  } catch {
    return false
  }
}

/**
 * O(1) resolver for a single keyword ID:
 * 1. Core keywords / tags from `KEYWORD_DEFINITIONS`
 * 2. Live Material & Volatile definitions via `getPieceUpgrade`
 * 3. Live Tile definitions via `getTileDef`
 */
export function resolveKeywordTooltip(id: KeywordId): KeywordTooltipCard | null {
  if (id in KEYWORD_DEFINITIONS) {
    const def = KEYWORD_DEFINITIONS[id as CoreKeywordId]
    return {
      key: id,
      title: def.label,
      tag: def.tag,
      headerClass: def.headerClass,
      description: def.description,
      formationId: def.formationId,
      basic: def.basic,
    }
  }

  const upgrade = getPieceUpgrade(id)
  if (
    upgrade &&
    (upgrade.slot === 'material' || upgrade.slot === 'engraving' || upgrade.slot === 'volatile')
  ) {
    return {
      key: id,
      title: upgrade.name,
      tag: upgrade.slot === 'material'
        ? (upgrade.volatileOnly ? 'Volatile Material' : 'Material')
        : upgrade.slot === 'engraving'
          ? (upgrade.volatileOnly ? 'Volatile Engraving' : 'Engraving')
          : 'Volatile',
      headerClass: upgrade.visual.iconColorClass || (upgrade.slot === 'material' ? 'text-amber-300' : upgrade.slot === 'engraving' ? 'text-sky-300' : 'text-orange-300'),
      description: upgrade.description,
    }
  }

  const tile = getTileDef(id)
  if (tile) {
    return {
      key: id,
      title: tile.name,
      tag: 'Tile',
      headerClass: tile.visual.iconColorClass || 'text-emerald-300',
      description: tile.description,
    }
  }

  return null
}

/**
 * O(1) keyword tooltip card resolver backed strictly by explicit item keyword IDs
 * (core keywords plus Material, Volatile, and Tile IDs) and dynamic runtime
 * Charm/Beacon tags. No regex scanning.
 */
export function resolveKeywordTooltips(
  keywords?: readonly KeywordId[] | null,
  itemTag?: CharmTag | BeaconTag | null,
  options?: ResolveKeywordTooltipOptions,
): KeywordTooltipCard[] {
  const hideBasic = options?.hideBasicTooltips ?? getActiveHideBasicTooltips()
  const result: KeywordTooltipCard[] = []
  const seen = new Set<KeywordId>()

  if (keywords) {
    for (const id of keywords) {
      if (seen.has(id)) continue
      const card = resolveKeywordTooltip(id)
      if (!card || (hideBasic && card.basic)) continue
      seen.add(id)
      result.push(card)
    }
  }

  if (itemTag && !seen.has(itemTag)) {
    const card = resolveKeywordTooltip(itemTag)
    if (card && !(hideBasic && card.basic)) {
      seen.add(itemTag)
      result.push(card)
    }
  }

  return result
}

export function useTooltipKeywords() {
  return { resolveKeywordTooltip, resolveKeywordTooltips }
}
