<script setup lang="ts">
import { animate, createScope, spring } from 'animejs'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { getPieceGrowthBadges } from '~/composables/useGrowthBadges'
import { useHoverInspector } from '~/composables/useHoverInspector'
import { buildPieceTooltip, buildTrickTooltip } from '~/composables/usePieceTooltip'
import { getSetDef } from '~/data/sets'
import { getDiscardCap, getEffectiveBossRuleId, getSellValueForTrick, getSellValueForVolatile } from '~/engine/effects'
import { getTrickDef } from '~/engine/factories'
import { usePlaybackStore } from '~/stores/usePlaybackStore'
import { useRunStore } from '~/stores/useRunStore'
import type { CellIndex, OwnedItemState, PieceInstance, SetPieceShape, VisualToken } from '~/engine/types'

const props = withDefaults(defineProps<{
  mode?: 'combat' | 'shop'
}>(), {
  mode: 'combat'
})

const emit = defineEmits<{
  openBag: []
  openRunInfo: []
}>()

const runStore = useRunStore()
const playbackStore = usePlaybackStore()
const interaction = useBoardInteraction()
const hoverInspector = useHoverInspector()

const rootRef = ref<HTMLElement | null>(null)
const handSlotRefs = ref<(HTMLElement | null)[]>([])
const volatileSlotRefs = ref<(HTMLElement | null)[]>([])
const volatileTrayRef = ref<HTMLElement | null>(null)
let scope: ReturnType<typeof createScope> | null = null

const handSlots = computed<(PieceInstance | null)[]>(() => {
  const size = runStore.effectiveConfig.handSize
  const raw = props.mode === 'shop'
    ? (runStore.run?.shop?.previewHand ?? [])
    : (runStore.run?.combat?.hand ?? [])
  return Array.from({ length: size }, (_, idx) => raw[idx] ?? null)
})

const volatileTray = computed<PieceInstance[]>(() =>
  runStore.run?.combat?.volatileTray ?? runStore.run?.volatileTray ?? []
)
const tricks = computed<OwnedItemState[]>(() =>
  runStore.run?.combat?.tricks ?? runStore.run?.tricks ?? []
)
const discardsRemaining = computed(() => runStore.run?.combat?.discardsRemaining ?? 0)
const discardCap = computed(() => {
  const c = runStore.run?.combat
  if (c) return getDiscardCap(c, runStore.effectiveConfig)
  return getDiscardCap({ charms: runStore.run?.charms ?? [] }, runStore.effectiveConfig)
})
const miserActive = computed(() => {
  const c = runStore.run?.combat
  return c ? getEffectiveBossRuleId(c) === 'miser' : false
})
const bagCount = computed(() => {
  const c = runStore.run?.combat
  if (c) return c.drawPile.length + c.discardPile.length
  return runStore.run?.permanentBag.length ?? 0
})

const activePieceShape = computed<SetPieceShape>(() => {
  const setId = runStore.run?.setId
  return setId ? getSetDef(setId).pieceShape : 'circle'
})

const isSvgEmptySlot = computed(() =>
  activePieceShape.value === 'octagon' || activePieceShape.value === 'reuleaux_triangle'
)

const emptySlotRoundedClass = computed(() => {
  switch (activePieceShape.value) {
    case 'rounded_square': return 'rounded-xl'
    case 'checker_square': return 'rounded-md'
    default: return 'rounded-full'
  }
})

const fallbackVisual: VisualToken = {
  icon: 'i-material-symbols-help',
  bgClass: 'bg-slate-800',
  borderClass: 'border-slate-500',
  iconColorClass: 'text-slate-300'
}

const displayedVolatileCount = computed(() =>
  playbackStore.displayVolatileCount ?? volatileTray.value.length
)

const lastPlacedUid = ref<string | null>(null)
const isReorderingHand = ref(false)

