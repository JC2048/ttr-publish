<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AppIconKind } from '~/components/common/AppIcon.vue'
import { BEACONS } from '~/data/beacons'
import { BOSS_RULES } from '~/data/bosses'
import { CHARMS } from '~/data/charms'
import { ENGRAVINGS } from '~/data/engravings'
import { MATERIALS } from '~/data/materials'
import { TILES } from '~/data/tiles'
import { TRICKS } from '~/data/tricks'
import { VOLATILES } from '~/data/volatiles'
import { resolveReferencedTooltips, type KeywordTooltipCard } from '~/composables/useTooltipKeywords'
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

type TabId = 'pieces' | 'board' | 'charms' | 'tricks' | 'bosses'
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
  masteryTier?: number
}

const open = defineModel<boolean>('open', { default: false })
const metaStore = useMetaStore()

const activeTab = ref<TabId>('pieces')
const hoveredEntry = ref<CompendiumInspectedEntry | null>(null)
const beaconSortMode = ref<BeaconSortMode | null>(null)
const charmSortMode = ref<CharmSortMode | null>(null)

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
  cursed: 3
}

const RARITY_LABEL: Record<string, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  cursed: 'Cursed'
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
  const byCategory = () => a.category.localeCompare(b.category)
  const byRarity = () => (RARITY_ORDER[a.rarity] ?? 9) - (RARITY_ORDER[b.rarity] ?? 9)
  const byPrice = () => a.cost - b.cost
  const byName = () => a.name.localeCompare(b.name)

  if (mode === 'category') return byCategory() || byRarity() || byName()
  if (mode === 'rarity') return byRarity() || byCategory() || byName()
  return byPrice() || byCategory() || byName()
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

const beaconSections = computed<CompendiumSection<(typeof BEACONS)[number]>[]>(() => {
  const mode = beaconSortMode.value
  if (mode === null) return [{ key: '__all__', label: '', items: [...BEACONS] }]
  const sorted = [...BEACONS].sort((a, b) => compareBeacons(a, b, mode))
  const sections: CompendiumSection<(typeof BEACONS)[number]>[] = []
  const map = new Map<string, CompendiumSection<(typeof BEACONS)[number]>>()
  for (const item of sorted) {
    const key = mode === 'category' ? item.category : mode === 'rarity' ? item.rarity : String(item.cost)
    const label = mode === 'category' ? item.category : mode === 'rarity' ? (RARITY_LABEL[item.rarity] ?? item.rarity) : `$${item.cost}`
    let sec = map.get(key)
    if (!sec) {
      sec = { key, label, items: [] }
      map.set(key, sec)
      sections.push(sec)
    }
    sec.items.push(item)
  }
  return sections
})

const charmSections = computed<CompendiumSection<(typeof CHARMS)[number]>[]>(() => {
  const mode = charmSortMode.value
  if (mode === null) return [{ key: '__all__', label: '', items: [...CHARMS] }]
  const sorted = [...CHARMS].sort((a, b) => compareCharms(a, b, mode))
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
  return sections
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
    id: 'board',
    label: 'Tiles & Beacons',
    summary: 'Tiles permanently upgrade individual board cells. Beacons mount on the 8 perimeter lines; matching-type intersections create Focal Tiles.'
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
  }
]

const activeTabMeta = computed(() => tabs.find(t => t.id === activeTab.value) ?? tabs[0]!)

const lockedVisual: VisualToken = {
  icon: 'i-material-symbols-question-mark',
  bgClass: 'bg-slate-900',
  borderClass: 'border-slate-700',
  iconColorClass: 'text-slate-600'
}

function isUnlocked(cat: CompendiumCategory, id: string): boolean {
  return metaStore.meta.compendium.unlocked[cat].includes(id)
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
  price?: number
) {
  if (!unlocked) {
    hoveredEntry.value = {
      key,
      title: 'Undiscovered',
      category,
      description: 'Obtain, use, or encounter this entry during a run to unlock it.',
      unlocked: false,
      visual: lockedVisual,
      iconKind
    }
    return
  }
  hoveredEntry.value = { key, title, category, description, unlocked: true, visual, iconKind, price, masteryTier }
}

function clearHover() {
  hoveredEntry.value = null
}

function switchTab(tabId: TabId) {
  activeTab.value = tabId
  hoveredEntry.value = null
}

