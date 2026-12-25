<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getTileGrowthBadges } from '~/composables/useGrowthBadges'
import { TILES } from '~/data/tiles'
import { getTileDef } from '~/engine/factories'
import type { CellIndex, JsonRecord, OwnedItemState } from '~/engine/types'
import { useRunStore } from '~/stores/useRunStore'

type Direction = 'up' | 'down' | 'left' | 'right'

const CAP_BASED_TILES = new Set([
  'mint_tile',
  'aegis_tile',
  'fabricator_tile',
  'tempo_tile',
  'capacitor_tile'
])

const STATELESS_TILES = new Set([
  'battery_tile',
  'forge_tile',
  'alloy_tile',
  'spike_tile',
  'amplifying_tile',
  'roulette_tile',
  'quarry_tile',
  'annealing_tile',
  'mirror_tile'
])

const emit = defineEmits<{
  feedback: [payload: { ok: boolean; message: string }]
}>()

const runStore = useRunStore()

const selectedCell = ref<CellIndex>(4)
const selectedDefId = ref<string>('')

// Typed state fields
const bonusBase = ref(0)
const bonusMult = ref(0)
const placeGrows = ref(0)
const roundBase = ref(0)
const direction = ref<Direction>('right')
const isDormantState = ref(false)

// Optional raw runtime JSON editor
const showRawJson = ref(false)
const rawJsonText = ref('{}')
const rawJsonDirty = ref(false)
const rawJsonError = ref<string | null>(null)

const hasRun = computed(() => Boolean(runStore.run))
const inCombat = computed(() => runStore.run?.phase === 'COMBAT' && Boolean(runStore.run.combat))

const activeTiles = computed<(OwnedItemState | null)[]>(() => {
  const run = runStore.run
  if (!run) return Array.from({ length: 9 }, () => null)
  return inCombat.value && run.combat ? run.combat.tiles : run.tiles
})

const selectedCellItem = computed(() => activeTiles.value[selectedCell.value] ?? null)
const selectedDef = computed(() => (selectedDefId.value ? getTileDef(selectedDefId.value) ?? null : null))

function cellRoleLabel(cell: CellIndex): string {
  if (cell === 4) return 'Center'
  if (cell === 0 || cell === 2 || cell === 6 || cell === 8) return 'Corner'
  return 'Edge'
}

function getTileIconForItem(item: OwnedItemState | null): string {
  if (!item) return ''
  if (item.defId === 'conveyor_tile') {
    const dir = item.runtime?.direction
    if (dir === 'up') return 'i-material-symbols-north'
    if (dir === 'down') return 'i-material-symbols-south'
    if (dir === 'left') return 'i-material-symbols-west'
    return 'i-material-symbols-east'
  }
  return getTileDef(item.defId)?.visual.icon ?? 'i-material-symbols-grid-view'
}

function isCellDormant(cell: CellIndex): boolean {
  const item = activeTiles.value[cell]
  const combat = inCombat.value ? runStore.run?.combat : null
  if (!item || !combat) return false
  const def = getTileDef(item.defId)
  if (!def?.isDormant) return false
  return def.isDormant(item, combat)
}

function getCellHasActivationToggle(defId: string): boolean {
  return CAP_BASED_TILES.has(defId) || defId === 'lightning_rod_tile'
}

function buildRuntimeFromTyped(defId: string, base: JsonRecord = {}): JsonRecord {
  const next: JsonRecord = JSON.parse(JSON.stringify(base)) as JsonRecord
  if (defId === 'foundry_tile') {
    next.bonusBase = Math.max(0, Math.round(Number(bonusBase.value) || 0))
  } else if (defId === 'kiln_tile') {
    next.bonusMult = Math.max(0, Number((Number(bonusMult.value) || 0).toFixed(2)))
    next.placeGrows = Math.max(0, Math.min(2, Math.round(Number(placeGrows.value) || 0)))
  } else if (defId === 'capacitor_tile') {
    next.roundBase = Math.max(0, Math.round(Number(roundBase.value) || 0))
  } else if (defId === 'conveyor_tile') {
    next.direction = direction.value
  } else if (defId === 'lightning_rod_tile') {
    next.used = isDormantState.value
  } else if (defId === 'mint_tile') {
    next.usedThisRound = isDormantState.value
  }
  return next
}

