import {
  DEFAULT_HIDDEN_PRESTIGE_DESCRIPTION,
  type AchievementDef
} from '~/data/achievements'
import { getBeaconDef, getCharmDef } from '~/engine/factories'

export interface AchievementEmblemVisual {
  icon: string
  fill: string
  stroke: string
  innerStroke: string
  iconClass: string
  glowColor: string
}

export interface AchievementDisplayInfo {
  title: string
  description: string
  categoryLabel: string
  isHiddenPrestige: boolean
  visual: AchievementEmblemVisual
  unlockedReward?: {
    name: string
    kind: 'Charm' | 'Beacon'
  }
  progress?: {
    current: number
    target: number
  }
}

export function getAchievementUnlockedReward(def: AchievementDef): AchievementDisplayInfo['unlockedReward'] {
  if (def.unlocksCharmId) {
    const charm = getCharmDef(def.unlocksCharmId)
    return { name: charm?.name ?? def.unlocksCharmId, kind: 'Charm' }
  }
  if (def.unlocksBeaconId) {
    const beacon = getBeaconDef(def.unlocksBeaconId)
    return { name: beacon?.name ?? def.unlocksBeaconId, kind: 'Beacon' }
  }
  return undefined
}

const LOCKED_UNLOCK_VISUAL: Omit<AchievementEmblemVisual, 'icon'> = {
  fill: '#0f172a',
  stroke: '#475569',
  innerStroke: '#334155',
  iconClass: 'text-slate-500',
  glowColor: 'rgba(148, 163, 184, 0.35)'
}

const LOCKED_PRESTIGE_VISUAL: AchievementEmblemVisual = {
  icon: 'i-material-symbols-question-mark',
  fill: '#1e1033',
  stroke: '#6b21a8',
  innerStroke: '#4c1d95',
  iconClass: 'text-purple-400/75',
  glowColor: 'rgba(168, 85, 247, 0.4)'
}

const UNLOCKED_PALETTES: Record<'common' | 'uncommon' | 'rare' | 'beacon' | 'prestige', Omit<AchievementEmblemVisual, 'icon'>> = {
  common: {
    fill: '#0c2744',
    stroke: '#38bdf8',
    innerStroke: '#0284c7',
    iconClass: 'text-sky-200',
    glowColor: 'rgba(56, 189, 248, 0.55)'
  },
  uncommon: {
    fill: '#063327',
    stroke: '#34d399',
    innerStroke: '#059669',
    iconClass: 'text-emerald-200',
    glowColor: 'rgba(52, 211, 153, 0.55)'
  },
  rare: {
    fill: '#3b2407',
    stroke: '#fbbf24',
    innerStroke: '#d97706',
    iconClass: 'text-amber-200',
    glowColor: 'rgba(251, 191, 36, 0.6)'
  },
  beacon: {
    fill: '#172554',
    stroke: '#818cf8',
    innerStroke: '#4f46e5',
    iconClass: 'text-indigo-200',
    glowColor: 'rgba(129, 140, 248, 0.6)'
  },
  prestige: {
    fill: '#3b0764',
    stroke: '#f0abfc',
    innerStroke: '#e879f9',
    iconClass: 'text-amber-200',
    glowColor: 'rgba(232, 121, 249, 0.65)'
  }
}

export function getAchievementEmblemVisual(def: AchievementDef, unlocked: boolean): AchievementEmblemVisual {
  if (!unlocked) {
    if (def.category === 'prestige') {
      return LOCKED_PRESTIGE_VISUAL
    }
    return {
      icon: def.icon,
      ...LOCKED_UNLOCK_VISUAL
    }
  }

  if (def.category === 'prestige') {
    return { icon: def.icon, ...UNLOCKED_PALETTES.prestige }
  }
  if (def.category === 'unlock_beacon') {
    return { icon: def.icon, ...UNLOCKED_PALETTES.beacon }
  }
  const charmRarity = def.unlocksCharmId ? getCharmDef(def.unlocksCharmId)?.rarity : undefined
  if (charmRarity === 'rare') {
    return { icon: def.icon, ...UNLOCKED_PALETTES.rare }
  }
  if (charmRarity === 'uncommon') {
    return { icon: def.icon, ...UNLOCKED_PALETTES.uncommon }
  }
  return { icon: def.icon, ...UNLOCKED_PALETTES.common }
}

export function getAchievementDisplay(
  def: AchievementDef,
  unlocked: boolean,
  statValue?: number
): AchievementDisplayInfo {
  const isHiddenPrestige = def.category === 'prestige' && !unlocked
  const visual = getAchievementEmblemVisual(def, unlocked)
  const categoryLabel = def.category === 'prestige' ? 'Prestige' : 'Unlock'

  if (isHiddenPrestige) {
    return {
      title: '???',
      description: def.hiddenDescription?.trim() || DEFAULT_HIDDEN_PRESTIGE_DESCRIPTION,
      categoryLabel,
      isHiddenPrestige: true,
      visual
    }
  }

  const progress = !unlocked && def.statKey && typeof def.target === 'number'
    ? { current: Math.min(def.target, Math.max(0, Math.floor(statValue ?? 0))), target: def.target }
    : undefined

  return {
    title: def.name,
    description: def.description,
    categoryLabel,
    isHiddenPrestige: false,
    visual,
    unlockedReward: unlocked ? getAchievementUnlockedReward(def) : undefined,
    progress
  }
}
