import { computed, ref } from 'vue'
import type { PlacementPreviewResult } from '~/engine/placementPreview'
import type { CellIndex, LineId, TrickTargetMode } from '~/engine/types'
import { STANDARD_LINES } from '~/engine/types'

export interface SelectedPieceState {
  source: 'hand' | 'volatile'
  uid: string
}

export interface DraggingPieceState {
  source: 'hand' | 'volatile'
  uid: string
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
}

export interface DraggingTrickState {
  uid: string
  defId: string
  name: string
  payout: number
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
}

const selectedPiece = ref<SelectedPieceState | null>(null)
const selectedPackOptionUid = ref<string | null>(null)
const selectedCharmUid = ref<string | null>(null)
const selectedTrickUid = ref<string | null>(null)
const selectedBeaconLine = ref<LineId | null>(null)
const draggingPiece = ref<DraggingPieceState | null>(null)
const draggingTrick = ref<DraggingTrickState | null>(null)
const hoveredCell = ref<CellIndex | null>(null)
const activeTrickUid = ref<string | null>(null)
const trickTargetMode = ref<TrickTargetMode>('NONE')
const trickSelectedCells = ref<CellIndex[]>([])
const hoveredBeaconLine = ref<LineId | null>(null)
const draggingCharmIndex = ref<number | null>(null)
const draggingCharmUid = ref<string | null>(null)
const draggingCharmPayout = ref<number>(0)
const isDraggingCharm = ref(false)
const draggingBeaconLine = ref<LineId | null>(null)
const draggingShopBeaconOfferUid = ref<string | null>(null)
const isDraggingAny = computed(() =>
  Boolean(
    draggingPiece.value?.active
    || draggingTrick.value?.active
    || isDraggingCharm.value
    || draggingBeaconLine.value !== null
    || draggingShopBeaconOfferUid.value !== null
  )
)
const shopHoveredKind = ref<'tile' | 'beacon' | null>(null)
const shiftHeld = ref(false)
const hoveredSellZone = ref<'volatile' | 'trick' | 'charm' | null>(null)
const activeForgeSlotIndex = ref<number | null>(null)
const placementPreview = ref<PlacementPreviewResult | null>(null)
const activePreviewLineIndex = ref(0)

export function unwrapComponentEl(target: unknown): HTMLElement | null {
  if (!target) return null
  if (target instanceof HTMLElement) return target
  if (typeof target === 'object' && '$el' in target) {
    const el = (target as { $el?: unknown }).$el
    return el instanceof HTMLElement ? el : null
  }
  return null
}

/**
 * Finds the nearest direct child item index horizontally using layout offsets (`offsetLeft`)
 * so active FLIP `transform` animations never cause swap oscillation mid-drag.
 * Returns null when the pointer is outside the container's padded band.
 */
export function findReorderIndexByPointer(
  container: HTMLElement | null,
  itemSelector: string,
  clientX: number,
  clientY: number,
  padX = 32,
  padY = 28
): number | null {
  if (!container) return null
  const rect = container.getBoundingClientRect()
  if (
    clientX < rect.left - padX
    || clientX > rect.right + padX
    || clientY < rect.top - padY
    || clientY > rect.bottom + padY
  ) {
    return null
  }
  const items = Array.from(container.querySelectorAll<HTMLElement>(itemSelector))
  if (items.length <= 1) return null
  const localX = clientX - rect.left - container.clientLeft
  let bestIdx = 0
  let bestDist = Infinity
  for (let i = 0; i < items.length; i++) {
    const el = items[i]!
    const mid = el.offsetLeft + el.offsetWidth / 2
    const dist = Math.abs(localX - mid)
    if (dist < bestDist) {
      bestDist = dist
      bestIdx = i
    }
  }
  return bestIdx
}