function syncRawJsonFromTyped() {
  if (!selectedDefId.value) {
    rawJsonText.value = '{}'
    rawJsonDirty.value = false
    rawJsonError.value = null
    return
  }
  const existing = selectedCellItem.value?.defId === selectedDefId.value
    ? (selectedCellItem.value.runtime ?? {})
    : (getTileDef(selectedDefId.value)?.initRuntime?.() ?? {})
  rawJsonText.value = JSON.stringify(buildRuntimeFromTyped(selectedDefId.value, existing), null, 2)
  rawJsonDirty.value = false
  rawJsonError.value = null
}

function loadCell(cell: CellIndex) {
  selectedCell.value = cell
  const item = activeTiles.value[cell]
  rawJsonDirty.value = false
  rawJsonError.value = null

  if (!item) {
    selectedDefId.value = ''
    bonusBase.value = 0
    bonusMult.value = 0
    placeGrows.value = 0
    roundBase.value = 0
    direction.value = 'right'
    isDormantState.value = false
    rawJsonText.value = '{}'
    return
  }

  selectedDefId.value = item.defId
  const rt = item.runtime ?? {}
  bonusBase.value = typeof rt.bonusBase === 'number' ? rt.bonusBase : 0
  bonusMult.value = typeof rt.bonusMult === 'number' ? rt.bonusMult : 0
  placeGrows.value = typeof rt.placeGrows === 'number' ? rt.placeGrows : 0
  roundBase.value = typeof rt.roundBase === 'number' ? rt.roundBase : 0
  direction.value = rt.direction === 'up' || rt.direction === 'down' || rt.direction === 'left' ? rt.direction : 'right'

  if (item.defId === 'lightning_rod_tile') {
    isDormantState.value = Boolean(rt.used)
  } else if (CAP_BASED_TILES.has(item.defId)) {
    const combat = inCombat.value ? runStore.run?.combat : null
    if (combat) {
      if (item.defId === 'mint_tile') {
        isDormantState.value = (combat.capUsage[`mint_${item.uid}`] ?? 0) >= 1 || Boolean(rt.usedThisRound)
      } else if (item.defId === 'aegis_tile') {
        isDormantState.value = (combat.capUsage[`aegis_${item.uid}`] ?? 0) >= 1
      } else if (item.defId === 'fabricator_tile') {
        isDormantState.value = (combat.capUsage[`fab_${item.uid}`] ?? 0) >= 1
      } else if (item.defId === 'tempo_tile') {
        isDormantState.value = (combat.capUsage[`tempo_${item.uid}_t${combat.turn}`] ?? 0) >= 1
      } else if (item.defId === 'capacitor_tile') {
        isDormantState.value = (combat.capUsage[`cap_tile_${item.uid}_s${combat.scoringSessions}`] ?? 0) >= 1
      }
    } else {
      isDormantState.value = item.defId === 'mint_tile' ? Boolean(rt.usedThisRound) : false
    }
  } else {
    isDormantState.value = false
  }

  rawJsonText.value = JSON.stringify(rt, null, 2)
}

function onDefChanged() {
  const def = selectedDefId.value ? getTileDef(selectedDefId.value) : null
  const initRt = def?.initRuntime?.() ?? {}
  bonusBase.value = typeof initRt.bonusBase === 'number' ? initRt.bonusBase : 0
  bonusMult.value = typeof initRt.bonusMult === 'number' ? initRt.bonusMult : 0
  placeGrows.value = typeof initRt.placeGrows === 'number' ? initRt.placeGrows : 0
  roundBase.value = typeof initRt.roundBase === 'number' ? initRt.roundBase : 0
  direction.value = initRt.direction === 'up' || initRt.direction === 'down' || initRt.direction === 'left' ? initRt.direction : 'right'
  isDormantState.value = false
  rawJsonText.value = JSON.stringify(initRt, null, 2)
  rawJsonDirty.value = false
  rawJsonError.value = null
}

