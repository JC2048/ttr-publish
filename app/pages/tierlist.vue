<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { unwrapComponentEl } from '~/composables/useBoardInteraction'
import {
  TIER_CATEGORY_META,
  TIER_LIST_ITEMS,
  TIER_LIST_ITEM_MAP,
  matchesTierSearch,
  type TierCategoryId,
  type TierListItem
} from '~/composables/useTierListCatalog'
import { useTierListDrag } from '~/composables/useTierListDrag'
import { useTierListState, type TierId } from '~/composables/useTierListState'
import { useMetaStore } from '~/stores/useMetaStore'

const metaStore = useMetaStore()
const itemSlotClass = 'h-12 w-12 shrink-0 flex items-center justify-center cursor-pointer'

// Gate strictly on the same dev-mode localStorage tag (`ttr_dev_mode === '1'`)
watch(
  () => metaStore.devModeEnabled,
  (enabled) => {
    if (!enabled) {
      void navigateTo('/', { replace: true })
    }
  },
  { immediate: true }
)

const validKeys = new Set(TIER_LIST_ITEMS.map(item => item.key))
const {
  tiers,
  rankedKeySet,
  totalRankedCount,
  getItemTier,
  placeItem,
  unrankItem,
  clearAll,
  exportJson,
  exportCompact,
  importJson
} = useTierListState(validKeys)

// Global category filters (top center): hides/shows items in both left pool and tier rows
// (underlying tier placements remain preserved while hidden)
const enabledCategories = ref<Record<TierCategoryId, boolean>>({
  pieces: true,
  tiles: true,
  beacons: true,
  charms: true,
  tricks: true
})

function toggleCategory(id: TierCategoryId) {
  enabledCategories.value = {
    ...enabledCategories.value,
    [id]: !enabledCategories.value[id]
  }
}

const searchQuery = ref('')
const searchDescription = ref(false)

// Count unranked items per category (ignoring search so filter badges stay informative)
const unrankedCountByCategory = computed<Record<TierCategoryId, number>>(() => {
  const counts: Record<TierCategoryId, number> = {
    pieces: 0,
    tiles: 0,
    beacons: 0,
    charms: 0,
    tricks: 0
  }
  for (const item of TIER_LIST_ITEMS) {
    if (!rankedKeySet.value.has(item.key)) {
      counts[item.category]++
    }
  }
  return counts
})

interface PoolSection {
  key: string
  label: string
  items: TierListItem[]
}

const SECTION_ORDER = [
  'materials',
  'engravings',
  'volatiles',
  'tiles',
  'beacons',
  'charms',
  'tricks'
] as const

const leftPoolSections = computed<PoolSection[]>(() => {
  const grouped = new Map<string, PoolSection>()
  for (const item of TIER_LIST_ITEMS) {
    if (rankedKeySet.value.has(item.key)) continue
    if (!enabledCategories.value[item.category]) continue
    if (!matchesTierSearch(item, searchQuery.value, searchDescription.value)) continue

    let sec = grouped.get(item.sectionKey)
    if (!sec) {
      sec = { key: item.sectionKey, label: item.sectionLabel, items: [] }
      grouped.set(item.sectionKey, sec)
    }
    sec.items.push(item)
  }

  return SECTION_ORDER
    .map(k => grouped.get(k))
    .filter((s): s is PoolSection => Boolean(s && s.items.length > 0))
})

const totalVisiblePoolCount = computed(() =>
  leftPoolSections.value.reduce((sum, s) => sum + s.items.length, 0)
)

const TIER_META: readonly {
  id: TierId
  label: string
  badgeClass: string
  rowBorderClass: string
}[] = [
  {
    id: 'S',
    label: 'S',
    badgeClass: 'bg-rose-500/90 text-slate-950 border-rose-300/70',
    rowBorderClass: 'border-rose-500/35'
  },
  {
    id: 'A',
    label: 'A',
    badgeClass: 'bg-amber-400/90 text-slate-950 border-amber-200/70',
    rowBorderClass: 'border-amber-400/35'
  },
  {
    id: 'B',
    label: 'B',
    badgeClass: 'bg-yellow-300/90 text-slate-950 border-yellow-100/70',
    rowBorderClass: 'border-yellow-300/35'
  },
  {
    id: 'C',
    label: 'C',
    badgeClass: 'bg-emerald-400/90 text-slate-950 border-emerald-200/70',
    rowBorderClass: 'border-emerald-400/35'
  },
  {
    id: 'D',
    label: 'D',
    badgeClass: 'bg-sky-400/90 text-slate-950 border-sky-200/70',
    rowBorderClass: 'border-sky-400/35'
  }
] as const

