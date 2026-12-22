<script setup lang="ts">
import { animate, createScope, spring, stagger } from 'animejs'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { useGridKeyMap } from '~/composables/useGridKeyMap'
import { useHoverInspector } from '~/composables/useHoverInspector'
import { buildPieceTooltip } from '~/composables/usePieceTooltip'
import { BOARD_CELL_POLYGON_POINTS, tailwindColorToCss } from '~/composables/usePolygonShape'
import { getSellValueForBeacon } from '~/engine/effects'
import { getBeaconDef, getTileDef } from '~/engine/factories'
import { previewPlacementLines } from '~/engine/lineDetector'
import { usePlaybackStore } from '~/stores/usePlaybackStore'
import { useRunStore } from '~/stores/useRunStore'
import type { CellIndex, LineId, OwnedItemState, PieceInstance, VisualToken } from '~/engine/types'

const props = withDefaults(defineProps<{
  mode: 'combat' | 'prep' | 'shop'
  tileInstallMode?: boolean
  compact?: boolean
}>(), {
  tileInstallMode: false,
  compact: false
})

const runStore = useRunStore()
const playbackStore = usePlaybackStore()
const interaction = useBoardInteraction()
const hoverInspector = useHoverInspector()
const { cellToDigit } = useGridKeyMap()

const rootRef = ref<HTMLElement | null>(null)
const transformFlashCells = ref<Record<number, number>>({})
let scope: ReturnType<typeof createScope> | null = null

function flashTransformCell(cell: CellIndex) {
  const token = Date.now() + cell
  transformFlashCells.value = { ...transformFlashCells.value, [cell]: token }
  setTimeout(() => {
    if (transformFlashCells.value[cell] === token) {
      const copy = { ...transformFlashCells.value }
      delete copy[cell]
      transformFlashCells.value = copy
    }
  }, 580)
}

const topBeacons: readonly LineId[] = ['D0', 'C0', 'C1', 'C2', 'D1']
const leftBeacons: readonly LineId[] = ['R0', 'R1', 'R2']

const activeTiles = computed<(OwnedItemState | null)[]>(() => {
  return runStore.run?.combat?.tiles ?? runStore.run?.tiles ?? Array.from({ length: 9 }, () => null)
})

const activeBeacons = computed<Record<LineId, OwnedItemState | null>>(() => {
  return runStore.run?.combat?.beacons ?? runStore.run?.beacons ?? {
    R0: null, R1: null, R2: null, C0: null, C1: null, C2: null, D0: null, D1: null
  }
})

const grid = computed<(PieceInstance | null)[]>(() => {
  if (playbackStore.displayGrid !== null) return playbackStore.displayGrid
  return runStore.run?.combat?.grid ?? Array.from({ length: 9 }, () => null)
})

const sealedCells = computed<CellIndex[]>(() => runStore.run?.combat?.sealedCells ?? [])
const crackedCells = computed<CellIndex[]>(() => runStore.run?.combat?.crackedCells ?? [])

const highlightedBeaconCells = computed(() => interaction.getHighlightedBeaconCells())

const cellSizeClass = computed(() => props.compact ? 'h-16 w-16' : 'h-24 w-24 xl:h-[104px] xl:w-[104px]')

// Live line & fork preview when hovering/dragging a player piece over an empty cell
const activeSelectedPieceObj = computed<PieceInstance | null>(() => {
  const combat = runStore.run?.combat
  if (!combat) return null
  const sel = interaction.draggingPiece.value
    ? { source: interaction.draggingPiece.value.source, uid: interaction.draggingPiece.value.uid }
    : interaction.selectedPiece.value
  if (!sel) return null
  const pool = sel.source === 'hand' ? combat.hand : combat.volatileTray
  return pool.find(p => p?.uid === sel.uid) ?? null
})

const previewResult = computed(() => {
  const combat = runStore.run?.combat
  const hovered = interaction.hoveredCell.value
  const piece = activeSelectedPieceObj.value
  if (props.mode !== 'combat' || !combat || hovered === null || !piece) {
    return { lines: [], forkMult: 1 }
  }
  return previewPlacementLines(combat, piece, hovered, runStore.effectiveConfig)
})

const previewCells = computed<Set<number>>(() =>
  new Set(previewResult.value.lines.flatMap(l => l.cells))
)

