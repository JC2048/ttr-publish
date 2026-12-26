<script setup lang="ts">
import { animate } from 'animejs'
import { computed, nextTick, ref, watch } from 'vue'
import type { AppIconKind } from '~/components/common/AppIcon.vue'
import {
  ACHIEVEMENTS,
  MYTHIC_PRESTIGE_REQUIREMENT,
  getUnlockAchievementForBeacon,
  getUnlockAchievementForCharm,
  type AchievementDef
} from '~/data/achievements'
import {
  getAchievementDisplay,
  type AchievementDisplayInfo
} from '~/composables/useAchievementDisplay'
import { BEACONS } from '~/data/beacons'
import { BOSS_RULES } from '~/data/bosses'
import { CHARMS } from '~/data/charms'
import { ENGRAVINGS } from '~/data/engravings'
import { MATERIALS } from '~/data/materials'
import { TILES } from '~/data/tiles'
import { TRICKS } from '~/data/tricks'
import { VOLATILES } from '~/data/volatiles'
import { getKeywordColorClass, resolveReferencedTooltips, type KeywordTooltipCard } from '~/composables/useTooltipKeywords'
import { formatBeaconCategory, RARITY_LABEL, stripCharmPrefix } from '~/composables/useItemDisplay'
import { tailwindColorToCss } from '~/composables/usePolygonShape'
import { getBossRuleDef } from '~/engine/factories'
import {
  CHARM_EFFECT_META,
  CHARM_EFFECT_ORDER,
  CHARM_TRIGGER_META,
  CHARM_TRIGGER_ORDER,
  formatCharmCategory,
  type CharmEffect,
  type CharmTrigger,
  type VisualToken
} from '~/engine/types'
import { useMetaStore, type CompendiumCategory } from '~/stores/useMetaStore'

type TabId = 'pieces' | 'tiles' | 'beacons' | 'charms' | 'tricks' | 'bosses' | 'achievements'
type BeaconSortMode = 'category' | 'rarity' | 'price'
type CharmSortMode = 'trigger' | 'effect' | 'rarity' | 'cost'

interface CompendiumSection<T> {
  key: string
  label: string
  items: T[]
}

interface CompendiumInspectedEntry {
  key: string
  title: string
  category: string
  description: string
  unlocked: boolean
  visual: VisualToken
  iconKind: AppIconKind
  price?: number
  rarity?: string
  masteryTier?: number
}

interface UnifiedSearchEntry extends CompendiumInspectedEntry {
  compCategory: CompendiumCategory
  id: string
  tags: string[]
}

const open = defineModel<boolean>('open', { default: false })
const metaStore = useMetaStore()
const itemSlotClass = 'h-12 w-12 shrink-0 rounded-lg p-0.5 cursor-pointer flex items-center justify-center'

const activeTab = ref<TabId>('pieces')
const hoveredEntry = ref<CompendiumInspectedEntry | null>(null)
const hoveredAchievement = ref<{ def: AchievementDef; unlocked: boolean; info: AchievementDisplayInfo } | null>(null)
const beaconSortMode = ref<BeaconSortMode | null>(null)
const charmSortMode = ref<CharmSortMode | null>(null)

// Search state
const searchMode = ref(false)
const searchQuery = ref('')
const activeTags = ref<string[]>([])
const searchDescription = ref(false)
const tabBarRef = ref<HTMLElement | null>(null)
const searchBarRef = ref<HTMLElement | null>(null)
const searchInputRef = ref<HTMLInputElement | null>(null)

const SEARCHABLE_KEYWORDS: readonly string[] = [
  'piece', 'material', 'engraving', 'volatile', 'tile', 'beacon', 'charm', 'trick', 'boss',
  'common', 'uncommon', 'rare', 'cursed',
  'radiant', 'vanguard', 'kinetic', 'fortune', 'voltaic', 'typeless',
  'line', 'fork', 'place', 'enhancement', 'currency', 'tempo', 'combat', 'passive',
  'base', 'mult', 'retrigger', 'action', 'survival', 'charge', 'utility',
  'aegis', 'focal', 'wipe', 'fatigue', 'overcharge', 'fragile', 'anchoring', 'everlasting', 'rental',
  'guiding star', 'amber', 'copper', 'jade', 'glass', 'gold', 'steel', 'obsidian', 'neon', 'minor', 'major'
]

function toggleBeaconSort(mode: BeaconSortMode) {
  beaconSortMode.value = beaconSortMode.value === mode ? null : mode
}

function toggleCharmSort(mode: CharmSortMode) {
  charmSortMode.value = charmSortMode.value === mode ? null : mode
}

const RARITY_ORDER: Record<string, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  mythic: 3,
  cursed: 4
}

const TRIGGER_ORDER_INDEX: Record<CharmTrigger, number> = Object.fromEntries(
  CHARM_TRIGGER_ORDER.map((t, i) => [t, i])
) as Record<CharmTrigger, number>

const EFFECT_ORDER_INDEX: Record<CharmEffect, number> = Object.fromEntries(
  CHARM_EFFECT_ORDER.map((e, i) => [e, i])
) as Record<CharmEffect, number>

function compareBeacons(
  a: (typeof BEACONS)[number],
  b: (typeof BEACONS)[number],
  mode: BeaconSortMode
): number {
  const byCategory = () => a.beaconCategory.localeCompare(b.beaconCategory)
  const byRarity = () => (RARITY_ORDER[a.rarity] ?? 9) - (RARITY_ORDER[b.rarity] ?? 9)
  const byPrice = () => a.cost - b.cost
  const byName = () => a.name.localeCompare(b.name)

  if (mode === 'category') return byCategory() || byRarity() || byName()
  if (mode === 'rarity') return byRarity() || byCategory() || byName()
  return byPrice() || byCategory() || byName()
}

function splitUnlocked<T extends { id: string }>(
  items: readonly T[],
  category: CompendiumCategory
): { unlocked: T[]; hidden: T[] } {
  const unlocked: T[] = []
  const hidden: T[] = []
  for (const item of items) {
    const entryAvailable = category === 'charms'
      ? metaStore.isCharmUnlocked(item.id) && isUnlocked(category, item.id)
      : category === 'beacons'
        ? metaStore.isBeaconUnlocked(item.id) && isUnlocked(category, item.id)
        : isUnlocked(category, item.id)
    if (entryAvailable) unlocked.push(item)
    else hidden.push(item)
  }
  return { unlocked, hidden }
}

function appendHiddenSection<T>(
  sections: CompendiumSection<T>[],
  hidden: T[]
): CompendiumSection<T>[] {
  if (hidden.length === 0) return sections
  return [...sections, { key: '???', label: '???', items: hidden }]
}

