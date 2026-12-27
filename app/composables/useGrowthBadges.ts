import { getClearJadeMultValue, getSeasonedBaseValue } from '~/engine/effects'
import { formatCompactGrowth, type CombatState, type OwnedItemState, type PieceInstance, type RunState } from '~/engine/types'

export interface GrowthBadgeSegment {
  kind: 'base' | 'mult' | 'xmult'
  /** Formatted numeric value: no '+' prefix for base/mult, includes '×' prefix for xmult. */
  label: string
}

function formatGrowthNumber(value: number): string {
  return formatCompactGrowth(value)
}

function formatXMult(multiplier: number): string {
  return `×${formatCompactGrowth(multiplier)}`
}

export function isXMultBadge(label: string | undefined): boolean {
  return Boolean(label && /^×\d/.test(label))
}

/**
 * Permanent growth badges for a Piece (bonusBase / bonusMult).
 */
export function getPieceGrowthBadges(
  piece: PieceInstance | null | undefined,
  run?: RunState | null,
  combat?: CombatState | null
): GrowthBadgeSegment[] {
  if (!piece) return []
  const badges: GrowthBadgeSegment[] = []
  let totalBase = piece.bonusBase + (piece.wanderingBase ?? 0)
  let totalMult = piece.bonusMult + (piece.jadeMult ?? 0)
  if (run && piece.isVolatile) {
    if (piece.material === 'clear_jade') {
      totalMult += getClearJadeMultValue(run, combat)
    }
    if (piece.engraving === 'seasoned') {
      totalBase += getSeasonedBaseValue(run, combat)
    }
  }
  totalMult = Number(totalMult.toFixed(2))
  if (totalBase > 0) {
    badges.push({ kind: 'base', label: formatGrowthNumber(totalBase) })
  }
  if (totalMult > 0) {
    badges.push({ kind: 'mult', label: formatGrowthNumber(totalMult) })
  }
  return badges
}

/**
 * Permanent growth badges for a Charm or Beacon based on its persisted runtime counters.
 * Temporary round-only buffers (like Bastion Lamp's roundBase) are intentionally excluded.
 */
export function getItemGrowthBadges(item: OwnedItemState | null | undefined): GrowthBadgeSegment[] {
  if (!item?.runtime) return []
  const r = item.runtime
  const badges: GrowthBadgeSegment[] = []

  const bonusBase = typeof r.bonusBase === 'number' ? r.bonusBase : 0
  if (bonusBase > 0 && item.defId !== 'jetstream_dial') {
    badges.push({ kind: 'base', label: formatGrowthNumber(bonusBase) })
  }

  const bonusMult = typeof r.bonusMult === 'number' ? r.bonusMult : 0
  if (bonusMult > 0 && item.defId !== 'phoenix_ash') {
    badges.push({ kind: 'mult', label: formatGrowthNumber(bonusMult) })
  }

  const multBonus = typeof r.multBonus === 'number' ? r.multBonus : 0
  if (multBonus > 0) {
    if (item.defId === 'trident_crest') {
      badges.push({ kind: 'xmult', label: formatXMult(1 + multBonus) })
    } else {
      badges.push({ kind: 'mult', label: formatGrowthNumber(multBonus) })
    }
  }

  const bonusMultX = typeof r.bonusMultX === 'number' ? r.bonusMultX : 0
  if (item.defId === 'ossuary') {
    if (bonusMultX > 1) {
      badges.push({ kind: 'xmult', label: formatXMult(bonusMultX) })
    }
  } else if (bonusMultX > 0) {
    badges.push({ kind: 'xmult', label: formatXMult(1 + bonusMultX) })
  }

  return badges
}

/**
 * Stacking base/mult badges for a Tile (permanent bonusBase/bonusMult, plus
 * Capacitor Tile's round-scoped roundBase stack).
 */
export function getTileGrowthBadges(item: OwnedItemState | null | undefined): GrowthBadgeSegment[] {
  if (!item?.runtime) return []
  const r = item.runtime
  const badges: GrowthBadgeSegment[] = []

  const bonusBase = typeof r.bonusBase === 'number' ? r.bonusBase : 0
  const roundBase = item.defId === 'capacitor_tile' && typeof r.roundBase === 'number' ? r.roundBase : 0
  const totalBase = bonusBase + roundBase
  if (totalBase > 0) {
    badges.push({ kind: 'base', label: formatGrowthNumber(totalBase) })
  }

  const bonusMult = typeof r.bonusMult === 'number' ? r.bonusMult : 0
  if (bonusMult > 0) {
    badges.push({ kind: 'mult', label: formatGrowthNumber(bonusMult) })
  }

  return badges
}