const previewBeaconLines = computed<Set<LineId>>(() =>
  new Set(previewResult.value.lines.map(l => l.beaconLineId).filter((id): id is LineId => id !== null))
)

const innerTileClipStyle = {
  clipPath: 'polygon(12% 2%, 88% 2%, 98% 12%, 98% 88%, 88% 98%, 12% 98%, 2% 88%, 2% 12%)'
}

function getBoardCellFill(cell: CellIndex): string {
  if (
    props.mode === 'combat'
    && !grid.value[cell]
    && !isCellBlocked(cell)
    && activeSelectedPieceObj.value
    && interaction.hoveredCell.value === cell
  ) {
    return 'color-mix(in srgb, var(--color-sky-500) 20%, transparent)'
  }
  const meta = getTileMeta(cell)
  if (meta) {
    return tailwindColorToCss(meta.def.visual.bgClass, 'bg', 'color-mix(in srgb, var(--color-slate-900) 85%, transparent)')
  }
  return 'color-mix(in srgb, var(--color-slate-900) 85%, transparent)'
}

function getBoardCellStroke(cell: CellIndex): string {
  if (sealedCells.value.includes(cell) || crackedCells.value.includes(cell)) return 'var(--color-red-500)'
  if (isCellHighlighted(cell)) return 'var(--color-sky-400)'
  if (props.tileInstallMode) return 'var(--color-amber-400)'
  if (cellQuickCompareGlow(cell)) return 'var(--color-amber-300)'
  if (interaction.trickSelectedCells.value.includes(cell)) return 'var(--color-violet-400)'
  if (
    props.mode === 'combat'
    && !grid.value[cell]
    && !isCellBlocked(cell)
    && activeSelectedPieceObj.value
    && interaction.hoveredCell.value === cell
  ) {
    return 'var(--color-sky-300)'
  }
  const meta = getTileMeta(cell)
  if (meta) {
    return tailwindColorToCss(meta.def.visual.borderClass, 'border', 'color-mix(in srgb, var(--color-slate-700) 80%, transparent)')
  }
  return 'color-mix(in srgb, var(--color-slate-700) 80%, transparent)'
}

function getBoardCellFilter(cell: CellIndex): Record<string, string> {
  if (isCellHighlighted(cell)) {
    return { filter: 'drop-shadow(0 0 10px rgba(56, 189, 248, 0.45))' }
  }
  if (cellQuickCompareGlow(cell)) {
    return { filter: 'drop-shadow(0 0 8px rgba(251, 191, 36, 0.5))' }
  }
  if (interaction.trickSelectedCells.value.includes(cell)) {
    return { filter: 'drop-shadow(0 0 8px rgba(167, 139, 250, 0.55))' }
  }
  return {}
}

function getBeaconVisual(lineId: LineId): {
  visual: VisualToken
  name: string
  category: string
  description: string
  liveValue?: string
} {
  const item = activeBeacons.value[lineId]
  if (!item) {
    return {
      visual: {
        icon: 'i-material-symbols-add',
        bgClass: 'bg-slate-900/70',
        borderClass: 'border-slate-700/80 border-dashed',
        iconColorClass: 'text-slate-600'
      },
      name: `Empty Beacon (${lineId})`,
      category: 'Perimeter Slot',
      description: runStore.canSwapBeacons
        ? 'Drag a Beacon here to watch this line.'
        : 'Locked during combat.'
    }
  }
  const def = getBeaconDef(item.defId)
  return {
    visual: def?.visual ?? {
      icon: 'i-material-symbols-wb-sunny',
      bgClass: 'bg-slate-800',
      borderClass: 'border-slate-500',
      iconColorClass: 'text-slate-200'
    },
    name: def?.name ?? item.defId,
    category: `${def?.category ?? 'Beacon'} · ${lineId}`,
    description: def?.description ?? '',
    liveValue: def?.getLiveBadge?.(item)
  }
}

function getTileMeta(cell: CellIndex) {
  const item = activeTiles.value[cell]
  if (!item) return null
  const def = getTileDef(item.defId)
  if (!def) return null
  return { item, def }
}

function getPieceMeta(piece: PieceInstance) {
  return buildPieceTooltip(piece)
}

function isCellHighlighted(cell: CellIndex): boolean {
  return (
    highlightedBeaconCells.value.includes(cell)
    || playbackStore.highlightedCells.includes(cell)
    || previewCells.value.has(cell)
  )
}