function onRawJsonInput() {
  rawJsonDirty.value = true
  rawJsonError.value = null
}

watch(
  [bonusBase, bonusMult, placeGrows, roundBase, direction, isDormantState],
  () => {
    if (!rawJsonDirty.value && selectedDefId.value) {
      syncRawJsonFromTyped()
    }
  }
)

watch(
  () => runStore.run,
  () => {
    loadCell(selectedCell.value)
  },
  { immediate: true }
)

function onApply() {
  if (!selectedDefId.value) {
    const res = runStore.devRemoveTile(selectedCell.value)
    emit('feedback', res)
    loadCell(selectedCell.value)
    return
  }

  let runtimeToApply: JsonRecord
  if (rawJsonDirty.value) {
    try {
      const parsed: unknown = JSON.parse(rawJsonText.value)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        rawJsonError.value = 'Runtime JSON must be a plain object (e.g. { "bonusBase": 10 }).'
        return
      }
      runtimeToApply = parsed as JsonRecord
      rawJsonError.value = null
    } catch (err) {
      rawJsonError.value = err instanceof Error ? err.message : 'Invalid JSON'
      return
    }
  } else {
    const baseRt = selectedCellItem.value?.defId === selectedDefId.value
      ? (selectedCellItem.value.runtime ?? {})
      : (getTileDef(selectedDefId.value)?.initRuntime?.() ?? {})
    runtimeToApply = buildRuntimeFromTyped(selectedDefId.value, baseRt)
  }

  const capDormant = getCellHasActivationToggle(selectedDefId.value)
    ? (rawJsonDirty.value && selectedDefId.value === 'lightning_rod_tile'
        ? Boolean(runtimeToApply.used)
        : rawJsonDirty.value && selectedDefId.value === 'mint_tile' && typeof runtimeToApply.usedThisRound === 'boolean'
          ? runtimeToApply.usedThisRound
          : isDormantState.value)
    : undefined

  const res = runStore.devSetTile(selectedCell.value, {
    defId: selectedDefId.value,
    runtime: runtimeToApply,
    capDormant
  })
  emit('feedback', res)
  if (res.ok) {
    loadCell(selectedCell.value)
  }
}

function onRemoveTile() {
  const res = runStore.devRemoveTile(selectedCell.value)
  emit('feedback', res)
  if (res.ok) {
    loadCell(selectedCell.value)
  }
}

function onClearAllTiles() {
  const res = runStore.devClearAllTiles()
  emit('feedback', res)
  if (res.ok) {
    loadCell(selectedCell.value)
  }
}
</script>

