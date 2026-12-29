import { DEFAULT_GAME_CONFIG, type GameConfig } from '~/engine/config'
import {
  countPermanentBagPieces,
  countPermanentMaterial,
  getBeaconMaxUpgradeLevel,
  getClearJadeMultValue,
  getCombinedOwnedSellValue,
  getEffectiveBeaconLevel,
  getPermanentPlayerPieces,
  getSeasonedBaseValue,
  getUniqueEngravingsInPermanentBag,
  hasActiveCharm
} from '~/engine/effects'
import { getBeaconDef } from '~/engine/factories'
import {
  LINE_ORDER,
  formatCompactGrowth,
  type CombatState,
  type OwnedItemState,
  type PieceInstance,
  type RunState
} from '~/engine/types'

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
 * Live & permanent growth badges for a Charm or Beacon.
 * Temporary round-only buffers (like Bastion Lamp's roundBase) are intentionally excluded.
 */
export function getItemGrowthBadges(
  item: OwnedItemState | null | undefined,
  run?: RunState | null,
  combat?: CombatState | null,
  config?: GameConfig | null
): GrowthBadgeSegment[] {
  if (!item) return []
  const badges: GrowthBadgeSegment[] = []

  const coins = combat ? combat.coins : (run?.coins ?? 0)
  const cfg = config ?? DEFAULT_GAME_CONFIG
  const effectiveRun = run && combat && !run.combat ? { ...run, combat } : run
  const activeBeacons = combat?.beacons ?? run?.beacons
  const activeCharms = combat?.charms ?? run?.charms ?? []
  const activeTiles = combat?.tiles ?? run?.tiles

  switch (item.defId) {
    case 'bullion_bar': {
      const bonus = Math.max(0, coins)
      if (bonus > 0) badges.push({ kind: 'base', label: formatGrowthNumber(bonus) })
      return badges
    }
    case 'gilded_boot': {
      const steps = Math.floor(Math.max(0, coins) / 6)
      if (steps > 0) badges.push({ kind: 'xmult', label: formatXMult(1 + steps * 0.1) })
      return badges
    }
    case 'wooden_cross': {
      if (!run) return badges
      const plainCount = getPermanentPlayerPieces(run, combat).filter(p => !p.material && !p.engraving).length
      if (plainCount > 0) badges.push({ kind: 'base', label: formatGrowthNumber(10 * plainCount) })
      return badges
    }
    case 'collectors_tray': {
      if (!effectiveRun) return badges
      const uniqueCount = getUniqueEngravingsInPermanentBag(effectiveRun).length
      if (uniqueCount > 0) badges.push({ kind: 'base', label: formatGrowthNumber(10 * uniqueCount) })
      return badges
    }
    case 'bottom_of_the_bag': {
      if (!effectiveRun) return badges
      const extra = Math.max(0, countPermanentBagPieces(effectiveRun) - 16)
      if (extra > 0) badges.push({ kind: 'mult', label: formatGrowthNumber(extra * 2) })
      return badges
    }
    case 'crystal_goblet': {
      if (!effectiveRun) return badges
      const count = countPermanentMaterial(effectiveRun, 'glass')
      if (count > 0) badges.push({ kind: 'mult', label: formatGrowthNumber(count) })
      return badges
    }
    case 'imperial_pendant': {
      if (!effectiveRun) return badges
      const count = countPermanentMaterial(effectiveRun, 'jade')
      if (count > 0) badges.push({ kind: 'xmult', label: formatXMult(1 + count * 0.2) })
      return badges
    }
    case 'etchers_loupe': {
      if (!run) return badges
      const count = getPermanentPlayerPieces(run, combat).filter(p => Boolean(p.engraving)).length
      if (count > 0) badges.push({ kind: 'mult', label: formatGrowthNumber(count * 2) })
      return badges
    }
    case 'appraisers_scale': {
      if (!activeBeacons) return badges
      const total = getCombinedOwnedSellValue({ charms: activeCharms, beacons: activeBeacons }, cfg)
      if (total > 0) badges.push({ kind: 'base', label: formatGrowthNumber(total * 4) })
      return badges
    }
    case 'minimalist_box': {
      if (!run && !combat) return badges
      const empty = Math.max(0, cfg.charmCap - activeCharms.length) + 1
      if (empty > 0) badges.push({ kind: 'mult', label: formatGrowthNumber(empty * 4) })
      return badges
    }
    case 'minimalist_seal': {
      if (!activeTiles) return badges
      const tileCount = activeTiles.filter(t => t !== null).length
      const mult = Math.max(1, Number((3 - 0.5 * tileCount).toFixed(2)))
      if (mult > 1) badges.push({ kind: 'xmult', label: formatXMult(mult) })
      return badges
    }
    case 'scarlet_core': {
      if (!activeBeacons) return badges
      const astrolabeBonus = combat
        ? (hasActiveCharm(combat, 'astrolabe') ? 1 : 0)
        : (activeCharms.some(c => c.defId === 'astrolabe') ? 1 : 0)
      const crowned = Boolean(combat?.crowningActiveThisSession)
      let totalLevels = 0
      for (const lineId of LINE_ORDER) {
        const b = activeBeacons[lineId]
        if (!b) continue
        const bDef = getBeaconDef(b.defId)
        if (!bDef || bDef.beaconCategory !== 'radiant') continue
        totalLevels += getEffectiveBeaconLevel(b, bDef, crowned, astrolabeBonus)
      }
      if (totalLevels > 0) badges.push({ kind: 'xmult', label: formatXMult(1 + 0.1 * totalLevels) })
      return badges
    }
    case 'astrolabe': {
      if (!activeBeacons) return badges
      const astrolabeBonus = combat
        ? (hasActiveCharm(combat, 'astrolabe') ? 1 : 0)
        : (activeCharms.some(c => c.defId === 'astrolabe') ? 1 : 0)
      const crowned = Boolean(combat?.crowningActiveThisSession)
      let crownedCount = 0
      for (const lineId of LINE_ORDER) {
        const b = activeBeacons[lineId]
        if (!b) continue
        const bDef = getBeaconDef(b.defId)
        if (!bDef) continue
        if (getEffectiveBeaconLevel(b, bDef, crowned, astrolabeBonus) > getBeaconMaxUpgradeLevel(bDef)) {
          crownedCount += 1
        }
      }
      if (crownedCount > 0) badges.push({ kind: 'xmult', label: formatXMult(1 + 0.5 * crownedCount) })
      return badges
    }
    case 'granite_lens': {
      if (!activeBeacons) return badges
      const count = LINE_ORDER.filter(id => {
        const b = activeBeacons[id]
        return b && getBeaconDef(b.defId)?.beaconCategory === 'vanguard'
      }).length
      if (count > 0) badges.push({ kind: 'base', label: formatGrowthNumber(10 * count) })
      return badges
    }
  }

  if (!item.runtime) return []
  const r = item.runtime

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
 * Stacking base/mult badges for a Tile (permanent bonusBase/bonusMult).
 */
export function getTileGrowthBadges(item: OwnedItemState | null | undefined): GrowthBadgeSegment[] {
  if (!item?.runtime) return []
  const r = item.runtime
  const badges: GrowthBadgeSegment[] = []

  const bonusBase = typeof r.bonusBase === 'number' ? r.bonusBase : 0
  if (bonusBase > 0) {
    badges.push({ kind: 'base', label: formatGrowthNumber(bonusBase) })
  }

  const bonusMult = typeof r.bonusMult === 'number' ? r.bonusMult : 0
  if (bonusMult > 0) {
    badges.push({ kind: 'mult', label: formatGrowthNumber(bonusMult) })
  }

  return badges
}