function isCellBlocked(cell: CellIndex): boolean {
  return sealedCells.value.includes(cell) || crackedCells.value.includes(cell)
}

function cellPopSeq(cell: CellIndex): number {
  const target = playbackStore.activePopTarget
  if (!target) return 0
  if ((target.kind === 'piece' || target.kind === 'tile') && target.cell === cell) {
    return target.seq
  }
  return 0
}

function beaconPopSeq(lineId: LineId): number {
  const target = playbackStore.activePopTarget
  if (!target) return 0
  if (target.kind === 'beacon' && target.lineId === lineId) return target.seq
  return 0
}

function beaconActiveGlow(lineId: LineId): boolean {
  return (
    previewBeaconLines.value.has(lineId)
    || (props.mode === 'shop' && interaction.shopHoveredKind.value === 'beacon' && activeBeacons.value[lineId] !== null)
  )
}

function cellQuickCompareGlow(cell: CellIndex): boolean {
  return props.mode === 'shop' && interaction.shopHoveredKind.value === 'tile' && activeTiles.value[cell] !== null
}

function onCellClick(cell: CellIndex) {
  if (props.tileInstallMode) {
    runStore.shopInstallPendingTile(cell)
    return
  }
  if (interaction.activeTrickUid.value && interaction.trickTargetMode.value === 'TILE_CELL') {
    runStore.activateTrick(interaction.activeTrickUid.value, { cell })
    return
  }
  if (props.mode !== 'combat') return
  if (playbackStore.isPlaying && !playbackStore.allowEarlyInput) return
  if (interaction.activeTrickUid.value) {
    const mode = interaction.trickTargetMode.value
    if (mode === 'ENEMY_CELL') {
      runStore.activateTrick(interaction.activeTrickUid.value, { cell })
    } else if (mode === 'TWO_OCCUPIED_CELLS') {
      const list = interaction.trickSelectedCells.value
      if (!list.includes(cell)) list.push(cell)
      if (list.length === 2) {
        runStore.activateTrick(interaction.activeTrickUid.value, { cells: [list[0]!, list[1]!] })
      }
    }
    return
  }
  if (interaction.selectedPiece.value) {
    runStore.playPieceOnCell(cell)
  }
}

function onBeaconEnter(lineId: LineId) {
  interaction.setHoveredBeaconLine(lineId)
  hoverInspector.inspectBeacon(lineId, activeBeacons.value[lineId] ?? null)
}

function onBeaconLeave(lineId: LineId) {
  interaction.setHoveredBeaconLine(null)
  if (hoverInspector.inspected.value?.kind === 'beacon' && hoverInspector.inspected.value.lineId === lineId) {
    hoverInspector.clearInspected()
  }
}

function onCellEnter(cell: CellIndex) {
  interaction.setHoveredCell(cell)
  hoverInspector.inspectCell(cell, grid.value[cell] ?? null, activeTiles.value[cell] ?? null, isCellBlocked(cell))
}

function onCellLeave(cell: CellIndex) {
  if (interaction.hoveredCell.value === cell) interaction.setHoveredCell(null)
  if (hoverInspector.inspected.value?.kind === 'cell' && hoverInspector.inspected.value.cell === cell) {
    hoverInspector.clearInspected()
  }
}

const selectedBeaconLine = ref<LineId | null>(null)
const beaconSellZoneHovered = ref(false)

const activeSellBeaconLine = computed<LineId | null>(() => {
  if (!runStore.canSellBeacons) return null
  const line = interaction.draggingBeaconLine.value ?? selectedBeaconLine.value
  if (!line) return null
  const b = activeBeacons.value[line]
  if (!b || b.locked || b.beaconTag === 'anchoring') return null
  return line
})

const activeSellBeaconPayout = computed(() => {
  const line = activeSellBeaconLine.value
  if (!line) return 0
  const b = activeBeacons.value[line]
  if (!b) return 0
  return getSellValueForBeacon(b, runStore.effectiveConfig)
})