watch(
  () => handSlots.value.map(p => p?.uid ?? null),
  async (nextUids, prevUids = []) => {
    if (isReorderingHand.value) return
    if (props.mode !== 'combat' && props.mode !== 'shop') return
    await nextTick()
    let addStagger = 0
    let remStagger = 0
    for (let i = 0; i < nextUids.length; i++) {
      const nextUid = nextUids[i] ?? null
      const prevUid = prevUids[i] ?? null
      const el = handSlotRefs.value[i]
      if (!el) continue

      if (nextUid && nextUid !== prevUid) {
        animate(el, {
          opacity: [0, 1],
          y: [-14, 0],
          duration: 240,
          delay: addStagger * 45,
          ease: 'outCubic'
        })
        addStagger += 1
      } else if (!nextUid && prevUid && prevUid !== lastPlacedUid.value) {
        animate(el, {
          opacity: [1, 0],
          y: [0, 16],
          duration: 220,
          delay: remStagger * 45,
          ease: 'inCubic'
        })
        remStagger += 1
      }
    }
    lastPlacedUid.value = null
  },
  { flush: 'post' }
)

watch(() => playbackStore.handDiscardSeq, async () => {
  await nextTick()
  handSlotRefs.value.forEach((el, idx) => {
    if (!el) return
    animate(el, {
      opacity: [1, 0],
      y: [0, 16],
      duration: 160,
      delay: idx * 40,
      ease: 'inCubic',
      onComplete: () => {
        animate(el, {
          opacity: [0, 1],
          y: [-14, 0],
          duration: 240,
          delay: idx * 45,
          ease: 'outCubic'
        })
      }
    })
  })
})

watch(
  () => interaction.selectedPiece.value,
  async (sel) => {
    await nextTick()
    handSlots.value.forEach((piece, idx) => {
      const el = handSlotRefs.value[idx]
      if (!el || !piece) return
      const isSelected = sel?.source === 'hand' && sel.uid === piece.uid
      animate(el, {
        y: isSelected ? -12 : 0,
        scale: isSelected ? 1.06 : 1,
        ease: spring({ stiffness: 360, damping: 18 })
      })
    })
    volatileTray.value.forEach((piece, idx) => {
      const el = volatileSlotRefs.value[idx]
      if (!el) return
      const isSelected = sel?.source === 'volatile' && sel.uid === piece.uid
      animate(el, {
        y: isSelected ? -12 : 0,
        scale: isSelected ? 1.06 : 1,
        ease: spring({ stiffness: 360, damping: 18 })
      })
    })
  }
)

watch(() => playbackStore.volatileTrayPunchSeq, () => {
  if (!volatileTrayRef.value) return
  animate(volatileTrayRef.value, {
    scale: [1, 1.1, 1],
    duration: 360,
    ease: spring({ stiffness: 320, damping: 14 })
  })
})

function pieceMeta(piece: PieceInstance) {
  return buildPieceTooltip(piece)
}

function trickMeta(item: OwnedItemState) {
  const def = getTrickDef(item.defId)
  const isImbue = def?.targetMode === 'HAND_PIECE'
  const selectedHandUid = interaction.selectedPiece.value?.source === 'hand'
    ? interaction.selectedPiece.value.uid
    : undefined
  const allowedInCurrentMode = props.mode === 'combat' || (props.mode === 'shop' && Boolean(def?.usableInShop))
  const canUse = allowedInCurrentMode && runStore.run
    ? (isImbue
        ? (selectedHandUid ? def?.canUse(runStore.run, { pieceUid: selectedHandUid }) : { ok: false })
        : def?.canUse(runStore.run))
    : { ok: false }
  const tip = def ? buildTrickTooltip(def) : undefined
  return {
    def,
    name: tip?.name ?? item.defId,
    category: tip?.category ?? 'Trick',
    rarity: def?.rarity,
    description: tip?.description ?? '',
    sections: tip?.sections,
    visual: tip?.visual ?? fallbackVisual,
    usable: Boolean(canUse?.ok),
    isMaterialImbue: def?.trickGroup === 'material_imbue',
    sellValue: getSellValueForTrick(def)
  }
}