const CATEGORY_FILTER_COLORS: Record<TierCategoryId, string> = {
  pieces: 'border-cyan-400/70 bg-cyan-500/15 text-cyan-200',
  tiles: 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200',
  beacons: 'border-amber-400/70 bg-amber-500/15 text-amber-200',
  charms: 'border-fuchsia-400/70 bg-fuchsia-500/15 text-fuchsia-200',
  tricks: 'border-violet-400/70 bg-violet-500/15 text-violet-200'
}

// Drag & Drop refs
const leftPanelRef = ref<HTMLElement | null>(null)
const tierContainerEls = ref<Partial<Record<TierId, HTMLElement | null>>>({})
const tierRowEls = ref<Partial<Record<TierId, HTMLElement | null>>>({})

function setTierContainerRef(tier: TierId, el: unknown) {
  tierContainerEls.value[tier] = unwrapComponentEl(el)
}

function setTierRowRef(tier: TierId, el: unknown) {
  tierRowEls.value[tier] = unwrapComponentEl(el)
}

const visibleTierItems = computed<Record<TierId, string[]>>(() => {
  const result: Record<TierId, string[]> = { S: [], A: [], B: [], C: [], D: [] }
  for (const tier of ['S', 'A', 'B', 'C', 'D'] as const) {
    result[tier] = tiers.value[tier].filter((key) => {
      const item = TIER_LIST_ITEM_MAP.get(key)
      return item ? enabledCategories.value[item.category] : false
    })
  }
  return result
})

function mapVisibleIndexToFullIndex(key: string, targetTier: TierId, visibleTargetIdx: number): number {
  const fullList = tiers.value[targetTier]
  const visibleList = visibleTierItems.value[targetTier]
  const dest = fullList.filter(k => k !== key)
  const curVisIdx = visibleList.indexOf(key)

  if (curVisIdx === -1) {
    // Coming from outside this tier
    if (visibleTargetIdx >= visibleList.length) return dest.length
    const anchorKey = visibleList[visibleTargetIdx]
    if (!anchorKey) return dest.length
    const anchorIdx = dest.indexOf(anchorKey)
    return anchorIdx === -1 ? dest.length : anchorIdx
  }

  // Reordering within this tier
  if (visibleTargetIdx === curVisIdx) return fullList.indexOf(key)
  const anchorKey = visibleList[visibleTargetIdx]
  if (!anchorKey) return dest.length
  const anchorIdx = dest.indexOf(anchorKey)
  if (anchorIdx === -1) return dest.length
  return visibleTargetIdx < curVisIdx ? anchorIdx : anchorIdx + 1
}

const { dragging, onItemPointerDown } = useTierListDrag({
  tierContainerEls,
  tierRowEls,
  leftPanelEl: leftPanelRef,
  getItemTier,
  getTierItems: tier => visibleTierItems.value[tier],
  placeItem: (key, tier, visibleIdx) => {
    const fullIdx = visibleIdx === undefined
      ? undefined
      : mapVisibleIndexToFullIndex(key, tier, visibleIdx)
    placeItem(key, tier, fullIdx)
  },
  unrankItem
})

const draggedItem = computed<TierListItem | null>(() => {
  const d = dragging.value
  if (!d || !d.active) return null
  return TIER_LIST_ITEM_MAP.get(d.key) ?? null
})

function resolveItem(key: string): TierListItem | null {
  return TIER_LIST_ITEM_MAP.get(key) ?? null
}

// Two-step Reset confirmation
const confirmReset = ref(false)
let resetTimer: ReturnType<typeof setTimeout> | null = null

function onResetClick() {
  if (!confirmReset.value) {
    confirmReset.value = true
    if (resetTimer) clearTimeout(resetTimer)
    resetTimer = setTimeout(() => {
      confirmReset.value = false
      resetTimer = null
    }, 3000)
    return
  }
  if (resetTimer) {
    clearTimeout(resetTimer)
    resetTimer = null
  }
  confirmReset.value = false
  clearAll()
}

