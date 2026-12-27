import { BEACONS } from '~/data/beacons'
import { CHARMS } from '~/data/charms'
import { ENGRAVINGS } from '~/data/engravings'
import { MATERIALS } from '~/data/materials'
import { TILES } from '~/data/tiles'
import { TRICKS } from '~/data/tricks'
import { VOLATILES } from '~/data/volatiles'
import { formatBeaconCategory, type DetailIconKind } from '~/composables/useItemDisplay'
import { resolveReferencedTooltips } from '~/composables/useTooltipKeywords'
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

const SEARCHABLE_KEYWORDS: readonly string[] = [
  'piece', 'material', 'engraving', 'volatile', 'tile', 'beacon', 'charm', 'trick',
  'common', 'uncommon', 'rare', 'mythic', 'cursed',
  'radiant', 'vanguard', 'kinetic', 'fortune', 'voltaic', 'typeless',
  'line', 'fork', 'place', 'enhancement', 'currency', 'tempo', 'combat', 'passive',
  'base', 'mult', 'retrigger', 'action', 'survival', 'charge', 'utility',
  'aegis', 'focal', 'wipe', 'fatigue', 'overcharge', 'fragile', 'anchoring', 'everlasting', 'rental',
  'guiding star', 'amber', 'copper', 'jade', 'glass', 'gold', 'steel', 'obsidian', 'neon', 'minor', 'major'
]

function extractDescKeywords(desc: string): string[] {
  const lower = desc.toLowerCase()
  const matched = new Set<string>(SEARCHABLE_KEYWORDS.filter(kw => lower.includes(kw)))
  for (const card of resolveReferencedTooltips([desc])) {
    matched.add(card.title.toLowerCase())
  }
  return Array.from(matched)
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
      searchTags: ['piece', 'material', m.id.toLowerCase(), ...extractDescKeywords(m.description)]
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
      searchTags: ['piece', 'engraving', e.id.toLowerCase(), ...extractDescKeywords(e.description)]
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
      searchTags: ['piece', 'volatile', v.id.toLowerCase(), ...extractDescKeywords(v.description)]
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
      searchTags: ['piece', 'volatile', v.slot.toLowerCase(), v.id.toLowerCase(), ...extractDescKeywords(v.description)]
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
      searchTags: ['tile', t.category.toLowerCase(), t.id.toLowerCase(), ...extractDescKeywords(t.description)]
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
      searchTags: [
        'beacon',
        b.rarity.toLowerCase(),
        b.beaconCategory.toLowerCase(),
        categoryLabel.toLowerCase(),
        b.id.toLowerCase(),
        ...extractDescKeywords(b.description)
      ]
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
      searchTags: [
        'charm',
        c.rarity.toLowerCase(),
        c.trigger.toLowerCase(),
        c.effect.toLowerCase(),
        categoryLabel.toLowerCase(),
        c.id.toLowerCase(),
        ...extractDescKeywords(c.description)
      ]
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
      searchTags: [
        'trick',
        t.rarity.toLowerCase(),
        t.trickGroup.toLowerCase(),
        t.category.toLowerCase(),
        t.id.toLowerCase(),
        ...extractDescKeywords(t.description)
      ]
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
