import { ref } from 'vue'
import type { CellIndex, LineId } from '~/engine/types'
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
const selectedCharmUid = ref<string | null>(null)
const selectedTrickUid = ref<string | null>(null)
const draggingPiece = ref<DraggingPieceState | null>(null)
const draggingTrick = ref<DraggingTrickState | null>(null)
const hoveredCell = ref<CellIndex | null>(null)
const activeTrickUid = ref<string | null>(null)
const trickTargetMode = ref<'NONE' | 'ENEMY_CELL' | 'TWO_OCCUPIED_CELLS' | 'HAND_PIECE' | 'BAG_PIECE'>('NONE')
const trickSelectedCells = ref<CellIndex[]>([])
const hoveredBeaconLine = ref<LineId | null>(null)
const draggingCharmIndex = ref<number | null>(null)
const draggingCharmUid = ref<string | null>(null)
const draggingCharmPayout = ref<number>(0)
const draggingBeaconLine = ref<LineId | null>(null)
const shopHoveredKind = ref<'tile' | 'beacon' | null>(null)
const shiftHeld = ref(false)
const hoveredSellZone = ref<'volatile' | 'trick' | 'charm' | null>(null)

export function useBoardInteraction() {
  function selectPiece(source: 'hand' | 'volatile', uid: string) {
    cancelTrick()
    selectedCharmUid.value = null
    if (selectedPiece.value?.uid === uid && selectedPiece.value.source === source) {
      selectedPiece.value = null
      return
    }
    selectedPiece.value = { source, uid }
  }

  function selectCharm(uid: string | null) {
    selectedTrickUid.value = null
    selectedCharmUid.value = selectedCharmUid.value === uid ? null : uid
  }

  function selectTrick(uid: string | null) {
    selectedCharmUid.value = null
    selectedTrickUid.value = selectedTrickUid.value === uid ? null : uid
  }

  function clearSelection() {
    selectedPiece.value = null
    selectedCharmUid.value = null
    selectedTrickUid.value = null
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
    mode: 'NONE' | 'ENEMY_CELL' | 'TWO_OCCUPIED_CELLS' | 'HAND_PIECE' | 'BAG_PIECE'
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

  return {
    selectedPiece,
    selectedCharmUid,
    selectedTrickUid,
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
    draggingBeaconLine,
    shopHoveredKind,
    shiftHeld,
    hoveredSellZone,
    selectPiece,
    selectCharm,
    selectTrick,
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
    detectSellZoneAtPoint
  }
}