function compareCharms(
  a: (typeof CHARMS)[number],
  b: (typeof CHARMS)[number],
  mode: CharmSortMode
): number {
  const byTrigger = () => TRIGGER_ORDER_INDEX[a.trigger] - TRIGGER_ORDER_INDEX[b.trigger]
  const byEffect = () => EFFECT_ORDER_INDEX[a.effect] - EFFECT_ORDER_INDEX[b.effect]
  const byRarity = () => (RARITY_ORDER[a.rarity] ?? 9) - (RARITY_ORDER[b.rarity] ?? 9)
  const byCost = () => a.cost - b.cost
  const byName = () => a.name.localeCompare(b.name)

  if (mode === 'trigger') return byTrigger() || byEffect() || byRarity() || byName()
  if (mode === 'effect') return byEffect() || byTrigger() || byRarity() || byName()
  if (mode === 'rarity') return byRarity() || byTrigger() || byEffect() || byName()
  return byCost() || byRarity() || byTrigger() || byEffect() || byName()
}

const sortedTiles = computed(() =>
  [...TILES].sort((a, b) =>
    (RARITY_ORDER[a.rarity] ?? 9) - (RARITY_ORDER[b.rarity] ?? 9)
    || a.name.localeCompare(b.name)
  )
)

const beaconSections = computed<CompendiumSection<(typeof BEACONS)[number]>[]>(() => {
  const mode = beaconSortMode.value
  if (mode === null) return [{ key: '__all__', label: '', items: [...BEACONS] }]
  const { unlocked, hidden } = splitUnlocked(BEACONS, 'beacons')
  const sorted = [...unlocked].sort((a, b) => compareBeacons(a, b, mode))
  const sections: CompendiumSection<(typeof BEACONS)[number]>[] = []
  const map = new Map<string, CompendiumSection<(typeof BEACONS)[number]>>()
  for (const item of sorted) {
    const key = mode === 'category' ? item.beaconCategory : mode === 'rarity' ? item.rarity : String(item.cost)
    const label = mode === 'category'
      ? (BEACON_TYPE_LABEL[item.beaconCategory] ?? item.beaconCategory)
      : mode === 'rarity'
        ? (RARITY_LABEL[item.rarity] ?? item.rarity)
        : `$${item.cost}`
    let sec = map.get(key)
    if (!sec) {
      sec = { key, label, items: [] }
      map.set(key, sec)
      sections.push(sec)
    }
    sec.items.push(item)
  }
  return appendHiddenSection(sections, hidden)
})

const charmSections = computed<CompendiumSection<(typeof CHARMS)[number]>[]>(() => {
  const mode = charmSortMode.value
  if (mode === null) return [{ key: '__all__', label: '', items: [...CHARMS] }]
  const { unlocked, hidden } = splitUnlocked(CHARMS, 'charms')
  const sorted = [...unlocked].sort((a, b) => compareCharms(a, b, mode))
  const sections: CompendiumSection<(typeof CHARMS)[number]>[] = []
  const map = new Map<string, CompendiumSection<(typeof CHARMS)[number]>>()
  for (const item of sorted) {
    const key = mode === 'trigger'
      ? item.trigger
      : mode === 'effect'
        ? item.effect
        : mode === 'rarity'
          ? item.rarity
          : String(item.cost)
    const label = mode === 'trigger'
      ? CHARM_TRIGGER_META[item.trigger].label
      : mode === 'effect'
        ? CHARM_EFFECT_META[item.effect].label
        : mode === 'rarity'
          ? (RARITY_LABEL[item.rarity] ?? item.rarity)
          : `$${item.cost}`
    let sec = map.get(key)
    if (!sec) {
      sec = { key, label, items: [] }
      map.set(key, sec)
      sections.push(sec)
    }
    sec.items.push(item)
  }
  return appendHiddenSection(sections, hidden)
})

const referencedCards = computed<KeywordTooltipCard[]>(() => {
  const entry = hoveredEntry.value
  if (!entry || !entry.unlocked) return []
  return resolveReferencedTooltips([entry.description], [entry.title])
})

const tabs: readonly { id: TabId; label: string; summary: string }[] = [
  {
    id: 'pieces',
    label: 'Pieces',
    summary: 'Permanent X pieces drawn from your Bag each turn (Materials & Engravings), plus single-use Volatile pieces held in your Tray.'
  },
  {
    id: 'tiles',
    label: 'Tiles',
    summary: 'Permanent board cell upgrades that trigger when pieces are placed or scored on them.'
  },
  {
    id: 'beacons',
    label: 'Beacons',
    summary: 'Perimeter line amplifiers; matching-type intersections create Focal Tiles.'
  },
  {
    id: 'charms',
    label: 'Charms',
    summary: 'Passive relics held in your Charm slots that amplify scoring, economy, speed, and Beacon synergies across every line.'
  },
  {
    id: 'tricks',
    label: 'Tricks',
    summary: 'Single-use tactical consumables played during combat (or in the Shop for Hand/Board utility) to manipulate pieces, enemies, or turns.'
  },
  {
    id: 'bosses',
    label: 'Bosses',
    summary: 'Elite encounters with unique combat rules. Minor Bosses appear on standard Boss rounds; Major Bosses appear on multiples of 12.'
  },
  {
    id: 'achievements',
    label: 'Achievements',
    summary: 'Complete Unlock achievements to expand your Charm & Beacon pools, and uncover hidden Prestige challenges to unlock Mythic Charms.'
  }
]

const activeTabMeta = computed(() => tabs.find(t => t.id === activeTab.value) ?? tabs[0]!)

const lockedVisual: VisualToken = {
  icon: 'i-material-symbols-question-mark',
  bgClass: 'bg-slate-900',
  borderClass: 'border-slate-700',
  iconColorClass: 'text-slate-600'
}

const lockedAchievementVisual: VisualToken = {
  icon: 'i-material-symbols-lock',
  bgClass: 'bg-rose-950/85',
  borderClass: 'border-rose-500/60',
  iconColorClass: 'text-rose-300/85'
}

function isUnlocked(cat: CompendiumCategory, id: string): boolean {
  return metaStore.isCompendiumEntryUnlocked(cat, id)
}

function isAchievementEarned(def: AchievementDef): boolean {
  return metaStore.effectiveUnlockAllAchievements || metaStore.isAchievementUnlocked(def.id)
}

const unlockAchievements = computed(() => ACHIEVEMENTS.filter(a => a.category !== 'prestige'))
const prestigeAchievements = computed(() => ACHIEVEMENTS.filter(a => a.category === 'prestige'))

function getAchievementStatValue(def: AchievementDef): number | undefined {
  return def.statKey ? (metaStore.meta.achievementStats[def.statKey] ?? 0) : undefined
}

function hoverAchievement(def: AchievementDef) {
  hoveredEntry.value = null
  const unlocked = isAchievementEarned(def)
  hoveredAchievement.value = {
    def,
    unlocked,
    info: getAchievementDisplay(def, unlocked, getAchievementStatValue(def))
  }
}

function formatRequirementDescription(ach: AchievementDef | undefined): string {
  if (!ach) return 'Complete the required Achievement to unlock.'
  if (ach.statKey && typeof ach.target === 'number') {
    const cur = Math.min(ach.target, Math.max(0, metaStore.meta.achievementStats[ach.statKey] ?? 0))
    return `${ach.description}\nProgress: ${cur} / ${ach.target}`
  }
  return ach.description
}

