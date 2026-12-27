import { getClearJadeMultValue, getSeasonedBaseValue, isPieceDisabled } from '~/engine/effects'
import { getPieceUpgrade, type TrickDef } from '~/engine/factories'
import { formatScoreNumber, type CombatState, type MaterialId, type PieceInstance, type RunState, type VisualToken } from '~/engine/types'

export interface TooltipSection {
  title: string
  tag?: string
  headerClass: string
  description: string
}

export interface PieceTooltipMeta {
  name: string
  category: string
  description: string
  sections: TooltipSection[]
  liveValue?: string
  visual: VisualToken
}

export function buildTrickTooltip(def: TrickDef): {
  name: string
  category: string
  description: string
  sections?: TooltipSection[]
  visual: VisualToken
} {
  return {
    name: def.name,
    category: def.category,
    description: def.description,
    visual: def.visual
  }
}

export function buildPieceTooltip(
  piece: PieceInstance,
  mirroredMaterial?: MaterialId | null,
  run?: RunState | null,
  combat?: CombatState | null
): PieceTooltipMeta {
  if (piece.owner === 'enemy') {
    return {
      name: 'Enemy O',
      category: 'Opponent',
      description: 'Completes standard lines to deal {dmg:1 HP} damage.',
      sections: [
        {
          title: 'Enemy O',
          tag: 'Opponent',
          headerClass: 'text-red-400',
          description: 'Completes standard lines to deal {dmg:1 HP} damage.'
        }
      ],
      visual: {
        icon: 'i-material-symbols-radio-button-unchecked',
        bgClass: 'bg-red-950/60',
        borderClass: 'border-red-500',
        iconColorClass: 'text-red-500'
      }
    }
  }

  if (piece.isAnchor) {
    return {
      name: 'Anchor X*',
      category: 'Opening Anchor',
      description: 'Starts on the board ({base:+10 Base}). Clears when scored or Wiped.',
      sections: [
        {
          title: 'Anchor X*',
          tag: 'Opening',
          headerClass: 'text-amber-300',
          description: 'Starts on the board ({base:+10 Base}). Clears when scored or Wiped.'
        }
      ],
      visual: {
        icon: 'i-material-symbols-anchor',
        bgClass: 'bg-indigo-900',
        borderClass: 'border-amber-400',
        iconColorClass: 'text-amber-400'
      }
    }
  }

  const vol = getPieceUpgrade(piece.volatileTrait)
  const eng = getPieceUpgrade(piece.engraving)
  const mat = getPieceUpgrade(piece.tempMaterial ?? piece.material)
  const mirroredMat = mirroredMaterial ? getPieceUpgrade(mirroredMaterial) : undefined

  const parts = [vol?.name, eng?.name, mat?.name].filter(Boolean)
  const engDesc = eng
    ? (eng.id === 'seasoned' && piece.isVolatile && run
        ? `${eng.description} (Current: {base:+${formatScoreNumber(getSeasonedBaseValue(run, combat))} Base})`
        : eng.description)
    : undefined
  const matDesc = mat
    ? (mat.id === 'clear_jade' && piece.isVolatile && run
        ? `${mat.description} (Current: {mult:+${formatScoreNumber(getClearJadeMultValue(run, combat))} Mult})`
        : mat.description)
    : undefined
  const descParts = [vol?.description, engDesc, matDesc].filter(Boolean)
  const totalBase = piece.baseValue + piece.bonusBase + (piece.wanderingBase ?? 0)
  const totalBonusBase = piece.bonusBase + (piece.wanderingBase ?? 0)
  const totalBonusMult = Number((piece.bonusMult + (piece.jadeMult ?? 0)).toFixed(2))

  const sections: TooltipSection[] = []

  if (vol) {
    sections.push({
      title: vol.name,
      tag: 'Volatile',
      headerClass: vol.visual.iconColorClass || 'text-orange-300',
      description: vol.description
    })
  }
  if (eng) {
    sections.push({
      title: eng.name,
      tag: eng.volatileOnly ? 'Volatile Engraving' : 'Engraving',
      headerClass: eng.visual.iconColorClass || 'text-sky-300',
      description: engDesc!
    })
  }
  if (mat) {
    sections.push({
      title: mat.name,
      tag: mat.volatileOnly ? 'Volatile Material' : 'Material',
      headerClass: mat.visual.iconColorClass || 'text-amber-300',
      description: matDesc!
    })
  }
  if (mirroredMat) {
    sections.push({
      title: `Mirrored: ${mirroredMat.name}`,
      tag: 'Mirror Tile',
      headerClass: mirroredMat.visual.iconColorClass || 'text-np-mizu',
      description: mirroredMat.description
    })
  }
  if (piece.isVolatile) {
    sections.push({
      title: 'Volatile',
      headerClass: 'text-orange-400',
      description: 'Single-use piece from the Volatile Tray. Destroyed when cleared or Wiped.'
    })
  }

  if (sections.length === 0) {
    sections.push({
      title: 'Plain X',
      tag: 'Base',
      headerClass: 'text-slate-100',
      description: `Standard mark ({base:+${formatScoreNumber(totalBase)} Base}).`
    })
  } else if (totalBonusBase > 0 || totalBonusMult > 0) {
    const bonuses: string[] = []
    if (totalBonusBase > 0) bonuses.push(`{base:+${formatScoreNumber(totalBonusBase)} Base}`)
    if (totalBonusMult > 0) bonuses.push(`{mult:+${formatScoreNumber(totalBonusMult)} Mult}`)
    sections.push({
      title: 'Grown Bonus',
      headerClass: 'text-emerald-300',
      description: `Permanent stats: ${bonuses.join(' · ')}.`
    })
  }
  if (piece.isVanishing) {
    sections.push({
      title: 'Vanishing',
      tag: 'Keyword',
      headerClass: 'text-np-usugaki',
      description: 'Permanently removed on clear, Wipe, or round end instead of returning to your Discard Pile.'
    })
  }
  if (isPieceDisabled(piece)) {
    sections.push({
      title: 'Disabled',
      tag: 'Round Status',
      headerClass: 'text-rose-400',
      description: 'Disabled for the rest of this round (0 Base, 0 Mult, no Material/Engraving/Tile/Beacon/Charm triggers).'
    })
  }

  return {
    name: parts.length > 0 ? parts.join(' ') : 'Plain X',
    category: piece.isVolatile ? 'Volatile Piece' : 'Permanent Piece',
    description: descParts.length > 0
      ? descParts.join(' · ')
      : `Standard mark ({base:+${formatScoreNumber(totalBase)} Base}).`,
    sections,
    liveValue: totalBonusMult > 0 ? `+${formatScoreNumber(totalBonusMult)}×` : (totalBonusBase > 0 ? `+${formatScoreNumber(totalBonusBase)}` : undefined),
    visual: {
      icon: eng?.visual.icon ?? vol?.visual.icon ?? 'i-material-symbols-close',
      bgClass: mat?.visual.bgClass ?? 'bg-slate-800',
      borderClass: mirroredMat
        ? mirroredMat.visual.borderClass
        : (piece.isVolatile ? (vol?.visual.borderClass ?? 'border-orange-400 border-dashed') : (mat?.visual.borderClass ?? 'border-slate-300')),
      // Engraving symbols use their own distinct color independently of Material color.
      iconColorClass: eng?.visual.iconColorClass ?? vol?.visual.iconColorClass ?? mat?.visual.iconColorClass ?? 'text-slate-50',
      badgeColorClass: totalBonusMult > 0 ? 'text-rose-500' : (totalBonusBase > 0 ? 'text-sky-400' : 'text-slate-100')
    }
  }
}

export function usePieceTooltip() {
  return { buildPieceTooltip }
}