function onBeaconClick(lineId: LineId) {
  if (props.mode === 'shop' && runStore.run?.shop?.pendingBeaconDefId) {
    if (activeBeacons.value[lineId] === null) {
      runStore.shopInstallPendingBeacon(lineId)
    }
    return
  }
  const b = activeBeacons.value[lineId]
  if (!b || !runStore.canSellBeacons || b.locked || b.beaconTag === 'anchoring') {
    selectedBeaconLine.value = null
    return
  }
  selectedBeaconLine.value = selectedBeaconLine.value === lineId ? null : lineId
}

function canDragBeacon(lineId: LineId): boolean {
  const b = activeBeacons.value[lineId]
  if (!b || b.locked || b.beaconTag === 'anchoring') return false
  return runStore.canSwapBeacons || runStore.canSellBeacons
}

function onBeaconDragStart(lineId: LineId) {
  if (!canDragBeacon(lineId)) return
  interaction.draggingBeaconLine.value = lineId
}

function onBeaconDragEnd() {
  interaction.draggingBeaconLine.value = null
  beaconSellZoneHovered.value = false
}

function onBeaconDrop(targetLineId: LineId) {
  const shopOfferUid = interaction.draggingShopBeaconOfferUid.value
  if (shopOfferUid && props.mode === 'shop') {
    interaction.draggingShopBeaconOfferUid.value = null
    if (activeBeacons.value[targetLineId] === null) {
      runStore.shopBuyOffer(shopOfferUid, targetLineId)
    }
    return
  }
  const from = interaction.draggingBeaconLine.value
  onBeaconDragEnd()
  if (!runStore.canSwapBeacons) return
  if (from && from !== targetLineId) {
    runStore.swapBeacons(from, targetLineId)
    selectedBeaconLine.value = null
  }
}

function sellActiveBeacon() {
  const line = activeSellBeaconLine.value
  onBeaconDragEnd()
  selectedBeaconLine.value = null
  if (line) {
    void runStore.sellBeaconAt(line)
  }
}

function cellPopups(cell: CellIndex) {
  return playbackStore.floatingPopups.filter(p => p.cell === cell)
}

function beaconPopups(lineId: LineId) {
  return playbackStore.floatingPopups.filter(p => p.lineId === lineId && p.cell === 'global')
}

// Radial Board Wipe shockwave from Center (4)
watch(() => playbackStore.wipeWaveSeq, (seq) => {
  if (!seq || !rootRef.value) return
  const cells = rootRef.value.querySelectorAll('.board-cell')
  if (cells.length === 0) return
  animate(cells, {
    scale: [1, 0.84, 1],
    opacity: [1, 0.45, 1],
    duration: 360,
    delay: stagger(45, { grid: [3, 3], from: 'center' }),
    ease: 'outQuart'
  })
})

// Piece placement drop-in spring pop
watch(() => playbackStore.placementPopCell, (entry) => {
  if (!entry || !rootRef.value) return
  const el = rootRef.value.querySelector(`[data-board-cell="${entry.cell}"] .placed-piece-wrap`)
  if (!el) return
  animate(el, {
    scale: [1.28, 1],
    duration: 300,
    ease: spring({ stiffness: 360, damping: 16 })
  })
})

// Piece mutation (e.g., Surging Volatile copying Material/bonusBase) fade transition
watch(() => playbackStore.mutatedCellSeq, (entry) => {
  if (!entry || !rootRef.value) return
  flashTransformCell(entry.cell)
  const el = rootRef.value.querySelector(`[data-board-cell="${entry.cell}"] .placed-piece-wrap`)
  if (!el) return
  animate(el, {
    opacity: [0.18, 1],
    scale: [0.82, 1.16, 1],
    duration: 500,
    ease: 'outQuart'
  })
})

// Tile transformation (e.g., installing/overwriting a Tile from a Shop pack) fade transition
watch(() => playbackStore.transformedTileSeq, (entry) => {
  if (!entry || !rootRef.value) return
  flashTransformCell(entry.cell)
  const el = rootRef.value.querySelector(`[data-board-cell="${entry.cell}"]`)
  if (!el) return
  animate(el, {
    opacity: [0.22, 1],
    scale: [0.92, 1.05, 1],
    duration: 540,
    ease: 'outQuart'
  })
})

// Piece movement (e.g., Conveyor Tile, Tractor Beam, Shell Game) arrival fade + spring
watch(() => playbackStore.movedCellSeq, (entry) => {
  if (!entry || !rootRef.value) return
  const el = rootRef.value.querySelector(`[data-board-cell="${entry.cell}"] .placed-piece-wrap`)
  if (!el) return
  animate(el, {
    opacity: [0.3, 1],
    scale: [0.85, 1.15, 1],
    duration: 380,
    ease: spring({ stiffness: 320, damping: 16 })
  })
})