function hoverLockedItem(
  key: string,
  kind: 'charm' | 'beacon',
  itemId: string,
  isMythic = false
) {
  hoveredAchievement.value = null
  if (kind === 'charm' && isMythic) {
    const count = metaStore.prestigeUnlockedCount
    hoveredEntry.value = {
      key,
      title: 'Locked',
      category: 'Charm · Mythic · Locked',
      description: `Unlock ${MYTHIC_PRESTIGE_REQUIREMENT} Prestige Achievements (${count} / ${MYTHIC_PRESTIGE_REQUIREMENT}).`,
      unlocked: false,
      visual: lockedAchievementVisual,
      iconKind: 'charm'
    }
    return
  }
  const ach = kind === 'charm'
    ? getUnlockAchievementForCharm(itemId)
    : getUnlockAchievementForBeacon(itemId)
  hoveredEntry.value = {
    key,
    title: 'Locked',
    category: kind === 'charm' ? 'Charm · Locked' : 'Beacon · Locked',
    description: formatRequirementDescription(ach),
    unlocked: false,
    visual: lockedAchievementVisual,
    iconKind: kind
  }
}

function hoverEntry(
  key: string,
  title: string,
  category: string,
  description: string,
  unlocked: boolean,
  visual: VisualToken,
  iconKind: AppIconKind,
  masteryTier?: number,
  price?: number,
  rarity?: string
) {
  hoveredAchievement.value = null
  if (!unlocked) {
    const hiddenCategory =
      iconKind === 'charm' ? 'Charm · ???'
        : iconKind === 'beacon' ? 'Beacon · ???'
          : iconKind === 'trick' ? 'Trick · ???'
            : category
    hoveredEntry.value = {
      key,
      title: 'Undiscovered',
      category: hiddenCategory,
      description: 'Obtain or use this entry during a run to unlock it.',
      unlocked: false,
      visual: lockedVisual,
      iconKind
    }
    return
  }
  hoveredEntry.value = { key, title, category, description, unlocked: true, visual, iconKind, price, rarity, masteryTier }
}

function clearHover() {
  hoveredEntry.value = null
  hoveredAchievement.value = null
}

function switchTab(tabId: TabId) {
  activeTab.value = tabId
  hoveredEntry.value = null
  hoveredAchievement.value = null
}

watch(open, (isOpen) => {
  if (!isOpen) clearHover()
})

const stdMaterials = computed(() => MATERIALS.filter(m => !('volatileOnly' in m && m.volatileOnly)))
const stdEngravings = computed(() => ENGRAVINGS.filter(e => !('volatileOnly' in e && e.volatileOnly)))
const volatileVariants = computed(() => [
  ...MATERIALS.filter(m => 'volatileOnly' in m && m.volatileOnly),
  ...ENGRAVINGS.filter(e => 'volatileOnly' in e && e.volatileOnly)
])
const minorBosses = computed(() => BOSS_RULES.filter(b => b.bossClass === 'minor'))
const majorBosses = computed(() => BOSS_RULES.filter(b => b.bossClass === 'major'))
const hoveredBossDef = computed(() => {
  const entry = hoveredEntry.value
  if (!entry || !entry.unlocked || !entry.key.startsWith('bosses:')) return undefined
  return getBossRuleDef(entry.key.slice('bosses:'.length))
})
const hoveredUpgradeAccentColor = computed(() => {
  const entry = hoveredEntry.value
  if (!entry || !entry.unlocked) return undefined
  const isUpgrade =
    entry.key.startsWith('materials:')
    || entry.key.startsWith('engravings:')
    || entry.key.startsWith('volatiles:')
    || entry.key.startsWith('volatileVariants:')
  if (!isUpgrade) return undefined
  return tailwindColorToCss(entry.visual.iconColorClass, 'text', '') || undefined
})

function extractDescKeywords(desc: string): string[] {
  const lower = desc.toLowerCase()
  const matched = new Set<string>(SEARCHABLE_KEYWORDS.filter(kw => lower.includes(kw)))
  for (const card of resolveReferencedTooltips([desc])) {
    matched.add(card.title.toLowerCase())
  }
  return Array.from(matched)
}

const allUnifiedEntries = computed<UnifiedSearchEntry[]>(() => {
  const list: UnifiedSearchEntry[] = []

  for (const m of stdMaterials.value) {
    const unlocked = isUnlocked('materials', m.id)
    list.push({
      key: `materials:${m.id}`,
      compCategory: 'materials',
      id: m.id,
      title: m.name,
      category: 'Material',
      description: m.description,
      unlocked,
      visual: m.visual,
      iconKind: 'piece',
      tags: ['piece', 'material', m.id.toLowerCase(), ...extractDescKeywords(m.description)]
    })
  }
  for (const e of stdEngravings.value) {
    const unlocked = isUnlocked('engravings', e.id)
    list.push({
      key: `engravings:${e.id}`,
      compCategory: 'engravings',
      id: e.id,
      title: e.name,
      category: 'Engraving',
      description: e.description,
      unlocked,
      visual: e.visual,
      iconKind: 'piece',
      tags: ['piece', 'engraving', e.id.toLowerCase(), ...extractDescKeywords(e.description)]
    })
  }
  for (const v of VOLATILES) {
    const unlocked = isUnlocked('volatiles', v.id)
    list.push({
      key: `volatiles:${v.id}`,
      compCategory: 'volatiles',
      id: v.id,
      title: v.name,
      category: 'Volatile',
      description: v.description,
      unlocked,
      visual: v.visual,
      iconKind: 'volatile',
      tags: ['piece', 'volatile', v.id.toLowerCase(), ...extractDescKeywords(v.description)]
    })
  }
  for (const v of volatileVariants.value) {
    const unlocked = isUnlocked('volatileVariants', v.id)
    list.push({
      key: `volatileVariants:${v.id}`,
      compCategory: 'volatileVariants',
      id: v.id,
      title: v.name,
      category: v.category,
      description: v.description,
      unlocked,
      visual: v.visual,
      iconKind: 'volatile',
      tags: ['piece', 'volatile', v.slot, v.id.toLowerCase(), ...extractDescKeywords(v.description)]
    })
  }
  for (const t of TILES) {
    const unlocked = isUnlocked('tiles', t.id)
    list.push({
      key: `tiles:${t.id}`,
      compCategory: 'tiles',
      id: t.id,
      title: t.name,
      category: t.category,
      description: t.description,
      unlocked,
      visual: t.visual,
      iconKind: 'tile',
      price: t.cost,
      rarity: t.rarity,
      masteryTier: metaStore.meta.compendium.mastery.tiles[t.id],
      tags: ['tile', t.rarity, t.category.toLowerCase(), ...extractDescKeywords(t.description)]
    })
  }
  for (const b of BEACONS) {
    const unlocked = metaStore.isBeaconUnlocked(b.id) && isUnlocked('beacons', b.id)
    list.push({
      key: `beacons:${b.id}`,
      compCategory: 'beacons',
      id: b.id,
      title: b.name,
      category: formatBeaconCategory(b),
      description: b.description,
      unlocked,
      visual: b.visual,
      iconKind: 'beacon',
      price: b.cost,
      rarity: b.rarity,
      masteryTier: metaStore.meta.compendium.mastery.beacons[b.id],
      tags: ['beacon', b.rarity, b.beaconCategory, formatBeaconCategory(b).toLowerCase(), ...extractDescKeywords(b.description)]
    })
  }
  for (const c of CHARMS) {
    const unlocked = metaStore.isCharmUnlocked(c.id) && isUnlocked('charms', c.id)
    list.push({
      key: `charms:${c.id}`,
      compCategory: 'charms',
      id: c.id,
      title: c.name,
      category: formatCharmCategory(c),
      description: c.description,
      unlocked,
      visual: c.visual,
      iconKind: 'charm',
      price: c.cost,
      rarity: c.rarity,
      masteryTier: metaStore.meta.compendium.mastery.charms[c.id],
      tags: ['charm', c.rarity, c.trigger, c.effect, ...extractDescKeywords(c.description)]
    })
  }
  for (const t of TRICKS) {
    const unlocked = isUnlocked('tricks', t.id)
    list.push({
      key: `tricks:${t.id}`,
      compCategory: 'tricks',
      id: t.id,
      title: t.name,
      category: t.category,
      description: t.description,
      unlocked,
      visual: t.visual,
      iconKind: 'trick',
      price: t.cost,
      rarity: t.rarity,
      tags: ['trick', t.rarity, t.trickGroup, t.category.toLowerCase(), ...extractDescKeywords(t.description)]
    })
  }
  for (const b of BOSS_RULES) {
    const unlocked = isUnlocked('bosses', b.id)
    list.push({
      key: `bosses:${b.id}`,
      compCategory: 'bosses',
      id: b.id,
      title: b.name,
      category: b.bossClass === 'major' ? 'Major Boss' : 'Minor Boss',
      description: b.description,
      unlocked,
      visual: b.visual,
      iconKind: 'circle',
      tags: ['boss', b.bossClass, ...extractDescKeywords(b.description)]
    })
  }
  return list
})