// Active Volatile for local Sell box (either selected or dragged)
const activeVolatileUid = computed<string | null>(() => {
  if (interaction.draggingPiece.value?.active && interaction.draggingPiece.value.source === 'volatile') {
    return interaction.draggingPiece.value.uid
  }
  if (interaction.selectedPiece.value?.source === 'volatile') {
    return interaction.selectedPiece.value.uid
  }
  return null
})

// Active Trick for local Use / Sell bar (either selected or dragged)
const activeTrickItem = computed<OwnedItemState | null>(() => {
  const uid = interaction.draggingTrick.value?.active
    ? interaction.draggingTrick.value.uid
    : interaction.selectedTrickUid.value
  if (!uid) return null
  return tricks.value.find(t => t.uid === uid) ?? null
})

const activeTrickMeta = computed(() =>
  activeTrickItem.value ? trickMeta(activeTrickItem.value) : null
)

const draggedPieceObj = computed<PieceInstance | null>(() => {
  const d = interaction.draggingPiece.value
  if (!d || !d.active) return null
  const pool = d.source === 'hand' ? handSlots.value : volatileTray.value
  return pool.find(p => p?.uid === d.uid) ?? null
})

function hitTestBoardCell(x: number, y: number): CellIndex | null {
  const el = document.elementFromPoint(x, y)
  const cellEl = el?.closest('[data-board-cell]') as HTMLElement | null
  if (!cellEl) return null
  const raw = cellEl.dataset.boardCell
  if (raw === undefined) return null
  const num = Number(raw)
  if (Number.isInteger(num) && num >= 0 && num <= 8) return num as CellIndex
  return null
}

function hitTestHandSlot(x: number, y: number): number | null {
  const el = document.elementFromPoint(x, y)
  const slotEl = el?.closest('[data-hand-slot]') as HTMLElement | null
  if (!slotEl) return null
  const raw = slotEl.dataset.handSlot
  if (raw === undefined) return null
  const num = Number(raw)
  return Number.isInteger(num) ? num : null
}

function onGlobalPointerMove(ev: PointerEvent) {
  if (!interaction.draggingPiece.value) return
  interaction.updatePieceDrag(ev.clientX, ev.clientY)
  if (interaction.draggingPiece.value.active) {
    if (interaction.draggingPiece.value.source === 'hand') {
      const targetSlot = hitTestHandSlot(ev.clientX, ev.clientY)
      const fromSlot = handSlots.value.findIndex(p => p?.uid === interaction.draggingPiece.value?.uid)
      if (targetSlot !== null && fromSlot >= 0 && targetSlot !== fromSlot) {
        isReorderingHand.value = true
        runStore.reorderHand(fromSlot, targetSlot)
        nextTick(() => { isReorderingHand.value = false })
      }
    } else if (interaction.draggingPiece.value.source === 'volatile') {
      interaction.setHoveredSellZone(interaction.detectSellZoneAtPoint(ev.clientX, ev.clientY))
    }
    interaction.setHoveredCell(hitTestBoardCell(ev.clientX, ev.clientY))
  }
}

function onGlobalPointerUp(ev: PointerEvent) {
  window.removeEventListener('pointermove', onGlobalPointerMove)
  window.removeEventListener('pointerup', onGlobalPointerUp)
  const sellHit = interaction.detectSellZoneAtPoint(ev.clientX, ev.clientY)
  const snap = interaction.endPieceDrag()
  interaction.setHoveredSellZone(null)
  if (!snap) return

  if (snap.active) {
    if (snap.source === 'volatile' && sellHit === 'volatile') {
      interaction.clearSelection()
      void runStore.shopSell('volatile', snap.uid)
      return
    }
    if (props.mode === 'combat') {
      const cell = hitTestBoardCell(ev.clientX, ev.clientY)
      if (cell !== null) {
        lastPlacedUid.value = snap.uid
        interaction.selectedPiece.value = { source: snap.source, uid: snap.uid }
        void runStore.playPieceOnCell(cell)
        return
      }
    }
    interaction.clearSelection()
    return
  }

  // Short click selects piece (works in Shop too for Sample Hand Imbue Tricks & Volatile Sell button!)
  interaction.selectPiece(snap.source, snap.uid)
}