const stdMaterials = computed(() => MATERIALS.filter(m => !('volatileOnly' in m && m.volatileOnly)))
const stdEngravings = computed(() => ENGRAVINGS.filter(e => !('volatileOnly' in e && e.volatileOnly)))
const volatileVariants = computed(() => [
  ...MATERIALS.filter(m => 'volatileOnly' in m && m.volatileOnly),
  ...ENGRAVINGS.filter(e => 'volatileOnly' in e && e.volatileOnly)
])
const minorBosses = computed(() => BOSS_RULES.filter(b => b.bossClass === 'minor'))
const majorBosses = computed(() => BOSS_RULES.filter(b => b.bossClass === 'major'))
</script>

<template>
  <UModal v-model:open="open" title="Compendium" :ui="{ content: 'max-w-5xl' }">
    <template #body>
      <div class="flex flex-col gap-3">
        <!-- Tabs -->
        <div class="flex items-center gap-1.5 flex-wrap">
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

        <div class="flex items-stretch gap-4 h-[60vh] min-h-0">
          <!-- Full-Height Reserved Left Description Space -->
          <aside class="w-64 shrink-0 h-full flex flex-col gap-2 overflow-y-auto rounded-xl border border-slate-800/80 bg-slate-950/85 p-3 shadow-lg">
            <template v-if="hoveredEntry">
              <div class="flex items-center gap-2.5">
                <CommonAppIcon
                  :kind="hoveredEntry.iconKind"
                  size="sm"
                  :visual="hoveredEntry.visual"
                  :name="hoveredEntry.title"
                  :description="hoveredEntry.description"
                  :mastery-tier="hoveredEntry.masteryTier"
                  suppress-floating-tooltip
                />
                <div class="min-w-0">
                  <div class="font-bold text-sm text-slate-50 leading-tight truncate">
                    {{ hoveredEntry.title }}
                  </div>
                  <div class="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>{{ hoveredEntry.category }}</span>
                    <span v-if="hoveredEntry.unlocked && hoveredEntry.price !== undefined" class="text-amber-400 font-black tabular-nums">
                      ${{ hoveredEntry.price }}
                    </span>
                  </div>
                </div>
              </div>

              <div class="mt-2 pt-2.5 border-t border-slate-800/80 text-xs leading-relaxed">
                <CommonSemanticText :text="hoveredEntry.description" />
              </div>

              <div v-if="referencedCards.length" class="mt-2 space-y-2">
                <div
                  v-for="card in referencedCards"
                  :key="card.title"
                  class="rounded-lg border border-slate-800/90 bg-slate-900/75 p-2.5"
                >
                  <div class="flex items-center gap-1.5">
                    <span class="font-bold text-[11px]" :class="card.headerClass">{{ card.title }}</span>
                    <span v-if="card.tag" class="rounded bg-slate-800 px-1 py-0 text-[9px] font-semibold uppercase text-slate-400">
                      {{ card.tag }}
                    </span>
                  </div>
                  <div class="mt-1 text-[11px] leading-snug text-slate-300">
                    <CommonSemanticText :text="card.description" />
                  </div>
                </div>
              </div>
            </template>
            <div v-else class="flex flex-col items-start justify-start text-left gap-2">
              <div class="text-[11px] font-black uppercase tracking-wider text-sky-400">
                {{ activeTabMeta.label }}
              </div>
              <p class="text-xs leading-relaxed text-slate-300">
                {{ activeTabMeta.summary }}
              </p>
              <span class="mt-2 text-[10px] text-slate-500">
                Hover an entry to inspect details.
              </span>
            </div>
          </aside>

          <!-- Main Grid -->
          <div class="flex-1 h-full overflow-y-auto pl-1.5 pr-1.5 py-1 space-y-4">
            <!-- PIECES -->
            <template v-if="activeTab === 'pieces'">
              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Materials ({{ stdMaterials.filter(m => isUnlocked('materials', m.id)).length }} / {{ stdMaterials.length }})
                </h3>
                <div class="flex flex-wrap gap-2">
                  <div
                    v-for="m in stdMaterials"
                    :key="m.id"
                    class="rounded-lg p-0.5 cursor-pointer"
                    @pointerenter="hoverEntry(`materials:${m.id}`, m.name, 'Material', m.description, isUnlocked('materials', m.id), m.visual, 'piece')"
                    @pointerleave="clearHover"
                  >
                    <CommonAppIcon
                      kind="piece"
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
                    class="rounded-lg p-0.5 cursor-pointer"
                    @pointerenter="hoverEntry(`engravings:${e.id}`, e.name, 'Engraving', e.description, isUnlocked('engravings', e.id), e.visual, 'piece')"
                    @pointerleave="clearHover"
                  >
                    <CommonAppIcon
                      kind="piece"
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
                    class="rounded-lg p-0.5 cursor-pointer"
                    @pointerenter="hoverEntry(`volatiles:${v.id}`, v.name, 'Volatile', v.description, isUnlocked('volatiles', v.id), v.visual, 'volatile')"
                    @pointerleave="clearHover"
                  >
                    <CommonAppIcon
                      kind="volatile"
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
                    class="rounded-lg p-0.5 cursor-pointer"
                    @pointerenter="hoverEntry(`volatileVariants:${v.id}`, v.name, v.category, v.description, isUnlocked('volatileVariants', v.id), v.visual, 'volatile')"
                    @pointerleave="clearHover"
                  >
                    <CommonAppIcon
                      kind="volatile"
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

            <!-- TILES & BEACONS -->
            <template v-else-if="activeTab === 'board'">
              <section>
                <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Tiles ({{ TILES.filter(t => isUnlocked('tiles', t.id)).length }} / {{ TILES.length }})
                </h3>
                <div class="flex flex-wrap gap-2">
                  <div
                    v-for="t in TILES"
                    :key="t.id"
                    class="rounded-lg p-0.5 cursor-pointer"
                    @pointerenter="hoverEntry(`tiles:${t.id}`, t.name, t.category, t.description, isUnlocked('tiles', t.id), t.visual, 'tile', metaStore.meta.compendium.mastery.tiles[t.id], t.cost)"
                    @pointerleave="clearHover"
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

              <section>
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
                      {{ section.label }}
                    </h4>
                    <div class="flex flex-wrap gap-2">
                      <div
                        v-for="b in section.items"
                        :key="b.id"
                        class="rounded-lg p-0.5 cursor-pointer"
                        @pointerenter="hoverEntry(`beacons:${b.id}`, b.name, b.category, b.description, isUnlocked('beacons', b.id), b.visual, 'beacon', metaStore.meta.compendium.mastery.beacons[b.id], b.cost)"
                        @pointerleave="clearHover"
                      >
                        <CommonAppIcon
                          kind="beacon"
                          size="sm"
                          hover-scale
                          :visual="isUnlocked('beacons', b.id) ? b.visual : lockedVisual"
                          :name="isUnlocked('beacons', b.id) ? b.name : 'Undiscovered'"
                          :description="isUnlocked('beacons', b.id) ? b.description : 'Obtain or use to unlock.'"
                          :mastery-tier="metaStore.meta.compendium.mastery.beacons[b.id]"
                          suppress-floating-tooltip
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            </template>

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
                    {{ section.label }}
                  </h4>
                  <div class="flex flex-wrap gap-2">
                    <div
                      v-for="c in section.items"
                      :key="c.id"
                      class="rounded-lg p-0.5 cursor-pointer"
                      @pointerenter="hoverEntry(`charms:${c.id}`, c.name, formatCharmCategory(c), c.description, isUnlocked('charms', c.id), c.visual, 'charm', metaStore.meta.compendium.mastery.charms[c.id], c.cost)"
                      @pointerleave="clearHover"
                    >
                      <CommonAppIcon
                        kind="charm"
                        size="sm"
                        hover-scale
                        :visual="isUnlocked('charms', c.id) ? c.visual : lockedVisual"
                        :name="isUnlocked('charms', c.id) ? c.name : 'Undiscovered'"
                        :description="isUnlocked('charms', c.id) ? c.description : 'Obtain or use to unlock.'"
                        :mastery-tier="metaStore.meta.compendium.mastery.charms[c.id]"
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
                  class="rounded-lg p-0.5 cursor-pointer"
                  @pointerenter="hoverEntry(`tricks:${t.id}`, t.name, t.category, t.description, isUnlocked('tricks', t.id), t.visual, 'trick', undefined, t.cost)"
                  @pointerleave="clearHover"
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
                    class="rounded-lg p-0.5 cursor-pointer"
                    @pointerenter="hoverEntry(`bosses:${b.id}`, b.name, 'Minor Boss', b.description, isUnlocked('bosses', b.id), b.visual, 'circle')"
                    @pointerleave="clearHover"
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
                    class="rounded-lg p-0.5 cursor-pointer"
                    @pointerenter="hoverEntry(`bosses:${b.id}`, b.name, 'Major Boss (R12/R24+)', b.description, isUnlocked('bosses', b.id), b.visual, 'circle')"
                    @pointerleave="clearHover"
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
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>