const currentWord = computed(() => {
  const parts = searchQuery.value.trim().split(/\s+/)
  return (parts[parts.length - 1] ?? '').toLowerCase()
})

const keywordRecommendations = computed(() => {
  const w = currentWord.value
  if (!w) return []
  return SEARCHABLE_KEYWORDS
    .filter(kw => kw.includes(w) && !activeTags.value.includes(kw))
    .slice(0, 6)
})

function acceptKeywordRecommendation(kw: string) {
  if (!activeTags.value.includes(kw)) {
    activeTags.value.push(kw)
  }
  const parts = searchQuery.value.trimEnd().split(/\s+/)
  parts.pop()
  searchQuery.value = parts.length > 0 ? `${parts.join(' ')} ` : ''
  nextTick(() => searchInputRef.value?.focus())
}

const BEACON_CATEGORY_CHIP: Record<string, string> = {
  radiant: 'border-np-imayoh/70 bg-np-kuwazome/70 text-np-imayoh',
  vanguard: 'border-np-sora/70 bg-np-noshime/70 text-np-sora',
  kinetic: 'border-np-rokusyoh/70 bg-np-onando/70 text-np-rokusyoh',
  fortune: 'border-np-yamabuki/70 bg-np-kyara/70 text-np-yamabuki',
  voltaic: 'border-np-fuji/70 bg-np-tetsukon/70 text-np-fuji',
  typeless: 'border-np-shironezumi/70 bg-np-sumi/80 text-np-shironezumi'
}

const TONE_CHIP: Record<string, string> = {
  base: 'border-sky-400/70 bg-sky-500/15 text-sky-400',
  mult: 'border-rose-400/70 bg-rose-500/15 text-rose-400',
  currency: 'border-amber-400/70 bg-amber-500/15 text-amber-400',
  charge: 'border-purple-400/70 bg-purple-500/15 text-purple-400',
  action: 'border-np-mizu/70 bg-np-mizu/15 text-np-mizu',
  survival: 'border-np-byakuroku/70 bg-np-byakuroku/15 text-np-byakuroku',
  retrigger: 'border-np-usugaki/70 bg-np-usugaki/15 text-np-usugaki'
}

const KEYWORD_CHIP: Record<string, string> = {
  // Piece & tag types
  volatile: 'border-np-usugaki border-dashed bg-np-kyara/50 text-np-usugaki',
  aegis: 'border-np-mizu/70 bg-np-onando/60 text-np-mizu',
  focal: 'border-np-yamabuki/70 bg-np-kyara/50 text-np-yamabuki',
  wipe: 'border-orange-400/70 bg-orange-950/60 text-orange-300',
  fatigue: 'border-amber-400/70 bg-amber-950/60 text-amber-300',
  overcharge: 'border-fuchsia-400/70 bg-np-tetsukon/70 text-fuchsia-300',
  fragile: 'border-rose-400/70 bg-rose-950/60 text-rose-300',
  anchoring: 'border-slate-400/70 bg-slate-800/80 text-slate-200',
  everlasting: 'border-cyan-400/70 bg-cyan-950/60 text-cyan-300',
  rental: 'border-amber-400/70 bg-amber-950/60 text-amber-300',
  'guiding star': 'border-np-sora/70 bg-np-noshime/60 text-np-sora',
  // Rarities & boss classes
  common: 'border-slate-400/60 bg-slate-800/70 text-slate-200',
  uncommon: 'border-emerald-400/70 bg-emerald-950/60 text-emerald-300',
  rare: 'border-amber-400/70 bg-amber-950/60 text-amber-300',
  cursed: 'border-purple-400/70 bg-purple-950/60 text-purple-300',
  minor: 'border-red-400/60 bg-red-950/50 text-red-300',
  major: 'border-amber-400/70 bg-np-kachi/80 text-amber-300'
}

const MATERIAL_BY_ID = new Map(MATERIALS.map(m => [m.id.toLowerCase(), m]))

function getTagChipClass(tag: string): string {
  const key = tag.toLowerCase()
  if (BEACON_CATEGORY_CHIP[key]) return BEACON_CATEGORY_CHIP[key]!
  if (TONE_CHIP[key]) return TONE_CHIP[key]!
  if (KEYWORD_CHIP[key]) return KEYWORD_CHIP[key]!
  const mat = MATERIAL_BY_ID.get(key)
  if (mat) {
    return `${mat.visual.borderClass} ${mat.visual.bgClass} ${mat.visual.iconColorClass}`
  }
  if (key in CHARM_TRIGGER_META) {
    const meta = CHARM_TRIGGER_META[key as CharmTrigger]
    return `${meta.borderClass} ${meta.bgClass} text-white`
  }
  const kwColor = getKeywordColorClass(tag)
  if (kwColor) return `border-current/60 bg-slate-900/90 ${kwColor}`
  return 'border-white/40 bg-slate-800/80 text-white'
}

function removeTag(tag: string) {
  activeTags.value = activeTags.value.filter(t => t !== tag)
}

function onSearchKeydown(ev: KeyboardEvent) {
  if (ev.key === 'Tab' && keywordRecommendations.value.length > 0) {
    ev.preventDefault()
    acceptKeywordRecommendation(keywordRecommendations.value[0]!)
  } else if (ev.key === 'Backspace' && searchQuery.value === '' && activeTags.value.length > 0) {
    activeTags.value.pop()
  }
}