function onPiecePointerDown(source: 'hand' | 'volatile', piece: PieceInstance, ev: PointerEvent) {
  if (ev.button !== 0) return
  if (playbackStore.isPlaying && !playbackStore.allowEarlyInput) return
  if (props.mode === 'shop') {
    interaction.beginPieceDrag(source, piece.uid, ev.clientX, ev.clientY)
    window.addEventListener('pointermove', onGlobalPointerMove)
    window.addEventListener('pointerup', onGlobalPointerUp)
    return
  }
  if (runStore.run?.combat?.subPhase !== 'PLAYER_INPUT') return
  interaction.beginPieceDrag(source, piece.uid, ev.clientX, ev.clientY)
  window.addEventListener('pointermove', onGlobalPointerMove)
  window.addEventListener('pointerup', onGlobalPointerUp)
}

function onTrickPointerMove(ev: PointerEvent) {
  if (!interaction.draggingTrick.value) return
  interaction.updateTrickDrag(ev.clientX, ev.clientY)
  if (interaction.draggingTrick.value.active) {
    interaction.setHoveredSellZone(interaction.detectSellZoneAtPoint(ev.clientX, ev.clientY))
  }
}

function onTrickPointerUp(ev: PointerEvent) {
  window.removeEventListener('pointermove', onTrickPointerMove)
  window.removeEventListener('pointerup', onTrickPointerUp)
  const sellHit = interaction.detectSellZoneAtPoint(ev.clientX, ev.clientY)
  const snap = interaction.endTrickDrag()
  if (!snap) return

  if (snap.active) {
    if (sellHit === 'trick') {
      interaction.selectedTrickUid.value = null
      void runStore.shopSell('trick', snap.uid)
    }
    return
  }

  // Short click selects/deselects the Trick to reveal fixed Use / Sell buttons above Tricks
  interaction.selectTrick(snap.uid)
}

function onTrickPointerDown(item: OwnedItemState, ev: PointerEvent) {
  if (ev.button !== 0) return
  if (playbackStore.isPlaying && !playbackStore.allowEarlyInput) return
  if (props.mode === 'combat' && runStore.run?.combat?.subPhase !== 'PLAYER_INPUT') return
  const meta = trickMeta(item)
  interaction.beginTrickDrag(item.uid, item.defId, meta.name, meta.sellValue, ev.clientX, ev.clientY)
  window.addEventListener('pointermove', onTrickPointerMove)
  window.addEventListener('pointerup', onTrickPointerUp)
}

function useSelectedTrick() {
  const item = activeTrickItem.value
  if (!item || !runStore.run) return
  const def = getTrickDef(item.defId)
  if (!def) return
  if (props.mode === 'shop' && !def.usableInShop) return
  if (props.mode === 'combat' && !runStore.run.combat) return
  interaction.selectedTrickUid.value = null
  if (def.targetMode === 'HAND_PIECE') {
    const sel = interaction.selectedPiece.value
    if (!sel || sel.source !== 'hand') return
    void runStore.activateTrick(item.uid, { pieceUid: sel.uid })
    return
  }
  if (def.targetMode === 'NONE') {
    void runStore.activateTrick(item.uid)
  } else {
    interaction.beginTrickTargeting(item.uid, def.targetMode)
  }
}

function sellSelectedTrick() {
  const item = activeTrickItem.value
  if (!item) return
  interaction.selectedTrickUid.value = null
  void runStore.shopSell('trick', item.uid)
}

function sellSelectedVolatile() {
  const uid = activeVolatileUid.value
  if (!uid) return
  interaction.clearSelection()
  void runStore.shopSell('volatile', uid)
}

