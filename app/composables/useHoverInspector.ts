import { ref } from 'vue'
import type { CellIndex, LineId, OwnedItemState, PieceInstance } from '~/engine/types'

export type InspectedTarget =
  | {
      kind: 'cell'
      cell: CellIndex
      piece: PieceInstance | null
      tile: OwnedItemState | null
      locked?: boolean
    }
  | {
      kind: 'beacon'
      lineId: LineId
      beacon: OwnedItemState | null
    }
  | {
      kind: 'piece'
      piece: PieceInstance
    }
  | {
      kind: 'info'
      title: string
      category?: string
      description: string
    }

const inspected = ref<InspectedTarget | null>(null)

export function useHoverInspector() {
  function inspectCell(cell: CellIndex, piece: PieceInstance | null, tile: OwnedItemState | null, locked = false) {
    inspected.value = { kind: 'cell', cell, piece, tile, locked }
  }

  function inspectBeacon(lineId: LineId, beacon: OwnedItemState | null) {
    inspected.value = { kind: 'beacon', lineId, beacon }
  }

  function inspectPiece(piece: PieceInstance) {
    inspected.value = { kind: 'piece', piece }
  }

  function inspectInfo(title: string, description: string, category?: string) {
    inspected.value = { kind: 'info', title, description, category }
  }

  function clearInspected() {
    inspected.value = null
  }

  return {
    inspected,
    inspectCell,
    inspectBeacon,
    inspectPiece,
    inspectInfo,
    clearInspected
  }
}