// Import / Export modal state (defaults to high-density compact b64 string)
type ExportFormat = 'compact' | 'json'
const ioModalOpen = ref(false)
const exportFormat = ref<ExportFormat>('compact')
const ioText = ref('')
const copyFeedback = ref(false)
const importFeedback = ref<{ kind: 'success' | 'error'; message: string } | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
let copyTimer: ReturnType<typeof setTimeout> | null = null

const compactSavingsLabel = computed(() => {
  const compactLen = exportCompact().length
  const jsonLen = exportJson().length
  if (jsonLen <= 0 || compactLen >= jsonLen) return null
  const pct = Math.round((1 - compactLen / jsonLen) * 100)
  return `${pct}% smaller than JSON (${jsonLen} chars)`
})

function refreshIoText() {
  ioText.value = exportFormat.value === 'compact' ? exportCompact() : exportJson()
}

function setExportFormat(format: ExportFormat) {
  exportFormat.value = format
  importFeedback.value = null
  copyFeedback.value = false
  refreshIoText()
}

function openIoModal() {
  exportFormat.value = 'compact'
  refreshIoText()
  importFeedback.value = null
  copyFeedback.value = false
  ioModalOpen.value = true
}

function closeIoModal() {
  ioModalOpen.value = false
}

async function copyIoText() {
  try {
    await navigator.clipboard.writeText(ioText.value)
    copyFeedback.value = true
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copyFeedback.value = false
      copyTimer = null
    }, 1800)
  } catch {
    importFeedback.value = { kind: 'error', message: 'Clipboard copy failed. Please copy manually.' }
  }
}