onMounted(() => {
  if (rootRef.value) {
    scope = createScope({ root: rootRef.value })
  }
})

onBeforeUnmount(() => {
  scope?.revert()
})
</script>

<template>
  <div ref="rootRef" class="relative flex flex-col items-center select-none" :class="playbackStore.boardShaking ? 'ttr-shake' : ''">
    <!-- Fork Preview Pill when hovering/dragging completing a multi-line fork -->
    <div
      v-if="previewResult.forkMult > 1"
      class="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 z-40 rounded-full border border-rose-400 bg-rose-950/95 px-3 py-0.5 text-xs font-extrabold text-rose-300 shadow-lg"
    >
      FORK ×{{ previewResult.forkMult }}
    </div>

    <!-- Click-to-Sell / Drag-to-Sell Beacon Zone (Combat, Shop, Prep, Pack Open) -->
    <!-- V6 UX #4: Larger & positioned upwards outside the shrunk board in SHOP -->
    <button
      v-if="activeSellBeaconLine"
      type="button"
      data-sell-zone="beacon"
      class="absolute left-1/2 -translate-x-1/2 z-50 flex items-center justify-center gap-2 rounded-xl border-2 border-dashed font-black uppercase tracking-wider shadow-2xl backdrop-blur-md transition-all cursor-pointer whitespace-nowrap"
      :class="[
        mode === 'shop' ? '-top-20 min-w-[220px] px-6 py-3 text-sm' : '-top-10 px-4 py-1 text-xs',
        beaconSellZoneHovered
          ? 'border-amber-300 bg-amber-500/35 text-amber-100 scale-105'
          : 'border-amber-400/85 bg-slate-950/95 text-amber-300 hover:bg-amber-950/80'
      ]"
      @click="sellActiveBeacon"
      @dragover.prevent="beaconSellZoneHovered = true"
      @dragleave="beaconSellZoneHovered = false"
      @drop.prevent="sellActiveBeacon"
    >
      <UIcon name="i-material-symbols-sell" class="text-sm" />
      <span>Sell Beacon · +${{ activeSellBeaconPayout }}</span>
    </button>

    <!-- Unified 5x4 Board Grid:
         Row 0:   [D0] [C0] [C1] [C2] [D1]
         Row 1-3: [R0] [ 0] [ 1] [ 2] [spacer]
                  [R1] [ 3] [ 4] [ 5] [spacer]
                  [R2] [ 6] [ 7] [ 8] [spacer] -->
    <div class="grid grid-cols-[auto_repeat(3,auto)_auto] gap-2 place-items-center">
      <!-- Top Row: D0, C0, C1, C2, D1 -->
      <div
        v-for="(lineId, idx) in topBeacons"
        :key="lineId"
        class="relative flex flex-col items-center justify-end pb-1"
        :class="[
          idx === 0 || idx === 4 ? (compact ? 'w-10' : 'w-12') : 'w-full',
          idx === 0 ? 'translate-y-1' : idx === 4 ? 'translate-y-1' : ''
        ]"
        @click="onBeaconClick(lineId)"
        @mouseenter="onBeaconEnter(lineId)"
        @mouseleave="onBeaconLeave(lineId)"
        @dragover.prevent
        @drop.prevent="onBeaconDrop(lineId)"
        @dragend="onBeaconDragEnd"
      >
        <div
          class="flex flex-col items-center"
          @dragstart="onBeaconDragStart(lineId)"
        >
          <CommonAppIcon
            kind="beacon"
            :visual="getBeaconVisual(lineId).visual"
            :name="getBeaconVisual(lineId).name"
            :category="getBeaconVisual(lineId).category"
            :description="getBeaconVisual(lineId).description"
            :live-value="getBeaconVisual(lineId).liveValue"
            :size="compact ? 'xs' : 'sm'"
            :draggable="canDragBeacon(lineId)"
            :locked="activeBeacons[lineId]?.locked || activeBeacons[lineId]?.beaconTag === 'anchoring'"
            :selected="selectedBeaconLine === lineId"
            :item-tag="activeBeacons[lineId]?.beaconTag"
            :pop-seq="beaconPopSeq(lineId)"
            :active-glow="beaconActiveGlow(lineId) || ((Boolean(runStore.run?.shop?.pendingBeaconDefId) || Boolean(interaction.draggingShopBeaconOfferUid.value)) && activeBeacons[lineId] === null)"
            :suppress-floating-tooltip="true"
          />
        </div>

        <!-- Subtle directional line indicator -->
        <span
          v-if="idx === 0"
          class="pointer-events-none absolute -bottom-1.5 -right-1 h-2.5 w-[2px] -rotate-45 rounded-full transition-colors"
          :class="interaction.hoveredBeaconLine.value === lineId ? 'bg-sky-400' : 'bg-slate-600/70'"
        />
        <span
          v-else-if="idx === 4"
          class="pointer-events-none absolute -bottom-1.5 -left-1 h-2.5 w-[2px] rotate-45 rounded-full transition-colors"
          :class="interaction.hoveredBeaconLine.value === lineId ? 'bg-sky-400' : 'bg-slate-600/70'"
        />
        <span
          v-else
          class="pointer-events-none mt-1 h-2 w-[2px] rounded-full transition-colors"
          :class="interaction.hoveredBeaconLine.value === lineId ? 'bg-sky-400' : 'bg-slate-600/70'"
        />

        <div
          v-for="pop in beaconPopups(lineId)"
          :key="pop.id"
          class="ttr-float-up pointer-events-none absolute -top-2 left-1/2 z-40 whitespace-nowrap rounded-full bg-slate-950/90 border border-slate-700 px-2 py-0.5 text-[11px] shadow-lg"
          :class="pop.className"
        >
          {{ pop.text }}
        </div>
      </div>

      <!-- Rows 1-3: Left Row Beacon + 3 Chamfered Board Cells + Symmetric Right Spacer -->
      <template v-for="(rowLine, rIdx) in leftBeacons" :key="rowLine">
        <!-- Row Beacon -->
        <div
          class="relative flex items-center justify-end pr-1"
          :class="compact ? 'w-10' : 'w-12'"
          @click="onBeaconClick(rowLine)"
          @mouseenter="onBeaconEnter(rowLine)"
          @mouseleave="onBeaconLeave(rowLine)"
          @dragover.prevent
          @drop.prevent="onBeaconDrop(rowLine)"
          @dragstart="onBeaconDragStart(rowLine)"
          @dragend="onBeaconDragEnd"
        >
          <div class="flex flex-col items-center">
            <CommonAppIcon
              kind="beacon"
              :visual="getBeaconVisual(rowLine).visual"
              :name="getBeaconVisual(rowLine).name"
              :category="getBeaconVisual(rowLine).category"
              :description="getBeaconVisual(rowLine).description"
              :live-value="getBeaconVisual(rowLine).liveValue"
              :size="compact ? 'xs' : 'sm'"
              :draggable="canDragBeacon(rowLine)"
              :locked="activeBeacons[rowLine]?.locked || activeBeacons[rowLine]?.beaconTag === 'anchoring'"
              :selected="selectedBeaconLine === rowLine"
              :item-tag="activeBeacons[rowLine]?.beaconTag"
              :pop-seq="beaconPopSeq(rowLine)"
              :active-glow="beaconActiveGlow(rowLine) || ((Boolean(runStore.run?.shop?.pendingBeaconDefId) || Boolean(interaction.draggingShopBeaconOfferUid.value)) && activeBeacons[rowLine] === null)"
              :suppress-floating-tooltip="true"
            />
          </div>
          <span
            class="pointer-events-none absolute -right-1 top-1/2 -translate-y-1/2 w-2 h-[2px] rounded-full transition-colors"
            :class="interaction.hoveredBeaconLine.value === rowLine ? 'bg-sky-400' : 'bg-slate-600/70'"
          />
          <div
            v-for="pop in beaconPopups(rowLine)"
            :key="pop.id"
            class="ttr-float-up pointer-events-none absolute -top-2 left-1/2 z-40 whitespace-nowrap rounded-full bg-slate-950/90 border border-slate-700 px-2 py-0.5 text-[11px] shadow-lg"
            :class="pop.className"
          >
            {{ pop.text }}
          </div>
        </div>

        <!-- 3 Cells in this row -->
        <div
          v-for="cIdx in 3"
          :key="(rIdx * 3 + cIdx - 1)"
          :data-board-cell="(rIdx * 3 + cIdx - 1)"
          class="board-cell relative transition-transform duration-150 flex items-center justify-center overflow-visible"
          :class="[
            cellSizeClass,
            tileInstallMode
              ? 'cursor-pointer hover:scale-[1.03]'
              : (mode === 'combat' && !grid[rIdx * 3 + cIdx - 1] && !isCellBlocked((rIdx * 3 + cIdx - 1) as CellIndex) && activeSelectedPieceObj
                ? 'cursor-pointer'
                : (mode === 'combat' && interaction.activeTrickUid.value ? 'cursor-pointer' : ''))
          ]"
          :style="getBoardCellFilter((rIdx * 3 + cIdx - 1) as CellIndex)"
          @pointerenter="onCellEnter((rIdx * 3 + cIdx - 1) as CellIndex)"
          @pointerleave="onCellLeave((rIdx * 3 + cIdx - 1) as CellIndex)"
          @click="onCellClick((rIdx * 3 + cIdx - 1) as CellIndex)"
        >
          <!-- Crisp SVG Chamfered-Octagon Tile Background & Border -->
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <polygon
              class="ttr-svg-fade"
              :points="BOARD_CELL_POLYGON_POINTS"
              :fill="getBoardCellFill((rIdx * 3 + cIdx - 1) as CellIndex)"
              :stroke="getBoardCellStroke((rIdx * 3 + cIdx - 1) as CellIndex)"
              :stroke-width="isCellHighlighted((rIdx * 3 + cIdx - 1) as CellIndex) || cellQuickCompareGlow((rIdx * 3 + cIdx - 1) as CellIndex) || isCellBlocked((rIdx * 3 + cIdx - 1) as CellIndex) ? 2.5 : 2"
              stroke-linejoin="round"
              :stroke-dasharray="tileInstallMode ? '7 5' : undefined"
              vector-effect="non-scaling-stroke"
            />
          </svg>

          <!-- Transform Fade Shimmer Overlay -->
          <div
            v-if="transformFlashCells[rIdx * 3 + cIdx - 1]"
            :key="transformFlashCells[rIdx * 3 + cIdx - 1]"
            class="ttr-transform-flash pointer-events-none absolute inset-0 z-20 bg-gradient-to-tr from-sky-400/50 via-amber-200/60 to-white/50"
            :style="innerTileClipStyle"
          />

          <!-- Top-Left: Boss Lock Icon (no cell blackout so Tile stays visible & inspectable) -->
          <div
            v-if="sealedCells.includes((rIdx * 3 + cIdx - 1) as CellIndex)"
            class="pointer-events-none absolute top-1.5 left-1.5 z-30 flex h-5 w-5 items-center justify-center rounded-full bg-slate-950/90 border border-red-500"
          >
            <UIcon name="i-material-symbols-lock" class="text-xs text-red-400" />
          </div>
          <div
            v-else-if="crackedCells.includes((rIdx * 3 + cIdx - 1) as CellIndex)"
            class="pointer-events-none absolute top-1.5 left-1.5 z-30 flex h-5 w-5 items-center justify-center rounded-full bg-slate-950/90 border border-red-500"
          >
            <UIcon name="i-material-symbols-broken-image" class="text-xs text-red-400" />
          </div>

          <!-- Tile Watermark (center when empty, bottom-right when occupied) -->
          <template v-if="getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)">
            <UIcon
              v-if="!grid[rIdx * 3 + cIdx - 1]"
              :name="getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)!.def.visual.icon"
              class="relative z-10 text-3xl opacity-55 pointer-events-none"
              :class="getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)!.def.visual.iconColorClass"
            />
            <span
              v-if="!grid[rIdx * 3 + cIdx - 1] && getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)!.def.getLiveBadge?.(getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)!.item)"
              class="pointer-events-none absolute bottom-1.5 right-1.5 z-20 px-1 py-0 text-[10px] font-bold leading-tight rounded bg-slate-950/95 border border-slate-700"
              :class="getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)!.def.visual.badgeColorClass ?? 'text-sky-400'"
            >
              {{ getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)!.def.getLiveBadge?.(getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)!.item) }}
            </span>
            <div
              v-else-if="grid[rIdx * 3 + cIdx - 1]"
              class="pointer-events-none absolute bottom-1.5 right-1.5 z-20 flex items-center justify-center h-5 w-5 rounded bg-slate-950/90 border border-slate-700"
            >
              <UIcon
                :name="getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)!.def.visual.icon"
                class="text-xs"
                :class="getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)!.def.visual.iconColorClass"
              />
            </div>
          </template>

          <!-- Piece Badge (Circle silhouette, fixed hover dock instead of cursor tooltip) -->
          <div
            v-if="grid[rIdx * 3 + cIdx - 1]"
            class="placed-piece-wrap relative z-10"
            :class="grid[rIdx * 3 + cIdx - 1]!.isVanishing ? 'opacity-50' : ''"
          >
            <CommonAppIcon
              :kind="grid[rIdx * 3 + cIdx - 1]!.isVolatile ? 'volatile' : 'piece'"
              :visual="getPieceMeta(grid[rIdx * 3 + cIdx - 1]!).visual"
              :name="getPieceMeta(grid[rIdx * 3 + cIdx - 1]!).name"
              :category="getPieceMeta(grid[rIdx * 3 + cIdx - 1]!).category"
              :description="getPieceMeta(grid[rIdx * 3 + cIdx - 1]!).description"
              :sections="getPieceMeta(grid[rIdx * 3 + cIdx - 1]!).sections"
              :live-value="getPieceMeta(grid[rIdx * 3 + cIdx - 1]!).liveValue"
              :volatile="grid[rIdx * 3 + cIdx - 1]!.isVolatile"
              :size="compact ? 'sm' : 'lg'"
              :pop-seq="cellPopSeq((rIdx * 3 + cIdx - 1) as CellIndex)"
              :suppress-floating-tooltip="true"
            />
            <!-- V6 Obsidian Hourglass Charge Indicator (hidden once spent) -->
            <span
              v-if="(grid[rIdx * 3 + cIdx - 1]!.tempMaterial ?? grid[rIdx * 3 + cIdx - 1]!.material) === 'obsidian' && !grid[rIdx * 3 + cIdx - 1]!.obsidianSurviveUsed"
              class="pointer-events-none absolute -top-1 -left-1 z-20 flex h-5 w-5 items-center justify-center rounded-full border border-purple-400/90 bg-slate-950/95 shadow"
              title="Obsidian survive charge active"
            >
              <UIcon name="i-material-symbols-hourglass-top" class="text-xs text-purple-300" />
            </span>
          </div>

          <!-- Shift+1..9 Key Number Overlay -->
          <div
            v-if="mode === 'combat' && interaction.shiftHeld.value"
            class="pointer-events-none absolute top-1.5 left-1.5 z-30 flex h-6 w-6 items-center justify-center rounded-md border border-sky-400/80 bg-slate-950/90 text-xs font-black text-sky-300 shadow"
          >
            {{ cellToDigit[(rIdx * 3 + cIdx - 1) as CellIndex] }}
          </div>

          <!-- Floating Semantic Callout Pills -->
          <div
            v-for="pop in cellPopups((rIdx * 3 + cIdx - 1) as CellIndex)"
            :key="pop.id"
            class="ttr-float-up pointer-events-none absolute left-1/2 top-1/4 z-30 whitespace-nowrap rounded-full bg-slate-950/90 border border-slate-700/80 px-2 py-0.5 text-xs shadow-xl"
            :class="pop.className"
          >
            {{ pop.text }}
          </div>
        </div>

        <!-- Symmetric right spacer matching D1 column width so 3x3 board stays centered -->
        <div :class="compact ? 'w-10' : 'w-12'" aria-hidden="true" />
      </template>
    </div>

    <!-- Global Floating Popups (anchored to board stage) -->
    <div class="pointer-events-none absolute left-1/2 -top-12 -translate-x-1/2 z-50 flex flex-col items-center gap-1">
      <div
        v-for="pop in playbackStore.floatingPopups.filter(p => p.cell === 'global' && !p.lineId && p.charmIndex === undefined)"
        :key="pop.id"
        class="ttr-float-up text-sm drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] whitespace-nowrap rounded-full bg-slate-950/85 border border-slate-700/80 px-3 py-0.5"
        :class="pop.className"
      >
        {{ pop.text }}
      </div>
    </div>
  </div>
</template>