export function useBoardInteraction() {
  function selectPiece(source: 'hand' | 'volatile', uid: string) {
    cancelTrick()
    selectedCharmUid.value = null
    selectedBeaconLine.value = null
    if (selectedPiece.value?.uid === uid && selectedPiece.value.source === source) {
      selectedPiece.value = null
      return
    }
    selectedPiece.value = { source, uid }
  }

  function selectCharm(uid: string | null) {
    selectedTrickUid.value = null
    selectedBeaconLine.value = null
    selectedCharmUid.value = selectedCharmUid.value === uid ? null : uid
  }

  function selectTrick(uid: string | null) {
    selectedCharmUid.value = null
    selectedBeaconLine.value = null
    selectedTrickUid.value = selectedTrickUid.value === uid ? null : uid
  }

  function selectBeacon(lineId: LineId | null) {
    selectedCharmUid.value = null
    selectedTrickUid.value = null
    selectedPiece.value = null
    selectedBeaconLine.value = selectedBeaconLine.value === lineId ? null : lineId
  }

  function clearSelection() {
    selectedPiece.value = null
    selectedPackOptionUid.value = null
    selectedCharmUid.value = null
    selectedTrickUid.value = null
    selectedBeaconLine.value = null
    hoveredCell.value = null
  }

  function beginPieceDrag(source: 'hand' | 'volatile', uid: string, x: number, y: number) {
    cancelTrick()
    draggingPiece.value = {
      source,
      uid,
      startX: x,
      startY: y,
      x,
      y,
      active: false
    }
  }

  function updatePieceDrag(x: number, y: number) {
    if (!draggingPiece.value) return
    draggingPiece.value.x = x
    draggingPiece.value.y = y
    if (!draggingPiece.value.active) {
      const dist = Math.hypot(x - draggingPiece.value.startX, y - draggingPiece.value.startY)
      if (dist >= 6) {
        draggingPiece.value.active = true
        selectedPiece.value = { source: draggingPiece.value.source, uid: draggingPiece.value.uid }
      }
    }
  }

  function endPieceDrag(): DraggingPieceState | null {
    const snap = draggingPiece.value
    draggingPiece.value = null
    hoveredCell.value = null
    return snap
  }

  function setHoveredCell(cell: CellIndex | null) {
    hoveredCell.value = cell
  }

  function beginTrickTargeting(
    uid: string,
    mode: TrickTargetMode
  ) {
    selectedPiece.value = null
    activeTrickUid.value = uid
    trickTargetMode.value = mode
    trickSelectedCells.value = []
  }

  function cancelTrick() {
    activeTrickUid.value = null
    trickTargetMode.value = 'NONE'
    trickSelectedCells.value = []
  }

  function setHoveredBeaconLine(lineId: LineId | null) {
    hoveredBeaconLine.value = lineId
  }

  function getHighlightedBeaconCells(): readonly CellIndex[] {
    if (!hoveredBeaconLine.value) return []
    return STANDARD_LINES[hoveredBeaconLine.value]
  }

  function setShopHoveredKind(kind: 'tile' | 'beacon' | null) {
    shopHoveredKind.value = kind
  }

  function beginTrickDrag(uid: string, defId: string, name: string, payout: number, x: number, y: number) {
    draggingTrick.value = { uid, defId, name, payout, startX: x, startY: y, x, y, active: false }
  }

  function updateTrickDrag(x: number, y: number) {
    if (!draggingTrick.value) return
    draggingTrick.value.x = x
    draggingTrick.value.y = y
    if (!draggingTrick.value.active) {
      const dist = Math.hypot(x - draggingTrick.value.startX, y - draggingTrick.value.startY)
      if (dist >= 6) {
        draggingTrick.value.active = true
      }
    }
  }

  function endTrickDrag(): DraggingTrickState | null {
    const snap = draggingTrick.value
    draggingTrick.value = null
    hoveredSellZone.value = null
    return snap
  }

  function setShiftHeld(held: boolean) {
    shiftHeld.value = held
  }

  function setHoveredSellZone(zone: 'volatile' | 'trick' | 'charm' | null) {
    hoveredSellZone.value = zone
  }

  function detectSellZoneAtPoint(x: number, y: number): 'volatile' | 'trick' | 'charm' | null {
    if (typeof document === 'undefined') return null
    const els = document.elementsFromPoint(x, y)
    for (const el of els) {
      const zone = (el as HTMLElement).dataset?.sellZone
      if (zone === 'volatile' || zone === 'trick' || zone === 'charm') return zone
    }
    return null
  }

  function startForgeTargeting(slotIndex: number) {
    cancelTrick()
    selectedPiece.value = null
    selectedCharmUid.value = null
    selectedTrickUid.value = null
    activeForgeSlotIndex.value = activeForgeSlotIndex.value === slotIndex ? null : slotIndex
  }

  function cancelForgeTargeting() {
    const wasActive = activeForgeSlotIndex.value !== null
    activeForgeSlotIndex.value = null
    if (wasActive && selectedPiece.value?.source === 'hand') {
      selectedPiece.value = null
    }
  }

  return {
    selectedPiece,
    selectedPackOptionUid,
    selectedCharmUid,
    selectedTrickUid,
    selectedBeaconLine,
    draggingPiece,
    draggingTrick,
    hoveredCell,
    activeTrickUid,
    trickTargetMode,
    trickSelectedCells,
    hoveredBeaconLine,
    draggingCharmIndex,
    draggingCharmUid,
    draggingCharmPayout,
    isDraggingCharm,
    isDraggingAny,
    draggingBeaconLine,
    draggingShopBeaconOfferUid,
    shopHoveredKind,
    shiftHeld,
    hoveredSellZone,
    activeForgeSlotIndex,
    placementPreview,
    activePreviewLineIndex,
    selectPiece,
    selectCharm,
    selectTrick,
    selectBeacon,
    clearSelection,
    beginPieceDrag,
    updatePieceDrag,
    endPieceDrag,
    beginTrickDrag,
    updateTrickDrag,
    endTrickDrag,
    setHoveredCell,
    beginTrickTargeting,
    cancelTrick,
    setHoveredBeaconLine,
    getHighlightedBeaconCells,
    setShopHoveredKind,
    setShiftHeld,
    setHoveredSellZone,
    detectSellZoneAtPoint,
    startForgeTargeting,
    cancelForgeTargeting
  }
}
