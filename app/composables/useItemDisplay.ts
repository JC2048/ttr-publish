import type { BeaconTag, CharmTag } from '~/engine/types'

export type DetailIconKind = 'piece' | 'volatile' | 'tile' | 'beacon' | 'charm' | 'trick' | 'circle' | 'pack'
export type ItemTag = CharmTag | BeaconTag

export const BEACON_TYPE_LABEL: Record<string, string> = {
  radiant: 'Radiant',
  vanguard: 'Vanguard',
  kinetic: 'Kinetic',
  fortune: 'Fortune',
  voltaic: 'Voltaic',
  typeless: 'Typeless'
}

export function formatBeaconCategory(beacon: { beaconCategory: string }): string {
  return `Beacon · ${BEACON_TYPE_LABEL[beacon.beaconCategory] ?? beacon.beaconCategory}`
}

export function stripCharmPrefix(category: string): string {
  return category.replace(/^Charm\s*·\s*/i, '')
}

export const RARITY_LABEL: Record<string, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  mythic: 'Mythic',
  cursed: 'Cursed'
}

export const RARITY_TEXT_CLASS: Record<string, string> = {
  common: 'text-slate-300',
  uncommon: 'text-emerald-300',
  rare: 'text-amber-300',
  mythic: 'text-fuchsia-300',
  cursed: 'text-purple-300'
}

export const RARITY_BORDER_CLASS: Record<string, string> = {
  common: 'border-slate-500/80',
  uncommon: 'border-emerald-400/80',
  rare: 'border-amber-400/85',
  mythic: 'border-fuchsia-400/90',
  cursed: 'border-purple-400/85'
}

export function getDetailCardClasses(opts: {
  rarity?: string
  cardKind?: DetailIconKind
  floating?: boolean
  hasAccentBorder?: boolean
  fallback?: string
}): string {
  const isCharm = opts.cardKind === 'charm'
  const rarity = opts.rarity

  if (isCharm && rarity === 'mythic') {
    const glow = opts.floating
      ? 'shadow-[0_0_16px_rgba(217,70,239,0.28),inset_0_0_14px_rgba(217,70,239,0.16)]'
      : 'shadow-[inset_0_0_14px_rgba(217,70,239,0.18)]'
    return `border-fuchsia-400/90 bg-gradient-to-br from-np-tetsukon/95 via-fuchsia-950/90 to-slate-950/95 ${glow}`
  }

  if (isCharm && rarity === 'rare') {
    const shadow = opts.floating ? 'shadow-2xl' : 'shadow-lg'
    return `border-amber-400/85 bg-gradient-to-br from-np-kyara/90 via-amber-950/90 to-slate-950/95 ${shadow}`
  }

  const bg = opts.floating ? 'bg-slate-950/95 shadow-2xl backdrop-blur-md' : 'bg-slate-950/85 shadow-lg'
  if (opts.hasAccentBorder) {
    return bg
  }
  if (rarity && RARITY_BORDER_CLASS[rarity]) {
    return `${RARITY_BORDER_CLASS[rarity]} ${bg}`
  }
  return opts.fallback ?? `border-slate-800/80 ${bg}`
}

export const ITEM_TAG_META: Record<ItemTag, { label: string; icon: string; badgeClass: string; textClass: string; desc: string }> = {
  everlasting: {
    label: 'Everlasting',
    icon: 'i-material-symbols-all-inclusive',
    badgeClass: 'border-purple-400/80 bg-purple-950/95 text-purple-200',
    textClass: 'text-purple-300',
    desc: 'Cannot be sold or destroyed by any effect.'
  },
  rental: {
    label: 'Rental',
    icon: 'i-material-symbols-schedule',
    badgeClass: 'border-amber-400/80 bg-amber-950/95 text-amber-200',
    textClass: 'text-amber-300',
    desc: 'Costs {coins:50%} upfront. Deducts {coins:-$2} upkeep per round before Interest and payouts.'
  },
  anchoring: {
    label: 'Anchoring',
    icon: 'i-material-symbols-anchor',
    badgeClass: 'border-cyan-400/80 bg-cyan-950/95 text-cyan-200',
    textClass: 'text-cyan-300',
    desc: 'Cannot be moved, sold, or overwritten.'
  },
  fragile: {
    label: 'Fragile',
    icon: 'i-material-symbols-broken-image',
    badgeClass: 'border-rose-400/80 bg-rose-950/95 text-rose-200',
    textClass: 'text-rose-300',
    desc: '{chance:1-in-5} hazardous chance to break whenever it scores or is triggered externally.'
  }
}
