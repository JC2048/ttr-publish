import { BEACONS } from '~/data/beacons'
import { CHARMS } from '~/data/charms'
import { ENGRAVINGS } from '~/data/engravings'
import { MATERIALS } from '~/data/materials'
import { TILES } from '~/data/tiles'
import { TRICKS } from '~/data/tricks'
import { VOLATILES } from '~/data/volatiles'
import { formatBeaconCategory, type DetailIconKind } from '~/composables/useItemDisplay'
import { formatCharmCategory, type VisualToken } from '~/engine/types'

export type TierCategoryId = 'pieces' | 'tiles' | 'beacons' | 'charms' | 'tricks'

export const TIER_CATEGORY_META: readonly { id: TierCategoryId; label: string }[] = [
  { id: 'pieces', label: 'Pieces' },
  { id: 'tiles', label: 'Tiles' },
  { id: 'beacons', label: 'Beacons' },
  { id: 'charms', label: 'Charms' },
  { id: 'tricks', label: 'Tricks' }
] as const

export interface TierListItem {
  key: string
  id: string
  category: TierCategoryId
  sectionKey: string
  sectionLabel: string
  name: string
  categoryLabel: string
  description: string
  visual: VisualToken
  iconKind: DetailIconKind
  rarity?: string
  price?: number
  searchTags: string[]
}

export function buildTierListCatalog(): TierListItem[] {
  const list: TierListItem[] = []

  const stdMaterials = MATERIALS.filter(m => !('volatileOnly' in m && m.volatileOnly))
  const stdEngravings = ENGRAVINGS.filter(e => !('volatileOnly' in e && e.volatileOnly))
  const volatileVariants = [
    ...MATERIALS.filter(m => 'volatileOnly' in m && m.volatileOnly),
    ...ENGRAVINGS.filter(e => 'volatileOnly' in e && e.volatileOnly)
  ]

  for (const m of stdMaterials) {
    list.push({
      key: `materials:${m.id}`,
      id: m.id,
      category: 'pieces',
      sectionKey: 'materials',
      sectionLabel: 'Materials',
      name: m.name,
      categoryLabel: 'Material',
      description: m.description,
      visual: m.visual,
      iconKind: 'piece',
      searchTags: Array.from(new Set(['piece', 'material', m.id.toLowerCase(), ...(m.tags ?? [])]))
    })
  }

  for (const e of stdEngravings) {
    list.push({
      key: `engravings:${e.id}`,
      id: e.id,
      category: 'pieces',
      sectionKey: 'engravings',
      sectionLabel: 'Engravings',
      name: e.name,
      categoryLabel: 'Engraving',
      description: e.description,
      visual: e.visual,
      iconKind: 'piece',
      searchTags: Array.from(new Set(['piece', 'engraving', e.id.toLowerCase(), ...(e.tags ?? [])]))
    })
  }

  for (const v of VOLATILES) {
    list.push({
      key: `volatiles:${v.id}`,
      id: v.id,
      category: 'pieces',
      sectionKey: 'volatiles',
      sectionLabel: 'Volatiles',
      name: v.name,
      categoryLabel: 'Volatile',
      description: v.description,
      visual: v.visual,
      iconKind: 'volatile',
      searchTags: Array.from(new Set(['piece', 'volatile', v.id.toLowerCase(), ...(v.tags ?? [])]))
    })
  }

  for (const v of volatileVariants) {
    list.push({
      key: `volatileVariants:${v.id}`,
      id: v.id,
      category: 'pieces',
      sectionKey: 'volatiles',
      sectionLabel: 'Volatiles',
      name: v.name,
      categoryLabel: v.category,
      description: v.description,
      visual: v.visual,
      iconKind: 'volatile',
      searchTags: Array.from(new Set(['piece', 'volatile', v.slot.toLowerCase(), v.id.toLowerCase(), ...(v.tags ?? [])]))
    })
  }

  const sortedTiles = [...TILES].sort((a, b) => a.name.localeCompare(b.name))
  for (const t of sortedTiles) {
    list.push({
      key: `tiles:${t.id}`,
      id: t.id,
      category: 'tiles',
      sectionKey: 'tiles',
      sectionLabel: 'Tiles',
      name: t.name,
      categoryLabel: t.category,
      description: t.description,
      visual: t.visual,
      iconKind: 'tile',
      price: t.cost,
      searchTags: Array.from(new Set(['tile', t.id.toLowerCase(), ...(t.tags ?? [])]))
    })
  }

  for (const b of BEACONS) {
    const categoryLabel = formatBeaconCategory(b)
    list.push({
      key: `beacons:${b.id}`,
      id: b.id,
      category: 'beacons',
      sectionKey: 'beacons',
      sectionLabel: 'Beacons',
      name: b.name,
      categoryLabel,
      description: b.description,
      visual: b.visual,
      iconKind: 'beacon',
      rarity: b.rarity,
      price: b.cost,
      searchTags: Array.from(new Set([
        'beacon',
        b.rarity.toLowerCase(),
        b.beaconCategory.toLowerCase(),
        b.id.toLowerCase(),
        ...(b.tags ?? [])
      ]))
    })
  }

  for (const c of CHARMS) {
    const categoryLabel = formatCharmCategory(c)
    list.push({
      key: `charms:${c.id}`,
      id: c.id,
      category: 'charms',
      sectionKey: 'charms',
      sectionLabel: 'Charms',
      name: c.name,
      categoryLabel,
      description: c.description,
      visual: c.visual,
      iconKind: 'charm',
      rarity: c.rarity,
      price: c.cost,
      searchTags: Array.from(new Set([
        'charm',
        c.rarity.toLowerCase(),
        c.trigger.toLowerCase(),
        c.effect.toLowerCase(),
        c.id.toLowerCase(),
        ...(c.tags ?? [])
      ]))
    })
  }

  for (const t of TRICKS) {
    list.push({
      key: `tricks:${t.id}`,
      id: t.id,
      category: 'tricks',
      sectionKey: 'tricks',
      sectionLabel: 'Tricks',
      name: t.name,
      categoryLabel: t.category,
      description: t.description,
      visual: t.visual,
      iconKind: 'trick',
      rarity: t.rarity,
      price: t.cost,
      searchTags: Array.from(new Set([
        'trick',
        t.rarity.toLowerCase(),
        t.trickGroup.toLowerCase(),
        t.id.toLowerCase(),
        ...(t.tags ?? [])
      ]))
    })
  }

  return list
}

export const TIER_LIST_ITEMS: readonly TierListItem[] = buildTierListCatalog()
export const TIER_LIST_ITEM_MAP: ReadonlyMap<string, TierListItem> = new Map(
  TIER_LIST_ITEMS.map(item => [item.key, item])
)

export function matchesTierSearch(
  item: TierListItem,
  query: string,
  searchDescription: boolean
): boolean {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true

  const nameLower = item.name.toLowerCase()
  const categoryLower = item.categoryLabel.toLowerCase()
  const sectionLower = item.sectionLabel.toLowerCase()
  const rarityLower = item.rarity?.toLowerCase() ?? ''
  const descLower = searchDescription ? item.description.toLowerCase() : ''

  return tokens.every((token) => {
    if (nameLower.includes(token)) return true
    if (categoryLower.includes(token)) return true
    if (sectionLower.includes(token)) return true
    if (rarityLower && rarityLower.includes(token)) return true
    if (item.searchTags.some(tag => tag.includes(token))) return true
    if (searchDescription && descLower.includes(token)) return true
    return false
  })
}