const filteredSearchEntries = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const tags = activeTags.value

  return allUnifiedEntries.value.filter((entry) => {
    if (!entry.unlocked) return false
    for (const tag of tags) {
      const hasTag = entry.tags.some(t => t.includes(tag)) || entry.title.toLowerCase().includes(tag)
      if (!hasTag) return false
    }
    if (!q) return true
    const nameMatch = entry.title.toLowerCase().includes(q)
    const tagMatch = entry.tags.some(t => t.includes(q))
    const descMatch = searchDescription.value && entry.description.toLowerCase().includes(q)
    return nameMatch || tagMatch || descMatch
  })
})

async function toggleSearchMode() {
  clearHover()
  if (!searchMode.value) {
    if (tabBarRef.value) {
      animate(tabBarRef.value, {
        y: [0, -10],
        opacity: [1, 0],
        duration: 160,
        ease: 'inCubic'
      })
    }
    searchMode.value = true
    await nextTick()
    if (searchBarRef.value) {
      animate(searchBarRef.value, {
        y: [10, 0],
        opacity: [0, 1],
        duration: 200,
        ease: 'outCubic'
      })
    }
    searchInputRef.value?.focus()
  } else {
    if (searchBarRef.value) {
      animate(searchBarRef.value, {
        y: [0, 10],
        opacity: [1, 0],
        duration: 150,
        ease: 'inCubic'
      })
    }
    searchMode.value = false
    searchQuery.value = ''
    activeTags.value = []
    await nextTick()
    if (tabBarRef.value) {
      animate(tabBarRef.value, {
        y: [-10, 0],
        opacity: [0, 1],
        duration: 200,
        ease: 'outCubic'
      })
    }
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="`Compendium · ${metaStore.compendiumCompletionPct}%`" :ui="{ content: 'max-w-5xl select-none' }">
    <template #body>
      <div class="flex items-stretch gap-4 h-[64vh] min-h-0 select-none">
        <!-- Left Details Panel: Stretched to top of Compendium container -->
        <aside class="w-64 shrink-0 h-full flex flex-col gap-2 overflow-y-auto">
          <div
            v-if="hoveredAchievement"
            class="rounded-xl border border-slate-800/80 bg-slate-950/85 p-3 shadow-lg flex flex-col gap-2"
          >
            <div class="flex items-center gap-2.5 min-h-[48px]">
              <CommonAchievementEmblem
                size="md"
                :visual="hoveredAchievement.info.visual"
                :locked="!hoveredAchievement.unlocked"
              />
              <div class="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
                <div class="font-bold text-sm text-slate-50 leading-tight truncate">
                  {{ hoveredAchievement.info.title }}
                </div>
                <div class="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider leading-tight">
                  <span :class="hoveredAchievement.def.category === 'prestige' ? 'text-fuchsia-300' : 'text-sky-400'">
                    {{ hoveredAchievement.info.categoryLabel }}
                  </span>
                  <span class="text-slate-600">·</span>
                  <span :class="hoveredAchievement.unlocked ? 'text-emerald-400' : 'text-slate-400'">
                    {{ hoveredAchievement.unlocked ? 'Unlocked' : 'Locked' }}
                  </span>
                </div>
              </div>
            </div>
            <div class="pt-2 border-t border-slate-800/80 text-xs leading-relaxed text-slate-200 whitespace-pre-line">
              <div>{{ hoveredAchievement.info.description }}</div>
              <div
                v-if="hoveredAchievement.info.unlockedReward"
                class="mt-1.5 text-[11px] font-semibold text-emerald-300"
              >
                Unlocked: {{ hoveredAchievement.info.unlockedReward.name }} ({{ hoveredAchievement.info.unlockedReward.kind }})
              </div>
            </div>
            <div
              v-if="hoveredAchievement.info.progress"
              class="pt-1 flex flex-col gap-1"
            >
              <div class="flex items-center justify-between text-[10px] font-bold tabular-nums text-slate-400">
                <span>Progress</span>
                <span class="text-sky-300">
                  {{ hoveredAchievement.info.progress.current }} / {{ hoveredAchievement.info.progress.target }}
                </span>
              </div>
              <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  class="h-full rounded-full bg-sky-400 transition-all duration-300"
                  :style="{ width: `${Math.min(100, (hoveredAchievement.info.progress.current / Math.max(1, hoveredAchievement.info.progress.target)) * 100)}%` }"
                />
              </div>
            </div>
          </div>
          <div v-else-if="hoveredBossDef" class="flex flex-col gap-2">
            <CombatBossInfoCard :boss-def="hoveredBossDef" variant="docked" />
            <div
              v-for="card in referencedCards"
              :key="card.key"
              class="rounded-xl border border-slate-700/80 bg-slate-950/90 p-2.5 shadow-lg"
            >
              <div
                class="flex items-center gap-1.5 text-[11px] font-extrabold leading-tight"
                :class="card.headerClass"
              >
                <span>{{ card.title }}</span>
                <span class="rounded bg-slate-800/90 px-1 py-0 text-[9px] font-bold uppercase tracking-wider text-slate-300">
                  {{ card.tag }}
                </span>
              </div>
              <div class="mt-0.5 text-[11px] leading-snug">
                <CommonSemanticText :text="card.description" :highlight-keywords="false" />
              </div>
            </div>
          </div>
          <CommonUpgradeDetailCard
            v-else-if="hoveredEntry"
            :title="hoveredEntry.title"
            :category="stripCharmPrefix(hoveredEntry.category)"
            :description="hoveredEntry.description"
            :rarity="hoveredEntry.unlocked ? hoveredEntry.rarity : undefined"
            :price="hoveredEntry.unlocked && hoveredEntry.price !== undefined && hoveredEntry.iconKind !== 'tile' ? hoveredEntry.price : undefined"
            :icon-visual="hoveredEntry.visual"
            :icon-kind="hoveredEntry.iconKind"
            :card-kind="hoveredEntry.unlocked ? hoveredEntry.iconKind : undefined"
            :accent-border-color="hoveredUpgradeAccentColor"
            :mastery-tier="hoveredEntry.masteryTier"
            :chance-context="null"
            :referenced-cards="referencedCards"
          />
          <div v-else class="rounded-xl border border-slate-800/80 bg-slate-950/85 p-3 shadow-lg flex flex-col items-start justify-start text-left gap-2">
            <div class="text-[11px] font-black uppercase tracking-wider text-sky-400">
              {{ searchMode ? 'Search All Entries' : activeTabMeta.label }}
            </div>
            <p class="text-xs leading-relaxed text-slate-300">
              {{ searchMode ? 'Filter across all Pieces, Tiles, Beacons, Charms, Tricks, and Bosses by name, tag, or keyword.' : activeTabMeta.summary }}
            </p>
            <span class="mt-2 text-[10px] text-slate-500">
              Hover an entry to inspect details.
            </span>
          </div>
        </aside>

        <!-- Right Column: Tab / Search Bar Row + Icon Display Grid -->
        <div class="flex-1 min-w-0 flex flex-col gap-3 h-full min-h-0">
          <!-- Top Right Row: Tabs (or Search Bar) + Search Toggle Switch -->
          <div class="shrink-0 flex items-start justify-between gap-2 min-h-[34px]">
            <div v-if="!searchMode" ref="tabBarRef" class="flex items-center gap-1.5 flex-wrap">
              <UButton
                v-for="tab in tabs"
                :key="tab.id"
                size="xs"
                class="cursor-pointer"
                :color="activeTab === tab.id ? 'primary' : 'neutral'"
                :variant="activeTab === tab.id ? 'solid' : 'soft'"
                @click="switchTab(tab.id)"
              >
                {{ tab.label }}
              </UButton>
            </div>

            <div v-else ref="searchBarRef" class="flex-1 flex flex-col gap-1.5 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <div class="flex-1 min-w-[200px] flex items-center flex-wrap gap-1 rounded-lg border border-slate-700 bg-slate-900/90 px-2 py-1 focus-within:border-sky-400">
                  <UIcon name="i-material-symbols-search" class="text-sm text-slate-400 shrink-0" />
                  <span
                    v-for="tag in activeTags"
                    :key="tag"
                    class="inline-flex items-center gap-1 rounded border px-1.5 py-0 text-[10px] font-bold"
                    :class="getTagChipClass(tag)"
                  >
                    <span>{{ tag }}</span>
                    <button type="button" class="hover:text-white cursor-pointer" @click="removeTag(tag)">×</button>
                  </span>
                  <input
                    ref="searchInputRef"
                    v-model="searchQuery"
                    type="text"
                    placeholder="Search name or keyword (Tab to tag)..."
                    class="flex-1 min-w-[120px] bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none select-text"
                    @keydown="onSearchKeydown"
                  >
                </div>

                <label class="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 cursor-pointer select-none shrink-0">
                  <input v-model="searchDescription" type="checkbox" class="rounded border-slate-600 bg-slate-900 text-sky-400">
                  <span>Search description</span>
                </label>
              </div>

              <!-- Keyword Recommendations -->
              <div v-if="keywordRecommendations.length > 0" class="flex items-center gap-1 flex-wrap">
                <span class="text-[10px] text-slate-500 mr-0.5">Tab:</span>
                <button
                  v-for="(kw, idx) in keywordRecommendations"
                  :key="kw"
                  type="button"
                  class="rounded border px-1.5 py-0 text-[10px] font-semibold cursor-pointer transition-colors"
                  :class="[getTagChipClass(kw), idx === 0 ? 'ring-1 ring-white/50' : 'opacity-80 hover:opacity-100']"
                  @click="acceptKeywordRecommendation(kw)"
                >
                  {{ kw }}
                </button>
              </div>
            </div>

            <UButton
              size="xs"
              class="shrink-0 cursor-pointer"
              :color="searchMode ? 'primary' : 'neutral'"
              :variant="searchMode ? 'solid' : 'soft'"
              :icon="searchMode ? 'i-material-symbols-close' : 'i-material-symbols-search'"
              @click="toggleSearchMode"
            >
              Search
            </UButton>
          </div>

          <!-- Scrollable Icon Display Grid -->
          <div class="flex-1 min-h-0 overflow-y-auto pl-1.5 pr-1.5 py-1 space-y-4">
            <!-- UNIFIED SEARCH RESULTS -->
            <template v-if="searchMode">
              <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Results ({{ filteredSearchEntries.length }})
              </div>
              <div v-if="filteredSearchEntries.length > 0" class="flex flex-wrap gap-2">
                <div
                  v-for="entry in filteredSearchEntries"
                  :key="entry.key"
                  :class="itemSlotClass"
                  @pointerenter="hoverEntry(entry.key, entry.title, entry.category, entry.description, entry.unlocked, entry.visual, entry.iconKind, entry.masteryTier, entry.price, entry.rarity)"
                >
                  <CommonAppIcon
                    :kind="entry.iconKind"
                    piece-shape="circle"
                    size="sm"
                    hover-scale
                    :visual="entry.unlocked ? entry.visual : lockedVisual"
                    :name="entry.unlocked ? entry.title : 'Undiscovered'"
                    :description="entry.unlocked ? entry.description : 'Obtain, use, or encounter to unlock.'"
                    :mastery-tier="entry.masteryTier"
                    suppress-floating-tooltip
                  />
                </div>
              </div>
              <div v-else class="text-xs text-slate-500 italic py-4">
                No matching entries found.
              </div>
            </template>

            <!-- PIECES -->
            <template v-else-if="activeTab === 'pieces'">
              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Materials ({{ stdMaterials.filter(m => isUnlocked('materials', m.id)).length }} / {{ stdMaterials.length }})
                </h3>
                <div class="flex flex-wrap gap-2">
                  <div
                    v-for="m in stdMaterials"
                    :key="m.id"
                    :class="itemSlotClass"
                    @pointerenter="hoverEntry(`materials:${m.id}`, m.name, 'Material', m.description, isUnlocked('materials', m.id), m.visual, 'piece')"
                  >
                    <CommonAppIcon
                      kind="piece"
                      piece-shape="circle"
                      size="sm"
                      hover-scale
                      :visual="isUnlocked('materials', m.id) ? m.visual : lockedVisual"
                      :name="isUnlocked('materials', m.id) ? m.name : 'Undiscovered'"
                      :description="isUnlocked('materials', m.id) ? m.description : 'Obtain or use to unlock.'"
                      suppress-floating-tooltip
                    />
                  </div>
                </div>
              </section>

              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Engravings ({{ stdEngravings.filter(e => isUnlocked('engravings', e.id)).length }} / {{ stdEngravings.length }})
                </h3>
                <div class="flex flex-wrap gap-2">
                  <div
                    v-for="e in stdEngravings"
                    :key="e.id"
                    :class="itemSlotClass"
                    @pointerenter="hoverEntry(`engravings:${e.id}`, e.name, 'Engraving', e.description, isUnlocked('engravings', e.id), e.visual, 'piece')"
                  >
                    <CommonAppIcon
                      kind="piece"
                      piece-shape="circle"
                      size="sm"
                      hover-scale
                      :visual="isUnlocked('engravings', e.id) ? e.visual : lockedVisual"
                      :name="isUnlocked('engravings', e.id) ? e.name : 'Undiscovered'"
                      :description="isUnlocked('engravings', e.id) ? e.description : 'Obtain or use to unlock.'"
                      suppress-floating-tooltip
                    />
                  </div>
                </div>
              </section>

              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Volatiles ({{ VOLATILES.filter(v => isUnlocked('volatiles', v.id)).length }} / {{ VOLATILES.length }})
                </h3>
                <div class="flex flex-wrap gap-2">
                  <div
                    v-for="v in VOLATILES"
                    :key="v.id"
                    :class="itemSlotClass"
                    @pointerenter="hoverEntry(`volatiles:${v.id}`, v.name, 'Volatile', v.description, isUnlocked('volatiles', v.id), v.visual, 'volatile')"
                  >
                    <CommonAppIcon
                      kind="volatile"
                      piece-shape="circle"
                      size="sm"
                      hover-scale
                      :visual="isUnlocked('volatiles', v.id) ? v.visual : lockedVisual"
                      :name="isUnlocked('volatiles', v.id) ? v.name : 'Undiscovered'"
                      :description="isUnlocked('volatiles', v.id) ? v.description : 'Obtain or use to unlock.'"
                      suppress-floating-tooltip
                    />
                  </div>
                </div>
              </section>

              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Volatile Variants ({{ volatileVariants.filter(v => isUnlocked('volatileVariants', v.id)).length }} / {{ volatileVariants.length }})
                </h3>
                <div class="flex flex-wrap gap-2">
                  <div
                    v-for="v in volatileVariants"
                    :key="v.id"
                    :class="itemSlotClass"
                    @pointerenter="hoverEntry(`volatileVariants:${v.id}`, v.name, v.category, v.description, isUnlocked('volatileVariants', v.id), v.visual, 'volatile')"
                  >
                    <CommonAppIcon
                      kind="volatile"
                      piece-shape="circle"
                      size="sm"
                      hover-scale
                      :visual="isUnlocked('volatileVariants', v.id) ? v.visual : lockedVisual"
                      :name="isUnlocked('volatileVariants', v.id) ? v.name : 'Undiscovered'"
                      :description="isUnlocked('volatileVariants', v.id) ? v.description : 'Obtain or use to unlock.'"
                      suppress-floating-tooltip
                    />
                  </div>
                </div>
              </section>
            </template>

            <!-- TILES -->
            <section v-else-if="activeTab === 'tiles'">
              <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Tiles ({{ TILES.filter(t => isUnlocked('tiles', t.id)).length }} / {{ TILES.length }})
              </h3>
              <div class="flex flex-wrap gap-2">
                <div
                  v-for="t in sortedTiles"
                  :key="t.id"
                  :class="itemSlotClass"
                  @pointerenter="hoverEntry(`tiles:${t.id}`, t.name, t.category, t.description, isUnlocked('tiles', t.id), t.visual, 'tile', metaStore.meta.compendium.mastery.tiles[t.id], t.cost, t.rarity)"
                >
                  <CommonAppIcon
                    kind="tile"
                    size="sm"
                    hover-scale
                    :visual="isUnlocked('tiles', t.id) ? t.visual : lockedVisual"
                    :name="isUnlocked('tiles', t.id) ? t.name : 'Undiscovered'"
                    :description="isUnlocked('tiles', t.id) ? t.description : 'Obtain or use to unlock.'"
                    :mastery-tier="metaStore.meta.compendium.mastery.tiles[t.id]"
                    suppress-floating-tooltip
                  />
                </div>
              </div>
            </section>

            <!-- BEACONS -->
            <section v-else-if="activeTab === 'beacons'">
              <div class="flex items-center justify-between gap-2 mb-2">
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Beacons ({{ BEACONS.filter(b => isUnlocked('beacons', b.id)).length }} / {{ BEACONS.length }})
                </h3>
                <div class="flex items-center gap-1">
                  <UButton
                    size="xs"
                    :color="beaconSortMode === 'category' ? 'primary' : 'neutral'"
                    :variant="beaconSortMode === 'category' ? 'solid' : 'soft'"
                    class="cursor-pointer"
                    @click="toggleBeaconSort('category')"
                  >
                    Category
                  </UButton>
                  <UButton
                    size="xs"
                    :color="beaconSortMode === 'rarity' ? 'primary' : 'neutral'"
                    :variant="beaconSortMode === 'rarity' ? 'solid' : 'soft'"
                    class="cursor-pointer"
                    @click="toggleBeaconSort('rarity')"
                  >
                    Rarity
                  </UButton>
                  <UButton
                    size="xs"
                    :color="beaconSortMode === 'price' ? 'primary' : 'neutral'"
                    :variant="beaconSortMode === 'price' ? 'solid' : 'soft'"
                    class="cursor-pointer"
                    @click="toggleBeaconSort('price')"
                  >
                    Price
                  </UButton>
                </div>
              </div>
              <div class="space-y-3">
                <div v-for="section in beaconSections" :key="section.key">
                  <h4 v-if="section.label" class="text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800/80 pb-1 mb-2">
                    {{ section.label }} ({{ section.key === '???' ? section.items.length : `${section.items.filter(b => isUnlocked('beacons', b.id)).length} / ${section.items.length}` }})
                  </h4>
                  <div class="flex flex-wrap gap-2">
                    <div
                      v-for="b in section.items"
                      :key="b.id"
                      :class="itemSlotClass"
                      @pointerenter="!metaStore.isBeaconUnlocked(b.id)
                        ? hoverLockedItem(`beacons:${b.id}`, 'beacon', b.id)
                        : hoverEntry(`beacons:${b.id}`, b.name, formatBeaconCategory(b), b.description, isUnlocked('beacons', b.id), b.visual, 'beacon', metaStore.meta.compendium.mastery.beacons[b.id], b.cost, b.rarity)"
                    >
                      <CommonAppIcon
                        kind="beacon"
                        size="sm"
                        hover-scale
                        :visual="!metaStore.isBeaconUnlocked(b.id) ? lockedAchievementVisual : (isUnlocked('beacons', b.id) ? b.visual : lockedVisual)"
                        :name="!metaStore.isBeaconUnlocked(b.id) ? 'Locked' : (isUnlocked('beacons', b.id) ? b.name : 'Undiscovered')"
                        :description="!metaStore.isBeaconUnlocked(b.id) ? 'Complete the required Achievement to unlock.' : (isUnlocked('beacons', b.id) ? b.description : 'Obtain or use to unlock.')"
                        :mastery-tier="metaStore.isBeaconUnlocked(b.id) ? metaStore.meta.compendium.mastery.beacons[b.id] : undefined"
                        suppress-floating-tooltip
                      />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- CHARMS -->
            <section v-else-if="activeTab === 'charms'">
              <div class="flex items-center justify-between gap-2 mb-2">
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Charms ({{ CHARMS.filter(c => isUnlocked('charms', c.id)).length }} / {{ CHARMS.length }})
                </h3>
                <div class="flex items-center gap-1">
                  <UButton
                    size="xs"
                    :color="charmSortMode === 'trigger' ? 'primary' : 'neutral'"
                    :variant="charmSortMode === 'trigger' ? 'solid' : 'soft'"
                    class="cursor-pointer"
                    @click="toggleCharmSort('trigger')"
                  >
                    Trigger
                  </UButton>
                  <UButton
                    size="xs"
                    :color="charmSortMode === 'effect' ? 'primary' : 'neutral'"
                    :variant="charmSortMode === 'effect' ? 'solid' : 'soft'"
                    class="cursor-pointer"
                    @click="toggleCharmSort('effect')"
                  >
                    Effect
                  </UButton>
                  <UButton
                    size="xs"
                    :color="charmSortMode === 'rarity' ? 'primary' : 'neutral'"
                    :variant="charmSortMode === 'rarity' ? 'solid' : 'soft'"
                    class="cursor-pointer"
                    @click="toggleCharmSort('rarity')"
                  >
                    Rarity
                  </UButton>
                  <UButton
                    size="xs"
                    :color="charmSortMode === 'cost' ? 'primary' : 'neutral'"
                    :variant="charmSortMode === 'cost' ? 'solid' : 'soft'"
                    class="cursor-pointer"
                    @click="toggleCharmSort('cost')"
                  >
                    Cost
                  </UButton>
                </div>
              </div>
              <div class="space-y-3">
                <div v-for="section in charmSections" :key="section.key">
                  <h4 v-if="section.label" class="text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800/80 pb-1 mb-2">
                    {{ section.label }} ({{ section.key === '???' ? section.items.length : `${section.items.filter(c => isUnlocked('charms', c.id)).length} / ${section.items.length}` }})
                  </h4>
                  <div class="flex flex-wrap gap-2">
                    <div
                      v-for="c in section.items"
                      :key="c.id"
                      :class="itemSlotClass"
                      @pointerenter="!metaStore.isCharmUnlocked(c.id)
                        ? hoverLockedItem(`charms:${c.id}`, 'charm', c.id, c.rarity === 'mythic')
                        : hoverEntry(`charms:${c.id}`, c.name, formatCharmCategory(c), c.description, isUnlocked('charms', c.id), c.visual, 'charm', metaStore.meta.compendium.mastery.charms[c.id], c.cost, c.rarity)"
                    >
                      <CommonAppIcon
                        kind="charm"
                        size="sm"
                        hover-scale
                        :visual="!metaStore.isCharmUnlocked(c.id) ? lockedAchievementVisual : (isUnlocked('charms', c.id) ? c.visual : lockedVisual)"
                        :name="!metaStore.isCharmUnlocked(c.id) ? 'Locked' : (isUnlocked('charms', c.id) ? c.name : 'Undiscovered')"
                        :description="!metaStore.isCharmUnlocked(c.id) ? 'Complete the required Achievement to unlock.' : (isUnlocked('charms', c.id) ? c.description : 'Obtain or use to unlock.')"
                        :mastery-tier="metaStore.isCharmUnlocked(c.id) ? metaStore.meta.compendium.mastery.charms[c.id] : undefined"
                        suppress-floating-tooltip
                      />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- TRICKS -->
            <section v-else-if="activeTab === 'tricks'">
              <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Tricks ({{ TRICKS.filter(t => isUnlocked('tricks', t.id)).length }} / {{ TRICKS.length }})
              </h3>
              <div class="flex flex-wrap gap-2">
                <div
                  v-for="t in TRICKS"
                  :key="t.id"
                  :class="itemSlotClass"
                  @pointerenter="hoverEntry(`tricks:${t.id}`, t.name, t.category, t.description, isUnlocked('tricks', t.id), t.visual, 'trick', undefined, t.cost, t.rarity)"
                >
                  <CommonAppIcon
                    kind="trick"
                    size="sm"
                    hover-scale
                    :visual="isUnlocked('tricks', t.id) ? t.visual : lockedVisual"
                    :name="isUnlocked('tricks', t.id) ? t.name : 'Undiscovered'"
                    :description="isUnlocked('tricks', t.id) ? t.description : 'Obtain or use to unlock.'"
                    suppress-floating-tooltip
                  />
                </div>
              </div>
            </section>

            <!-- BOSSES -->
            <template v-else-if="activeTab === 'bosses'">
              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Minor Bosses ({{ minorBosses.filter(b => isUnlocked('bosses', b.id)).length }} / {{ minorBosses.length }})
                </h3>
                <div class="flex flex-wrap gap-2">
                  <div
                    v-for="b in minorBosses"
                    :key="b.id"
                    :class="itemSlotClass"
                    @pointerenter="hoverEntry(`bosses:${b.id}`, b.name, 'Minor Boss', b.description, isUnlocked('bosses', b.id), b.visual, 'circle')"
                  >
                    <CommonAppIcon
                      kind="circle"
                      size="sm"
                      hover-scale
                      :visual="isUnlocked('bosses', b.id) ? b.visual : lockedVisual"
                      :name="isUnlocked('bosses', b.id) ? b.name : 'Undiscovered'"
                      :description="isUnlocked('bosses', b.id) ? b.description : 'Encounter to unlock.'"
                      suppress-floating-tooltip
                    />
                  </div>
                </div>
              </section>

              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-amber-400/90 mb-2">
                  Major Bosses ({{ majorBosses.filter(b => isUnlocked('bosses', b.id)).length }} / {{ majorBosses.length }})
                </h3>
                <div class="flex flex-wrap gap-2">
                  <div
                    v-for="b in majorBosses"
                    :key="b.id"
                    :class="itemSlotClass"
                    @pointerenter="hoverEntry(`bosses:${b.id}`, b.name, 'Major Boss (R12/R24+)', b.description, isUnlocked('bosses', b.id), b.visual, 'circle')"
                  >
                    <CommonAppIcon
                      kind="circle"
                      size="sm"
                      hover-scale
                      :visual="isUnlocked('bosses', b.id) ? b.visual : lockedVisual"
                      :name="isUnlocked('bosses', b.id) ? b.name : 'Undiscovered'"
                      :description="isUnlocked('bosses', b.id) ? b.description : 'Encounter to unlock.'"
                      suppress-floating-tooltip
                    />
                  </div>
                </div>
              </section>
            </template>

            <!-- ACHIEVEMENTS -->
            <template v-else-if="activeTab === 'achievements'">
              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Unlocks ({{ unlockAchievements.filter(a => isAchievementEarned(a)).length }} / {{ unlockAchievements.length }})
                </h3>
                <div class="flex flex-wrap gap-2">
                  <div
                    v-for="ach in unlockAchievements"
                    :key="ach.id"
                    :class="itemSlotClass"
                    @pointerenter="hoverAchievement(ach)"
                  >
                    <CommonAchievementEmblem
                      size="sm"
                      hover-scale
                      :locked="!isAchievementEarned(ach)"
                      :visual="getAchievementDisplay(ach, isAchievementEarned(ach), getAchievementStatValue(ach)).visual"
                    />
                  </div>
                </div>
              </section>

              <section>
                <div class="flex items-center justify-between gap-2 mb-2">
                  <h3 class="text-[11px] font-bold uppercase tracking-wider text-fuchsia-300/90">
                    Prestige ({{ prestigeAchievements.filter(a => isAchievementEarned(a)).length }} / {{ prestigeAchievements.length }})
                  </h3>
                  <span
                    class="rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums"
                    :class="metaStore.areMythicsUnlocked
                      ? 'border-fuchsia-400/70 bg-fuchsia-950/70 text-fuchsia-200'
                      : 'border-slate-700 bg-slate-900/90 text-slate-400'"
                  >
                    {{ metaStore.areMythicsUnlocked
                      ? 'Mythic Charms Unlocked'
                      : `Mythic Charms: ${metaStore.prestigeUnlockedCount} / ${MYTHIC_PRESTIGE_REQUIREMENT} Prestige` }}
                  </span>
                </div>
                <div class="flex flex-wrap gap-2">
                  <div
                    v-for="ach in prestigeAchievements"
                    :key="ach.id"
                    :class="itemSlotClass"
                    @pointerenter="hoverAchievement(ach)"
                  >
                    <CommonAchievementEmblem
                      size="sm"
                      hover-scale
                      :locked="!isAchievementEarned(ach)"
                      :visual="getAchievementDisplay(ach, isAchievementEarned(ach), getAchievementStatValue(ach)).visual"
                    />
                  </div>
                </div>
              </section>
            </template>
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>
