<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AppIconKind } from '~/components/common/AppIcon.vue'
import { BEACONS } from '~/data/beacons'
import { CHARMS } from '~/data/charms'
import { TRICKS } from '~/data/tricks'
import { formatBeaconCategory, RARITY_LABEL } from '~/composables/useItemDisplay'
import {
  formatCharmCategory,
  LINE_ORDER,
  type BeaconTag,
  type CharmTag,
  type LineId,
  type VisualToken
} from '~/engine/types'
import { useRunStore } from '~/stores/useRunStore'

type ItemCategory = 'charms' | 'beacons' | 'tricks'

interface InspectedItem {
  id: string
  title: string
  category: string
  description: string
  visual: VisualToken
  iconKind: AppIconKind
  price?: number
  rarity?: string
}

const emit = defineEmits<{
  feedback: [payload: { ok: boolean; message: string }]
}>()

const runStore = useRunStore()

const activeCategory = ref<ItemCategory>('charms')
const searchQuery = ref('')
const hoveredItem = ref<InspectedItem | null>(null)

// Optional grant configuration
const selectedCharmTag = ref<'none' | CharmTag>('none')
const selectedBeaconTag = ref<'none' | BeaconTag>('none')
const selectedBeaconLevel = ref<1 | 2 | 3>(1)
const selectedBeaconLine = ref<'auto' | LineId>('auto')

const hasRun = computed(() => Boolean(runStore.run))
const inCombat = computed(() => runStore.run?.phase === 'COMBAT' && Boolean(runStore.run.combat))

const currentCharmsCount = computed(() => {
  if (!runStore.run) return 0
  return inCombat.value ? runStore.run.combat!.charms.length : runStore.run.charms.length
})

const currentTricksCount = computed(() => {
  if (!runStore.run) return 0
  return inCombat.value ? runStore.run.combat!.tricks.length : runStore.run.tricks.length
})

const activeBeaconsMap = computed(() => {
  if (!runStore.run) return null
  return inCombat.value ? runStore.run.combat!.beacons : runStore.run.beacons
})

const occupiedBeaconCount = computed(() => {
  const map = activeBeaconsMap.value
  if (!map) return 0
  return LINE_ORDER.filter(l => Boolean(map[l])).length
})

const normalizedQuery = computed(() => searchQuery.value.trim().toLowerCase())

const filteredCharms = computed(() => {
  const q = normalizedQuery.value
  if (!q) return CHARMS
  return CHARMS.filter(c =>
    c.name.toLowerCase().includes(q)
    || c.description.toLowerCase().includes(q)
    || c.trigger.toLowerCase().includes(q)
    || c.effect.toLowerCase().includes(q)
    || c.rarity.toLowerCase().includes(q)
  )
})

const filteredBeacons = computed(() => {
  const q = normalizedQuery.value
  if (!q) return BEACONS
  return BEACONS.filter(b =>
    b.name.toLowerCase().includes(q)
    || b.description.toLowerCase().includes(q)
    || b.beaconCategory.toLowerCase().includes(q)
    || b.rarity.toLowerCase().includes(q)
  )
})

const filteredTricks = computed(() => {
  const q = normalizedQuery.value
  if (!q) return TRICKS
  return TRICKS.filter(t =>
    t.name.toLowerCase().includes(q)
    || t.description.toLowerCase().includes(q)
    || t.rarity.toLowerCase().includes(q)
  )
})

function inspectCharm(c: (typeof CHARMS)[number]) {
  hoveredItem.value = {
    id: c.id,
    title: c.name,
    category: formatCharmCategory(c),
    description: c.description,
    visual: c.visual,
    iconKind: 'charm',
    price: c.cost,
    rarity: RARITY_LABEL[c.rarity] ?? c.rarity
  }
}

function inspectBeacon(b: (typeof BEACONS)[number]) {
  hoveredItem.value = {
    id: b.id,
    title: b.name,
    category: formatBeaconCategory(b.beaconCategory),
    description: b.description,
    visual: b.visual,
    iconKind: 'beacon',
    price: b.cost,
    rarity: RARITY_LABEL[b.rarity] ?? b.rarity
  }
}