function downloadIoText() {
  const isJson = exportFormat.value === 'json'
  const blob = new Blob([ioText.value], { type: isJson ? 'application/json' : 'text/plain' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = isJson ? 'tic-tac-rogue-tierlist.json' : 'tic-tac-rogue-tierlist.txt'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function triggerUploadFile() {
  fileInputRef.value?.click()
}

async function onUploadFileChange(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const content = await file.text()
    ioText.value = content
    applyImport()
  } catch {
    importFeedback.value = { kind: 'error', message: 'Failed to read selected file.' }
  } finally {
    input.value = ''
  }
}

function applyImport() {
  const result = importJson(ioText.value)
  if (!result.ok) {
    importFeedback.value = { kind: 'error', message: result.error ?? 'Failed to import tier list.' }
    return
  }
  const skippedNote = result.skippedCount > 0 ? ` (${result.skippedCount} unknown/duplicate skipped)` : ''
  const fmtNote = result.format === 'compact' ? ' from compact string' : ' from JSON'
  importFeedback.value = {
    kind: 'success',
    message: `Imported ${result.importedCount} item${result.importedCount === 1 ? '' : 's'}${fmtNote}${skippedNote}.`
  }
  refreshIoText()
}

onBeforeUnmount(() => {
  if (resetTimer) clearTimeout(resetTimer)
  if (copyTimer) clearTimeout(copyTimer)
})
</script>

<template>
  <div v-if="metaStore.devModeEnabled" class="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
    <!-- Top Header Bar -->
    <header class="shrink-0 grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-slate-800 bg-slate-950/95 px-4 py-2.5">
      <!-- Left: Back + Title -->
      <div class="flex items-center gap-3 justify-self-start">
        <NuxtLink
          to="/"
          class="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:border-slate-500 hover:bg-slate-800 transition-colors"
        >
          <UIcon name="i-material-symbols-arrow-back" class="text-sm" />
          <span>Back</span>
        </NuxtLink>
        <div class="flex items-center gap-2">
          <h1 class="text-base font-black tracking-tight text-slate-100">Tier List</h1>
          <span class="rounded border border-amber-300/60 bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
            DEV
          </span>
          <span class="text-xs font-semibold text-slate-400">
            {{ totalRankedCount }} / {{ TIER_LIST_ITEMS.length }} ranked
          </span>
        </div>
      </div>

      <!-- Center: Global Category Filter (hides/shows in both left pool and tier rows) -->
      <div class="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1">
        <button
          v-for="cat in TIER_CATEGORY_META"
          :key="cat.id"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer"
          :class="enabledCategories[cat.id]
            ? CATEGORY_FILTER_COLORS[cat.id]
            : 'border-transparent bg-transparent text-slate-500 hover:text-slate-300 hover:bg-slate-800/60'"
          :title="`${enabledCategories[cat.id] ? 'Hide' : 'Show'} ${cat.label} in pool and tier list (${unrankedCountByCategory[cat.id]} unranked)`"
          @click="toggleCategory(cat.id)"
        >
          <span>{{ cat.label }}</span>
          <span
            class="rounded px-1 text-[10px] font-extrabold leading-tight"
            :class="enabledCategories[cat.id] ? 'bg-slate-950/50 text-current' : 'bg-slate-800/70 text-slate-500'"
          >
            {{ unrankedCountByCategory[cat.id] }}
          </span>
        </button>
      </div>

      <!-- Right: Import / Export + Reset -->
      <div class="flex items-center gap-2 justify-self-end">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-slate-500 hover:bg-slate-800 transition-colors cursor-pointer"
          @click="openIoModal"
        >
          <UIcon name="i-material-symbols-data-object" class="text-sm" />
          <span>Import / Export</span>
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer"
          :class="confirmReset
            ? 'border-rose-400 bg-rose-500/25 text-rose-200 hover:bg-rose-500/35'
            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-rose-500/60 hover:text-rose-200'"
          :disabled="totalRankedCount === 0 && !confirmReset"
          @click="onResetClick"
        >
          <UIcon name="i-material-symbols-restart-alt" class="text-sm" />
          <span>{{ confirmReset ? 'Confirm Reset?' : 'Reset' }}</span>
        </button>
      </div>
    </header>

    <!-- Split Workspace -->
    <main class="flex min-h-0 flex-1 gap-4 overflow-hidden p-4">
      <!-- Left Panel: Scrollable Unranked Pool (exact width for 7 seamless square slots) -->
      <aside
        ref="leftPanelRef"
        class="flex min-h-0 w-[calc(7*3rem+1.5rem+10px)] shrink-0 flex-col rounded-xl border transition-colors"
        :class="dragging?.active && dragging.overLeftPool
          ? 'border-dashed border-amber-400/80 bg-amber-950/15'
          : 'border-slate-800 bg-slate-900/65'"
      >
        <!-- Search Box + Desc Toggle -->
        <div class="shrink-0 border-b border-slate-800/80 p-3">
          <div class="flex items-center gap-2">
            <div class="relative flex flex-1 items-center">
              <UIcon name="i-material-symbols-search" class="pointer-events-none absolute left-2.5 text-base text-slate-500" />
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Search name, rarity, keyword..."
                class="w-full rounded-lg border border-slate-700 bg-slate-950/90 py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/70 focus:outline-none"
              >
              <button
                v-if="searchQuery"
                type="button"
                class="absolute right-2 text-slate-500 hover:text-slate-200 cursor-pointer"
                title="Clear search"
                @click="searchQuery = ''"
              >
                <UIcon name="i-material-symbols-close" class="text-sm" />
              </button>
            </div>
            <button
              type="button"
              class="shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
              :class="searchDescription
                ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:text-slate-200'"
              title="Include item descriptions in search"
              @click="searchDescription = !searchDescription"
            >
              Desc
            </button>
          </div>
          <div class="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
            <span>{{ totalVisiblePoolCount }} item{{ totalVisiblePoolCount === 1 ? '' : 's' }} shown</span>
            <span>Drag into tiers · Back to unrank</span>
          </div>
        </div>

        <!-- Grouped Scrollable Items -->
        <div class="tierlist-pool-scroll min-h-0 flex-1 space-y-4 overflow-y-scroll p-3">
          <div
            v-if="leftPoolSections.length === 0"
            class="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 py-12 text-center text-xs text-slate-500"
          >
            <UIcon name="i-material-symbols-inbox" class="mb-2 text-2xl text-slate-700" />
            <span>No unranked items match the current filters.</span>
          </div>

          <section v-for="section in leftPoolSections" :key="section.key">
            <div class="mb-1.5 flex items-center justify-between">
              <h2 class="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                {{ section.label }}
              </h2>
              <span class="text-[10px] font-bold text-slate-500">{{ section.items.length }}</span>
            </div>
            <div class="grid grid-cols-7 gap-x-0 gap-y-2">
              <div
                v-for="item in section.items"
                :key="item.key"
                class="relative touch-none select-none"
                :class="[itemSlotClass, dragging?.active ? 'pointer-events-none' : '']"
                @pointerdown="onItemPointerDown(item.key, $event)"
              >
                <div
                  class="flex h-full w-full items-center justify-center"
                  :class="dragging?.active && dragging.key === item.key ? 'opacity-0' : ''"
                >
                  <CommonAppIcon
                    :kind="item.iconKind"
                    piece-shape="circle"
                    size="sm"
                    :hover-scale="!dragging?.active"
                    :visual="item.visual"
                    :name="item.name"
                    :category="item.categoryLabel"
                    :rarity="item.rarity"
                    :price="item.price"
                    :description="item.description"
                    :suppress-floating-tooltip="Boolean(dragging?.active)"
                  />
                </div>
              </div>
            </div>
          </section>
        </div>
      </aside>

      <!-- Right Panel: S / A / B / C / D Tier Rows -->
      <section class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-1">
        <div
          v-for="tier in TIER_META"
          :key="tier.id"
          :ref="(el) => setTierRowRef(tier.id, el)"
          class="flex shrink-0 items-stretch overflow-hidden rounded-xl border bg-slate-900/65 transition-colors"
          :class="tier.rowBorderClass"
        >
          <!-- Tier Badge Column -->
          <div
            class="flex w-20 shrink-0 flex-col items-center justify-center border-r border-slate-800/80 px-2 py-3"
          >
            <span
              class="flex h-10 w-10 items-center justify-center rounded-lg border text-xl font-black shadow-sm"
              :class="tier.badgeClass"
            >
              {{ tier.label }}
            </span>
            <span
              class="mt-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500"
              :title="visibleTierItems[tier.id].length !== tiers[tier.id].length
                ? `${visibleTierItems[tier.id].length} shown of ${tiers[tier.id].length} total in ${tier.label}`
                : undefined"
            >
              {{ visibleTierItems[tier.id].length === tiers[tier.id].length
                ? tiers[tier.id].length
                : `${visibleTierItems[tier.id].length}/${tiers[tier.id].length}` }}
            </span>
          </div>

          <!-- Drop & Reorder Zone with Smooth Charm-Style FLIP Animation -->
          <TransitionGroup
            :ref="(el) => setTierContainerRef(tier.id, el)"
            name="ttr-reorder"
            tag="div"
            class="relative flex min-h-[120px] flex-1 flex-wrap content-start items-start gap-x-0 gap-y-2 p-2"
          >
            <div
              v-for="itemKey in visibleTierItems[tier.id]"
              :key="itemKey"
              :data-tier-item-key="itemKey"
              class="relative touch-none select-none"
              :class="[itemSlotClass, dragging?.active ? 'pointer-events-none' : '']"
              @pointerdown="onItemPointerDown(itemKey, $event)"
              @contextmenu.prevent="unrankItem(itemKey)"
            >
              <div
                v-if="resolveItem(itemKey)"
                class="flex h-full w-full items-center justify-center"
                :class="dragging?.active && dragging.key === itemKey ? 'opacity-0' : ''"
              >
                <CommonAppIcon
                  :kind="resolveItem(itemKey)!.iconKind"
                  piece-shape="circle"
                  size="sm"
                  :hover-scale="!dragging?.active"
                  :visual="resolveItem(itemKey)!.visual"
                  :name="resolveItem(itemKey)!.name"
                  :category="resolveItem(itemKey)!.categoryLabel"
                  :rarity="resolveItem(itemKey)!.rarity"
                  :price="resolveItem(itemKey)!.price"
                  :description="resolveItem(itemKey)!.description"
                  :suppress-floating-tooltip="Boolean(dragging?.active)"
                />
              </div>
            </div>
          </TransitionGroup>
        </div>

        <p class="px-1 pt-0.5 text-[11px] text-slate-500">
          Tip: Right-click any ranked item to send it back to the left pool. Changes auto-save locally.
        </p>
      </section>
    </main>

    <!-- Floating Cursor Ghost while dragging -->
    <Teleport to="body">
      <div
        v-if="dragging?.active && draggedItem"
        class="pointer-events-none fixed z-[9998] -translate-x-1/2 -translate-y-1/2 scale-110 opacity-95"
        :style="{ left: `${dragging.x}px`, top: `${dragging.y}px` }"
      >
        <CommonAppIcon
          :kind="draggedItem.iconKind"
          piece-shape="circle"
          :visual="draggedItem.visual"
          :name="draggedItem.name"
          :category="draggedItem.categoryLabel"
          :rarity="draggedItem.rarity"
          :price="draggedItem.price"
          :description="draggedItem.description"
          :selected="true"
          :suppress-floating-tooltip="true"
          size="sm"
        />
      </div>
    </Teleport>

    <!-- Import / Export Modal -->
    <Teleport to="body">
      <div
        v-if="ioModalOpen"
        class="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        @mousedown.self="closeIoModal"
      >
        <div class="flex w-full max-w-xl flex-col gap-3 rounded-2xl border border-slate-700 bg-slate-950 p-5 shadow-2xl">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-black uppercase tracking-wider text-slate-100">
              Import / Export Tier List
            </h2>
            <button
              type="button"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
              @click="closeIoModal"
            >
              <UIcon name="i-material-symbols-close" class="text-lg" />
            </button>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-0.5">
              <button
                type="button"
                class="rounded-md px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer"
                :class="exportFormat === 'compact'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'"
                @click="setExportFormat('compact')"
              >
                Compact (b64)
              </button>
              <button
                type="button"
                class="rounded-md px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer"
                :class="exportFormat === 'json'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'"
                @click="setExportFormat('json')"
              >
                JSON
              </button>
            </div>
            <div class="text-[11px] font-semibold text-slate-400">
              <span class="text-slate-200">{{ ioText.length }} chars</span>
              <span v-if="exportFormat === 'compact' && compactSavingsLabel" class="ml-1.5 text-emerald-400">
                · {{ compactSavingsLabel }}
              </span>
            </div>
          </div>

          <textarea
            v-model="ioText"
            :rows="exportFormat === 'compact' ? 5 : 12"
            spellcheck="false"
            class="w-full break-all rounded-xl border border-slate-800 bg-slate-900/90 p-3 font-mono text-xs text-slate-200 focus:border-cyan-400/70 focus:outline-none"
          />

          <p class="text-[11px] text-slate-500">
            Import auto-detects both <code class="text-slate-300">ttr1:</code> compact strings and JSON. Compact codes require matching item catalog; use JSON to migrate across content updates.
          </p>

          <div
            v-if="importFeedback"
            class="rounded-lg border px-3 py-2 text-xs font-semibold"
            :class="importFeedback.kind === 'success'
              ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
              : 'border-rose-500/50 bg-rose-950/50 text-rose-200'"
          >
            {{ importFeedback.message }}
          </div>

          <input
            ref="fileInputRef"
            type="file"
            accept=".txt,.json,text/plain,application/json"
            class="hidden"
            @change="onUploadFileChange"
          >

          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
                @click="copyIoText"
              >
                <UIcon :name="copyFeedback ? 'i-material-symbols-check' : 'i-material-symbols-content-copy'" class="text-sm" />
                <span>{{ copyFeedback ? 'Copied!' : 'Copy' }}</span>
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
                @click="downloadIoText"
              >
                <UIcon name="i-material-symbols-download" class="text-sm" />
                <span>Download {{ exportFormat === 'json' ? '.json' : '.txt' }}</span>
              </button>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
                @click="triggerUploadFile"
              >
                <UIcon name="i-material-symbols-upload-file" class="text-sm" />
                <span>Upload</span>
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-cyan-400 cursor-pointer"
                @click="applyImport"
              >
                <UIcon name="i-material-symbols-input" class="text-sm" />
                <span>Import</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.tierlist-pool-scroll {
  scrollbar-width: thin;
  scrollbar-color: rgb(51 65 85) transparent;
}

.tierlist-pool-scroll::-webkit-scrollbar {
  width: 8px;
}

.tierlist-pool-scroll::-webkit-scrollbar-track {
  background: transparent;
}

.tierlist-pool-scroll::-webkit-scrollbar-thumb {
  background-color: rgb(51 65 85);
  border-radius: 9999px;
  border: 2px solid transparent;
  background-clip: content-box;
}
</style>