watch(() => playbackStore.mutatedHandPieceSeq, (entry) => {
  if (!entry) return
  const el = document.querySelector(`[data-hand-piece-uid="${entry.uid}"]`)
  if (!el) return
  animate(el, {
    opacity: [0.2, 1],
    scale: [0.84, 1.16, 1],
    duration: 500,
    ease: 'outQuart'
  })
})

onMounted(() => {
  if (rootRef.value) {
    scope = createScope({ root: rootRef.value })
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onGlobalPointerMove)
  window.removeEventListener('pointerup', onGlobalPointerUp)
  window.removeEventListener('pointermove', onTrickPointerMove)
  window.removeEventListener('pointerup', onTrickPointerUp)
  scope?.revert()
})
</script>

<template>
  <footer ref="rootRef" class="relative shrink-0 px-8 pb-6 pt-2 grid grid-cols-[1fr_auto_1fr] items-end gap-4">
    <!-- Bottom Left: Volatile Tray (label on side, horizontally aligned) + Local Sell Box Above -->
    <div ref="volatileTrayRef" class="ttr-chamfer-capsule relative flex items-center gap-2 justify-self-start px-3 py-2">
      <!-- Local Sell Box directly above Volatile Tray (same position for select & drag-to-sell) -->
      <button
        v-if="activeVolatileUid"
        type="button"
        data-sell-zone="volatile"
        class="absolute left-1/2 bottom-full -translate-x-1/2 mb-7 z-50 flex items-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-1.5 text-xs font-black uppercase tracking-wider shadow-xl backdrop-blur-md transition-all cursor-pointer whitespace-nowrap"
        :class="interaction.hoveredSellZone.value === 'volatile'
          ? 'border-amber-300 bg-amber-500/35 text-amber-100 scale-105'
          : 'border-amber-400/85 bg-slate-950/95 text-amber-300 hover:bg-amber-950/80'"
        @click="sellSelectedVolatile"
      >
        <UIcon name="i-material-symbols-sell" class="text-sm" />
        <span>Sell · +${{ getSellValueForVolatile() }}</span>
      </button>

      <div class="relative z-10 flex flex-col text-[10px] font-bold uppercase tracking-wider text-orange-300/90 mr-1">
        <span>Volatile</span>
        <span class="text-slate-100 text-xs">{{ displayedVolatileCount }} / {{ runStore.trayCap }}</span>
      </div>

      <div
        v-for="(piece, vIdx) in volatileTray"
        :key="piece.uid"
        :data-volatile-uid="piece.uid"
        :ref="(el) => { volatileSlotRefs[vIdx] = (el as HTMLElement | null) }"
        class="relative touch-none transition-transform duration-150 ease-out"
        :class="[
          interaction.draggingPiece.value?.active && interaction.draggingPiece.value?.uid === piece.uid ? 'opacity-30' : '',
          interaction.selectedPiece.value?.source === 'volatile' && interaction.selectedPiece.value?.uid === piece.uid
            ? '-translate-y-3.5'
            : 'hover:-translate-y-2'
        ]"
        @pointerdown="onPiecePointerDown('volatile', piece, $event)"
        @pointerenter="hoverInspector.inspectPiece(piece)"
        @pointerleave="hoverInspector.clearInspected()"
      >
        <CommonAppIcon
          kind="volatile"
          :visual="pieceMeta(piece).visual"
          :name="pieceMeta(piece).name"
          :category="pieceMeta(piece).category"
          :description="pieceMeta(piece).description"
          :sections="pieceMeta(piece).sections"
          :live-value="pieceMeta(piece).liveValue"
          :growth-badges="getPieceGrowthBadges(piece)"
          :volatile="true"
          :selected="interaction.selectedPiece.value?.source === 'volatile' && interaction.selectedPiece.value?.uid === piece.uid"
          :suppress-floating-tooltip="true"
          size="md"
        />
        <span
          v-if="mode === 'combat' && vIdx < 3"
          class="pointer-events-none absolute -bottom-1 -left-1 z-20 rounded bg-slate-950 border border-slate-700 px-1 text-[9px] font-bold text-slate-400"
        >
          {{ vIdx + 5 }}
        </span>
      </div>
      <div
        v-for="emptyIdx in Math.max(0, runStore.trayCap - volatileTray.length)"
        :key="`ev-${emptyIdx}`"
        data-volatile-empty-slot
        class="relative h-14 w-14 shrink-0"
        :class="isSvgEmptySlot ? '' : [emptySlotRoundedClass, 'border-2 border-dashed border-orange-500/25 bg-slate-950/40']"
      >
        <svg
          v-if="activePieceShape === 'octagon'"
          viewBox="0 0 100 100"
          class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <polygon
            points="30,4 70,4 96,30 96,70 70,96 30,96 4,70 4,30"
            fill="color-mix(in srgb, var(--color-slate-950) 40%, transparent)"
            stroke="color-mix(in srgb, var(--color-orange-500) 25%, transparent)"
            stroke-width="2"
            stroke-linejoin="round"
            stroke-dasharray="6 4"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <svg
          v-else-if="activePieceShape === 'reuleaux_triangle'"
          viewBox="0 0 100 100"
          class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <path
            d="M 50 6 A 88 88 0 0 1 92 80 A 88 88 0 0 1 8 80 A 88 88 0 0 1 50 6 Z"
            fill="color-mix(in srgb, var(--color-slate-950) 40%, transparent)"
            stroke="color-mix(in srgb, var(--color-orange-500) 25%, transparent)"
            stroke-width="2"
            stroke-linejoin="round"
            stroke-dasharray="6 4"
            vector-effect="non-scaling-stroke"
          />
        </svg>
      </div>
    </div>

    <!-- Bottom Center: Stacked Run Info & Bag · Hand Pieces (3/4) · Discard Button -->
    <div class="ttr-chamfer-capsule flex items-center gap-3 justify-self-center px-3 py-2">
      <!-- Vertically Stacked Run Info & Bag buttons -->
      <div class="flex flex-col gap-1.5 shrink-0">
        <UButton
          size="xs"
          color="neutral"
          variant="soft"
          icon="i-material-symbols-info"
          class="justify-center font-bold cursor-pointer"
          @click="emit('openRunInfo')"
        >
          Run Info
        </UButton>
        <UButton
          data-bag-button
          size="xs"
          color="neutral"
          variant="soft"
          icon="i-material-symbols-inventory-2"
          class="justify-center font-bold cursor-pointer"
          @click="emit('openBag')"
        >
          Bag (<span data-bag-count>{{ bagCount }}</span>)
        </UButton>
      </div>

      <div class="flex items-center gap-2">
        <div
          v-for="(piece, slotIdx) in handSlots"
          :key="slotIdx"
          :data-hand-slot="slotIdx"
          class="relative h-14 w-14 xl:h-16 xl:w-16 flex items-center justify-center transition-transform duration-150"
        >
          <div
            v-if="piece"
            :ref="(el) => { handSlotRefs[slotIdx] = (el as HTMLElement | null) }"
            :data-hand-piece-uid="piece.uid"
            class="relative touch-none transition-transform duration-150 ease-out"
            :class="[
              interaction.draggingPiece.value?.active && interaction.draggingPiece.value?.uid === piece.uid ? 'opacity-30' : '',
              mode === 'shop' ? 'opacity-90' : '',
              interaction.selectedPiece.value?.source === 'hand' && interaction.selectedPiece.value?.uid === piece.uid
                ? '-translate-y-3.5'
                : 'hover:-translate-y-2'
            ]"
            @pointerdown="onPiecePointerDown('hand', piece, $event)"
            @pointerenter="hoverInspector.inspectPiece(piece)"
            @pointerleave="hoverInspector.clearInspected()"
          >
            <CommonAppIcon
              kind="piece"
              :visual="pieceMeta(piece).visual"
              :name="pieceMeta(piece).name"
              :category="pieceMeta(piece).category"
              :description="pieceMeta(piece).description"
              :sections="pieceMeta(piece).sections"
              :live-value="pieceMeta(piece).liveValue"
              :growth-badges="getPieceGrowthBadges(piece)"
              :selected="interaction.selectedPiece.value?.source === 'hand' && interaction.selectedPiece.value?.uid === piece.uid"
              :suppress-floating-tooltip="true"
              size="lg"
            />
            <span
              v-if="mode === 'combat'"
              class="pointer-events-none absolute -bottom-1 -left-1 z-20 rounded bg-slate-950 border border-slate-700 px-1 text-[9px] font-bold text-slate-400"
            >
              {{ slotIdx + 1 }}
            </span>
          </div>
          <div
            v-else
            class="relative h-14 w-14 shrink-0"
            :class="isSvgEmptySlot ? '' : [emptySlotRoundedClass, 'border-2 border-dashed border-slate-800 bg-slate-950/40']"
          >
            <svg
              v-if="activePieceShape === 'octagon'"
              viewBox="0 0 100 100"
              class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
              aria-hidden="true"
            >
              <polygon
                points="30,4 70,4 96,30 96,70 70,96 30,96 4,70 4,30"
                fill="color-mix(in srgb, var(--color-slate-950) 40%, transparent)"
                stroke="var(--color-slate-800)"
                stroke-width="2"
                stroke-linejoin="round"
                stroke-dasharray="6 4"
                vector-effect="non-scaling-stroke"
              />
            </svg>
            <svg
              v-else-if="activePieceShape === 'reuleaux_triangle'"
              viewBox="0 0 100 100"
              class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
              aria-hidden="true"
            >
              <path
                d="M 50 6 A 88 88 0 0 1 92 80 A 88 88 0 0 1 8 80 A 88 88 0 0 1 50 6 Z"
                fill="color-mix(in srgb, var(--color-slate-950) 40%, transparent)"
                stroke="var(--color-slate-800)"
                stroke-width="2"
                stroke-linejoin="round"
                stroke-dasharray="6 4"
                vector-effect="non-scaling-stroke"
              />
            </svg>
          </div>
        </div>
      </div>

      <!-- Discard button (right of Hand pieces; stays mounted in Shop so cluster width is stable) -->
      <UButton
        size="xs"
        color="warning"
        variant="soft"
        icon="i-material-symbols-refresh"
        :disabled="mode !== 'combat' || discardsRemaining <= 0 || miserActive || (playbackStore.isPlaying && !playbackStore.allowEarlyInput) || runStore.run?.combat?.subPhase !== 'PLAYER_INPUT'"
        class="shrink-0 justify-center font-bold ttr-bloom-btn ttr-bloom-warning"
        @click="runStore.discardAllHandAction()"
      >
        Discard {{ discardsRemaining }}/{{ discardCap }}
      </UButton>
    </div>

    <!-- Bottom Right: Tricks (label on side, horizontally aligned) + Fixed-Position Use / Sell Bar Above -->
    <div class="ttr-chamfer-capsule relative flex items-center justify-end gap-2.5 justify-self-end px-3 py-2">
      <!-- Fixed 2-slot Action Bar directly above Tricks (Sell never moves even if Use is hidden!) -->
      <div
        v-if="activeTrickItem && activeTrickMeta"
        class="absolute right-0 bottom-full mb-7 z-50 grid grid-cols-2 gap-1.5 w-44"
      >
        <button
          v-if="activeTrickMeta.usable && !interaction.draggingTrick.value?.active"
          type="button"
          class="flex items-center justify-center gap-1 rounded-xl border-2 border-sky-400 bg-sky-950/95 px-2.5 py-1.5 text-xs font-black uppercase tracking-wider text-sky-200 shadow-xl hover:bg-sky-900 cursor-pointer"
          @click="useSelectedTrick"
        >
          <UIcon name="i-material-symbols-play-arrow" class="text-sm" />
          <span>Use</span>
        </button>
        <div v-else aria-hidden="true" />

        <button
          type="button"
          data-sell-zone="trick"
          class="flex items-center justify-center gap-1 rounded-xl border-2 border-dashed px-2.5 py-1.5 text-xs font-black uppercase tracking-wider shadow-xl backdrop-blur-md transition-all cursor-pointer"
          :class="interaction.hoveredSellZone.value === 'trick'
            ? 'border-amber-300 bg-amber-500/35 text-amber-100 scale-105'
            : 'border-amber-400/85 bg-slate-950/95 text-amber-300 hover:bg-amber-950/80'"
          @click="sellSelectedTrick"
        >
          <UIcon name="i-material-symbols-sell" class="text-sm" />
          <span>+${{ activeTrickMeta.sellValue }}</span>
        </button>
      </div>

      <div class="flex flex-col items-end text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
        <span>Tricks</span>
        <span class="text-slate-100 text-xs">{{ tricks.length }} / {{ runStore.effectiveConfig.trickCap }}</span>
      </div>

      <div
        v-for="item in tricks"
        :key="item.uid"
        :data-trick-uid="item.uid"
        class="flex flex-col items-center touch-none transition-transform duration-150 ease-out"
        :class="[
          interaction.draggingTrick.value?.active && interaction.draggingTrick.value?.uid === item.uid ? 'opacity-30' : '',
          interaction.selectedTrickUid.value === item.uid || (mode === 'combat' && interaction.activeTrickUid.value === item.uid)
            ? '-translate-y-3.5'
            : 'hover:-translate-y-2'
        ]"
        @pointerdown="onTrickPointerDown(item, $event)"
      >
        <CommonAppIcon
          kind="trick"
          :visual="trickMeta(item).visual"
          :name="trickMeta(item).name"
          :category="trickMeta(item).category"
          :rarity="trickMeta(item).rarity"
          :description="trickMeta(item).description"
          :sections="trickMeta(item).sections"
          :selected="interaction.selectedTrickUid.value === item.uid || (mode === 'combat' && interaction.activeTrickUid.value === item.uid)"
          :plain-rect="trickMeta(item).isMaterialImbue"
          size="md"
        />
      </div>

      <div
        v-for="emptyIdx in Math.max(0, runStore.effectiveConfig.trickCap - tricks.length)"
        :key="`et-${emptyIdx}`"
        data-trick-slot
        class="h-14 w-11 rounded-md border-2 border-dashed border-slate-800 bg-slate-950/40 shrink-0"
      />
    </div>

    <!-- Floating Cursor Ghost while dragging Piece -->
    <Teleport to="body">
      <div
        v-if="interaction.draggingPiece.value?.active && draggedPieceObj"
        class="pointer-events-none fixed z-[9998] -translate-x-1/2 -translate-y-1/2 scale-110 opacity-90 drop-shadow-2xl"
        :style="{ left: `${interaction.draggingPiece.value.x}px`, top: `${interaction.draggingPiece.value.y}px` }"
      >
        <CommonAppIcon
          :kind="draggedPieceObj.isVolatile ? 'volatile' : 'piece'"
          :visual="pieceMeta(draggedPieceObj).visual"
          :name="pieceMeta(draggedPieceObj).name"
          :description="pieceMeta(draggedPieceObj).description"
          :volatile="Boolean(draggedPieceObj.isVolatile)"
          size="lg"
          :suppress-floating-tooltip="true"
        />
      </div>

      <!-- Floating Cursor Ghost while dragging Trick -->
      <div
        v-if="interaction.draggingTrick.value?.active"
        class="pointer-events-none fixed z-[9998] -translate-x-1/2 -translate-y-1/2 rounded-lg border-2 border-amber-400 bg-slate-900/95 px-2.5 py-1.5 text-xs font-bold text-amber-200 shadow-2xl"
        :style="{ left: `${interaction.draggingTrick.value.x}px`, top: `${interaction.draggingTrick.value.y}px` }"
      >
        {{ interaction.draggingTrick.value.name }} · ${{ interaction.draggingTrick.value.payout }}
      </div>
    </Teleport>
  </footer>
</template>