<template>
  <div class="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-3">
    <!-- Left: 3x3 Board Grid -->
    <div class="rounded-xl border border-slate-800 bg-slate-950/75 p-3 flex flex-col gap-2.5">
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-extrabold uppercase tracking-wider text-sky-300">
          Board Tiles (3×3)
        </span>
        <span class="text-[10px] text-slate-400">
          {{ inCombat ? 'Combat + Run' : 'Run Tiles' }}
        </span>
      </div>

      <div class="grid grid-cols-3 gap-2">
        <button
          v-for="cellIdx in ([0, 1, 2, 3, 4, 5, 6, 7, 8] as CellIndex[])"
          :key="cellIdx"
          type="button"
          :disabled="!hasRun"
          class="relative aspect-square rounded-xl border p-1.5 flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          :class="[
            selectedCell === cellIdx
              ? 'border-amber-400 ring-2 ring-amber-400/60 bg-slate-900'
              : activeTiles[cellIdx]
                ? `${getTileDef(activeTiles[cellIdx]!.defId)?.visual.borderClass ?? 'border-slate-700'} ${getTileDef(activeTiles[cellIdx]!.defId)?.visual.bgClass ?? 'bg-slate-900/80'} hover:brightness-110`
                : 'border-slate-800 bg-slate-900/40 hover:border-slate-600'
          ]"
          @click="loadCell(cellIdx)"
        >
          <span class="absolute top-1 left-1.5 text-[9px] font-bold text-slate-400 tabular-nums">
            #{{ cellIdx }}
          </span>
          <span
            v-if="cellIdx === 4"
            class="absolute top-1 right-1.5 text-[8px] font-extrabold uppercase text-amber-300/80"
          >
            C
          </span>

          <template v-if="activeTiles[cellIdx]">
            <UIcon
              :name="getTileIconForItem(activeTiles[cellIdx]!)"
              class="text-xl"
              :class="[
                getTileDef(activeTiles[cellIdx]!.defId)?.visual.iconColorClass ?? 'text-slate-200',
                isCellDormant(cellIdx) ? 'opacity-45 grayscale' : ''
              ]"
            />
            <span class="text-[9px] font-bold leading-tight text-slate-100 line-clamp-1">
              {{ (getTileDef(activeTiles[cellIdx]!.defId)?.name ?? activeTiles[cellIdx]!.defId).replace(' Tile', '') }}
            </span>

            <div
              v-if="getTileGrowthBadges(activeTiles[cellIdx]).length > 0"
              class="flex items-center gap-1 text-[9px] font-black tabular-nums"
            >
              <span
                v-for="b in getTileGrowthBadges(activeTiles[cellIdx])"
                :key="b.kind"
                class="rounded px-1 bg-slate-950/80"
                :class="b.kind === 'base' ? 'text-sky-300' : 'text-rose-300'"
              >
                +{{ b.label }}
              </span>
            </div>

            <span
              v-if="inCombat && getTileDef(activeTiles[cellIdx]!.defId)?.isDormant"
              class="rounded px-1 py-px text-[8px] font-extrabold uppercase"
              :class="isCellDormant(cellIdx)
                ? 'bg-slate-800/90 text-slate-400 border border-slate-600'
                : 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/40'"
            >
              {{ isCellDormant(cellIdx) ? 'Dormant' : 'Ready' }}
            </span>
          </template>

          <span v-else class="text-[10px] font-semibold text-slate-600">
            Empty
          </span>
        </button>
      </div>

      <UButton
        size="xs"
        color="error"
        variant="soft"
        icon="i-material-symbols-delete-sweep"
        class="justify-center font-bold mt-auto"
        :disabled="!hasRun"
        @click="onClearAllTiles"
      >
        Clear All Tiles
      </UButton>
    </div>

    <!-- Right: Selected Cell Editor -->
    <div class="rounded-xl border border-slate-800 bg-slate-950/75 p-3 flex flex-col gap-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="text-xs font-extrabold uppercase tracking-wider text-slate-100">
            Cell #{{ selectedCell }} · {{ cellRoleLabel(selectedCell) }}
          </span>
          <span
            v-if="selectedCellItem"
            class="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-mono text-slate-400"
          >
            {{ selectedCellItem.uid }}
          </span>
        </div>
        <span class="text-[10px] text-slate-400">
          Changes sync to both active combat and run tiles.
        </span>
      </div>

      <!-- Tile Selector -->
      <label class="flex flex-col gap-1 text-[10px] text-slate-400">
        <span>Tile Type</span>
        <select
          v-model="selectedDefId"
          :disabled="!hasRun"
          class="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-100 disabled:opacity-50"
          @change="onDefChanged"
        >
          <option value="">Empty (None)</option>
          <option v-for="t in TILES" :key="t.id" :value="t.id">
            {{ t.name }} — {{ t.category }}
          </option>
        </select>
      </label>

      <!-- Typed Per-Tile Controls -->
      <div
        v-if="selectedDefId"
        class="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 flex flex-col gap-2.5"
      >
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
          Tile State — {{ selectedDef?.name ?? selectedDefId }}
        </div>

        <!-- Foundry Tile -->
        <div v-if="selectedDefId === 'foundry_tile'" class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-sky-300">Permanent Growth (bonusBase)</span>
            <span class="text-[10px] text-slate-400 tabular-nums">+{{ bonusBase }} Base</span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <input
              v-model.number="bonusBase"
              type="number"
              min="0"
              step="5"
              class="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums"
            >
            <button
              v-for="preset in [0, 5, 15, 30]"
              :key="preset"
              type="button"
              class="rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-sky-300 cursor-pointer"
              @click="bonusBase = preset"
            >
              +{{ preset }}
            </button>
          </div>
        </div>

        <!-- Kiln Tile -->
        <div v-else-if="selectedDefId === 'kiln_tile'" class="flex flex-col gap-2.5">
          <div class="flex flex-col gap-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-rose-300">Permanent Growth (bonusMult)</span>
              <span class="text-[10px] text-slate-400 tabular-nums">+{{ bonusMult }} Mult</span>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <input
                v-model.number="bonusMult"
                type="number"
                min="0"
                step="0.5"
                class="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums"
              >
              <button
                v-for="preset in [0, 0.5, 1.5, 3]"
                :key="preset"
                type="button"
                class="rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-rose-300 cursor-pointer"
                @click="bonusMult = preset"
              >
                +{{ preset }}
              </button>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-slate-200">Place Grows Used (Limit: 2 / Score)</span>
            <div class="flex items-center gap-1">
              <UButton
                v-for="g in [0, 1, 2]"
                :key="g"
                size="xs"
                :color="placeGrows === g ? 'warning' : 'neutral'"
                :variant="placeGrows === g ? 'solid' : 'soft'"
                @click="placeGrows = g"
              >
                {{ g }}/2
              </UButton>
            </div>
          </div>
        </div>

        <!-- Capacitor Tile -->
        <div v-else-if="selectedDefId === 'capacitor_tile'" class="flex flex-col gap-2.5">
          <div class="flex flex-col gap-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-sky-300">Round Bonus (roundBase)</span>
              <span class="text-[10px] text-slate-400 tabular-nums">+{{ roundBase }} Base</span>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <input
                v-model.number="roundBase"
                type="number"
                min="0"
                step="30"
                class="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums"
              >
              <button
                v-for="preset in [0, 30, 60, 120]"
                :key="preset"
                type="button"
                class="rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-sky-300 cursor-pointer"
                @click="roundBase = preset"
              >
                +{{ preset }}
              </button>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2">
            <div>
              <div class="text-xs font-bold text-slate-200">Scoring Activation State</div>
              <div v-if="!inCombat" class="text-[10px] text-slate-500">Combat only (capUsage)</div>
            </div>
            <div class="flex items-center gap-1">
              <UButton
                size="xs"
                :color="!isDormantState ? 'success' : 'neutral'"
                :variant="!isDormantState ? 'solid' : 'soft'"
                :disabled="!inCombat"
                @click="isDormantState = false"
              >
                Ready
              </UButton>
              <UButton
                size="xs"
                :color="isDormantState ? 'warning' : 'neutral'"
                :variant="isDormantState ? 'solid' : 'soft'"
                :disabled="!inCombat"
                @click="isDormantState = true"
              >
                Used
              </UButton>
            </div>
          </div>
        </div>

        <!-- Conveyor Tile -->
        <div v-else-if="selectedDefId === 'conveyor_tile'" class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-slate-200">Push Direction</span>
          <div class="flex items-center gap-1">
            <UButton
              v-for="dir in ([
                { id: 'up', icon: 'i-material-symbols-north', label: 'Up' },
                { id: 'down', icon: 'i-material-symbols-south', label: 'Down' },
                { id: 'left', icon: 'i-material-symbols-west', label: 'Left' },
                { id: 'right', icon: 'i-material-symbols-east', label: 'Right' }
              ] as const)"
              :key="dir.id"
              size="xs"
              :color="direction === dir.id ? 'warning' : 'neutral'"
              :variant="direction === dir.id ? 'solid' : 'soft'"
              :icon="dir.icon"
              :title="dir.label"
              @click="direction = dir.id"
            />
          </div>
        </div>

        <!-- Lightning Rod Tile -->
        <div v-else-if="selectedDefId === 'lightning_rod_tile'" class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-slate-200">Charge State (runtime.used)</span>
          <div class="flex items-center gap-1">
            <UButton
              size="xs"
              :color="!isDormantState ? 'success' : 'neutral'"
              :variant="!isDormantState ? 'solid' : 'soft'"
              @click="isDormantState = false"
            >
              Ready
            </UButton>
            <UButton
              size="xs"
              :color="isDormantState ? 'warning' : 'neutral'"
              :variant="isDormantState ? 'solid' : 'soft'"
              @click="isDormantState = true"
            >
              Discharged
            </UButton>
          </div>
        </div>

        <!-- Cap-Based Tiles: Mint, Aegis, Fabricator, Tempo -->
        <div v-else-if="CAP_BASED_TILES.has(selectedDefId)" class="flex items-center justify-between gap-2">
          <div>
            <div class="text-xs font-bold text-slate-200">
              Activation State ({{ selectedDefId === 'tempo_tile' ? 'Per Turn' : 'Per Round' }})
            </div>
            <div v-if="!inCombat" class="text-[10px] text-slate-500">
              Combat only (tracks capUsage during fight)
            </div>
          </div>
          <div class="flex items-center gap-1">
            <UButton
              size="xs"
              :color="!isDormantState ? 'success' : 'neutral'"
              :variant="!isDormantState ? 'solid' : 'soft'"
              :disabled="!inCombat && selectedDefId !== 'mint_tile'"
              @click="isDormantState = false"
            >
              Ready
            </UButton>
            <UButton
              size="xs"
              :color="isDormantState ? 'warning' : 'neutral'"
              :variant="isDormantState ? 'solid' : 'soft'"
              :disabled="!inCombat && selectedDefId !== 'mint_tile'"
              @click="isDormantState = true"
            >
              Used
            </UButton>
          </div>
        </div>

        <!-- Stateless Tiles -->
        <div v-else-if="STATELESS_TILES.has(selectedDefId)" class="text-[11px] text-slate-500 italic">
          No custom state for this tile.
        </div>
      </div>

      <!-- Collapsible Raw Runtime JSON Editor -->
      <div v-if="selectedDefId" class="rounded-lg border border-slate-800 bg-slate-900/40 p-2 flex flex-col gap-2">
        <button
          type="button"
          class="flex items-center justify-between w-full text-[11px] font-bold text-slate-300 hover:text-slate-100 cursor-pointer"
          @click="showRawJson = !showRawJson"
        >
          <span>Advanced: Raw Runtime JSON</span>
          <UIcon
            :name="showRawJson ? 'i-material-symbols-expand-less' : 'i-material-symbols-expand-more'"
            class="text-base"
          />
        </button>

        <template v-if="showRawJson">
          <textarea
            v-model="rawJsonText"
            rows="4"
            spellcheck="false"
            class="w-full rounded-lg border bg-slate-950 px-2.5 py-2 font-mono text-[11px] text-slate-200"
            :class="rawJsonError ? 'border-rose-500' : 'border-slate-700'"
            @input="onRawJsonInput"
          />
          <div class="flex items-center justify-between gap-2">
            <span v-if="rawJsonError" class="text-[10px] font-bold text-rose-400">
              {{ rawJsonError }}
            </span>
            <span v-else class="text-[10px] text-slate-500">
              {{ rawJsonDirty ? 'Using raw JSON on Apply.' : 'Synced with typed controls.' }}
            </span>
            <UButton
              v-if="rawJsonDirty"
              size="xs"
              color="neutral"
              variant="ghost"
              @click="syncRawJsonFromTyped"
            >
              Revert to Typed
            </UButton>
          </div>
        </template>
      </div>

      <!-- Actions -->
      <div class="mt-auto flex items-center gap-2 pt-1">
        <UButton
          size="sm"
          color="warning"
          variant="solid"
          class="flex-1 justify-center font-extrabold"
          :disabled="!hasRun"
          @click="onApply"
        >
          {{ !selectedDefId ? 'Clear Cell' : (selectedCellItem?.defId === selectedDefId ? 'Update Tile' : 'Place Tile') }}
        </UButton>
        <UButton
          size="sm"
          color="error"
          variant="soft"
          icon="i-material-symbols-delete"
          :disabled="!hasRun || !selectedCellItem"
          @click="onRemoveTile"
        >
          Remove Tile
        </UButton>
      </div>
    </div>
  </div>
</template>