function inspectTrick(t: (typeof TRICKS)[number]) {
  hoveredItem.value = {
    id: t.id,
    title: t.name,
    category: 'Trick',
    description: t.description,
    visual: t.visual,
    iconKind: 'trick',
    price: t.cost,
    rarity: RARITY_LABEL[t.rarity] ?? t.rarity
  }
}

function grantCharm(defId: string) {
  const res = runStore.devGrantCharm(defId, {
    charmTag: selectedCharmTag.value === 'none' ? undefined : selectedCharmTag.value
  })
  emit('feedback', res)
}

function grantBeacon(defId: string) {
  const res = runStore.devGrantBeacon(defId, {
    beaconTag: selectedBeaconTag.value === 'none' ? undefined : selectedBeaconTag.value,
    level: selectedBeaconLevel.value,
    targetLine: selectedBeaconLine.value
  })
  emit('feedback', res)
}

function grantTrick(defId: string) {
  const res = runStore.devGrantTrick(defId)
  emit('feedback', res)
}
</script>

<template>
  <div class="flex flex-col gap-3 h-full min-h-0">
    <!-- Top Controls Bar -->
    <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">
      <div class="flex items-center gap-1.5">
        <UButton
          size="xs"
          :color="activeCategory === 'charms' ? 'warning' : 'neutral'"
          :variant="activeCategory === 'charms' ? 'solid' : 'soft'"
          @click="activeCategory = 'charms'; hoveredItem = null"
        >
          Charms ({{ currentCharmsCount }}/{{ runStore.effectiveConfig.charmCap }})
        </UButton>
        <UButton
          size="xs"
          :color="activeCategory === 'beacons' ? 'warning' : 'neutral'"
          :variant="activeCategory === 'beacons' ? 'solid' : 'soft'"
          @click="activeCategory = 'beacons'; hoveredItem = null"
        >
          Beacons ({{ occupiedBeaconCount }}/8)
        </UButton>
        <UButton
          size="xs"
          :color="activeCategory === 'tricks' ? 'warning' : 'neutral'"
          :variant="activeCategory === 'tricks' ? 'solid' : 'soft'"
          @click="activeCategory = 'tricks'; hoveredItem = null"
        >
          Tricks ({{ currentTricksCount }}/{{ runStore.effectiveConfig.trickCap }})
        </UButton>
      </div>

      <!-- Category-specific grant options -->
      <div class="flex flex-wrap items-center gap-2 text-[11px]">
        <template v-if="activeCategory === 'charms'">
          <label class="flex items-center gap-1 text-slate-400">
            <span>Tag:</span>
            <select
              v-model="selectedCharmTag"
              class="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-100 text-[11px]"
            >
              <option value="none">None</option>
              <option value="everlasting">Everlasting</option>
              <option value="rental">Rental</option>
            </select>
          </label>
        </template>

        <template v-else-if="activeCategory === 'beacons'">
          <label class="flex items-center gap-1 text-slate-400">
            <span>Tag:</span>
            <select
              v-model="selectedBeaconTag"
              class="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-100 text-[11px]"
            >
              <option value="none">None</option>
              <option value="anchoring">Anchoring</option>
              <option value="fragile">Fragile</option>
            </select>
          </label>
          <label class="flex items-center gap-1 text-slate-400">
            <span>Lv:</span>
            <select
              v-model.number="selectedBeaconLevel"
              class="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-100 text-[11px]"
            >
              <option :value="1">1</option>
              <option :value="2">2</option>
              <option :value="3">3</option>
            </select>
          </label>
          <label class="flex items-center gap-1 text-slate-400">
            <span>Line:</span>
            <select
              v-model="selectedBeaconLine"
              class="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-100 text-[11px]"
            >
              <option value="auto">Auto (first empty)</option>
              <option v-for="line in LINE_ORDER" :key="line" :value="line">
                {{ line }}{{ activeBeaconsMap?.[line] ? ' (occ)' : '' }}
              </option>
            </select>
          </label>
        </template>

        <input
          v-model="searchQuery"
          type="text"
          placeholder="Filter items..."
          class="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500"
        >
      </div>
    </div>

    <div
      v-if="!hasRun"
      class="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-xs text-amber-200"
    >
      Start or resume a run to grant items directly to your inventory.
    </div>

    <!-- Compendium-style 2-column grid + inspector -->
    <div class="flex-1 min-h-0 grid grid-cols-[1fr_290px] gap-3">
      <!-- Left: Scrollable item grid -->
      <div class="overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/75 p-3">
        <!-- Charms -->
        <div v-if="activeCategory === 'charms'" class="flex flex-wrap gap-2">
          <button
            v-for="c in filteredCharms"
            :key="c.id"
            type="button"
            class="h-12 w-12 shrink-0 rounded-lg p-0.5 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-40"
            :disabled="!hasRun"
            :title="`Grant ${c.name}`"
            @mouseenter="inspectCharm(c)"
            @click="grantCharm(c.id)"
          >
            <CommonAppIcon
              kind="charm"
              size="sm"
              hover-scale
              :visual="c.visual"
              :name="c.name"
              :description="c.description"
              :item-tag="selectedCharmTag === 'none' ? undefined : selectedCharmTag"
              suppress-floating-tooltip
            />
          </button>
        </div>

        <!-- Beacons -->
        <div v-else-if="activeCategory === 'beacons'" class="flex flex-wrap gap-2">
          <button
            v-for="b in filteredBeacons"
            :key="b.id"
            type="button"
            class="h-12 w-12 shrink-0 rounded-lg p-0.5 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-40"
            :disabled="!hasRun"
            :title="`Install ${b.name}`"
            @mouseenter="inspectBeacon(b)"
            @click="grantBeacon(b.id)"
          >
            <CommonAppIcon
              kind="beacon"
              size="sm"
              hover-scale
              :visual="b.visual"
              :name="b.name"
              :description="b.description"
              :item-tag="selectedBeaconTag === 'none' ? undefined : selectedBeaconTag"
              suppress-floating-tooltip
            />
          </button>
        </div>

        <!-- Tricks -->
        <div v-else class="flex flex-wrap gap-2">
          <button
            v-for="t in filteredTricks"
            :key="t.id"
            type="button"
            class="h-12 w-12 shrink-0 rounded-lg p-0.5 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-40"
            :disabled="!hasRun"
            :title="`Grant ${t.name}`"
            @mouseenter="inspectTrick(t)"
            @click="grantTrick(t.id)"
          >
            <CommonAppIcon
              kind="trick"
              size="sm"
              hover-scale
              :visual="t.visual"
              :name="t.name"
              :description="t.description"
              suppress-floating-tooltip
            />
          </button>
        </div>
      </div>

      <!-- Right: Hover Detail Inspector -->
      <div class="overflow-y-auto">
        <CommonUpgradeDetailCard
          v-if="hoveredItem"
          :title="hoveredItem.title"
          :category="hoveredItem.category"
          :description="hoveredItem.description"
          :icon-visual="hoveredItem.visual"
          :icon-kind="hoveredItem.iconKind"
          :price="hoveredItem.price"
          :rarity="hoveredItem.rarity"
        />
        <div
          v-else
          class="h-full rounded-xl border border-slate-800/80 bg-slate-950/60 p-4 flex flex-col items-center justify-center text-center text-xs text-slate-400 gap-1"
        >
          <UIcon name="i-material-symbols-touch-app" class="text-2xl text-amber-400/70" />
          <div class="font-bold text-slate-200">Click any item to grant it</div>
          <div class="text-[11px]">Hover an icon to inspect its full description and stats.</div>
        </div>
      </div>
    </div>
  </div>
</template>
